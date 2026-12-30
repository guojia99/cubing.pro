import { prepareCube, type Cube } from "../Wca/Summary/cube";
import { normalizeTurns } from "../Wca/Summary/specialPuzzles";
import { calibrate, facelets, orientations } from "./pose";
import { fingerStrokes, strokeDirection } from "./motion";
import { turnTable, verifySolution, type Failure, type Range, type Recognition } from "./recognition";
import { cameraQuality, type CameraFrame } from "./cameraEvidence";
import { alignmentWindows } from "./alignment";

type Turn = ReturnType<typeof turnTable>[number];
type Transition = { turns: Turn[]; map: number[] };
type Read = { colors: number[]; poses: number[][]; frame: CameraFrame };
type Window = { first: number; last: number; reads: Read[] };
type Step = { time: number; move: string; inferred: boolean; gesture: number };
export type CameraResult = Recognition & {
  quality: ReturnType<typeof cameraQuality>;
  anchor?: { frames: number; bestTime: number };
  windows: number;
  steps: Step[];
};

// Repeated exact, unambiguous measurements are required even for a single
// manually supplied scramble. Do not pick a scramble by trying to solve it.
export function cameraAnchor(frames: CameraFrame[], scramble: string, start: number) {
  let state: number[];
  try {
    if (!scramble.trim()) return;
    state = facelets(prepareCube(3, normalizeTurns(scramble)));
  } catch {
    return;
  }
  let first: number | undefined,
    matches = 0,
    bestTime = start,
    most = 0;
  for (const frame of frames) {
    if (frame.time < start) continue;
    if (frame.time > start + 0.4) break;
    if (!frame.clear || frame.aligned < 0.65 || !calibrate(3, state, frame.faces)) continue;
    first ??= frame.time;
    const count = frame.faces.reduce((n, f) => n + f.cells.filter((c) => c >= 0).length, 0);
    if (count > most) {
      bestTime = frame.time;
      most = count;
    }
    if (++matches >= 3 && frame.time - first >= 0.03) return { frames: matches, bestTime };
  }
}

// Keep only measured stickers. Regripping changes the pose, never the state.
// The six fixed centres restrict the set of possible camera orientations.
function reading(frame: CameraFrame, initial: number[]): Read {
  const colors: number[] = [],
    cells: { grid: number; cell: number }[] = [];
  for (const face of frame.faces)
    for (const [cell, color] of face.cells.entries()) {
      if (color < 0) continue;
      colors.push(color);
      cells.push({ grid: (face.edge ?? -1) + 1, cell });
    }
  const maps = orientations(3).map((p) => cells.map(({ grid, cell }) => p.grids[grid][cell]));
  const errors = maps.map((map) => map.reduce((n, k, i) => n + Number(k % 9 === 4 && initial[k] !== colors[i]), 0));
  const min = Math.min(...errors);
  return { frame, colors, poses: maps.filter((_, i) => errors[i] === min) };
}

// A destination-to-source permutation projects C's observed sticker positions
// back into A, including when the intermediate B is entirely unobserved.
function mismatch(state: number[], map: number[], reads: Read[]) {
  let total = 0;
  for (const { colors, poses } of reads) {
    let best = colors.length;
    for (const pose of poses) {
      let cost = 0;
      for (let i = 0; i < pose.length; i++) if (state[map[pose[i]]] !== colors[i] && ++cost >= best) break;
      best = Math.min(best, cost);
      if (!best) break;
    }
    total += best;
  }
  return total / reads.length;
}

// Separate aligned plateaus at sustained troughs. Subdivide long plateaus
// because a hidden-layer turn can leave the classifier nearly unchanged.
function observe(frames: CameraFrame[], initial: number[], fps: number) {
  const groups: Window[] = [];
  let from = 0;
  for (let i = 0; i <= frames.length; ) {
    if (frames[i]?.aligned >= 0.5) {
      i++;
      continue;
    }
    let j = i;
    while (frames[j]?.aligned < 0.5) j++;
    if (j - i >= Math.max(2, Math.round(0.025 * fps)) || i === frames.length) {
      const parts = Math.ceil((i - from) / Math.round(fps * 0.42));
      for (let part = 0; part < parts; part++) {
        const start = from + Math.ceil((part * (i - from)) / parts);
        const end = from + Math.ceil(((part + 1) * (i - from)) / parts);
        const good: number[] = [];
        for (let k = start; k < end; k++) if (frames[k].clear && frames[k].aligned >= 0.62) good.push(k);
        if (good.length < 2) continue;
        // Limit correlated votes from a long pause or a still end frame.
        const reads: Read[] = [];
        for (let q = 0; q < 4; q++) {
          const chunk = good.slice(Math.floor((q * good.length) / 4), Math.floor(((q + 1) * good.length) / 4));
          const best = chunk
            .map((k) => reading(frames[k], initial))
            .sort((a, b) => b.colors.length - a.colors.length || b.frame.aligned - a.frame.aligned)[0];
          if (best) reads.push(best);
        }
        groups.push({ first: good[0], last: good[good.length - 1], reads });
      }
      from = j;
    }
    i = Math.max(j, i + 1);
  }
  return groups;
}

