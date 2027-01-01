import { fingertips, gripContact, nearestFingertip } from "./hands";
import type { Range } from "./recognition";
import type { Box, Observation, Pixels } from "./vision";

// Keep only two measurements per frame. Geometry may disappear entirely
// under the hands when a puzzle is picked up or put down on the timer.
export function activity(before: Pixels, after: Pixels) {
  const { width, height, data } = after;
  const step = Math.max(1, Math.round(Math.max(width, height) / 128));
  let top = 0,
    bottom = 0,
    upper = 0,
    lower = 0;
  for (let y = 0; y < height; y += step)
    for (let x = 0; x < width; x += step) {
      const i = (y * width + x) * 4;
      const changed =
        Math.max(
          Math.abs(before.data[i] - data[i]),
          Math.abs(before.data[i + 1] - data[i + 1]),
          Math.abs(before.data[i + 2] - data[i + 2]),
        ) >= 27;
      if (y < (height * 2) / 3) {
        upper++;
        if (changed) top++;
      } else {
        lower++;
        if (changed) bottom++;
      }
    }
  return { upper: top / Math.max(1, upper), lower: bottom / Math.max(1, lower) };
}

// Use the quiet interval on the timer and the subsequent sustained pickup
// to locate the start. Never accept motion alone as evidence of a turn.
export function motionBounds(samples: Observation[], anchor: number, end: number, n: number, inspectionLimit: number) {
  const frames = samples.filter((s) => s.activity && s.time >= anchor - 0.55 && s.time <= end);
  if (frames.length < 12) return;
  const upper = [0],
    lower = [0],
    total = [0];
  for (const [i, s] of frames.entries()) {
    const a = s.activity!;
    upper.push(upper[i] + a.upper);
    lower.push(lower[i] + a.lower);
    total.push(total[i] + (a.upper * 2 + a.lower) / 3);
  }
  function mean(values: number[], a: number, b: number) {
    return (values[b] - values[a]) / (b - a);
  }
  // Windows are measured in source time, including for variable-rate files.
  function until(i: number, seconds: number) {
    const limit = frames[i].time + seconds;
    let j = i;
    if (seconds < 0) while (j > 0 && frames[j - 1].time >= limit) j--;
    else while (j < frames.length && frames[j].time < limit) j++;
    return j;
  }
  let best = 4,
    start = anchor;
  for (let i = 1; i < frames.length && frames[i].time <= Math.min(inspectionLimit, anchor + (n >= 4 ? 10 : 5)); i++) {
    const time = frames[i].time;
    if (time < anchor - 0.3) continue;
    const a = until(i, -0.24),
      b = until(i, 0.22),
      c = until(i, 0.46);
    if (i - a < 4 || b - i < 3 || c - b < 3 || time - frames[a].time < 0.16 || frames[c - 1].time - time < 0.36)
      continue;
    const quiet = mean(total, a, i),
      pickup = mean(total, i, b),
      sustained = mean(total, b, c);
    if (quiet > 0.018 || pickup < 0.028 || sustained < 0.018) continue;
    const score = (Math.min(0.08, pickup) + Math.min(0.08, sustained)) / (2 * (quiet + 0.003));
    if (score > best) {
      best = score;
      start = Math.max(anchor, time);
    }
  }
  // Look for both hands returning to the lower part of a fixed shot,
  // followed by a drop in activity above the mat. Reject cuts and spikes.
  function median(prefix: number[], a: number, b: number) {
    const values = [];
    for (let j = a; j < b; j++) values.push(prefix[j + 1] - prefix[j]);
    values.sort((x, y) => x - y);
    return values[Math.floor(values.length / 2)];
  }
  let stop = end,
    peak = n >= 4 ? 2.25 : 2.8;
  if (n >= 3)
    for (let i = 0; i < frames.length; i++) {
      const time = frames[i].time;
      if (time < start + 1 || time < (n === 3 && end - start < 8 ? start + (end - start) * 0.65 : end * 0.55)) continue;
      if (time > stop + 0.35) break;
      const a = until(i, -2),
        b = until(i, -0.2),
        c = until(i, -0.1),
        d = until(i, 0.1),
        e = until(i, 0.2),
        f = until(i, 0.5);
      if (b - a < 8 || d - c < 4 || f - e < 4 || frames[f - 1].time - time < 0.35) continue;
      const bottom = mean(lower, c, d),
        prior = mean(lower, a, b),
        top = mean(upper, c, d);
      if (bottom < 0.065 || bottom < (prior + 0.012) * 2 || frames.slice(c, d).some((s) => s.activity!.upper > 0.65))
        continue;
      const active = median(upper, a, b),
        after = median(upper, e, f);
      // Prefer a burst concentrated on the mat after prolonged motion above it.
      // A celebration or camera cut later on must not move this boundary.
      const score =
        (bottom / (0.012 + prior)) *
        ((0.01 + bottom) / (0.02 + bottom + top)) *
        Math.sqrt((Math.min(active, 0.07) + 0.005) / (0.012 + after));
      if (active >= 0.015 && score > peak) {
        stop = time;
        peak = score;
      }
    }
  return { start, end: stop };
}

