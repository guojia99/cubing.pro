import { axes, type Camera, type Projection } from "./cubeProjection";
import { physicalGrid } from "./pieceConstraints";
import type { Box, Face, Pixels } from "./vision";

// Only inside the neighbourhood of a previously measured cube. A shaded
// blue or green side can be much darker than the segmentation threshold.
// Avoid accepting skin as orange: require green relative to *both* red and blue.
function pigment(r: number, g: number, b: number) {
  if (b > 37 && g < b * 0.89 && r < b * 0.76) return 5;
  if (g > 46 && b < g * 0.77 && r < g * 0.78) return 2;
  if (r > 82 && g > r * 0.63 && g < r * 1.28 && b < r * 0.38) return 4;
  if ((r > 65 && g < r * 0.25 && b < r * 0.25) || (r > 181 && b < r * 0.395 && g < r * 0.46 && g - b < 0.16 * r))
    return 0;
  if (
    r > 88 &&
    g >= r * 0.24 &&
    g < r * 0.63 &&
    ((b < r * 0.17 && g - b > 0.16 * r) || (r >= 218 && b < r * 0.32 && g - b > 0.235 * r))
  )
    return 3;
  if (
    (g > 215 && r > 228 && b > 175 && g > r * 0.86) ||
    (g > 90 && g > r * 0.8 && g < r * 1.1 && b > r * 0.74 && b < r * 1.12 && b > g * 0.88)
  )
    return 1;
  return -1;
}

const quarter = Math.PI / 2;
const wrap = (angle: number) => angle - quarter * Math.round(angle / quarter);
const visible = (faces: Face[]) => faces.reduce((n, f) => n + f.cells.filter((c) => c >= 0).length, 0);
type Trial = { camera: Camera; score: number };

