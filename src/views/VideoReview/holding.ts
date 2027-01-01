import { Quaternion } from "three/src/math/Quaternion.js";
import { prepareCube } from "../Wca/Summary/cube";
import { normalizeTurns } from "../Wca/Summary/specialPuzzles";
import { absoluteTurn } from "./actionCheck";
import { snapGrips, trackViews } from "./heldView";
import { rotationOf, type ViewKey } from "./inspectionView";
import { gripContact } from "./hands";
import { calibrate, facelets, orientations, usable, type Pose } from "./pose";
import { verifySolution, type Range, type TimedMove } from "./recognition";
import { sameGrid, type VideoAction } from "./videoActions";
import type { Face, Observation, Point } from "./vision";

// A pose maps the detector's grid to physical positions. A grip maps the
// physical positions to centre *colours*. These are independent frames.
const U = 1,
  F = 2;
const side = (n: number, pose: Pose, grid: number) => Math.floor(pose.grids[grid][0] / (n * n));
const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
const middle = (face: Face) => ({
  x: face.corners.reduce((v, p) => v + p.x, 0) / 4,
  y: face.corners.reduce((v, p) => v + p.y, 0) / 4,
});

// With an upright camera the U/F seam is approximately horizontal and the
// two grids straddle it vertically. Compare *all* pairs: the largest grid
// can be U, F or even the side. Never use the index of the first corner as up.
export function gridToHand(n: number, faces: Face[]) {
  if (!usable(n, faces) || faces.length < 2 || faces.some((f) => f.corners.length !== 4)) return;
  const centres = faces.map(middle);
  const seams: { top: number; front: number; score: number }[] = [];
  for (let i = 0; i < faces.length; i++) {
    const a = faces[i].corners;
    for (let j = i + 1; j < faces.length; j++) {
      const b = faces[j].corners;
      const dy = centres[j].y - centres[i].y,
        dx = centres[j].x - centres[i].x;
      if (Math.abs(dy) < Math.abs(dx) * 1.2) continue;
      for (let e = 0; e < 4; e++) {
        if (i === 0 && e !== faces[j].edge) continue;
        const p = a[e],
          q = a[(e + 1) % 4];
        const length = distance(p, q);
        if (!(length > 0 && Math.abs(q.y - p.y) < length * 0.58)) continue;
        if (!b.some((r, k) => distance(q, r) < 0.12 * length && distance(p, b[(k + 1) % 4]) < 0.12 * length)) continue;
        const height = (c: Point) => ((q.x - p.x) * (c.y - p.y) - (q.y - p.y) * (c.x - p.x)) / length;
        if (height(centres[i]) < length * 0.07 || height(centres[j]) > -length * 0.07) continue;
        const top = dy > 0 ? i : j,
          front = dy > 0 ? j : i;
        if (centres.some((c) => c.y < centres[top].y - length * 0.1)) continue;
        seams.push({ top, front, score: Math.abs(q.y - p.y) / length + Math.abs(dx / dy) * 0.4 });
      }
    }
  }
  seams.sort((a, b) => a.score - b.score);
  if (!seams.length || (seams[1] && seams[1].score - seams[0].score < 0.12)) return;
  const { top, front } = seams[0];
  const grid = (i: number) => (faces[i].edge ?? -1) + 1;
  return orientations(n).find((p) => side(n, p, grid(top)) === U && side(n, p, grid(front)) === F);
}