// A drop can precede a replay or a long shot of the timer. Look for two
// visibly solid neighbouring faces as the puzzle returns to the mat. This
// is only a timing cue. It cannot certify that the hidden faces are solved.
export function placement(samples: Observation[], n: number, start: number, end: number, anchor: Observation) {
  function solidPair(s: Observation) {
    if (!s.box || s.faces.length < 2 || s.faces[0].quality < 0.65) return false;
    const colours = new Set<number>();
    for (const face of s.faces) {
      const cells = face.cells.filter((x) => x >= 0);
      if (cells.length < Math.ceil(n * n * 0.64) || cells.some((v) => v !== cells[0])) return false;
      // R/L, U/D and F/B are opposite and cannot be visible together.
      const axis = cells[0] % 3;
      if (colours.has(axis)) return false;
      colours.add(axis);
    }
    return true;
  }
  for (const [i, s] of samples.entries()) {
    if (s.time >= end) break;
    const box = s.box;
    if (!box || s.time < start + 0.3 || !solidPair(s)) continue;
    // Compare centres and sizes in image space. A solid object elsewhere
    // in the scene (e.g. a spare cube) is not evidence of a placement.
    const close = (other: typeof box, dx: number, dy: number) =>
      Math.abs(other.x + other.w / 2 - box.x - box.w / 2) < dx * box.w &&
      Math.abs(other.y + other.h / 2 - box.y - box.h / 2) < dy * box.h &&
      Math.abs(other.w / box.w - 1) < 0.6;
    if (n === 2) {
      if (!anchor.box || !close(anchor.box, 1.35, 0.68)) continue;
      for (let j = i + 1; j < samples.length && samples[j].time <= Math.min(end, s.time + 0.18); j++) {
        const next = samples[j];
        if (next.box && close(next.box, 0.3, 0.3) && solidPair(next)) return s.time;
      }
    }
    let raised = 0;
    for (let j = i - 1; j >= 0 && samples[j].time >= Math.max(start, s.time - 0.35); j--) {
      const high = samples[j].box;
      if (
        high &&
        close(high, 1, 3) &&
        box.y + box.h / 2 - high.y - high.h / 2 > box.h * 0.65 &&
        ++raised >= (s.faces.length === 3 ? 1 : 2)
      )
        return s.time;
    }
  }
  return end;
}

const cx = (b: Box) => b.x + b.w / 2;
const cy = (b: Box) => b.y + b.h / 2;

function nearCube(s: Observation, b: Box) {
  return s.hands?.some((h) =>
    fingertips.some((k) => {
      const p = h.points[k];
      return Math.hypot(p.x - cx(b), p.y - cy(b)) < Math.max(b.w, b.h) * 0.9;
    }),
  );
}

// Inspection may start with a pickup too. Another sustained rest and
// departure at the timer before the drop makes this cue ambiguous.
function settledAgain(samples: Observation[], start: number, until: number) {
  let since = Infinity,
    rested = -Infinity,
    previous = -Infinity;
  for (const { time, activity } of samples) {
    if (time < start + 0.6) continue;
    if (time >= until) break;
    if (time - previous > 0.06) {
      since = Infinity;
      rested = -Infinity;
    }
    previous = time;
    if (activity && Math.max(activity.lower, activity.upper) < 0.025) since = Math.min(time, since);
    else {
      if (time - since >= 0.3) rested = time;
      if (time - rested <= 0.16 && activity && activity.lower >= 0.025) return true;
      since = Infinity;
    }
  }
  return false;
}

