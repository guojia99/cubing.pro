import type { Projection } from "./cubeProjection";
import { fingertips, gripContact, type Hand } from "./hands";
import { physicalGrid } from "./pieceConstraints";
import { orientations, validGrids, type Pose } from "./pose";
import type { TimedMove } from "./recognition";
import type { Box, Face, Observation } from "./vision";

export type Read = {
  poses: number[][];
  // The index of the top-left site identifies a pose even if that site
  // is hidden and the visible subset changes between frames.
  origins?: number[];
  colours: number[];
  weight: number;
  sides: number;
  values: number[];
  projected: boolean;
};
export type Frame = {
  time: number;
  index: number;
  pulse: number;
  rigid?: Read;
  local?: Read;
  line?: { face: Face; read: Read };
  band?: Read;
  reads: Read[];
};
type Stamp = Pick<Frame, "time" | "index">;
// A window is in source frames, not in successful detections or resampled
// times. At 60 Hz this is half a second and at 30 Hz one second.
export const withinWindow = (a: Stamp, b: Stamp) => b.index - a.index <= 30 && b.time - a.time <= 1 + 1e-6;

export type Path = { state: number[]; score: number; moves: TimedMove[]; tied: boolean };
export const identity = Array.from({ length: 54 }, (_, i) => i);

// A centre under a finger is unknown, not a free choice of 24 orientations.
// Borrow only the *orientation constraint*, never sticker labels, and only
// across a short, continuous camera track. A regrip invalidates the hint.
function nearby(samples: Observation[], at: number, p: Projection, initial: number[]) {
  const [x, y, size, yaw, tilt, roll] = p.camera;
  for (let d = 1; d <= 3; d++) for (const j of [at - d, at + d]) {
    const s = samples[j];
    if (!s || Math.abs(s.time - samples[at].time) > 0.105) continue;
    for (const q of [s.projection, ...(s.hypotheses ?? [])]) {
      if (!q || q.score < 5 || !validGrids(3, q.faces)) continue;
      const [a, b, scale, u, v, w] = q.camera;
      if (Math.hypot(a-x, b-y) > 1.6*size || Math.abs(scale-size) > size*0.18 ||
          Math.hypot(u-yaw, v-tilt, w-roll) > 0.32) continue;
      const centres = q.faces.filter((f) => f.cells[4] >= 0 && !f.occluded?.includes(4));
      if (!centres.length) continue;
      const hints = orientations(3).filter(({ grids }) =>
        centres.every((f) => initial[grids[(f.edge ?? -1) + 1][4]] === f.cells[4]));
      if (hints.length) return hints;
    }
  }
}

export function read(faces: Face[], initial: number[], weight: number, projected: boolean, hint?: () => Pose[] | undefined): Read | undefined {
  if (!validGrids(3, faces)) return;
  const colours: number[] = [], cells: [number, number][] = [], centres: [number, number][] = [];
  for (const f of faces) {
    if (projected && (f.gridQuality ?? 1) < 0.16 && !f.sites) continue;
    const grid = (f.edge ?? -1) + 1;
    for (const [i, c] of f.cells.entries()) {
      if (c < 0 || f.occluded?.includes(i)) continue;
      if (i === 4) centres.push([grid, c]);
      else {
        colours.push(c);
        cells.push([grid, i]);
      }
    }
  }
  if (colours.length < 3) return;
  const allowed = centres.length ? orientations(3) : hint?.();
  if (!allowed) return;
  const views = allowed.filter(({ grids }) => centres.every(([grid, c]) => initial[grids[grid][4]] === c));
  const poses = views.map(({ grids }) => cells.map(([grid, i]) => grids[grid][i]));
  const origins = projected ? undefined : views.map(({ grids }) => grids[0][0]);
  if (!poses.length) return;
  if (!centres.length) weight *= 0.45;
  if (colours.length < 6) weight *= 0.6;
  const values = Array.from({ length: colours.length + 1 }, (_, wrong) =>
    Math.max(0, (colours.length * 0.55 - wrong) * weight));
  return { poses, origins, colours, weight, sides: centres.length, values, projected };
}

