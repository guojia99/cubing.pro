import { fingertips } from "./hands";
import type { Observation } from "./vision";

// Wide shots often resolve the hands but not individual stickers. Measure
// fingertip motion in a palm-relative basis, so entire-hand translation,
// in-plane rotation and scale do not produce a stroke by themselves.
function motion(a: Observation, b: Observation) {
  if (a.closeSide || b.closeSide) return 0;
  const box = a.box ?? b.box;
  const dt = b.time - a.time;
  if (!box || !a.hands?.length || !b.hands?.length || !b.activity || dt <= 0 || dt > 0.05) return 0;
  const size = Math.max(box.w, box.h);
  if (size < 16 || size > 96) return 0;
  const change = (2 * b.activity.upper + b.activity.lower) / 3;
  if (change < 0.022 || change > 0.55) return 0;
  let peak = 0;
  for (const hand of a.hands) {
    const next = b.hands.find((h) => h.id === hand.id);
    if (!next) continue;
    function local(points: typeof hand.points, tip: number) {
      const [wrist, middle, point] = [points[0], points[9], points[tip]];
      const u = middle.x - wrist.x,
        v = middle.y - wrist.y,
        norm = u * u + v * v;
      if (norm < 64) return;
      const x = point.x - middle.x,
        y = point.y - middle.y;
      return [(x * u + y * v) / norm, (y * u - x * v) / norm];
    }
    for (const tip of fingertips) {
      const p = hand.points[tip];
      if (Math.hypot(p.x - box.x - box.w / 2, p.y - box.y - box.h / 2) > size * 0.85) continue;
      const from = local(hand.points, tip),
        to = local(next.points, tip);
      if (!from || !to) continue;
      const displacement = Math.hypot(to[0] - from[0], to[1] - from[1]);
      if (displacement < 0.55) peak = Math.max(peak, displacement / dt);
    }
  }
  return peak >= 1.5 ? Math.min(peak, 9) * Math.sqrt(change) : 0;
}

// A kinetic peak is only a time cue, not proof of contact, a particular
// finger, or a layer. Require nearby measured cube geometry on the video.
export function fingerPeaks(samples: Observation[]) {
  const energy = samples.map((s, i) => (i ? motion(samples[i - 1], s) : 0));
  const peaks: number[] = [];
  for (let i = 1; i + 1 < samples.length; i++) {
    if (energy[i] < 0.65 || energy[i] <= energy[i - 1] || energy[i] < energy[i + 1]) continue;
    let visible = false,
      best = true;
    for (let j = Math.max(0, i - 10); j <= Math.min(i + 10, samples.length - 1); j++) {
      const dt = Math.abs(samples[i].time - samples[j].time);
      if (dt <= 0.08 && samples[j].faces.length) visible = true;
      if (dt <= 0.038 && energy[j] > energy[i]) best = false;
    }
    if (visible && best) peaks.push(i);
  }
  return peaks;
}
