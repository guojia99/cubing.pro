import { prepareCube, type Cube } from "../Wca/Summary/cube";
import { orientations, usable, validGrids, type Pose } from "./pose";
import { fingerStrokes, strokeDirection, type Contact } from "./motion";
import type { Observation, Face } from "./vision";

export type Turn = { move: string; turn: Cube["turns"][number]; map: number[] };
// Include the slice index: 2R and 2F are distinct, and neither is R.
export const layerOf = (move: string) => move.replace(/[2']$/, "");

// Pre-compute exact sticker permutations for legal turns via the same engine
// used for rendering. No inverse-scramble animation stands in for the solve.
const turnTables = new Map<number, Turn[]>();
export function turnTable(n: number, cameraRelative = false) {
  // In a fixed camera view the opposite half is a distinct observed layer.
  const key = cameraRelative ? -n : n;
  const cached = turnTables.get(key);
  if (cached) return cached;
  const table: Turn[] = [];
  function add(token: string) {
    for (const suffix of ["", "'", "2"]) {
      const move = token + suffix;
      const {
        states,
        turns: [turn],
      } = prepareCube(n, move);
      const byPosition = new Map(states[1].map((t, i) => [t.center.join(), i]));
      table.push({ move, turn, map: states[0].map((t) => byPosition.get(t.center.join())!) });
    }
  }
  for (let w = 1; w <= Math.floor(n / 2); w++)
    for (const side of "RUFLDB") {
      // Opposite half-cube turns differ only by an unobservable regrip.
      if (!cameraRelative && w * 2 === n && "LDB".includes(side)) continue;
      add((w > 2 ? w : "") + side + (w > 1 ? "w" : ""));
    }
  // Number each internal interval once, counting from R, U or F. For
  // example, 2L' and 4R describe the very same slice on a 5×5.
  if (n >= 4 || (cameraRelative && n === 3))
    for (const side of "RUF")
      for (let first = 2; first < n; first++)
        for (let last = first; last < n; last++) add(first === last ? `${first}${side}` : `${first}-${last}${side}w`);
  turnTables.set(key, table);
  return table;
}

// Inner slices counted from a negative axis reverse the slice index too.
export function absoluteTurn(n: number, move: string, pose: Pose) {
  const table = turnTable(n, true);
  const local = table.find((t) => t.move === move)?.turn;
  if (!local) return;
  const direction = [pose.right, pose.down, pose.normal][local.axis];
  const axis = direction.findIndex((x) => x !== 0);
  const sign = direction[axis] * (local.axis === 1 ? -1 : 1);
  const flip = local.skip && sign < 0;
  const side = flip ? 1 : local.side * sign;
  const width = flip ? n - local.skip! : local.width;
  const skip = flip ? n - local.width : local.skip;
  const quarter = local.quarter * sign;
  return table.find(
    ({ turn: t }) =>
      t.axis === axis &&
      t.side === side &&
      t.width === width &&
      t.skip === skip &&
      (t.quarter === quarter || (Math.abs(t.quarter) === 2 && Math.abs(quarter) === 2)),
  );
}

export function frontView(n: number) {
  return orientations(n).find((p) => p.normal[2] === 1 && p.down[1] === -1)!;
}

function measured(faces: Face[], pose: Pose) {
  const readings = new Map<number, number>();
  for (const face of faces) {
    const indices = pose.grids[(face.edge ?? -1) + 1];
    for (const [k, c] of face.cells.entries()) if (c >= 0 && !face.occluded?.includes(k)) readings.set(indices[k], c);
  }
  return readings;
}

export function sameGrid(a: Face, b: Face, fraction = 0.38) {
  if (!a.corners.length && !b.corners.length) return true;
  if (a.corners.length !== 4 || b.corners.length !== 4) return false;
  const [o, r] = a.corners,
    tolerance = Math.hypot(o.x - r.x, o.y - r.y) * fraction;
  return a.corners.every((p, i) => Math.hypot(p.x - b.corners[i].x, p.y - b.corners[i].y) < tolerance);
}

// Read only what was really visible at the two ends. A destination must
// have a measured source to count, including when a finger changes cells.
function permutations(n: number, a: Observation, b: Observation, partial: boolean) {
  const view = frontView(n),
    before = measured(a.faces, view),
    after = measured(b.faces, view);
  const changed: number[] = [];
  let overlap = 0;
  for (const [i, c] of after) {
    if (!before.has(i)) continue;
    overlap++;
    if (before.get(i) !== c) changed.push(i);
  }
  const minimum = partial ? Math.max(3, Math.ceil(n * n * 0.35)) : Math.max(5, n * n * 0.65);
  const required = partial && n === 2 ? 1 : 2;
  if (changed.length < required || overlap < minimum) return [];
  const options: { turn: Turn; explained: number; fixed: number; shared: number }[] = [];
  move: for (const turn of turnTable(n, true)) {
    const { map } = turn;
    if (changed.some((i) => map[i] === i)) continue;
    let explained = 0,
      shared = 0,
      fixed = 0;
    for (const [i, c] of after) {
      const old = before.get(map[i]);
      if (old == null) continue;
      if (old !== c) continue move;
      shared++;
      if (map[i] === i) fixed++;
      else if (before.has(i) && before.get(i) !== c) explained++;
    }
    if (explained < required || shared < overlap * 0.7) continue;
    if (partial && (fixed < 2 || shared < minimum)) continue;
    options.push({ turn, explained, fixed, shared });
  }
  if (!options.length || rigidMatch(n, before, b, overlap * 0.7)) return [];
  return options;
}

function rigidMatch(n: number, before: Map<number, number>, b: Observation, minimum: number) {
  // A turning face in isolation could be the whole puzzle rolling. Test
  // all rigid poses, not just the orientation used for the last step.
  pose: for (const p of orientations(n)) {
    let shared = 0;
    for (const [i, c] of measured(b.faces, p)) {
      if (!before.has(i)) continue;
      if (before.get(i) !== c) continue pose;
      shared++;
    }
    if (shared >= minimum) return true;
  }
  return false;
}

export function transitions(n: number, a: Observation, b: Observation) {
  if (!usable(n, a.faces) || !usable(n, b.faces) || !sameGrid(a.faces[0], b.faces[0])) return [];
  return permutations(n, a, b, false).map(({ turn }) => turn.move);
}

export type CrossCheck = {
  before: Observation;
  after: Observation;
  move: string;
  hand: number;
  tip: number;
  frames: number;
  occluded: number;
  // A small displacement is not evidence of a completed turn.
  inFlight?: true;
  // Motion-only corroboration is never a state transition.
  stickers?: { explained: number; fixed: number; shared: number };
};

const cubes = new Map<number, Cube>();
function direction(n: number, sample: Observation, contacts: Contact[], turn: Turn) {
  const cube = cubes.get(n) ?? prepareCube(n, "");
  cubes.set(n, cube);
  const yes = contacts.filter((contact) => {
    if (contact.hand == null || contact.tip == null) return false;
    return strokeDirection({ ...sample, contacts: [contact] }, frontView(n), cube, turn.turn) === 1;
  });
  if (!yes.length || strokeDirection({ ...sample, contacts }, frontView(n), cube, turn.turn) !== 1) return;
  return { hand: yes[0].hand!, tip: yes[0].tip! };
}

function stable(n: number, a: Observation, b: Observation) {
  if (!validGrids(n, b.faces) || b.faces[0].corners.length !== 4) return false;
  for (const f of b.faces) {
    const prev = a.faces.find((g) => g.edge === f.edge);
    if (prev && !sameGrid(prev, f, Math.min(0.22, 0.95 / n))) return false;
  }
  return true;
}

// A short LK displacement can start well before new stickers arrive. Test
// the tracked primary face alone: a projecting side can change shape under
// a finger. It may veto a match, but cannot supply the required support.
function movingStrip(n: number, a: Observation, b: Observation, turn: Turn) {
  const flow = a.flow;
  if (!flow || b.time - a.time > 0.042 || flow.residual > flow.strength / 2) return false;
  const displacement = flow.strength / Math.min(1, flow.support / 5) + flow.residual;
  if (displacement * n >= 0.5) return false;
  const view = frontView(n), before = measured(a.faces, view), after = measured(b.faces, view);
  let fixed = 0, moving = 0;
  for (const pos of view.grids[0]) {
    if (!before.has(pos) || !after.has(pos)) continue;
    if (before.get(pos) !== after.get(pos)) return false;
    if (turn.map[pos] === pos) fixed++;
    else moving++;
  }
  if (fixed < 2 || moving < 2) return false;
  for (const f of b.faces.slice(1)) {
    const previous = a.faces.find((g) => g.edge === f.edge);
    if (!previous || !sameGrid(previous, f, Math.min(0.22, 0.95 / n))) continue;
    for (const pos of view.grids[f.edge! + 1]) {
      if (before.has(pos) && after.has(pos) && before.get(pos) !== after.get(pos)) return false;
    }
  }
  return true;
}

// Short forward search from A for a visible endpoint C. B may have no
// readable grid at all, but not a cut, a hand-ID break or another state.
// The gesture votes on a layer already located from the video, never from
// the scramble, a preferred winding or the desired final state.
export function corroborateTurn(n: number, samples: Observation[], left: number, right: number): CrossCheck | undefined {
  const a = samples[left], b = samples[right];
  if (!Number.isInteger(n) || n < 2 || n > 7 || !a || !b || right <= left || b.time - a.time > 0.16) return;
  if (!validGrids(n, a.faces) || !validGrids(n, b.faces) || a.faces[0].corners.length !== 4) return;
  if (!sameGrid(a.faces[0], b.faces[0], Math.min(0.22, 0.95 / n))) return;
  const pair = right === left + 1, aligned = stable(n, a, b);
  if (!aligned && !pair) return;
  if (a.faces[0].quality < 0.35 || b.faces[0].quality < 0.35) return;
  let occluded = 0, flow: string | undefined;
  for (let i = left; i <= right; i++) {
    const s = samples[i];
    occluded = Math.max(occluded, s.faces.reduce((count, f) => count + (f.occluded?.length ?? 0), 0));
    if (i === right) break;
    const next = samples[i + 1];
    if (next.time <= s.time || next.time - s.time > 0.075) return;
    if (s !== a && s.faces.length && !stable(n, a, s)) return;
    if (s.contactTime === next.time && s.flow && s.flow.strength >= 0.025 && s.flow.support >= 3) {
      if (flow && flow !== s.flow.move) return;
      flow = s.flow.move;
    }
  }
  const contacts = pair
    ? (a.contactTime === b.time ? a.contacts : undefined)?.filter((c) =>
        c.hand != null && c.tip != null && a.hands?.some((h) => h.id === c.hand) && b.hands?.some((h) => h.id === c.hand))
    : fingerStrokes(a, samples[(left + right) >> 1], b, n).filter((c) => {
        for (let k = left + 1; k < right; k++) if (!samples[k].hands?.some((h) => h.id === c.hand)) return false;
        return true;
      });
  if (!contacts?.length) return;
  const common = { before: a, after: b, frames: right - left + 1, occluded };
  const options = aligned ? permutations(n, a, b, true) : [];
  if (options.length) {
    // Do not promote one of several legal layers, even if one finger fits.
    if (options.length !== 1) return;
    const { turn, ...stickers } = options[0];
    if (flow && flow !== turn.move) return;
    const finger = direction(n, a, contacts, turn);
    if (!finger) return;
    const view = frontView(n), before = measured(a.faces, view), after = measured(b.faces, view);
    for (let i = left + 1; i < right; i++) {
      if (!usable(n, samples[i].faces)) continue;
      for (const [pos, colour] of measured(samples[i].faces, view)) {
        if (before.has(pos) && after.has(pos) && before.get(pos) !== colour && after.get(pos) !== colour) return;
      }
    }
    return { ...common, ...finger, move: turn.move, stickers };
  }
  // Sparse views often show the moving strip but not its source around
  // the corner. Optical flow is computed only on unmasked stickers, after
  // subtracting the other layers' motion. Keep this as a candidate only.
  if (!flow || !occluded) return;
  const turn = turnTable(n, true).find((t) => t.move === flow);
  if (!turn) return;
  const finger = direction(n, a, contacts, turn);
  if (!finger) return;
  const view = frontView(n), before = measured(a.faces, view), after = measured(b.faces, view);
  let moving = 0, fixed = 0, changed = 0, overlap = 0;
  for (const [pos, colour] of after) {
    if (!before.has(pos)) continue;
    overlap++;
    if (before.get(pos) !== colour) changed++;
  }
  if (changed && rigidMatch(n, before, b, Math.max(3, overlap * 0.7))) return;
  if (pair && movingStrip(n, a, b, turn)) return { ...common, ...finger, move: flow, inFlight: true };
  if (!aligned || !changed) return;
  for (const [pos, colour] of after) {
    const source = before.get(turn.map[pos]);
    if (source != null && source !== colour) return;
  }
  for (const [pos, colour] of before) {
    if (turn.map[pos] !== pos) moving++;
    else if (after.has(pos)) {
      if (after.get(pos) !== colour) return;
      fixed++;
    }
  }
  if (moving < 2 || fixed < 2) return;
  return { ...common, ...finger, move: flow };
}

export function corroborateTurns(n: number, samples: Observation[]) {
  const results: CrossCheck[] = [];
  if (!Number.isInteger(n) || n < 2 || n > 7) return results;
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i];
    if (!a.faces.length || (!a.hands?.length && !a.contacts?.length)) continue;
    let best: CrossCheck | undefined;
    for (let j = i + 1; samples[j] && samples[j].time - a.time <= 0.16; j++) {
      if (j > i + 1 && !a.hands?.length) break;
      const match = corroborateTurn(n, samples, i, j);
      if (!match) continue;
      if (!best || match.stickers) best = match;
      if (match.stickers) break;
    }
    if (best) results.push(best);
  }
  // The same stroke can be measured from multiple nearby starting frames.
  // Prefer colour evidence, then more explained changes, then a tighter span.
  const kept: CrossCheck[] = [];
  const score = (m: CrossCheck) => (m.stickers?.explained ?? 0) - (m.after.time - m.before.time);
  for (const m of results.sort((a, b) => score(b) - score(a))) {
    if (kept.some((k) => {
      if (k.before.time < m.after.time && m.before.time < k.after.time) return true;
      return (m.inFlight || k.inFlight) && k.hand === m.hand && k.tip === m.tip && k.move === m.move &&
        Math.max(k.before.time, m.before.time) - Math.min(k.after.time, m.after.time) < 0.042;
    })) continue;
    kept.push(m);
  }
  return kept.sort((a, b) => a.before.time - b.before.time);
}