// Re-fit the shared camera, not the bounding box of the *remaining* pixels.
// Keep the yaw continuous during optimisation; relabel the near plane only
// when emitting a grid, so a quarter-turn regrip doesn't cause a velocity spike.
function fit(frame: Pixels, base: number, last: Camera, predicted: Camera) {
  const { width, height, data } = frame;
  const [cx, cy] = predicted,
    radius = 4.5 * base;
  const left = Math.max(0, Math.floor(cx - radius)),
    top = Math.max(0, Math.floor(cy - radius));
  const w = Math.min(width, Math.ceil(cx + radius)) - left,
    h = Math.min(height, Math.ceil(cy + radius)) - top;
  if (w <= 0 || h <= 0) return;
  const labels = new Int8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = 4 * ((y + top) * width + x + left);
      labels[y * w + x] = pigment(data[k], data[k + 1], data[k + 2]);
    }
  const sample = (x: number, y: number) =>
    x >= left && y >= top && x < left + w && y < top + h ? labels[((y | 0) - top) * w + (x | 0) - left] : -1;
  const xx: number[] = [],
    yy: number[] = [];
  const step = Math.max(1, Math.round(base / 10));
  for (let y = Math.round(cy - 2.75 * base); y <= cy + 2.75 * base; y += step)
    for (let x = Math.round(cx - 2.75 * base); x <= cx + 2.75 * base; x += step) {
      const c = sample(x, y);
      if (c >= 0 && c !== 1) {
        xx.push(x);
        yy.push(y);
      }
    }
  if (xx.length * step * step < base * base) return;
  xx.sort((a, b) => a - b);
  yy.sort((a, b) => a - b);
  // The lower silhouette is frequently covered by the thumbs. The exposed
  // top edge gives a second set of seeds, independent of predicted velocity.
  const trim = Math.floor(xx.length * 0.022),
    xc = (xx[trim] + xx[xx.length - 1 - trim]) / 2,
    yc = yy[trim] + base * 1.91;
  const tally = new Uint8Array(6);
  function score(camera: Camera, output?: Face[]) {
    const [x, y, u, yaw, tilt, roll] = camera;
    if (u < base * 0.95 || u > base * 1.17 || tilt > 1.18 || tilt < -0.3 || Math.abs(roll) > 0.54) return -Infinity;
    const m = axes(camera);
    let sum = 0,
      mass = 0;
    for (let e = 6; e >= 0; e -= 3) {
      const weight = Math.abs(m[e + 2]);
      if (weight < 0.12) continue;
      const sign = Math.sign(m[e + 2]),
        fx = x + 1.5 * sign * m[e],
        fy = y + 1.5 * sign * m[e + 1];
      const a = (e + 3) % 9,
        b = (e + 6) % 9,
        ux = m[a],
        uy = m[a + 1],
        vx = m[b],
        vy = m[b + 1];
      const cells = output && Array<number>(9).fill(-1);
      let quality = 0;
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) {
          const px = fx + i * ux + j * vx,
            py = fy + i * uy + j * vy;
          let c = -1,
            best = 0,
            known = 0;
          tally.fill(0);
          for (let g = -1; g <= 1; g++)
            for (let f = -1; f <= 1; f++) {
              const label = sample(px + 0.33 * (ux * f + vx * g), py + 0.33 * (uy * f + vy * g));
              if (label < 0) continue;
              known++;
              if (++tally[label] > best) {
                best = tally[label];
                c = label;
              }
            }
          quality += (best * 0.103 + (best >= 8 ? 0.18 : 0) - (known - best) * 0.21) * (c === 1 ? 0.9 : 1);
          // Opposite sides of an internal seam should agree with the centres
          // on their respective sides. Only test silhouette on external edges.
          for (let d = 0; d < 2; d++) {
            const k = d ? j : i,
              dx = d ? vx : ux,
              dy = d ? vy : uy;
            if (k < 1 && c >= 0) {
              const next = sample(px + dx * 0.65, py + dy * 0.65);
              if (
                next >= 0 &&
                next !== c &&
                sample(px + dx * 0.36, py + dy * 0.36) === c &&
                sample(px + dx, py + dy) === next
              )
                quality += 0.4;
            }
            if (k && k * m[(d ? b : a) + 2] <= 0) {
              const outside = sample(px + k * dx * 0.72, py + k * dy * 0.72);
              if (outside >= 0) quality -= outside === 1 ? 0.16 : outside === c ? 0.67 : 0.36;
            }
          }
          if (cells && best >= 5 && known - best < 3) {
            // Pose.grids enumerates neighbour rows away from the front seam.
            const col = e === 6 ? i : e === 3 ? sign * j : -sign * i;
            const row = e === 6 ? j : e === 3 ? -i : -j;
            cells[4 + col + 3 * row] = c;
          }
        }
      if (output && cells && weight >= 0.16) {
        const edge = e === 6 ? undefined : e === 3 ? (sign > 0 ? 2 : 0) : sign > 0 ? 1 : 3;
        const corner = (col: number, row: number) => {
          const i = e === 6 ? col : e === 3 ? -row : -sign * col,
            j = e === 6 ? row : e === 3 ? sign * col : -row;
          return { x: fx + 1.5 * (ux * i + vx * j), y: fy + 1.5 * (uy * i + vy * j) };
        };
        const corners = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
        output.push({ edge, cells, corners, quality: cells.filter((c) => c >= 0).length / 9, gridQuality: weight });
      }
      sum += quality * weight;
      mass += weight;
    }
    return (
      sum / (0.5 + 0.5 * mass) -
      (Math.hypot(x - cx, y - cy) / base) * (1.35 + 3 * Math.max(0, last[4] - 0.6)) -
      1.3 * Math.abs(yaw - predicted[3]) -
      4 * (tilt - last[4]) ** 2 -
      1.3 * Math.abs(tilt - predicted[4]) -
      1.5 * Math.abs(roll - predicted[5]) -
      (2 * Math.abs(u - predicted[2])) / base -
      8 * Math.abs(u / base - 1.046) -
      1.5 * Math.abs(roll) -
      0.9 * Math.abs(tilt - 0.48) -
      (0.55 * Math.hypot(x - xc, y - yc)) / base
    );
  }
  const trials: Trial[] = [];
  const ranked = (a: Trial, b: Trial) => b.score - a.score;
  function seed(camera: Camera) {
    const value = score(camera);
    if (!Number.isFinite(value) || (trials.length >= 16 && trials[15].score >= value)) return;
    trials.push({ camera, score: value });
    trials.sort(ranked);
    if (trials.length > 16) trials.pop();
  }
  seed([...last]);
  for (let i = -3; i <= 3; i++)
    for (let j = 0; j <= (last[4] > 0.75 ? 6 : 5); j++)
      for (let k = -1; k <= 1; k++) {
        const yaw = predicted[3] + wrap(i * 0.215 - predicted[3]);
        for (const dx of [-0.25, 0, 0.25])
          for (const dy of [-0.28, 0, 0.28])
            seed([xc + base * dx, yc + base * dy, base * 1.045, yaw, j * 0.195, k * 0.22]);
      }
  for (const a of [0, 0.18, -0.18])
    for (const b of [0, 0.17, -0.17])
      for (const dx of [-0.24, 0, 0.24])
        for (const dy of [-0.3, 0, 0.3])
          seed([cx + dx * base, cy + dy * base, predicted[2], predicted[3] + a, predicted[4] + b, predicted[5]]);
  for (const trial of trials) {
    const q = trial.camera;
    for (const d of [0.158, 0.085, 0.047, 0.026])
      for (const k of [0, 1, 3, 4, 5, 2]) {
        const src = q[k];
        let win = src;
        for (const sign of [-1, 1]) {
          q[k] = src + sign * d * (k < 2 ? base : k === 2 ? 0.33 * base : 0.79);
          const value = score(q);
          if (value > trial.score) {
            trial.score = value;
            win = q[k];
          }
        }
        q[k] = win;
      }
  }
  trials.sort(ranked);
  const used = new Set<string>(),
    projections: Projection[] = [];
  for (const trial of trials) {
    if (trial.score < 2.4 || trial.score < trials[0].score - 2.2) break;
    const camera: Camera = [...trial.camera],
      raw: Face[] = [];
    camera[3] = wrap(camera[3]);
    score(camera, raw);
    const faces = physicalGrid(raw),
      count = visible(faces);
    if (!faces.length || faces[0].edge != null || count < 4) continue;
    const centres = faces.filter((f) => f.cells[4] >= 0).map((f) => f.cells[4] % 3);
    if (new Set(centres).size !== centres.length) continue;
    const key = faces.map((f) => `${f.edge}:${f.cells}`).join();
    if (used.has(key)) continue;
    used.add(key);
    projections.push({ camera, faces, score: trial.score - 0.55 * (visible(raw) - count) });
  }
  projections.sort(ranked);
  const projection = projections[0];
  if (!projection || projection.score < 2.55) return;
  const [x, y] = projection.camera,
    m = axes(projection.camera);
  const dx = 1.5 * (Math.abs(m[0]) + Math.abs(m[3]) + Math.abs(m[6])),
    dy = 1.5 * (Math.abs(m[1]) + Math.abs(m[4]) + Math.abs(m[7]));
  const l = Math.max(0, x - dx),
    t = Math.max(0, y - dy);
  const box: Box = { x: l, y: t, w: Math.min(width, x + dx) - l, h: Math.min(height, y + dy) - t };
  return { box, projection, hypotheses: projections.slice(1, 3) };
}