// The hands may leave the landmark detector entirely when they rest on
// the timer. Use a quiet-to-active transition in *source time*, followed by
// repeated sightings of a multicolour cube, not the first readable turn.
function projectedBounds(samples: Observation[], limit: number) {
  if (!samples.some((s) => s.projection || s.closeSide)) return;
  function window(i: number, before: number, after: number) {
    let a = i, b = i;
    while (a > 0 && samples[a - 1].time >= samples[i].time - before - 1e-6) a--;
    while (b < samples.length && samples[b].time < samples[i].time + after - 1e-6) b++;
    return samples.slice(a, b);
  }
  const activity = (s: Observation) => s.activity ? s.activity.upper + s.activity.lower : Infinity;
  const mean = (frames: Observation[], value: (s: Observation) => number) =>
    frames.reduce((v, s) => v + value(s), 0) / frames.length;
  const pickups: number[] = [];
  for (const [i, s] of samples.entries()) {
    if (s.time > limit) break;
    const start = pickups.at(-1);
    if (s.time < (start ?? -1) + 0.5 || activity(s) < 0.015) continue;
    const before = window(i, 0.32, 0), moving = window(i, 0, 0.4);
    if (before.length < 6 || moving.length < 8 || s.time - before[0].time < 0.25 ||
        moving.at(-1)!.time - s.time < 0.34) continue;
    const quiet = mean(before, activity), burst = mean(moving, activity);
    if (quiet > 0.009 || burst < Math.max(0.024, (quiet + 0.003) * 3.4) ||
        moving.filter((t) => activity(t) >= 0.01).length < moving.length / 2 ||
        moving.some((t) => !t.activity || t.activity.upper > 0.65)) continue;
    const lift = window(i, 0, 0.8);
    if (lift.some((t, j) => j && t.time - lift[j - 1].time > 0.065)) continue;
    const visible = lift.filter((t) => t.projection && t.projection.score >= 3.5 &&
      new Set(t.projection.faces.flatMap((f) => f.cells).filter((c) => c >= 0)).size >= 3);
    if (visible.length < 3 || visible.at(-1)!.time - visible[0].time < 0.1) {
      // With a uniform face the grid disappears under the grip. Require
      // the measured bounds themselves to leave the parked position.
      const box = s.box;
      if (!s.closeSide || !box || before.filter(t => t.closeSide && t.box && t.faces.length >= 2 &&
          Math.hypot(cx(t.box) - cx(box), cy(t.box) - cy(box)) < box.w * 0.2).length < before.length / 2) continue;
      const raised = lift.filter(t => t.closeSide && t.box && nearCube(t, t.box) && cy(box) - cy(t.box) > box.h * 0.6);
      if (raised.length < 3 || raised.at(-1)!.time - raised[0].time < 0.1) continue;
    }
    // Inspection can contain a pickup too. Prefer a subsequent rest on
    // the timer, not a pause while holding the cube high in the shot.
    if (start != null && before.every((t) => !t.hands?.length && !t.projection)) continue;
    pickups.push(s.time);
  }
  if (!pickups.length) return;
  // A short compilation may contain two pickups in the inspection search
  // window. Prefer the last one *before* the first detected placement.
  let next = 1, start = pickups[0];
  // The first return to the mat can be followed by a long celebration or
  // camera movement. Solid colours support timing only, not verification.
  const lower = (s: Observation) => s.activity?.lower ?? 0;
  for (const [i, s] of samples.entries()) {
    while (next < pickups.length && pickups[next] <= s.time) start = pickups[next++];
    if (s.time < start + 1.5 || lower(s) < 0.024) continue;
    const prior = window(i, 1, 0), burst = window(i, 0, 0.2);
    if (prior.length < 12 || burst.length < 3 || mean(burst, lower) < Math.max(0.032, 3 * mean(prior, lower)) ||
        burst.some((t) => !t.activity || t.activity.upper > 0.65)) continue;
    const nearby = window(i, 0.65, 0.28);
    let solid = 0, paired = 0, placementTime = s.time + 0.16;
    for (const t of nearby) {
      if (!t.box) continue;
      let one = false, two = false;
      for (const faces of [t.faces, t.projection?.faces ?? []]) {
        const axes = new Set<number>();
        for (const f of faces) {
          const centre = f.cells[4];
          if (centre < 0) continue;
          const count = f.cells.filter((c) => c === centre).length;
          if (count >= 8) one = true;
          if (count >= 6) axes.add(centre % 3);
        }
        if (axes.size >= 2) two = true;
      }
      if (one) solid++;
      // The hands can enter the lower third before the last layer stops.
      // Do not cut off the two pictures that established placement itself.
      if (two && ++paired <= 2) placementTime = Math.max(placementTime, t.time);
    }
    const earlier = nearby.find((t) => t.box)?.box;
    const dropped = earlier && nearby.some((t) => t.box && cy(t.box) > cy(earlier) + earlier.h * 0.65 &&
      Math.abs(cx(t.box) - cx(earlier)) < earlier.w * 2);
    if (paired >= 2 || (paired && solid >= 3) || (solid && dropped && mean(burst, lower) > 0.065))
      return { start, end: Math.min(placementTime, samples.at(-1)!.time) };
  }
  return { start, end: undefined };
}

