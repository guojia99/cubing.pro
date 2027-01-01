import { nearestFingertip, type Hand } from "./hands";
import type { Box, Observation } from "./vision";
import type { videoPickup } from "./solveMotion";

function near(hand: Hand, box: Box) {
  const width = Math.max(box.w, box.h);
  if (width < 10 || hand.span < width * 0.2 || hand.span > 3.5 * width) return false;
  return nearestFingertip(hand, box).gap <= Math.min(hand.span, width) * 0.32;
}

// A free hand often stays on the timer, even when the puzzle passes over it.
// Require both the palm and the fingers to stay put, not just the wrist.
function restingHands(samples: Observation[], from: number, to: number) {
  type Rest = { first: Hand; start: number; end: number; active: number; away: number; lastActive: number };
  const runs: Rest[] = [];
  const current = new Map<number, Rest>();
  for (const { time, hands, box } of samples) {
    if (time < from || time > to || !hands) continue;
    for (const h of hands) {
      const last = current.get(h.id);
      if (!last || time - last.end > 0.075 || [0, 5, 9, 17, 8, 12, 16].some((k) => {
        const a = last.first.points[k], b = h.points[k];
        return Math.hypot(a.x - b.x, a.y - b.y) > last.first.span * 0.22;
      })) {
        const run = { first: h, start: time, end: time, active: 0, away: 0, lastActive: time };
        current.set(h.id, run);
        runs.push(run);
      } else {
        if (box && hands.some((v) => v !== h && near(v, box))) {
          last.active += time - last.end;
          // A relatively still supporting hand can continue to hold the cube.
          // Exclude it only after seeing the other hand work away from it.
          if (!near(h, box)) last.away += time - last.end;
          last.lastActive = time;
        }
        last.end = time;
      }
    }
  }
  const parked = runs.filter((r) => r.end - r.start >= 1.5);
  return parked.filter((r) => r.active >= 0.3 && r.away >= 0.2 && r.lastActive - r.start >= 1 &&
    !parked.some((v) => r !== v && Math.min(v.end, r.end) - Math.max(v.start, r.start) >= 1));
}

// Use only the observed solve, never the inspection or a long timer close-up.
// The last grid is a bound on hand statistics, not a measured finish time.
export function turnHandUsage(samples: Observation[], start: number, end: number) {
  let last = start;
  for (const s of samples) {
    if (s.time < start) continue;
    if (s.time > end || s.time - last > 1.5) break;
    if (s.box && s.faces.length) last = s.time;
  }
  return solveHandUsage(samples, start, Math.min(end, last + 0.2), undefined, true);
}

export function solveHandUsage(samples: Observation[], from: number, to: number, pickup?: ReturnType<typeof videoPickup>, manual = false) {
  const rests = restingHands(samples, from, to);
  let start = manual ? from : pickup?.start ?? from;
  let end = manual ? to : pickup?.end ?? to;
  if (!manual) {
    // A stationary hand can bound the solve more tightly than a camera cut
    // or the outro, but never replace a measured pickup and return with a
    // rest during inspection. Do not cherry-pick an interval from a compilation.
    const long = rests.filter((r) => r.end - r.start >= 3 && r.start < from + 18 && r.end > start && r.start < end);
    if (pickup?.end == null && long.length === 1 && to - from <= 40) {
      start = long[0].start;
      end = long[0].end;
    } else if (!pickup && to - from > 18) return;
  }
  return handUsage(samples, start, end, rests);
}

function apart([a, b]: Hand[]) {
  return Math.hypot(a.points[9].x - b.points[9].x, a.points[9].y - b.points[9].y) >= Math.max(a.span, b.span) * 0.8;
}

// Count hands at the puzzle, not hands in the image. Weight by observed
// source time: neither an occlusion nor a long frame can vote for OH.
export function handUsage(samples: Observation[], start: number, end: number, rests = restingHands(samples, start, end)) {
  const inset = Math.min(0.2, (end - start) * 0.08);
  start += inset;
  end -= inset;
  if (!(end - start >= 0.8)) return;
  const windows = Array.from({ length: 4 }, () => ({ one: 0, both: 0 }));
  let separated = 0, firstPair = Infinity, lastPair = -Infinity;
  let one = 0,
    both = 0;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i];
    if (a.time < start || b.time > end || !a.hands?.length || !b.hands?.length || !a.box || !b.box) continue;
    const dt = b.time - a.time;
    if (dt <= 0 || dt > 0.075) continue;
    const idle = rests.find((r) => r.start <= a.time && b.time <= r.end)?.first.id;
    const before = a.hands.filter((h) => h.id !== idle && near(h, a.box!));
    const after = b.hands.filter((h) => h.id !== idle && near(h, b.box!));
    if (!before.length || before.length !== after.length || before.some((h) => !after.some((v) => v.id === h.id))) continue;
    const part = windows[Math.min(3, Math.floor((4 * (a.time - start)) / (end - start)))];
    if (before.length === 1) {
      part.one += dt;
      one += dt;
    } else {
      // A reflected or duplicated palm often overlaps the real one. For
      // intermittent two-hand evidence, require distinct palms in both
      // frames and repeated contact, not a single pass past the timer.
      if (apart(before) && apart(after)) {
        separated += dt;
        firstPair = Math.min(firstPair, a.time);
        lastPair = b.time;
      }
      part.both += dt;
      both += dt;
    }
  }
  const observed = one + both;
  const coverage = observed / (end - start);
  const ratio = observed ? one / observed : 0;
  const parked = rests.some((r) => Math.min(end, r.end) - Math.max(start, r.start) >= 0.65 * (end - start));
  const reliable = observed >= 0.75 && coverage >= (parked ? 0.1 : 0.35) && windows.filter((w) => w.one + w.both >= 0.1).length >= 3;
  const repeatedPair = separated >= 0.35 && lastPair - firstPair >= 0.8;
  const single = reliable && !repeatedPair && ratio >= 0.8 && windows.filter((w) => w.one >= 0.1 && w.one > w.both).length >= 3;
  return { start: start - inset, end: end + inset, one, both, coverage, ratio, reliable, event: single ? "333oh" : "333" };
}
