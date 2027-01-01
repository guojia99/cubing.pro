import type { Box, Face, Pixels, Point } from "./vision";
import { tintedWhite } from "./whiteFace";

// A single weak-perspective camera, shared by all visible faces. The pose
// uses the camera-facing face as the anchor. It says nothing about which
// physical face this is: centre colours and cube permutations decide that.
export type Camera = [number, number, number, number, number, number]; // x, y, pitch in px, yaw, elevation, roll
export type Projection = { faces: Face[]; score: number; camera: Camera; layer?: Layer };
export type Layer = { axis: number; sign: number; angle: number };

export function axes([, , scale, yaw, elevation, roll]: Camera) {
  const a = Math.cos(yaw), b = Math.sin(yaw), c = Math.cos(elevation), d = Math.sin(elevation);
  const u = Math.cos(roll) * scale, v = Math.sin(roll) * scale;
  // x right, y down, z towards the camera. z components also give the
  // foreshortening of a face with that normal.
  return [a * u - b * d * v, a * v + b * d * u, b * c, -v * c, u * c, -d,
    -b * u - a * d * v, -b * v + a * d * u, a * c];
}

function fit(width: number, height: number, labels: Int8Array, box: Box, prior?: Projection, constrained = false, side?: number, seeds?: Camera[], surface = false) {
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  const span = Math.max(box.w, box.h), last = prior?.camera;
  const unit = side ? side / 3 : last ? last[2] : span / 4.1;
  const sample = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return -1;
    const c = labels[(y | 0) * width + (x | 0)];
    return side && c === tintedWhite ? 1 : c;
  };
  const tally = constrained ? new Uint8Array(6) : undefined;
  function score(camera: Camera, output?: Face[]) {
    const [x, y, scale] = camera;
    if (side && (scale < unit * 0.9 || scale > unit * 1.3)) return -Infinity;
    const m = axes(camera);
    let value = 0, count = 0, centres = 0, penalty = 0;
    tally?.fill(0);
    // In the pose convention the first row of a neighbour runs backwards
    // along the shared edge and its remaining rows run away from the lens.
    for (let side = 0; side < 3; side++) {
      const offset = side === 0 ? 6 : side === 1 ? 3 : 0;
      const sign = m[offset + 2] > 0 ? 1 : -1;
      const weight = Math.abs(m[offset + 2]);
      if (weight < (surface ? 0.2 : 0.095)) continue;
      const fx = x + 1.5 * sign * m[offset], fy = y + 1.5 * sign * m[offset + 1];
      const ux = side === 0 ? m[0] : side === 1 ? sign * m[0] : -sign * m[3];
      const uy = side === 0 ? m[1] : side === 1 ? sign * m[1] : -sign * m[4];
      const vx = side === 0 ? m[3] : -m[6], vy = side === 0 ? m[4] : -m[7];
      let quality = 0;
      const cells: number[] | undefined = output && [];
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const px = fx + i * ux + j * vx, py = fy + i * uy + j * vy;
        const colour = sample(px, py);
        if (surface) {
          // Reward homogeneity inside each sticker AND colour changes in
          // narrow bands straddling the projected internal seams.
          for (let axis = 0; axis < 2; axis++) {
            if ((axis ? j : i) === 1) continue;
            const dx = axis ? vx : ux, dy = axis ? vy : uy;
            const near = sample(px + dx * 0.36, py + dy * 0.36);
            const far = sample(px + dx * 0.64, py + dy * 0.64);
            if (near !== far && near >= 0 && far >= 0 && near === colour && far === sample(px + dx, py + dy)) quality += 0.6;
          }
        }
        if (colour < 0) {
          cells?.push(-1);
          continue;
        }
        const a = sample(px - ux * 0.34, py - uy * 0.34), b = sample(px + ux * 0.34, py + uy * 0.34);
        const c = sample(px - vx * 0.34, py - vy * 0.34), d = sample(px + vx * 0.34, py + vy * 0.34);
        const votes = +(a === colour) + +(b === colour) + +(c === colour) + +(d === colour);
        cells?.push(votes >= (surface ? 2 : 3) ? colour : -1);
        if (tally && votes >= 3) {
          if (++tally[colour] > 9) penalty += 1.5;
          if (!i && !j) {
            const axis = 1 << (colour % 3);
            if (centres & axis) penalty += 4;
            centres |= axis;
          }
        }
        quality += votes === 4 ? 1 : votes === 3 ? 0.54 : votes === 2 ? 0.02 : -0.32;
        // A small sub-grid can otherwise get a perfect score inside a
        // uniform sticker. Test the silhouette on *external* edges only.
        if (!surface && i && (side === 0 ? i * m[2] : side === 1 ? i * sign * m[2] : -i * sign * m[5]) <= 0)
          quality += sample(px + i * 0.73 * ux, py + i * 0.73 * uy) < 0 ? 0.29 : -0.55;
        if (!surface && j && (side === 0 ? j * m[5] <= 0 : j > 0))
          quality += sample(px + j * 0.73 * vx, py + j * 0.73 * vy) < 0 ? 0.29 : -0.55;
      }
      if (output && cells) {
        const corner = (i: number, j: number): Point => ({ x: fx + 1.5 * (i * ux + j * vx), y: fy + 1.5 * (i * uy + j * vy) });
        const corners = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
        const edge = side === 0 ? undefined : side === 1 ? sign === 1 ? 2 : 0 : sign === 1 ? 1 : 3;
        output.push({ cells, corners, edge, quality: Math.min(1, Math.max(0, quality / 10)), gridQuality: weight });
      }
      value += weight * quality;
      count += weight;
    }
    const size = Math.abs(scale / unit - 1), distance = Math.hypot(cx - x, cy - y) / unit;
    const w = (Math.abs(m[0]) + Math.abs(m[3]) + Math.abs(m[6])) * 3;
    const h = (Math.abs(m[1]) + Math.abs(m[4]) + Math.abs(m[7])) * 3;
    const clipped = Math.max(0, box.w - w) + Math.max(0, box.h - h);
    const oversize = Math.max(0, w - box.w - scale) + Math.max(0, h - box.h - scale);
    return value / (0.55 + count * 0.64) - penalty - size * (last ? 5 : 2) - Math.max(0, distance - 0.3) * 1.8
      - (clipped * 1.6 + oversize * 0.9) / unit;
  }
  const limit = surface ? 16 : constrained ? 10 : 6;
  const candidates: { camera: Camera; score: number }[] = [];
  function seed(p: Camera) {
    const value = score(p);
    if (candidates.length >= limit && candidates[limit - 1].score >= value) return;
    candidates.push({ camera: p, score: value });
    candidates.sort((a, b) => b.score - a.score);
    if (candidates.length > limit) candidates.pop();
  }
  if (surface) {
    for (let r = -2; r <= 2; r++) for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) {
      const p: Camera = [cx, cy, 1, a * 0.2, b * 0.2, r * 0.12];
      const m = axes(p);
      const w = Math.abs(m[0]) + Math.abs(m[3]) + Math.abs(m[6]);
      const h = Math.abs(m[1]) + Math.abs(m[4]) + Math.abs(m[7]);
      p[2] = (w * box.w + h * box.h) / (3 * (w * w + h * h));
      seed(p);
    }
  }
  if (last) {
    seed([...last]);
    seed([cx, cy, unit, last[3], last[4], last[5]]);
  }
  for (let r = -2; r <= 2; r++) for (let a = -3; a <= 3; a++) for (let b = -2; b <= 2; b++) {
    const p: Camera = [cx, cy, unit, a * 0.255, b * 0.31, r * 0.29];
    seed(p);
    if (!last || constrained) seed([cx, cy, unit * 1.17, p[3], p[4], p[5]]);
  }
  for (const option of candidates) {
    const p = option.camera;
    for (const delta of [0.18, 0.092, 0.042, 0.021]) {
      for (let k = 0; k < 6; k++) {
        const origin = p[k], step = delta * (k < 2 ? unit * 1.4 : k === 2 ? 0.56 * unit : 0.8);
        let best = origin;
        for (const direction of [-1, 1]) {
          p[k] = origin + step * direction;
          const value = score(p);
          if (value > option.score) {
            best = p[k];
            option.score = value;
          }
        }
        p[k] = best;
      }
    }
  }
  const result = candidates.sort((a, b) => b.score - a.score)[0];
  if (seeds) for (const candidate of candidates) seeds.push(candidate.camera);
  const faces: Face[] = [];
  score(result.camera, faces);
  return { ...result, faces };
}