// In an overhead shot the solver pulls the puzzle *down* towards their lap.
// Pair the two rests on the timer: a late readable layer is not a clock cue.
// Palm IDs can change while a hand briefly leaves the camera.
export function overheadPickup(samples: Observation[], n: number, duration: number) {
  if (n < 4 || n > 7) return;
  const palms = samples.map(({ hands }) => hands?.length === 2
    ? hands.map(h => ({ ...h.points[9], span: h.span })).sort((a, b) => a.x - b.x) : undefined);
  const steady = (i: number, j: number, radius: number) => {
    const a = palms[i], b = palms[j];
    return a && b && a.every((p, k) => Math.hypot(p.x - b[k].x, p.y - b[k].y) <= radius * p.span);
  };
  const continuous = (i: number) => {
    const dt = samples[i].time - samples[i - 1].time;
    return dt > 0 && dt <= 0.065 && (samples[i].activity?.upper ?? 0) < 0.65;
  };
  let pickup: { index: number; box: Box } | undefined;
  for (let i = 4; i < samples.length; i++) {
    const { time } = samples[i];
    if (time > Math.min(duration - 1, n >= 6 ? 23 : 18)) break;
    const rest = palms[i - 1], moving = palms[i];
    if (!rest || !moving || rest[1].x - rest[0].x < 1.5 * Math.max(rest[0].span, rest[1].span) ||
        !rest.every((p, k) => p.y - moving[k].y > p.span * 0.055)) continue;
    let a = i - 1;
    while (a > 0 && time - samples[a].time < 0.22 && steady(i - 1, a - 1, 0.15) && continuous(a)) a--;
    if (i - a < 4 || time - samples[a].time < 0.17) continue;
    let first: Observation | undefined;
    for (let j = i; j < samples.length && samples[j].time <= time + 0.4 && continuous(j); j++) {
      const s = samples[j], b = s.box, f = s.faces[0], hands = palms[j];
      if (!b || !hands || !rest.every((p, k) => p.y - hands[k].y > p.span * 0.5) ||
          cx(b) < rest[0].x || cx(b) > rest[1].x || !nearCube(s, b) ||
          !f || f.quality < 0.8 || new Set(f.cells.filter(c => c >= 0)).size < 4) continue;
      if (!first) { first = s; continue; }
      const box = first.box!, cells = first.faces[0].cells;
      if (Math.hypot(cx(box) - cx(b), cy(box) - cy(b)) > Math.max(box.w, box.h) * 0.3 ||
          cells.filter((c, k) => c >= 0 && c === f.cells[k]).length < n * n * 0.8 ||
          cells.some((c, k) => c >= 0 && f.cells[k] >= 0 && c !== f.cells[k])) continue;
      let since = 0, count = 0;
      for (let k = j + 1; k < samples.length && samples[k].time <= time + 5 && continuous(k); k++) {
        const t = samples[k], held = t.box;
        if (!held || !nearCube(t, held) || cy(held) <= cy(box) + box.h || Math.abs(cx(held) - cx(box)) >= 2 * box.w) {
          count = 0;
          continue;
        }
        if (count === 0) since = t.time;
        count++;
        if (count >= 3 && t.time - since >= 0.12) {
          pickup = { index: i, box };
          break;
        }
      }
      break;
    }
  }
  if (!pickup) return;
  const { index, box } = pickup, start = samples[index].time;
  for (let i = index + 1; i < samples.length; i++) {
    if (!continuous(i)) return;
    const { time } = samples[i];
    if (time < start + 1 || time >= duration || !steady(index - 1, i, 1)) continue;
    let j = i;
    while (j + 1 < samples.length && samples[j].time < time + 0.12 && steady(i, j + 1, 0.12) && continuous(j + 1)) j++;
    if (j - i < 3 || samples[j].time - time < 0.1) continue;
    // A solid face must move back up towards the original timer. This is
    // placement evidence, not a claim that the hidden faces are solved.
    let last: Box | undefined, colour = -1, count = 0;
    for (let k = i - 1; k > index && time - samples[k].time <= 0.4 && continuous(k + 1); k--) {
      const { box: b, faces: [f] } = samples[k];
      if (!b || !f || f.quality < 0.8 || Math.abs(cx(b) - cx(box)) > 2 * box.w) continue;
      const cells = f.cells.filter(c => c >= 0);
      if (cells.length < n * n * 0.8 || cells.some(c => c !== cells[0])) continue;
      if (!last) { last = b; colour = cells[0]; }
      if (colour !== cells[0]) break;
      if (++count >= 3 && cy(b) - cy(last) > last.h * 0.6) return { start, end: time };
    }
  }
}