type Link = { transition: Transition; gesture: number; error: number; previous: Path };
type Path = { state: number[]; cost: number; history: string; tied: boolean; link?: Link };
const compose = (a: number[], b: number[]) => b.map((k) => a[k]);

// Two separate movements can still bracket a stable but unreadable B.
// Extend the time budget only when the camera follows one object through
// both movements. A cut or a single long occlusion is not such a bridge.
function movementPair(frames: CameraFrame[], left: number, right: number) {
  const gap = frames.slice(left, right + 1);
  if (gap.some((f, i) => !f.visible || f.interference || (i && f.time - gap[i - 1].time > 0.05))) return;
  const troughs = alignmentWindows(
    gap,
    gap.map((f) => f.aligned),
  );
  if (troughs.length !== 2 || troughs[1].left - troughs[0].right < 1) return;
  return troughs.map(({ left, right }) => (gap[left].time + gap[right].time) / 2);
}

function advance(
  pool: Path[],
  frames: CameraFrame[],
  left: number,
  group: Window,
  model: Cube,
  single: Transition[],
  pairs: Transition[],
) {
  const before = frames[left],
    right = group.first,
    gap = frames[right].time - before.time;
  const valley = frames.slice(left, right).filter((f) => f.aligned < 0.25).length >= 2;
  // The same fingertip is often lost before the layer finishes turning.
  // Look for shorter, uninterrupted strokes crossing the start of the gap.
  const strokes: CameraFrame[] = [];
  for (let i = left; i >= 0 && before.time - frames[i].time <= 0.06; i--) {
    const start = frames[i];
    if (!start.clear || !start.hands?.length) continue;
    for (let j = Math.max(i + 2, left + 1); j <= right && frames[j].time - start.time <= 0.1; j++) {
      if (frames[j].time - start.time < 0.025) continue;
      const contacts = fingerStrokes(start, frames[(i + j) >> 1], frames[j]);
      if (contacts.length) {
        strokes.push({ ...start, contacts });
        break;
      }
    }
  }
  const next: (Link & { cost: number })[] = [];
  for (const previous of pool) {
    const evidence = strokes.map((sample) => ({ sample, pose: calibrate(3, previous.state, sample.faces) }));
    function extend(transition: Transition) {
      const { turns, map } = transition;
      const error = mismatch(previous.state, map, group.reads);
      let gesture = 0;
      if (turns.length === 1)
        for (const { sample, pose } of evidence) {
          if (!pose) continue;
          const vote = strokeDirection(sample, pose, model, turns[0].turn);
          if (vote && vote === -gesture) {
            gesture = 0;
            break;
          }
          gesture ||= vote;
        }
      // No turn always has zero prior cost. Neither a trough nor a finger
      // stroke can create a move without improving the colour fit.
      const penalty = turns.length
        ? (valley ? 0.2 : 1.1) +
          (turns.length - 1) * 1.6 +
          turns.filter((t) => t.move.endsWith("2")).length * 0.23 -
          gesture * 0.12
        : 0;
      next.push({ cost: previous.cost + error + penalty, error, gesture, previous, transition });
    }
    for (const option of single) extend(option);
    if (gap >= 0.12) for (const option of pairs) extend(option);
  }
  next.sort((a, b) => a.cost - b.cost);
  const byState = new Map<string, Path>();
  let limit = next[0].cost + 8;
  for (const link of next) {
    if (link.cost > limit + 1e-8) break;
    const { previous, transition } = link;
    const state = transition.map.map((k) => previous.state[k]),
      key = state.join("");
    const history = previous.history + transition.turns.map((t) => " " + t.move).join("");
    const known = byState.get(key);
    if (known) {
      // Distinct equal-cost move orders reaching the same cube stay
      // ambiguous forever. A timing-only tie is the same move sequence.
      if (link.cost - known.cost < 1e-8 && (history !== known.history || previous.tied)) known.tied = true;
    } else if (byState.size < 80) {
      byState.set(key, { state, history, cost: link.cost, link, tied: previous.tied });
      if (byState.size === 80) limit = link.cost;
    }
  }
  return [...byState.values()];
}