export function fitSurface(width: number, height: number, labels: Int8Array, box: Box) {
  return fit(width, height, labels, box, undefined, true, undefined, undefined, true);
}

// A large solid patch can attract the grid of a neighbouring face. If
// two centres coincide or oppose each other AND a colour occupies more
// than nine cells, search again at a wider range of scales. Only replace
// a physically impossible reading; never feed the retry back into tracking.
function folded(faces: Face[]) {
  const counts = [0, 0, 0, 0, 0, 0];
  const centres = [];
  for (const f of faces) {
    for (const c of f.cells) if (c >= 0) counts[c]++;
    if ((f.gridQuality ?? 1) >= 0.16 && f.cells[4] >= 0) centres.push(f.cells[4] % 3);
  }
  return Math.max(...counts) > 9 && new Set(centres).size < centres.length;
}

export function projectionTracker() {
  let previous: Projection | undefined, when = -1;
  return (frame: Pixels, time: number, box: Box | undefined, labels: Int8Array, side?: number, seeds?: Camera[]) => {
    if (!box || Math.min(box.w, box.h) < 22) return;
    const [x, y, unit] = previous?.camera ?? [0, 0, 0];
    const close = time > when && time - when <= 0.18 &&
      Math.hypot(x - box.x - box.w / 2, y - box.y - box.h / 2) < unit * 2 &&
      Math.max(box.w, box.h) < unit * 5.9 && Math.max(box.w, box.h) > unit * 2.4;
    const projection = fit(frame.width, frame.height, labels, box, close ? previous : undefined, !!side, side, seeds);
    if (projection.score < 3.2) return;
    if (side) {
      // A stripe beside a finger can fit a whole face. With a measured
      // scale require two independently readable, non-opposing centres.
      if (projection.score < 8.5) return;
      projection.faces = projection.faces.filter(f => (f.gridQuality ?? 0) >= 0.19 && f.cells[4] >= 0 &&
        f.cells.filter(c => c >= 0).length >= 6);
      const axes = new Set(projection.faces.map(f => f.cells[4] % 3));
      if (projection.faces[0]?.edge != null || axes.size < 2 || axes.size !== projection.faces.length || folded(projection.faces)) return;
    }
    if (projection.score > 5) {
      previous = projection;
      when = time;
    }
    if (folded(projection.faces)) {
      const retry = fit(frame.width, frame.height, labels, box, projection, true);
      if (retry.score >= 4.1 && !folded(retry.faces)) return retry;
      return;
    }
    return projection;
  };
}