// Only a run of independent surface measurements can start a track. A
// missing frame can coast the camera briefly but never emits old colours.
export function liftTracker() {
  let last: Camera | undefined,
    base = 0,
    time = -Infinity,
    stable = 0,
    misses = 0;
  let velocity: number[] = [],
    measured = -Infinity;
  return (frame: Pixels, now: number, surface?: Projection) => {
    if (now <= time || now - time > 0.12) {
      last = undefined;
      stable = 0;
    }
    time = now;
    if (surface) {
      const [x, y, u] = surface.camera;
      stable =
        last && Math.hypot(x - last[0], y - last[1]) < u * 0.45 && Math.abs(u - last[2]) < u * 0.1 ? stable + 1 : 1;
      last = surface.camera;
      base = u;
      measured = now;
      misses = 0;
      velocity = last.map(() => 0);
      return;
    }
    if (!last || stable < 3 || base < 6) {
      stable = 0;
      return;
    }
    const predicted = last.map((v, i) => v + velocity[i]) as Camera;
    const result = fit(frame, base, last, predicted);
    if (!result) {
      if (++misses >= 12 || now - measured > 0.25) {
        last = undefined;
        stable = 0;
      }
      return;
    }
    const prior = last,
      next: Camera = [...result.projection.camera];
    next[3] = predicted[3] + wrap(next[3] - predicted[3]);
    velocity = next.map((v, i) =>
      i === 2 ? 0 : ((v - prior[i]) * (i < 2 ? 0.65 : 0.46)) / (1 + misses) + velocity[i] * 0.24,
    );
    misses = 0;
    measured = now;
    last = next;
    return result;
  };
}