function nearBox(hand: Hand, tip: number, box: Box) {
  const { x, y } = hand.points[tip];
  return Math.hypot(Math.max(box.x - x, x - box.x - box.w, 0), Math.max(box.y - y, y - box.y - box.h, 0)) <= 0.22 * hand.span;
}

// The silhouette can disappear while the fingers remain visible. Only time
// motion of fingers near the puzzle at BOTH boundaries of an uninterrupted
// track. Do not interpolate a box or create any new colour measurements.
function heldTips(samples: Observation[], at: number, id: number) {
  function boundary(direction: number) {
    for (let index = at + direction; index >= 0 && index < samples.length && Math.abs(index - at) <= 30; index += direction) {
      const { time, box, hands } = samples[index];
      if (Math.abs(time - samples[index - direction].time) > 0.09) return;
      const hand = hands?.find((h) => h.id === id);
      if (!hand) return;
      if (box) return gripContact(hand, box) ? { index, time, hand, box } : undefined;
    }
  }
  const left = boundary(-1), right = left && boundary(1);
  if (!left || !right || !withinWindow(left, right)) return [];
  return fingertips.filter((tip) => nearBox(left.hand, tip, left.box) && nearBox(right.hand, tip, right.box));
}

// Pulse belongs to the destination PTS. Remove the common palm translation.
// Fingers, contact tracks and optical flow time a transition; none is a
// licence to infer a specific turn from the hand alone.
function motion(samples: Observation[], index: number) {
  const a = samples[index - 1], b = samples[index];
  if (!a || b.time <= a.time || b.time - a.time > 0.09) return 0;
  const { box, flow, stroke } = a;
  let speed = 0;
  for (const hand of a.hands ?? []) {
    if (box && !gripContact(hand, box)) continue;
    const next = b.hands?.find((h) => h.id === hand.id);
    if (!next) continue;
    const c = hand.points[9], d = next.points[9];
    for (const tip of box ? fingertips : heldTips(samples, index - 1, hand.id)) {
      if (box && !nearBox(hand, tip, box)) continue;
      const p = hand.points[tip], q = next.points[tip];
      speed = Math.max(speed, Math.hypot(q.x-d.x-p.x+c.x, q.y-d.y-p.y+c.y) / hand.span);
    }
  }
  const moving = flow && flow.support >= 3 && flow.residual < flow.strength * 0.75 ? flow.strength : 0;
  const contact = a.contacts?.some((p) => p.hand != null && Math.hypot(p.dx, p.dy) >= 1);
  return Math.min(1, Math.max(0, speed - 0.025) * 5 + Math.min(0.55, moving * 6) +
    Math.min(0.65, (stroke?.strength ?? 0) * 6) + (contact ? 0.25 : 0));
}

export function evidence(samples: Observation[], index: number, initial: number[]): Frame {
  const s = samples[index], p = s.projection, main = s.faces[0];
  const reads: Read[] = [];
  let line: Frame["line"];
  // Keep the raw rigid and line fits for proposing trajectories only.
  // A colour on a contradictory piece cannot vote in the final score,
  // establish an anchor, or confirm a move in either direction.
  function measure(faces: Face[], weight: number, q?: Projection) {
    if (!validGrids(3, faces)) return;
    const raw = read(faces, initial, weight, !!q);
    const legal = physicalGrid(faces);
    const checked = legal === faces && raw ? raw : read(legal, initial, weight, !!q,
      q ? () => nearby(samples, index, q, initial) : undefined);
    if (checked) reads.push(checked);
    if (checked && !q) line = { face: legal[0], read: checked };
    return raw;
  }
  const rigid = p && p.score >= 4.1 ? measure(p.faces, Math.min(1, Math.max(0.13, (p.score - 4.2) / 3.8)), p) : undefined;
  const local = !(s.closeSide && p) && !s.lifted && main?.gridQuality && main.quality >= 0.55 ? measure(s.faces, 0.8 * main.quality) : undefined;
  for (const q of s.hypotheses ?? []) measure(q.faces, Math.min(1, Math.max(0.12, (q.score - 2) / 5.4)), q);
  return { time: s.time, index, pulse: motion(samples, index), rigid, local, line, reads };
}

