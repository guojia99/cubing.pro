import jsfeat from "jsfeat";
import { fingertips } from "./hands";
import { gridPoint, palmFrame } from "./motion";
import { colour, type Box, type Face, type Observation, type Pixels, type Point } from "./vision";

// Relative to the measured grid, not the colour of a fixed centre. Magnitudes
// are fractions of a face per frame. There is no initial puzzle state here.
export type Flow = { move: string; strength: number; support: number; residual: number };
type Displacement = Point & { u: number; v: number };
type Patch = Displacement & { colour: number };
type Track = Displacement & { col: number; row: number };
const median = (values: number[]) => {
  values.sort((a, b) => a - b);
  const m = values.length >> 1;
  return (values[m] + values[(values.length - 1) >> 1]) / 2;
};

function commonMotion(outside: Displacement[]) {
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
  const du = (t: Displacement) => t.u - u - zoom * (t.x - x) + roll * (t.y - y);
  const dv = (t: Displacement) => t.v - v - zoom * (t.y - y) - roll * (t.x - x);
  const residual = median(outside.map((t) => Math.hypot(du(t), dv(t))));
  return { du, dv, roll, residual, zoom };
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

// A screen-space observation, never a grid contact or a named turn.
export type Stroke = Point & { hand: number; tip: number; dx: number; dy: number; strength: number };

// Even when there is no defensible face grid we may see a finger and
// nearby stickers moving together, relative to the rest of the cube.
// All tracks here are in face widths, using the same origin in both frames.
export function stickerStroke(a: Observation, b: Observation, tracks: Patch[]) {
  const side = a.closeSide;
  if (!side || !b.closeSide || !a.hands || !b.hands || tracks.length < 11 || !(b.time > a.time && b.time - a.time <= 0.05)) return;
  let best: Stroke | undefined;
  for (const hand of a.hands) {
    const next = b.hands.find((h) => h.id === hand.id);
    const relative = palmFrame(hand);
    if (!next || !relative) continue;
    for (const tip of fingertips) {
      const p = relative(hand, tip), q = relative(next, tip);
      if (!p || !q) continue;
      const dx = q.x - p.x, dy = q.y - p.y, distance = Math.hypot(dx, dy);
      if (distance < 0.035 * hand.span || distance > 0.75 * hand.span) continue;
      const { x, y } = hand.points[tip];
      const near: Patch[] = [], far: Patch[] = [];
      for (const t of tracks) {
        const gap = Math.hypot(t.x - x / side, t.y - y / side);
        if (gap <= 0.45) near.push(t);
        else if (gap >= 0.55) far.push(t);
      }
      if (near.length < 3 || far.length < 8) continue;
      const fit = commonMotion(far);
      if (!fit || fit.residual > 0.08 || Math.abs(fit.zoom) > 0.18 || Math.abs(fit.roll) > 0.28) continue;
      // Require the same direction both relative to the palm and relative
      // to the cube. A finger travelling with a rigid regrip fails one of these.
      const finger = { x: x / side, y: y / side, u: (next.points[tip].x - x) / side, v: (next.points[tip].y - y) / side };
      const fx = fit.du(finger), fy = fit.dv(finger), speed = Math.hypot(fx, fy);
      if (speed < 0.02 || fx * dx + fy * dy < 0.5 * distance * speed) continue;
      const support: number[] = [];
      let vivid = 0;
      for (const t of near) {
        const u = fit.du(t), v = fit.dv(t), length = Math.hypot(u, v);
        const along = (dx * u + dy * v) / distance;
        if (along < Math.max(0.025, 2 * fit.residual, 0.7 * length) || fx * u + fy * v < 0.6 * speed * length) continue;
        if (t.colour !== 1) vivid++;
        support.push(along);
      }
      // Warm highlights on a passing hand can match white on both frames.
      // They may support the fit but must never trigger a stroke alone.
      if (vivid < 3 || support.length < near.length * 0.25) continue;
      const strength = Math.min(distance / side, median(support) - fit.residual) * Math.min(1, support.length / 6);
      if (!best || strength > best.strength) best = { hand: hand.id, tip, x, y, dx, dy, strength };
    }
  }
  return best;
}

function sticker({ data, width, height }: Pixels, x: number, y: number) {
  if (x < 0 || x >= width || y < 0 || y >= height) return -1;
  const i = (y * width + x) * 4;
  const c = colour(data[i], data[i + 1], data[i + 2], true);
  return c === 3 && data[i + 2] > data[i] * 0.32 ? -1 : c;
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
  const maxPatchesPerAxis = 28;
  const count = Math.max(n * n * 4, maxPatchesPerAxis ** 2);
  const p = new Float32Array(count * 2),
    q = p.slice(),
    back = p.slice();
  const forward = new Uint8Array(count),
    reverse = forward.slice();
  function bidirectional(size: number, window: number) {
    jsfeat.optical_flow_lk.track(a, b, p, q, size, window, 12, forward);
    jsfeat.optical_flow_lk.track(b, a, q, back, size, window, 12, reverse);
  }
  function consistent(i: number) {
    const j = 2 * i;
    return forward[i] && reverse[i] && Math.hypot(p[j] - back[j], p[j + 1] - back[j + 1]) <= 1.5;
  }
  function patches(prev: Pixels, frame: Pixels, box: Box, side: number) {
    const step = Math.max(4, Math.ceil(Math.max(side / 16, Math.max(box.w, box.h) / maxPatchesPerAxis)));
    const colours: number[] = [];
    for (let y = Math.round(box.y + step / 2); y < box.y + box.h; y += step)
      for (let x = Math.round(box.x + step / 2); x < box.x + box.w; x += step) {
        const c = sticker(prev, x, y);
        if (c < 0) continue;
        p[2 * colours.length] = x;
        p[2 * colours.length + 1] = y;
        colours.push(c);
      }
    const tracks: Patch[] = [];
    if (colours.length < 11) return tracks;
    bidirectional(colours.length, Math.max(9, Math.min(17, Math.round(0.16 * side) | 1)));
    for (const [i, c] of colours.entries()) {
      const j = 2 * i;
      if (!consistent(i) || sticker(frame, Math.round(q[j]), Math.round(q[j + 1])) !== c) continue;
      const x = p[j], y = p[j + 1], u = (q[j] - x) / side, v = (q[j + 1] - y) / side;
      if (Math.hypot(u, v) < 0.5) tracks.push({ x: x / side, y: y / side, u, v, colour: c });
    }
    return tracks;
  }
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
    bidirectional(cells.length, window);
    const tracks: Track[] = [];
    for (const [i, cell] of cells.entries()) {
      const j = i * 2,
        x = p[j],
        y = p[j + 1];
      if (!consistent(i)) continue;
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
  return (frame: Pixels, sample: Observation, prev?: Pixels, before?: Observation): { flow?: Flow; stroke?: Stroke } | undefined => {
    if (Math.min(width, height) < 40) return;
    [a, b] = [b, a];
    jsfeat.imgproc.grayscale(frame.data, width, height, b.data[0]);
    b.build(b.data[0]);
    if (!before || sample.time <= before.time || sample.time - before.time > 0.09) return;
    if (before.closeSide) {
      if (!sample.closeSide || !prev || !before.box || sample.time - before.time > 0.05 ||
          !before.hands?.some(h => sample.hands?.some(other => other.id === h.id))) return;
      return { stroke: stickerStroke(before, sample, patches(prev, frame, before.box, before.closeSide)) };
    }
    if (!before.faces.length) return;
    const anchor = track(before.faces[0]);
    if (!anchor.length) return;
    return { flow: before.faces.length > 1 ? faceFlow(anchor, neighbours(before.faces), n) : layerFlow(anchor, n) };
  };
}