// Independent timer cue for a fixed shot: parked puzzle, hands coming
// into contact, then sustained lift. A time cue is not a verified turn.
export function videoPickup(frames: Observation[], n: number, from: number, to: number) {
  if (!Number.isInteger(n) || n < 2 || n > 7 || !Number.isFinite(to - from) || to <= from) return;
  // motionBounds measures the tail of a clip relative to zero. Keep
  // microsecond PTS precision across edits to the absolute clip offset.
  const local = (t: number) => Math.round((t - from) * 1e6) / 1e6;
  const samples = frames.filter((s) => s.time >= from && s.time < to).map((s) => ({ ...s, time: local(s.time) }));
  const end = local(to);
  const limit = Math.min(end - 0.5, (n >= 6 ? 20 : 15) + 3);
  const projected = n === 3 ? projectedBounds(samples, limit) : overheadPickup(samples, n, end);
  if (projected) return { start: from + projected.start, end: projected.end == null ? undefined : from + projected.end };
  let best: { anchor: Observation; start: number; score: number } | undefined;
  for (let i = 1; i < samples.length; i++) {
    const s = samples[i];
    if (s.time > limit) break;
    if (s.time < 0.28 || !s.activity || s.activity.lower < 0.02) continue;
    const anchor = samples[i - 1],
      box = anchor.box;
    if (!box || Math.min(box.w, box.h) < 12) continue;
    const size = Math.max(box.w, box.h);
    let first = i - 1,
      last = i;
    while (first > 0 && samples[first - 1].time >= s.time - 0.36) first--;
    while (last + 1 < samples.length && samples[last + 1].time <= s.time + 0.5) last++;
    if (i - first < 5 || s.time - samples[first].time < 0.26 || samples[last].time - s.time < 0.4) continue;
    let parked = 0,
      quiet = 0,
      raised = 0,
      near = 0,
      burst = 0,
      cut = false,
      grids = 0,
      palms = 0,
      still = 0;
    for (let j = first; j <= last; j++) {
      const { activity, box: b, time, hands, faces } = samples[j];
      if (
        (j > first && (time <= samples[j - 1].time || time - samples[j - 1].time > 0.06)) ||
        (activity && activity.upper > 0.65)
      ) {
        cut = true;
        break;
      }
      if (j < i) {
        if (b && Math.hypot(cx(b) - cx(box), cy(b) - cy(box)) < size * 0.24) {
          parked++;
          const face = faces[0];
          if (face?.quality >= 0.56 && face.corners.length === 4 && new Set(face.cells.filter((c) => c >= 0)).size >= 3)
            grids++;
        }
        if (activity && activity.lower < 0.025) quiet++;
        if (hands?.length === 2) palms++;
        // In tight crops the hands can fill most of the lower third. Use
        // measured palm stability as an alternative to background stillness.
        if (
          hands?.length &&
          hands.every((h) => {
            const ref = samples[first].hands?.find((other) => other.id === h.id);
            return ref && Math.hypot(ref.points[9].x - h.points[9].x, ref.points[9].y - h.points[9].y) < 0.15 * h.span;
          })
        )
          still++;
        continue;
      }
      if (time <= s.time + 0.2) burst += activity?.lower ?? 0;
      if (!b || Math.abs(cx(b) - cx(box)) > size * 2.5 || cy(box) - cy(b) > size * 4) continue;
      if (time > s.time + 0.15 && cy(box) - cy(b) > size * 0.6) raised++;
      if (nearCube(samples[j], b)) near++;
    }
    const before = i - first,
      after = last - i + 1,
      steady = Math.max(quiet, still);
    if (cut || grids < 2 || parked < before * 0.72 || steady < before * 0.7 || raised < after * 0.2 || near < after * 0.2)
      continue;
    const score =
      (parked + steady + palms + grids) / before + (raised + near) / after + Math.min(0.6, (burst * 8) / after);
    if (!best || score > best.score || (s.time > best.start + 1 && settledAgain(samples, best.start, s.time + 0.1)))
      best = { anchor, start: s.time, score };
  }
  if (!best) return;
  const { anchor, start } = best;
  const stop = motionBounds(samples, start, end, n, start)?.end ?? end;
  const placed = placement(samples, n, start, stop, anchor);
  if (settledAgain(samples, start, Math.min(limit, placed))) return;
  return { start: from + start, end: placed < end ? from + placed : undefined };
}