export function recognizeCamera(event: string, scramble: string, frames: CameraFrame[], range: Range): CameraResult {
  const quality = cameraQuality(event, frames, range);
  const result: CameraResult = { quality, windows: 0, steps: [], moves: [] };
  function fail(failure: Failure, time = range.start): CameraResult {
    return {
      ...result,
      failure,
      time,
      visual: { failure, time, resolvedTurns: result.steps.length },
      steps: [],
      moves: [],
    };
  }
  if (quality.failure) return fail(quality.failure, quality.rate.time);
  const clip = frames.filter((f) => f.time >= range.start && f.time <= range.end);
  result.anchor = cameraAnchor(clip, scramble, range.start);
  if (!result.anchor || !["333", "333oh", "333bf"].includes(event)) return fail("initial");
  const setup = normalizeTurns(scramble),
    model = prepareCube(3, setup),
    initial = facelets(model);
  const windows = observe(clip, initial, quality.rate.fps!);
  result.windows = windows.length;
  if (!windows.length || clip[windows[0].first].time - range.start > 0.4) return fail("initial");
  const turns = turnTable(3),
    identity = initial.map((_, i) => i);
  const single = [{ turns: [], map: identity }, ...turns.map((t) => ({ turns: [t], map: t.map }))];
  const pairs = turns.flatMap((a) =>
    turns.filter((b) => a.move[0] !== b.move[0]).map((b) => ({ turns: [a, b], map: compose(a.map, b.map) })),
  );
  let pool: Path[] = [{ state: initial, cost: 0, history: "", tied: false }];
  const timings: (number[] | undefined)[] = [];
  for (let i = 1; i < windows.length; i++) {
    const left = windows[i - 1].last;
    const right = windows[i].first;
    const gap = clip[right].time - clip[left].time;
    const pair = gap >= 0.12 && gap <= 0.9 ? movementPair(clip, left, right) : undefined;
    if ((gap > 0.450001 && !pair) || i > 2000) return fail("gap", clip[left].time);
    timings.push(pair);
    pool = advance(pool, clip, left, windows[i], model, single, pairs);
  }
  // Rank purely by image/gesture evidence. A solved terminal state is only
  // a veto, never used to select a runner-up or resolve a tie.
  const best = pool[0];
  if (best.tied || (pool[1] && pool[1].cost - best.cost < 1e-8)) return fail("ambiguous", range.end);
  const chain: Link[] = [];
  for (let link = best.link; link; link = link.previous.link) chain.push(link);
  chain.reverse();
  let error = mismatch(initial, identity, windows[0].reads);
  let known = 0;
  for (const w of windows) known += w.reads.reduce((s, r) => s + r.colors.length, 0) / w.reads.length;
  for (const [i, link] of chain.entries()) {
    error += link.error;
    const { turns, map } = link.transition;
    const left = windows[i].last,
      right = windows[i + 1].first;
    const a = clip[left].time,
      c = clip[right].time;
    const pair = timings[i];
    // A same-face double can be verified as a half-turn. Without B its
    // winding cannot be recovered, so do not invent two quarter turns.
    const bridge = turns.length > 1 || (pair !== undefined && turns.length === 1 && turns[0].move.endsWith("2"));
    if (!bridge && c - a > 0.450001) return fail("ambiguous", a);
    if (!turns.length) continue;
    const inferred = bridge || !clip.slice(left, right).some((f) => f.aligned < 0.25);
    if (bridge) {
      // Verify the bridge against *both* C and D, mapping D's independent
      // measurements through the next transition and back to A.
      let back = map,
        confirmed = false;
      for (let j = i + 1; j < chain.length && j <= i + 3; j++) {
        back = compose(back, chain[j].transition.map);
        const reads = windows[j + 1].reads;
        if (link.error + mismatch(link.previous.state, back, reads) <= 2 && reads.some((r) => r.colors.length >= 9)) {
          confirmed = true;
          break;
        }
      }
      if (!confirmed) return fail("ambiguous", a);
    }
    for (const [k, t] of turns.entries()) {
      result.steps.push({
        time: pair && turns.length === 2 ? pair[k] : a + ((c - a) * (k + 1)) / (turns.length + 1),
        move: t.move,
        inferred,
        gesture: link.gesture,
      });
    }
  }
  if (error > known * 0.1) return fail("conflict", range.end);
  const moves = result.steps.map(({ time, move }) => ({ time, move }));
  if (!moves.length || moves.length + model.turns.length > 1500) return fail("unfinished", range.end);
  const last = clip[windows[windows.length - 1].last].time;
  if (range.end - last > 0.45) return fail("gap", last);
  const terminal = clip.filter(
    (f) =>
      f.time >= Math.max(last - 0.5, moves[moves.length - 1].time) &&
      f.clear &&
      f.aligned >= 0.65 &&
      f.faces.filter((face) => face.cells.filter((c) => c >= 0).length >= 4).length >= 2 &&
      calibrate(3, best.state, f.faces),
  );
  if (terminal.length < 2 || !verifySolution(prepareCube(3, setup + best.history), moves))
    return fail("unfinished", last);
  return { ...result, moves };
}
