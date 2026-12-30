import { fingertips, gripContact } from "./hands";
import { sameGrid, transitions } from "./turnEvidence";
import type { Face, Observation } from "./vision";

// Unknown and finger-masked stickers never constitute a change. A 90° roll
// of the entire visible face isn't evidence of a layer turn either.
function difference(a: Face, b: Face, n: number, rotations = 1) {
  let best = Infinity;
  for (let r = 0; r < rotations; r++) {
    let known = 0, changed = 0;
    for (let i = 0; i < a.cells.length; i++) {
      let j = i;
      for (let k = 0; k < r; k++) j = (j % n) * n + n - 1 - Math.floor(j / n);
      if (a.cells[i] < 0 || b.cells[j] < 0 || a.occluded?.includes(i) || b.occluded?.includes(j)) continue;
      known++;
      if (a.cells[i] !== b.cells[j]) changed++;
    }
    if (known >= Math.max(3, Math.ceil(n * n * 0.4))) best = Math.min(best, changed);
  }
  return best;
}

function fingerPulse(a: Observation, b?: Observation) {
  const { flow, box } = a;
  if (!flow || !box || !b || b.time <= a.time || b.time - a.time > 0.09 ||
    flow.support < 3 || flow.strength < 0.03 || flow.residual > flow.strength * 0.75) return false;
  // Layer flow already subtracts rigid translation/rotation/scale. Require
  // independent articulation relative to the same tracked palm, at the cube.
  return a.hands?.some((hand) => {
    if (!gripContact(hand, box)) return false;
    const next = b.hands?.find((h) => h.id === hand.id);
    if (!next) return false;
    return fingertips.some((tip) => {
      const p = hand.points[tip], q = next.points[tip], c = hand.points[9], d = next.points[9];
      const gap = Math.hypot(Math.max(box.x - p.x, p.x - box.x - box.w, 0), Math.max(box.y - p.y, p.y - box.y - box.h, 0));
      return gap <= hand.span * 0.22 && Math.hypot(q.x - d.x - p.x + c.x, q.y - d.y - p.y + c.y) > hand.span * 0.04;
    });
  }) ?? false;
}

function anchorBefore(samples: Observation[], i: number, n: number) {
  const current = samples[i];
  for (let j = i - 1; j >= 0 && current.time - samples[j].time <= 0.18; j--) {
    const ref = samples[j], face = ref.faces[0];
    if (!face || face.quality < 0.75 || face.cells.length !== n * n ||
      new Set(face.cells.filter((c) => c >= 0)).size < 2 || face.cells.filter((c) => c >= 0).length < n * n * 0.8) continue;
    let count = 1;
    for (let k = j - 1; k >= 0 && current.time - samples[k].time <= 0.4; k--) {
      const other = samples[k].faces[0];
      if (!other || other.quality < 0.7 || !sameGrid(face, other) || difference(face, other, n) !== 0) continue;
      if (++count >= 3 && ref.time - samples[k].time >= 0.075) return ref;
    }
  }
}

// A pause can precede a lift (including loss of the grid on the mat). It
// gates the weaker flow path only; it never supplies a start time itself.
function afterRest(samples: Observation[], i: number) {
  let end = samples[i].time;
  for (let j = i - 1; j >= 0 && samples[i].time - samples[j].time < 1.45; j--) {
    const { activity, time } = samples[j];
    if (samples[j + 1].time - time > 0.1) break;
    if (!activity || activity.lower > 0.025 || activity.upper > 0.04) end = time;
    else if (end - time >= 0.32) return true;
  }
  return false;
}

// Estimate a *boundary*, not a verified move or its direction. Prefer a
// legal sticker permutation (including a test against all 24 rigid poses).
// When the first turn is partially hidden, demand converging evidence from
// the last stable pattern, repeated local layer flow and finger articulation.
export function firstLayerTurn(samples: Observation[], n: number): number | undefined {
  if (!Number.isInteger(n) || n < 2 || n > 7) return;
  const pulses = samples.map((s, i) => fingerPulse(s, samples[i + 1]));
  for (let i = 1; i < samples.length; i++) {
    const s = samples[i], face = s.faces[0];
    if (!face || face.cells.length !== n * n || (!pulses[i] && s.faces.length < 2)) continue;
    const prev = samples[i - 1];
    if (!pulses[i] && prev.faces.length === s.faces.length && prev.faces.every((f, j) =>
      f.edge === s.faces[j].edge && f.cells.every((c, k) => c === s.faces[j].cells[k]))) continue;
    const ref = anchorBefore(samples, i, n);
    if (!ref) continue;
    const base = ref.faces[0], change = difference(base, face, n, 4);
    // The last pre-turn frame can lose a side under a finger. Look back
    // only through the same stable primary grid for a readable second side.
    let legal = false;
    if (s.faces.length >= 2) {
      for (let j = i - 1; j >= 0 && s.time - samples[j].time <= 0.15; j--) {
        const a = samples[j];
        if (a.faces.length < 2 || difference(base, a.faces[0], n) !== 0) continue;
        // A strip can leave the field of view. If the forward check cannot
        // trace enough changed stickers, verify the inverse permutation on
        // the same two measured views, without inventing the hidden strip.
        const forward = transitions(n, a, s);
        if (forward.length === 1 || (!forward.length && transitions(n, s, a).length === 1)) {
          legal = true;
          break;
        }
      }
    }
    // An even cube has no fixed centre to identify a face after a regrip.
    // Do not infer a turn from a new single-face pattern on those puzzles.
    if (!legal && (!(n % 2) || !pulses[i] || change < 2 || !Number.isFinite(change) || !afterRest(samples, i))) continue;
    let hits = 0, last = s.time, changed = 0, stable = 0, returned = false;
    for (let j = i + 1; j < samples.length && samples[j].time - s.time <= 0.95; j++) {
      const next = samples[j], other = next.faces[0];
      if (next.time - samples[j - 1].time > 0.12) break;
      if (pulses[j] && next.flow!.strength >= 0.05 && next.time - last >= 0.09) {
        hits++;
        last = next.time;
      }
      if (!other || other.quality < 0.7) continue;
      if (legal && next.time - s.time <= 0.14 && next.faces.length === s.faces.length &&
        s.faces.every((f, k) => f.edge === next.faces[k].edge && difference(f, next.faces[k], n) === 0)) stable++;
      const delta = difference(base, other, n, 4);
      if (delta === 0 && !legal) { returned = true; break; }
      // Seeing another side of an odd cube isn't enough: rediscover a
      // changed pattern on the original centre, not just a new colour.
      const center = (n * n - 1) / 2;
      if (Number.isFinite(delta) && delta >= 2 && base.cells[center] >= 0 && base.cells[center] === other.cells[center] &&
        !base.occluded?.includes(center) && !other.occluded?.includes(center)) changed++;
    }
    if (legal && (stable >= 2 || hits >= 2)) return prev.time;
    if (!legal && !returned && hits >= 2 && changed >= 2) return s.time;
  }
}