// Destination -> source face indices, in the same RUFLDB order and with
// exactly the same rotation convention as the renderer and reverse verifier.
function centresOf(algorithm: string) {
  const state = facelets(prepareCube(3, algorithm));
  return Array.from({ length: 6 }, (_, i) => state[9 * i + 4]);
}
type Grip = { colours: number[]; turns: string[]; pose: Pose; rotation: Quaternion; map: number[] };
function rotationGroup() {
  const singles = ["x", "y", "z"]
    .flatMap((axis) => [axis, axis + "'", axis + "2"])
    .map((move) => ({ move, map: centresOf(move) }));
  const group: Grip[] = [];
  function add(colours: number[], turns: string[]) {
    if (group.some((g) => g.colours[U] === colours[U] && g.colours[F] === colours[F])) return;
    const pose = orientations(3).find((p) => colours[side(3, p, 0)] === F && colours[side(3, p, 1)] === U)!;
    const cube = prepareCube(3, turns.join(" "));
    const byPosition = new Map(cube.states.at(-1)!.map((t, i) => [t.center.join(), i]));
    const map = cube.states[0].map((t) => byPosition.get(t.center.join())!);
    const rotation = new Quaternion();
    for (const turn of cube.turns) rotation.premultiply(rotationOf(turn));
    group.push({ colours, turns, pose, rotation, map });
  }
  add(centresOf(""), []);
  for (const g of group)
    for (const { move, map } of singles)
      add(
        map.map((i) => g.colours[i]),
        [...g.turns, move],
      );
  return group;
}
const group = rotationGroup();
function between(from: number[], to: number[]) {
  return group.find((g) => g.colours.every((i, k) => from[i] === to[k]));
}

export function readGrip(faces: Face[]) {
  const view = gridToHand(3, faces);
  if (!view) return;
  const reads = faces.filter((f) => f.quality >= 0.4 && f.cells[4] >= 0 && !f.occluded?.includes(4));
  if (reads.length < 2) return;
  return group.find((g) => reads.every((f) => g.colours[side(3, view, (f.edge ?? -1) + 1)] === f.cells[4]));
}

export type Hold = { first: number; last: number; grip: Grip; count: number; hands: number; visible?: number[] };
type Reading = { time: number; hand: number; grip?: Grip; single?: Grip[]; frontal?: number };
const changeGap = 0.45;