// In blindfolded solves the clock starts with memorisation. Identify the
// hand going up to the blindfold relative to the held puzzle, not screen
// coordinates. A judge, a regrip, a cut or a change of hand id must not
// split a solve. Require both grips before and after the excursion.
function blindExecution(frames: Observation[], start: number, end: number) {
  const centres = new Set<number>();
  let lastGrip = -Infinity, previous = -Infinity, pair = "", views = 0;
  let lift: { id: number; from: number; last: number; high: boolean; back?: number; grips: number } | undefined;
  let execution: number | undefined;
  for (const { time, box, hands, projection } of frames) {
    if (time < start) continue;
    if (time > end - 1.5) break;
    if (projection && !projection.layer && projection.score >= 5) {
      const face = projection.faces[0];
      if (face && face.cells[4] >= 0 && new Set(face.cells.filter(c => c >= 0)).size >= 3) {
        centres.add(face.cells[4]);
        views++;
      }
    }
    if (!box || hands?.length !== 2) continue;
    const ids = hands.map(h => h.id).sort().join(":");
    if (time - previous > 0.09 || ids !== pair) {
      lastGrip = -Infinity;
      lift = undefined;
    }
    previous = time;
    pair = ids;
    const held = hands.filter(h => gripContact(h, box));
    if (held.length === 2) lastGrip = time;
    if (time - start < 2 || views < 8 || centres.size < 3) continue;
    const raised = hands.find(h => cy(box) - h.points[9].y > 1.8 * h.span && nearestFingertip(h, box).gap > 0.5 * h.span);
    const lifted = lift?.id;
    if (lift && (time - lift.from > 2 || !held.some(h => h.id !== lifted))) lift = undefined;
    if (raised && held.length === 1) {
      if (!lift && time - lastGrip < 0.35) lift = { id: raised.id, from: time, last: time, high: false, grips: 0 };
      if (lift?.id === raised.id) {
        lift.last = time;
        lift.high ||= nearestFingertip(raised, box).gap > raised.span;
      }
      continue;
    }
    if (!lift?.high || lift.last - lift.from < 0.15 || time - lift.last > 0.5) continue;
    const hand = hands.find(h => h.id === lifted);
    if (!hand || Math.abs(hand.points[9].y - cy(box)) > hand.span || nearestFingertip(hand, box).gap > 0.35 * hand.span) continue;
    lift.back ??= time;
    if (held.length === 2 && ++lift.grips >= 3) {
      if (execution != null) return; // two plausible boundaries
      execution = lift.back;
      lift = undefined;
    }
  }
  return execution;
}

// Each attempt requires its own pickup and placement. Do not split a clip
// on a regrip or use a published scramble to decide where to cut it.
export function videoAttempts(frames: Observation[], n: number, to: number) {
  const attempts: Range[] = [];
  if (n !== 3 || !frames.some((s) => s.projection || s.closeSide)) return attempts;
  let inspection = 0;
  while (inspection < to) {
    let pickup = videoPickup(frames, n, inspection, to);
    // A long lead-in can include a different puzzle. Extend the search only
    // when the usual inspection window produced no complete attempt.
    if (!pickup?.end && to - inspection > 18)
      pickup = projectedBounds(frames.filter(s => s.time >= inspection && s.time < to), to - 0.5);
    if (!pickup?.end || pickup.start <= inspection || pickup.end <= pickup.start) break;
    const { start, end } = pickup;
    const execution = blindExecution(frames, start, end);
    attempts.push(execution == null ? { inspection: Math.max(inspection, start - 18), start, end }
      : { inspection: start, start, execution, end });
    // Skip the return to the timer before collecting inspection readings.
    inspection = pickup.end + 0.3;
  }
  return attempts;
}
