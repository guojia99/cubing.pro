import jsfeat from "jsfeat";
import { gridPoint } from "./motion";
import type { Face, Observation, Pixels } from "./vision";

// Relative to the measured grid, not the colour of a fixed centre. Magnitudes
// are fractions of a face per frame. There is no initial puzzle state here.
export type Flow = { move: string; strength: number; support: number; residual: number };
type Track = { col: number; row: number; x: number; y: number; u: number; v: number };
const median = (values: number[]) => {
  values.sort((a, b) => a - b);
  const m = values.length >> 1;
  return (values[m] + values[(values.length - 1) >> 1]) / 2;
};

function commonMotion(outside: Track[]) {
  if (outside.length < 5) return;
  let x = 0,
    y = 0,
    u = 0,
    v = 0;
  for (const t of outside) {
    x += t.x;
    y += t.y;
    u += t.u;
    v += t.v;
  }
  const k = outside.length;
  x /= k;
  y /= k;
  u /= k;
  v /= k;
  let zoom = 0,
    roll = 0,
    sum = 0;
  for (const t of outside) {
    const dx = t.x - x,
      dy = t.y - y;
    zoom += dx * (t.u - u) + dy * (t.v - v);
    roll += dx * (t.v - v) - dy * (t.u - u);
    sum += dx * dx + dy * dy;
  }
  if (sum < 0.04) return;
  zoom /= sum;
  roll /= sum;
  const du = (t: Track) => t.u - u - zoom * (t.x - x) + roll * (t.y - y);
  const dv = (t: Track) => t.v - v - zoom * (t.y - y) - roll * (t.x - x);
  const residual = median(outside.map((t) => Math.hypot(du(t), dv(t))));
  return { du, dv, roll, residual };
}

// Fit the common translation, zoom and roll on the *other* layers. An
// ordinary regrip can have large tangential velocities at the outer rows.
function relative(tracks: Track[], horizontal: boolean, low: number, high: number) {
  const inside: Track[] = [],
    outside: Track[] = [];
  for (const t of tracks) {
    const i = horizontal ? t.row : t.col;
    (i >= low && i <= high ? inside : outside).push(t);
  }
  if (inside.length < 3 || new Set(inside.map((t) => (horizontal ? t.col : t.row))).size < 2) return;
  const fit = commonMotion(outside);
  if (!fit) return;
  const { du, dv, residual } = fit;
  const displacements = inside.map(horizontal ? du : dv);
  const shift = median(displacements);
  const magnitude = Math.abs(shift);
  if (magnitude < Math.max(0.003, 1.6 * residual)) return;
  const support = displacements.filter((d) => d * Math.sign(shift) > 0.4 * magnitude).length;
  if (support < Math.max(3, inside.length * 0.65)) return;
  return { shift, support, residual };
}

export function layerFlow(tracks: Track[], n: number): Flow | undefined {
  let best: Flow | undefined;
  for (const horizontal of [true, false]) {
    for (let low = 0; low < n; low++)
      for (let high = low; high < Math.min(n, low + Math.floor(n / 2)); high++) {
        const width = high - low + 1;
        const inner = low > 0 && high < n - 1;
        if (inner && (n < 4 || width > 1)) continue;
        const motion = relative(tracks, horizontal, low, high);
        if (!motion) continue;
        const { shift, support, residual } = motion;
        const strength = (Math.abs(shift) - residual) * Math.min(1, support / 5);
        if (best && strength <= best.strength) continue;
        // U moves the front row left, R moves the front column up.
        const positive = inner || (horizontal ? low === 0 : high === n - 1);
        const face = horizontal ? (positive ? "U" : "D") : positive ? "R" : "L";
        const layer = inner
          ? `${horizontal ? low + 1 : n - low}${face}`
          : width === 1
            ? face
            : `${width > 2 ? width : ""}${face}w`;
        best = { move: layer + (shift < 0 === positive ? "" : "'"), strength, support, residual };
      }
  }
  return best;
}

