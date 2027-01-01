import { Matrix4 } from "three/src/math/Matrix4.js";
import { Quaternion } from "three/src/math/Quaternion.js";
import { Vector3 } from "three/src/math/Vector3.js";
import type { Cube } from "../Wca/Summary/cube";
import { turnAt, type ViewAxes } from "../Wca/Summary/puzzle3d";
import { frameIndex } from "./frameRate";
import { calibrate, facelets, type Pose } from "./pose";
import type { Range } from "./recognition";
import type { Face, Observation } from "./vision";

export type InspectionView = (time: number) => Quaternion;
export type ModelView = (time: number, progress: number) => Quaternion;
export type ViewKey = { time: number; view: Quaternion };

export function rotationOf(turn: Cube["turns"][number], fraction = 1) {
  const axis = new Vector3().setComponent(turn.axis, 1);
  return new Quaternion().setFromAxisAngle(axis, (turn.quarter * Math.PI * fraction) / 2);
}

// The tracked orientation is absolute in the *original scramble* frame.
// The model already applies setup and x/y/z, even partway through a turn.
// Remove just those rotations, using the renderer's exact easing and sign.
// A slice may move centres but is not a change of basis.
export function replayView(keys: ViewKey[], model: Cube, count: number, setup?: string): ModelView | undefined {
  const observed = interpolateViews(keys);
  if (!observed) return;
  const first = model.turns.length - count - (setup ? setup.split(" ").length : 0);
  const grips = [new Quaternion()];
  for (const turn of model.turns.slice(first)) {
    const prev = grips.at(-1)!;
    grips.push(turn.width === model.size ? rotationOf(turn).multiply(prev) : prev);
  }
  return (time, progress) => {
    const { index, fraction } = turnAt(progress, model.turns.length);
    const turn = model.turns[index];
    const grip = grips[Math.max(0, index - first)].clone();
    if (index >= first && turn?.width === model.size && fraction) grip.premultiply(rotationOf(turn, fraction));
    return observed(time).clone().multiply(grip.invert());
  };
}

// Keep the same view if WebGL is unavailable or its context is lost.
export function cameraAxes(view: Quaternion): ViewAxes {
  const inverse = new Matrix4().makeRotationFromQuaternion(view).transpose();
  const axis = (i: number) => new Vector3().setFromMatrixColumn(inverse, i).toArray();
  return [axis(0), axis(1), axis(2)];
}

// The anchor's columns and rows project two perpendicular cube axes. A
// neighbour's rows run away from their common edge, along -normal. Fit a
// rigid camera rotation only: apparent scale, shear and translation from the
// detector must never affect the shape or the colours of the rendered cube.
export function gridRotation({ right, down, normal }: Pose, [front, ...sides]: Face[]) {
  const [a, b, c, d] = front.corners;
  function row(k: "x" | "y") {
    const u = (b[k] - a[k] + c[k] - d[k]) / 2;
    const v = (d[k] - a[k] + c[k] - b[k]) / 2;
    const depth =
      sides.reduce((sum, { corners: [p, q, r, s] }) => sum + s[k] - p[k] + r[k] - q[k], 0) / (2 * sides.length);
    return new Vector3(...right)
      .multiplyScalar(u)
      .addScaledVector(new Vector3(...down), v)
      .addScaledVector(new Vector3(...normal), -depth);
  }
  const x = row("x"),
    y = row("y").negate(); // Screen Y points down.
  const ratio = x.length() / y.length();
  if (!(ratio > 0.7 && ratio < 1.4)) return;
  const skew = x.normalize().dot(y.normalize());
  if (Math.abs(skew) > 0.3) return;
  y.addScaledVector(x, -skew).normalize();
  const z = new Vector3().crossVectors(x, y);
  if (z.dot(new Vector3(...normal)) < 0.25) return;
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z).transpose());
}

// Build once in source time. A seek, reverse step or offline export must not
// depend on any earlier render call. These poses are not moves or evidence.
export function inspectionView(model: Cube, samples: Observation[], range: Range): InspectionView | undefined {
  if (!samples.length || range.start <= range.inspection) return;
  const state = facelets(model);
  const keys: ViewKey[] = [];
  for (const { time, faces } of samples) {
    if (time > range.start) break;
    if (time < range.inspection || faces.length < 2 || faces.some((f) => f.corners.length !== 4)) continue;
    const pose = calibrate(model.size, state, faces);
    const view = pose && gridRotation(pose, faces);
    if (view) keys.push({ time, view });
  }
  return interpolateViews(stabilizeViews(keys));
}

export function stabilizeViews(keys: ViewKey[]) {
  // Discard isolated matches. Smooth small measurement errors symmetrically
  // in time, not in frame counts (source videos may have variable rates).
  const stable = keys.filter(({ time, view }, i) =>
    [keys[i - 1], keys[i + 1]].some((k) => k && Math.abs(k.time - time) <= 0.12 && k.view.angleTo(view) < 0.8),
  );
  const times = stable.map((k) => k.time);
  return stable.map(({ time, view }, i) => {
    const smooth = view.clone();
    let total = 1;
    for (const direction of [-1, 1]) {
      for (let j = i + direction; stable[j] && Math.abs(times[j] - time) < 0.1; j += direction) {
        const weight = Math.exp(-0.5 * ((times[j] - time) / 0.045) ** 2);
        total += weight;
        smooth.slerp(stable[j].view, weight / total);
      }
    }
    return { time, view: smooth };
  });
}

export function interpolateViews(keys: ViewKey[]): InspectionView | undefined {
  if (!keys.length) return;
  const times = keys.map((k) => k.time);
  const views = keys.map((k) => k.view);
  return (time) => {
    const i = frameIndex(times, time);
    if (!views[i + 1] || time <= times[i]) return views[i];
    // Hold through missing observations rather than spinning for the entire
    // gap. Ease into the next reliable pose along the shortest arc.
    const gap = times[i + 1] - times[i];
    const t = 1 - (times[i + 1] - time) / Math.min(0.3, gap);
    if (t <= 0) return views[i];
    return views[i].clone().slerp(views[i + 1], gap > 0.12 ? t * t * (3 - 2 * t) : t);
  };
}
