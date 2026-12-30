import type { Observation, Pixels } from "./vision";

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