// Every neighbour is indexed with its first row against the anchor. Its U
// strip is therefore the anchor's F layer, irrespective of which edge it
// touches. Require both the strip motion and a matching spin of the anchor:
// neither a rigid camera roll nor a sliding row on its own is a face turn.
export function faceFlow(anchor: Track[], neighbours: Iterable<Track[]>, n: number): Flow | undefined {
  const layer = layerFlow(anchor, n);
  const spin = commonMotion(anchor);
  if (!spin || Math.abs(spin.roll) < Math.max(0.008, 2 * spin.residual)) return layer;
  let best: Flow | undefined;
  for (const tracks of neighbours) {
    const strip = relative(tracks, true, 0, 0);
    if (!strip) continue;
    const { shift, residual, support } = strip;
    if (shift * spin.roll >= 0 || Math.abs(shift) > 2 * Math.abs(spin.roll)) continue;
    const strength = (Math.abs(shift) - residual) * Math.min(1, support / 5);
    if (!best || strength > best.strength)
      best = { move: shift < 0 ? "F" : "F'", strength, support, residual };
  }
  return best && (!layer || best.strength >= layer.strength * 0.75) ? best : layer;
}

// Reuse two pyramids and track sticker-interior corners forward and back.
// Keep only the small layer measurement, never the images or flow field.
export function flowTracker(width: number, height: number, n: number) {
  const pyramid = () => {
    const p = new jsfeat.pyramid_t(3);
    p.allocate(width, height, jsfeat.U8C1_t);
    return p;
  };
  let a = pyramid(),
    b = pyramid();
  const count = n * n * 4;
  const p = new Float32Array(count * 2),
    q = p.slice(),
    back = p.slice();
  const forward = new Uint8Array(count),
    reverse = forward.slice();
  function track(f: Face): Track[] {
    if (f.corners.length !== 4 || f.cells.length !== n * n) return [];
    const [o, r, , d] = f.corners;
    const ux = r.x - o.x,
      uy = r.y - o.y,
      vx = d.x - o.x,
      vy = d.y - o.y,
      det = ux * vy - uy * vx;
    if (Math.abs(det) < Math.max(24, n * 5) ** 2) return [];
    const cells: number[] = [];
    for (let i = 0; i < n * n; i++) {
      if (f.cells[i] < 0 || f.occluded?.includes(i)) continue;
      for (const x of [-0.32, 0.32])
        for (const y of [-0.32, 0.32]) {
          const pt = gridPoint(f.corners, n, i, x, y, f.rim);
          p[2 * cells.length] = pt.x;
          p[2 * cells.length + 1] = pt.y;
          cells.push(i);
        }
    }
    if (cells.length < 8) return [];
    const window = Math.min(17, Math.max(7, Math.floor((Math.sqrt(Math.abs(det)) / n) * 0.55) | 1));
    jsfeat.optical_flow_lk.track(a, b, p, q, cells.length, window, 12, forward);
    jsfeat.optical_flow_lk.track(b, a, q, back, cells.length, window, 12, reverse);
    const tracks: Track[] = [];
    for (const [i, cell] of cells.entries()) {
      const j = i * 2,
        x = p[j],
        y = p[j + 1];
      if (!forward[i] || !reverse[i] || Math.hypot(x - back[j], y - back[j + 1]) > 1.5) continue;
      const dx = q[j] - x,
        dy = q[j + 1] - y;
      if (!(Math.hypot(dx, dy) < 0.5 * Math.sqrt(Math.abs(det)))) continue;
      tracks.push({
        col: cell % n,
        row: Math.floor(cell / n),
        x: ((x - o.x) * vy - (y - o.y) * vx) / det,
        y: ((y - o.y) * ux - (x - o.x) * uy) / det,
        u: (dx * vy - dy * vx) / det,
        v: (dy * ux - dx * uy) / det,
      });
    }
    return tracks;
  }
  // Tracking a side requires two more LK passes. Only do this for a
  // measurable spin of the anchor, not for every stationary frame.
  function* neighbours(faces: Face[]) {
    for (const f of faces) if (f.edge != null && f.quality >= 0.4) yield track(f);
  }
  return (frame: Pixels, time: number, before?: Observation) => {
    if (Math.min(width, height) < 40) return;
    [a, b] = [b, a];
    jsfeat.imgproc.grayscale(frame.data, width, height, b.data[0]);
    b.build(b.data[0]);
    if (!before?.faces.length || time <= before.time || time - before.time > 0.09) return;
    const anchor = track(before.faces[0]);
    if (!anchor.length) return;
    return before.faces.length > 1 ? faceFlow(anchor, neighbours(before.faces), n) : layerFlow(anchor, n);
  };
}
