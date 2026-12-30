import { prepareCube } from "../Wca/Summary/cube";
import { normalizeTurns } from "../Wca/Summary/specialPuzzles";
import { absoluteTurn } from "./actionCheck";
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
type Grip = { colours: number[]; turns: string[]; pose: Pose };
function rotationGroup() {
  const singles = ["x", "y", "z"]
    .flatMap((axis) => [axis, axis + "'", axis + "2"])
    .map((move) => ({ move, map: centresOf(move) }));
  const group: Grip[] = [];
  function add(colours: number[], turns: string[]) {
    if (group.some((g) => g.colours[U] === colours[U] && g.colours[F] === colours[F])) return;
    const pose = orientations(3).find((p) => colours[side(3, p, 0)] === F && colours[side(3, p, 1)] === U)!;
    group.push({ colours, turns, pose });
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

export type Hold = { first: number; last: number; grip: Grip; count: number; hands: number };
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

function stableRuns(readings: Reading[]) {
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
    if (run.count < 3 || run.last - run.first < 0.05 - 1e-6) continue;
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

export function gripChanges(holds: Hold[]) {
  const rotations: TimedMove[] = [];
  for (let i = 1; i < holds.length; i++) {
    const a = holds[i - 1],
      b = holds[i];
    const change = between(a.grip.colours, b.grip.colours);
    // Two different axes cannot be ordered from just the endpoints.
    if (b.first - a.last > changeGap || change?.turns.length !== 1) continue;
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

// Only re-express a verified outer-layer 3x3 sequence. The initial attitude
// is part of the model setup, NOT a turn that the player was seen making.
export function heldReplay(scramble: string, moves: TimedMove[], holds: Hold[], range: Range) {
  if (
    !moves.length ||
    !holds.length ||
    !holds.some((h) => h.hands >= 2) ||
    holds[0].first > moves[0].time + 0.12 ||
    holds[0].first < range.inspection ||
    holds.at(-1)!.last < moves.at(-1)!.time - changeGap ||
    moves.some((m) => !/^[RUFLDB]2?'?$/.test(m.move))
  )
    return;
  const rotations = gripChanges(holds);
  if (rotations.length !== holds.length - 1) return;
  const initial = normalizeTurns(scramble);
  const colours = centresOf(initial);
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
    const mapped = pose && absoluteTurn(3, move, pose);
    if (!mapped) return;
    result.push({ time, move: mapped.move });
  }
  result.push(...rotations.slice(i));
  const replay = prepareCube(3, [initial, setup, ...result.map((m) => m.move)].join(" "));
  if (!verifySolution(replay, result)) return;
  return { setup, moves: result, rotations };
}

export function reviewHolding(samples: Observation[], scramble: string, moves: TimedMove[], range: Range) {
  if (moves.length && samples.some((s) => s.hands?.length)) {
    const holds = verifiedHolds(samples, scramble, moves, range);
    const replay = heldReplay(scramble, moves, holds, range);
    if (replay) return { holds, replay, rotations: replay.rotations };
  }
  const holds = stableHolds(samples, range.inspection, range.end);
  return { holds, rotations: gripChanges(holds), replay: undefined };
}
export type Holding = ReturnType<typeof reviewHolding>;