// Imported camera grids can be independent of the hand detector's box.
// A spectator's hand elsewhere in the frame does not support a grip.
function handAtGrid(faces: Face[], hands: Observation["hands"]) {
  if (!hands?.length || !faces[0]?.corners.length) return 0;
  const corners = faces.flatMap((face) => face.corners);
  const xs = corners.map((p) => p.x),
    ys = corners.map((p) => p.y);
  const x = Math.min(...xs),
    y = Math.min(...ys);
  const box = { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  return Number(hands.some((hand) => gripContact(hand, box)));
}

// A different reading must persist; an occlusion or a single erroneous
// centre must not invent x/y/z. Keep inspection frames, not just timed moves.
export function stableHolds(samples: Observation[], from: number, to: number) {
  return stableRuns(
    samples
      .filter((s) => s.time >= from && s.time <= to)
      .map((s) => ({ time: s.time, hand: handAtGrid(s.faces, s.hands), grip: readGrip(s.faces) })),
  );
}

function stableRuns(readings: Reading[], minDuration = 0.05) {
  const runs: Hold[] = [];
  for (const { time, grip, hand } of readings) {
    if (!grip) continue;
    const last = runs.at(-1);
    if (last && last.grip === grip && time - last.last <= 0.12) {
      last.last = time;
      last.count++;
      last.hands += hand;
    } else runs.push({ first: time, last: time, grip, count: 1, hands: hand });
  }
  const holds: Hold[] = [];
  for (const run of runs) {
    if (run.count < 3 || run.last - run.first < minDuration - 1e-6) continue;
    const prev = holds.at(-1);
    if (prev && prev.grip === run.grip && run.first - prev.last <= 2 * changeGap) {
      prev.last = run.last;
      prev.count += run.count;
      prev.hands += run.hands;
    } else holds.push(run);
  }
  return holds;
}

// A verified state can supply obscured centres, but only if every measured
// sticker agrees with exactly one pose. This path is deliberately separate
// from the scramble-independent action candidates.
export function verifiedHolds(samples: Observation[], scramble: string, moves: TimedMove[], range: Range) {
  const model = prepareCube(3, [normalizeTurns(scramble), ...moves.map((m) => m.move)].join(" "));
  const offset = model.turns.length - moves.length;
  let step = 0,
    state = facelets(model, offset);
  const colours = centresOf(normalizeTurns(scramble));
  const readings: Reading[] = [];
  for (const { time, faces, hands } of samples) {
    if (time < range.inspection || time > range.end) continue;
    while (moves[step] && moves[step].time < time) state = facelets(model, offset + ++step);
    const p = calibrate(3, state, faces);
    if (!p || faces[0].corners.length !== 4) continue;
    const hand = handAtGrid(faces, hands);
    const anchor = colours[side(3, p, 0)];
    const view = gridToHand(3, faces);
    if (view) {
      const grip = group.find(
        (g) => g.colours[side(3, view, 0)] === anchor && g.colours[side(3, view, 1)] === colours[side(3, p, 1)],
      );
      readings.push({ time, hand, grip });
      continue;
    }
    // A single grid cannot tell U from F. Its roll can still extend a
    // known hold, or locate an intermediate pose during a compound regrip.
    const corners = faces[0].corners;
    const edge = corners.findIndex((a, i) => {
      const b = corners[(i + 1) % 4];
      return b.x - a.x > 0.82 * distance(a, b);
    });
    if (edge < 0) continue;
    const above = colours[side(3, p, edge + 1)];
    const single = group.filter(
      (g) => (g.colours[F] === anchor && g.colours[U] === above) || (g.colours[U] === anchor && g.colours[5] === above),
    );
    const width = distance(corners[edge], corners[(edge + 1) % 4]);
    const height = distance(corners[edge], corners[(edge + 3) % 4]);
    const frontal = height > width * 0.85 && height < width * 1.2 ? anchor : undefined;
    readings.push({ time, hand, single, frontal });
  }
  const stable = stableRuns(readings);
  if (!stable.length) return [];
  let i = 0;
  for (const r of readings) {
    if (!r.single) continue;
    while (stable[i] && stable[i].last < r.time) i++;
    const a = stable[i - 1],
      b = stable[i];
    if (b && r.time >= b.first) continue;
    // A still face-on grid that rolls before pitching away disambiguates
    // the order of the two axes. Otherwise do not choose a shortest path.
    if (a && b && b.first - a.last < 0.8 && between(a.grip.colours, b.grip.colours)?.turns.length === 2) {
      const bridge = r.single.filter(
        (g) =>
          g.colours[F] === r.frontal &&
          between(a.grip.colours, g.colours)?.turns.length === 1 &&
          between(g.colours, b.grip.colours)?.turns.length === 1,
      );
      if (bridge.length === 1) r.grip = bridge[0];
    } else {
      if (a && r.single.includes(a.grip)) r.grip = a.grip;
      else if (b && r.single.includes(b.grip)) r.grip = b.grip;
    }
  }
  return stableRuns(readings);
}

export function gripChanges(holds: Hold[], keys: ViewKey[] = []) {
  const rotations: TimedMove[] = [];
  for (let i = 1; i < holds.length; i++) {
    const a = holds[i - 1],
      b = holds[i];
    const change = between(a.grip.colours, b.grip.colours);
    // Two different axes cannot be ordered from just the endpoints.
    if (change?.turns.length !== 1) continue;
    // A moving wrist may stay between two snap regions. Only bridge this
    // when the continuous track itself has no long break in observations.
    if (b.first - a.last > changeGap) {
      if (b.first - a.last > 2 * changeGap) continue;
      const times = [a.last, ...keys.filter((k) => a.last < k.time && k.time < b.first).map((k) => k.time), b.first];
      if (times.some((t, j) => j > 0 && t - times[j - 1] > changeGap)) continue;
    }
    rotations.push({ time: (a.last + b.first) / 2, move: change.turns[0] });
  }
  return rotations;
}

export function handTurns(n: number, candidates: string[], pose?: Pose) {
  if (!pose) return;
  const turns: string[] = [];
  for (const move of candidates) {
    const mapped = absoluteTurn(n, move, pose);
    if (!mapped) return;
    turns.push(mapped.move);
  }
  return turns;
}

export function actionTurns(n: number, action: VideoAction) {
  const basis = action.basis ?? action.before;
  if (!basis.faces[0] || !action.candidates.length) return;
  let view = gridToHand(n, basis.faces);
  if (!view) {
    // A clearer flank may supply a missing side, but never borrow the pose
    // across a change of anchor, corner order or conflicting neighbours.
    const nearby = [action.before, action.after].filter(
      (s) =>
        s !== basis && s.faces[0] && Math.abs(s.time - basis.time) < 0.09 && sameGrid(basis.faces[0], s.faces[0], 0.22),
    );
    for (const s of nearby) {
      const p = gridToHand(n, s.faces);
      if (view && p && view !== p) return;
      view ??= p;
    }
  }
  return handTurns(n, action.candidates, view);
}

// Never infer a regrip by solving: the fixed-frame solution has to exist
// first. Keep its complete path to check the change of basis at every step.
function verifiedPath(scramble: string, moves: TimedMove[]) {
  if (!moves.length || moves.some((m) => !/^(?:[RUFLDB]|2[RUF])2?'?$/.test(m.move))) return;
  const initial = normalizeTurns(scramble);
  const model = prepareCube(3, [initial, ...moves.map((m) => m.move)].join(" "));
  if (!verifySolution(model, moves)) return;
  const offset = model.turns.length - moves.length;
  const states = Array.from({ length: moves.length + 1 }, (_, i) => facelets(model, offset + i));
  return { initial, states, colours: centresOf(initial) };
}
type Path = NonNullable<ReturnType<typeof verifiedPath>>;

// The initial attitude belongs in setup, NOT in the timed move list. An
// inner slice changes visible centres, but never rotates our coordinate axes.
function remap(path: Path, moves: TimedMove[], holds: Hold[], rotations: TimedMove[]) {
  if (!holds.length || rotations.length !== holds.length - 1) return;
  const { initial, states, colours } = path;
  const views = holds.map((h) => between(colours, h.grip.colours));
  const setup = views[0]?.turns.join(" ");
  if (setup == null || [initial, setup].join(" ").trim().split(/\s+/).length + moves.length + rotations.length > 1500)
    return;
  const result: TimedMove[] = [];
  let i = 0;
  for (const { time, move } of moves) {
    while (i < rotations.length && rotations[i].time < time) result.push(rotations[i++]);
    if (rotations[i]?.time === time) return;
    const pose = views[i]?.pose;
    const mapped = pose && absoluteTurn(3, move.replace(/2'$/, "2"), pose);
    if (!mapped) return;
    result.push({ time, move: mapped.move });
  }
  result.push(...rotations.slice(i));
  const replay = prepareCube(3, [initial, setup, ...result.map((m) => m.move)].join(" "));
  const offset = replay.turns.length - result.length;
  let step = 0,
    grip = 0;
  for (let j = 0; j <= result.length; j++) {
    if (j && replay.turns[offset + j - 1].width === replay.size) grip++;
    else if (j) step++;
    const state = facelets(replay, offset + j);
    if (!views[grip]?.map.every((src, dest) => states[step][src] === state[dest])) return;
  }
  if (!verifySolution(replay, result)) return;
  return { setup, moves: result, rotations };
}

function strictReplay(path: Path, moves: TimedMove[], holds: Hold[], range: Range) {
  if (
    !holds.some((h) => h.hands >= 2) ||
    holds[0].first > moves[0].time + 0.12 ||
    holds[0].first < range.inspection ||
    holds.at(-1)!.last < moves.at(-1)!.time - changeGap
  )
    return;
  return remap(path, moves, holds, gripChanges(holds));
}

export function heldReplay(scramble: string, moves: TimedMove[], holds: Hold[], range: Range) {
  const path = verifiedPath(scramble, moves);
  return path && strictReplay(path, moves, holds, range);
}

function trackedHolds(samples: Observation[], keys: ViewKey[], path: Path, moves: TimedMove[], range: Range) {
  const from = range.execution ?? range.start,
    to = moves.at(-1)!.time;
  const snapped = snapGrips(
    keys,
    group.map((g) => g.rotation),
    from,
    to,
  );
  const frames = new Map(samples.map((s) => [s.time, s]));
  const grips = group.map(({ colours }) =>
    group.find((g) => g.colours.every((c, k) => path.colours[colours[k]] === c)),
  );
  const readings: Reading[] = [];
  for (const { time, index } of snapped) {
    if (time < from - 1.2 || time > to + 0.12) continue;
    const s = frames.get(time)!;
    const hand = handAtGrid(s.faces, s.hands) || handAtGrid(s.projection?.faces ?? [], s.hands);
    readings.push({ time, grip: grips[index], hand });
  }
  // Inspection is rendered from the continuous trajectory. Only the grip
  // at pickup and changes during execution belong in the solve notation.
  const holds: Hold[] = [];
  for (const h of stableRuns(readings, 0.09)) {
    if (h.last < from - 0.15 || h.first > to) continue;
    // A brief tilt over a snap boundary and back is still visible in Q(t).
    // Don't report two cancelling regrips unless a layer used that basis.
    const prior = holds.at(-2);
    if (
      prior?.grip === h.grip &&
      h.first - prior.last <= changeGap &&
      !moves.some((m) => m.time > prior.last && m.time < h.first)
    ) {
      holds.pop();
      prior.last = h.last;
      prior.count += h.count;
      prior.hands += h.hands;
    } else holds.push(h);
  }
  if (!holds.some((h) => h.hands >= 2) || holds[0].first > moves[0].time + 0.7 || holds.at(-1)!.last < to - changeGap)
    return;
  const rotations = gripChanges(holds, keys);
  if (rotations.length !== holds.length - 1) return;
  // With frame-quantised timestamps a midpoint can land exactly on a
  // layer's completion. Keep it inside the two observed endpoints.
  for (const [i, r] of rotations.entries()) {
    if (moves.some((m) => Math.abs(m.time - r.time) < 1e-6)) r.time = (r.time + holds[i + 1].first) / 2;
  }
  const replay = remap(path, moves, holds, rotations);
  if (replay) return { holds, rotations, replay };
}

export type Holding = {
  holds: Hold[];
  rotations: TimedMove[];
  replay?: ReturnType<typeof heldReplay>;
  keys?: ViewKey[];
};

export function reviewHolding(samples: Observation[], scramble: string, moves: TimedMove[], range: Range): Holding {
  const path = verifiedPath(scramble, moves);
  const keys = path && trackViews(samples, path.states, moves, range);
  if (path && samples.some((s) => s.hands?.length)) {
    const tracked =
      keys?.length && samples.some((s) => s.projection || s.hypotheses?.length)
        ? trackedHolds(samples, keys, path, moves, range)
        : undefined;
    const holds = tracked?.holds ?? verifiedHolds(samples, scramble, moves, range);
    const replay = tracked?.replay ?? strictReplay(path, moves, holds, range);
    if (replay) {
      for (const h of holds) {
        const step = moves.filter((m) => m.time <= h.first).length;
        const view = between(path.colours, h.grip.colours)!;
        h.visible = view.colours.map((i) => path.states[step][9 * i + 4]);
      }
      return { holds, replay, rotations: replay.rotations, keys };
    }
  }
  // A missing or ambiguous change of grip must not erase reliable poses.
  const holds = stableHolds(samples, range.inspection, range.end);
  return { holds, rotations: gripChanges(holds), keys };
}
