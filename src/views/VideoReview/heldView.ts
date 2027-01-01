import { Matrix4 } from "three/src/math/Matrix4.js";
import { Quaternion } from "three/src/math/Quaternion.js";
import { Vector3 } from "three/src/math/Vector3.js";
import { axes, type Camera } from "./cubeProjection";
import { gridRotation, stabilizeViews, type ViewKey } from "./inspectionView";
import { orientations, validGrids, type Pose } from "./pose";
import type { Range, TimedMove } from "./recognition";
import type { Face, Observation } from "./vision";

// The projection is expressed in the detector's anchor basis, not the
// scramble's. Changing the anchor or its first corner must not spin the cube.
function projectedRotation({ right, down, normal }: Pose, camera: Camera) {
  const m = axes(camera);
  const row = (k: number) =>
    new Vector3(...right)
      .multiplyScalar(m[k])
      .addScaledVector(new Vector3(...down), m[k + 3])
      .addScaledVector(new Vector3(...normal), m[k + 6])
      .normalize();
  const x = row(0),
    y = row(1).negate();
  const z = new Vector3().crossVectors(x, y);
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z).transpose());
}

type Candidate = ViewKey & { weight: number; score: number; prev?: Candidate };

// At high TPS a pair of outer turns can be timed early and look exactly
// like a whole-cube half turn except for the middle row. Compare a short
// neighbourhood on BOTH sides, and give the visible centres extra weight.
// This is only a pose fit: never rewrite the solved path or its timing.
function candidates(s: Observation, states: number[][], moves: TimedMove[], step: number) {
  const found: Candidate[] = [];
  let before = step,
    after = step;
  while (before > 0 && step - before < 2 && s.time - moves[before - 1].time < 0.4) before--;
  while (after < moves.length && after - step < 2 && moves[after].time - s.time < 0.4) after++;
  function fit(faces: Face[], camera?: Camera) {
    if (!validGrids(3, faces) || faces[0].quality < 0.4) return;
    if (!camera && (faces.length < 2 || faces.some((f) => f.corners.length !== 4))) return;
    const cells: { grid: number; i: number; colour: number }[] = [];
    for (const f of faces) {
      for (let i = 0; i < 9; i++) {
        if (f.cells[i] >= 0 && !f.occluded?.includes(i))
          cells.push({ grid: (f.edge ?? -1) + 1, i, colour: f.cells[i] });
      }
    }
    if (cells.length < 6) return;
    let best = -Infinity,
      next = -Infinity,
      pose: Pose | undefined;
    for (const p of orientations(3)) {
      let value = -Infinity;
      for (let k = before; k <= after; k++) {
        let hits = 0;
        for (const cell of cells) {
          if (states[k][p.grids[cell.grid][cell.i]] === cell.colour) hits++;
          else if (cell.i === 4) hits -= 2;
        }
        value = Math.max(value, hits - 0.55 * Math.abs(k - step));
      }
      if (value > best) {
        next = best;
        best = value;
        pose = p;
      } else next = Math.max(next, value);
    }
    const margin = best - next,
      errors = cells.length - best;
    if (!pose || margin < 0.9 || errors > cells.length * 0.32 || best < 5.4) return;
    const view = camera ? projectedRotation(pose, camera) : gridRotation(pose, faces);
    if (!view) return;
    const weight = (Math.min(17, best) + Math.min(5, margin) - 1.6 * errors) / 10;
    found.push({ time: s.time, view, weight, score: 0 });
  }
  fit(s.faces);
  if (s.projection) fit(s.projection.faces, s.projection.camera);
  for (const p of s.hypotheses ?? []) if (p !== s.projection) fit(p.faces, p.camera);
  return found
    .sort((a, b) => b.weight - a.weight)
    .filter((a, i, all) => !all.slice(0, i).some((b) => b.view.angleTo(a.view) < 0.07));
}

// Longest supported path in source time. Skipping a frame is cheaper than
// a discontinuous jump to a competing grid and back. Backtrack only after
// seeing the later frames, so isolated false readings cannot reset the pose.
export function trackViews(samples: Observation[], states: number[][], moves: TimedMove[], range: Range) {
  let step = 0,
    best: Candidate | undefined;
  let recent: Candidate[] = [];
  for (const s of samples) {
    if (s.time < range.inspection || s.time > range.end) continue;
    while (moves[step]?.time <= s.time) step++;
    const batch = candidates(s, states, moves, step);
    if (!batch.length) continue;
    recent = recent.filter((r) => s.time - r.time <= 0.35);
    // Reacquire cheaply only after the track really went missing. An
    // unconditional reset would let a locally strong wrong grid buy a
    // 180-degree jump and back in two adjacent video frames.
    const lost = best && s.time - best.time > 0.35 ? best : undefined;
    for (const c of batch) {
      c.score = lost ? lost.score - 4 : best ? -Infinity : 0;
      c.prev = lost;
      for (const r of recent) {
        const angle = c.view.angleTo(r.view);
        const excess = Math.max(0, angle - 0.12 - 9 * (c.time - r.time));
        const score = r.score - 0.7 * angle - 5 * excess;
        if (score > c.score) {
          c.score = score;
          c.prev = r;
        }
      }
      c.score += c.weight;
    }
    recent.push(...batch);
    for (const c of batch) if (!best || c.score > best.score) best = c;
  }
  const keys: ViewKey[] = [];
  for (let c = best; c; c = c.prev) keys.push({ time: c.time, view: c.view });
  return stabilizeViews(keys.reverse());
}

// Q(t) = camera * grip(t) * small wrist motion. Fit the fixed camera from
// the entire solve, not from an arbitrary inspection frame. Nearest of 24
// rigid rotations gives the hand basis; keep the unsnapped Q for rendering.
export function snapGrips(keys: ViewKey[], rotations: Quaternion[], from: number, to: number) {
  const solve = keys.filter((k) => k.time >= from && k.time <= to);
  if (solve.length < 3) return [];
  const camera = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.7);
  const predicted = rotations.map(() => new Quaternion());
  function nearest(view: Quaternion) {
    let best = Infinity,
      second = Infinity,
      index = 0;
    for (let i = 0; i < predicted.length; i++) {
      const angle = predicted[i].angleTo(view);
      if (angle < best) {
        second = best;
        best = angle;
        index = i;
      } else second = Math.min(second, angle);
    }
    return { best, second, index };
  }
  const inverse = rotations.map((q) => q.clone().invert());
  const residual = new Quaternion();
  for (let pass = 0; pass <= 10; pass++) {
    predicted.forEach((q, i) => q.multiplyQuaternions(camera, rotations[i]));
    if (pass === 10) break;
    let total = 0;
    for (const { view } of solve) {
      const { best, index } = nearest(view);
      const weight = Math.exp((-best * best) / (pass < 4 ? 0.6 : 0.24));
      total += weight;
      camera.slerp(residual.multiplyQuaternions(view, inverse[index]), weight / total);
    }
    camera.normalize();
  }
  const result: { time: number; index: number }[] = [];
  for (const { time, view } of keys) {
    const { best, second, index } = nearest(view);
    if (best < (40 * Math.PI) / 180 && second - best >= (12 * Math.PI) / 180) result.push({ time, index });
  }
  return result;
}