function samePatch(a: Face, b: Face) {
  if (a.corners.length !== 4 || b.corners.length !== 4 || a.cells[4] < 0 ||
      a.cells[4] !== b.cells[4] || a.occluded?.includes(4) || b.occluded?.includes(4)) return false;
  let overlap = 0;
  for (const [i, c] of a.cells.entries()) {
    if (c < 0 || b.cells[i] < 0 || a.occluded?.includes(i) || b.occluded?.includes(i)) continue;
    if (c !== b.cells[i]) return false;
    overlap++;
  }
  if (overlap < 6) return false;
  const edge = ([p, q, r, s]: Face["corners"]) => ({
    x: (p.x + q.x + r.x + s.x) / 4, y: (p.y + q.y + r.y + s.y) / 4,
    dx: q.x - p.x, dy: q.y - p.y, length: Math.hypot(q.x - p.x, q.y - p.y),
  });
  const u = edge(a.corners), v = edge(b.corners);
  return Math.hypot(u.x - v.x, u.y - v.y) < 0.5 * Math.min(u.length, v.length) &&
    u.dx * v.dx + u.dy * v.dy > Math.cos(35 * Math.PI / 180) * u.length * v.length;
}

// A distinctive, continuously visible pattern cannot instantaneously jump
// by a quarter turn in the image. Constrain only that detector's pose, not
// the 3-D hypotheses. Stop on the first changed patch or broken track.
export function followPatch(state: number[], previous: Frame, interval: Frame[]) {
  const read = previous.line?.read;
  if (!read?.origins || read.weight < 0.6 || read.colours.length < 6) return interval;
  const matches = read.origins.filter((_, i) => read.poses[i].every((k, j) => state[k] === read.colours[j]));
  if (matches.length !== 1) return interval;
  const tracked = interval.slice();
  for (const [i, f] of interval.entries()) {
    const line = f.line, pose = line?.read.origins?.indexOf(matches[0]) ?? -1;
    if (!line || pose < 0 || line.read.weight < 0.6 || f.index !== previous.index + 1 ||
        f.time - previous.time > 0.06 || !samePatch(previous.line!.face, line.face)) break;
    const fixed = { ...line.read, poses: [line.read.poses[pose]] };
    tracked[i] = { ...f, reads: f.reads.map((r) => r === line.read ? fixed : r) };
    previous = f;
  }
  return tracked;
}

export function errors(state: number[], map: number[], { poses, colours }: Read) {
  let best = colours.length;
  for (const positions of poses) {
    let wrong = 0;
    for (let i = 0; i < colours.length; i++)
      if (state[map[positions[i]]] !== colours[i] && ++wrong >= best) break;
    if (wrong < best) best = wrong;
  }
  return best;
}

// Only the best projection can contribute at a PTS, no matter how many
// grid/colour variants are tested. Discount corroboration from the separate
// line detector, which observes the same pixels through another geometry.
export function fit(state: number[], map: number[], frame: Frame) {
  let projected = 0, local = 0;
  for (const r of frame.reads) {
    if (r.projected) {
      if (r.values[0] > projected) projected = Math.max(projected, r.values[errors(state, map, r)]);
    } else local = r.values[errors(state, map, r)];
  }
  // A repeated non-uniform strip is strong negative evidence against a
  // misplaced, uniformly coloured grid. Never count it as an extra grid.
  const conflict = frame.band ? Math.min(3, errors(state, map, frame.band)) : 0;
  return Math.max(projected, local) + 0.55 * Math.min(projected, local) - 1.25 * conflict;
}
