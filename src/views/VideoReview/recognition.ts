import { prepareCube, type Cube } from "../Wca/Summary/cube";
import { dot, type Vec } from "../Wca/Summary/puzzle3d";
import { normalizeTurns } from "../Wca/Summary/specialPuzzles";
import type { Face, Observation } from "./vision";

import type { Candidate } from "@/services/cubing-pro/wca/scrambles";
export type { Candidate };
export type Match = { candidate: Candidate; score: number | null; frames: number; bestTime?: number };
export type TimedMove = { time: number; move: string };
export type Range = { inspection: number; start: number; end: number };
export const cubeSize = (event: string) => (/^([2-7])\1\1/.test(event) ? Number(event[0]) : 0);

// Each array maps an image row/column to a fixed sticker position. A whole
// cube rotation during inspection changes this mapping, never the scramble.
function orientations(n: number) {
  const views: number[][] = [];
  for (let side = 0; side < 6; side++) {
    let grid = Array.from({ length: n * n }, (_, i) => side * n * n + (side < 3 ? i : i + n - 1 - 2 * (i % n)));
    for (let r = 0; r < 4; r++) {
      views.push(grid);
      grid = grid.map((_, i) => grid[(n - 1 - (i % n)) * n + Math.floor(i / n)]);
    }
  }
  return views;
}

export function facelets(cube: Cube, index = cube.turns.length) {
  const byPosition = new Map(cube.states[index].map((t) => [t.center.join(), t.home]));
  return cube.states[0].map((t) => byPosition.get(t.center.join())!);
}

function compare(cells: number[], state: number[], views: number[][]) {
  let best = 0,
    seen = 0;
  for (const v of cells) if (v >= 0) seen++;
  for (const view of views) {
    let hits = 0;
    for (let i = 0; i < cells.length; i++) if (cells[i] === state[view[i]]) hits++;
    if (hits > best) best = hits;
  }
  // Missing stickers are less costly than contradictory observations.
  return best / (seen + (cells.length - seen) * 0.45);
}

// During inspection a regrip changes the visible face but leaves the
// scramble intact. Only show a reoriented model for a unique matching grid.
export function inspectionPose(model: Cube, initialIndex: number, face: Face): Cube | undefined {
  const n = model.size;
  if (!readable(face) || face.cells.length !== n * n || face.corners.length !== 4) return;
  const state = facelets(model, initialIndex);
  const [first, second] = orientations(n)
    .map((view) => ({ view, score: compare(face.cells, state, [view]) }))
    .sort((a, b) => b.score - a.score);
  if (first.score < 0.85 || first.score - second.score < 0.08) return;
  // The line detector can start at any of the four corners. Use the most
  // top-left corner in the recording to orient the face in the preview.
  const corners = [0, n - 1, n * n - 1, n * (n - 1)].map((i) => model.states[0][first.view[i]].center);
  const k = face.corners.reduce((best, p, i, a) => (p.x + p.y < a[best].x + a[best].y ? i : best), 0);
  const origin = corners[k];
  const right = origin.map((v, i) => Math.sign(corners[(k + 1) % 4][i] - v)) as Vec;
  const up = origin.map((v, i) => Math.sign(v - corners[(k + 3) % 4][i])) as Vec;
  const front = origin.map((v) => Math.trunc(v / n)) as Vec;
  const tiles = model.states[initialIndex].map(({ center, home }) => ({
    home,
    center: [dot(center, right), dot(center, up), dot(center, front)] as Vec,
  }));
  return { kind: "cube", size: n, states: [tiles], turns: [] };
}

function readable(face: Face) {
  return face.quality >= 0.57 && new Set(face.cells.filter((x) => x >= 0)).size >= (face.cells.length <= 4 ? 2 : 3);
}

// Repeated frames of the same face should not outweigh a different face
// revealed by turning the whole puzzle during inspection.
function faceKey(cells: number[], n: number) {
  const keys: string[] = [];
  for (let r = 0; r < 4; r++) {
    keys.push(cells.join(","));
    cells = cells.map((_, i) => cells[(n - 1 - (i % n)) * n + Math.floor(i / n)]);
  }
  return keys.sort()[0];
}

export function rankScrambles(
  n: number,
  candidates: Candidate[],
  samples: Observation[],
  from: number,
  to: number,
): Match[] {
  const unknown = (candidate: Candidate): Match => ({ candidate, score: null, frames: 0 });
  if (!n || !candidates.length) return candidates.map(unknown);
  const views = orientations(n);
  const evidence = samples
    .filter((s) => s.time >= from && s.time <= to)
    .map((s) => ({ time: s.time, faces: s.faces.filter((f) => f.cells.length === n * n && readable(f)) }))
    .filter((s) => s.faces.length);
  if (!evidence.length) return candidates.map(unknown);
  const strongest = new Float64Array(evidence.length);
  const scores = candidates.map((candidate) => {
    try {
      const state = facelets(prepareCube(n, normalizeTurns(candidate.moves)));
      return evidence.map(({ faces }, i) => {
        const value = faces.reduce((sum, f) => sum + compare(f.cells, state, views), 0) / faces.length;
        strongest[i] = Math.max(strongest[i], value);
        return value;
      });
    } catch {
      return null;
    }
  });
  // Use the same frames for every candidate. Otherwise two scrambles can
  // each choose a different subset of the clip and both claim a perfect fit.
  const top: number[] = [];
  const keys = new Set<string>();
  const order = evidence.map((_, i) => i).sort((a, b) => strongest[b] - strongest[a]);
  for (const distinct of [true, false]) {
    for (const i of order) {
      if (top.length >= 5) break;
      if (distinct && strongest[i] < 0.92) break;
      if (top.some((j) => Math.abs(evidence[i].time - evidence[j].time) <= 0.12)) continue;
      const key = faceKey(evidence[i].faces[0].cells, n);
      if (distinct && keys.has(key)) continue;
      keys.add(key);
      top.push(i);
    }
  }
  const selected = top.map((i) => ({ i, key: faceKey(evidence[i].faces[0].cells, n) }));
  return candidates
    .map((candidate, k): Match => {
      const values = scores[k];
      if (!values) return unknown(candidate);
      const totals = new Map<string, number[]>();
      for (const { i, key } of selected) {
        const group = totals.get(key) ?? [];
        group.push(values[i]);
        totals.set(key, group);
      }
      const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
      const score = mean(Array.from(totals.values(), mean));
      const best = top.reduce((a, b) => (values[b] > values[a] ? b : a));
      return { candidate, score, frames: top.filter((i) => values[i] >= 0.78).length, bestTime: evidence[best].time };
    })
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}

export function recommendation(matches: Match[]) {
  const [first, next] = matches;
  if (first?.score == null || first.score < 0.8 || first.frames < 2 || first.score - (next?.score ?? 0) < 0.1) return;
  return first;
}

type Turn = { move: string; axis: number; layer: number; map: number[] };

// Pre-compute exact sticker permutations for legal turns via the same engine
// used for rendering. No inverse-scramble animation stands in for the solve.
function turnTable(n: number) {
  const table: Turn[] = [];
  for (let w = 1; w <= Math.floor(n / 2); w++)
    for (const side of "RUFLDB")
      for (const suffix of ["", "'", "2"]) {
        // Opposite half-cube turns differ only by an unobservable regrip.
        // Use a single representative to avoid a permanent tie on 2×2 and
        // on 4×4/6×6 wide turns. Moves are in the starting cube's frame.
        if (w * 2 === n && "LDB".includes(side)) continue;
        const move = (w > 2 ? w : "") + side + (w > 1 ? "w" : "") + suffix;
        const {
          states,
          turns: [{ axis, side: sign }],
        } = prepareCube(n, move);
        const byPosition = new Map(states[1].map((t, i) => [t.center.join(), i]));
        table.push({ move, axis, layer: w * sign, map: states[0].map((t) => byPosition.get(t.center.join())!) });
      }
  return table;
}

// Fast solves can skip intermediate states between readable frames. Only
// interpolate a unique shortest sequence if every known sticker agrees.
// A single 3x3 face does not constrain a multi-turn search sufficiently.
function shortSequence(n: number, state: number[], faces: Face[], views: number[][], turns: Turn[], gap: number) {
  const known = faces.flatMap((f) => f.cells.filter((c) => c >= 0));
  if (gap < 0.12 || n < 3 || known.length < Math.max(15, n * n * 0.85) || new Set(known).size < 4) return;
  const center = Math.floor((n * n) / 2);
  const constraints = faces.map(({ cells }) => ({
    cells,
    indices: cells.map((_, i) => i).filter((i) => cells[i] >= 0),
    // On odd cubes a legal face or wide turn never changes the fixed centers.
    views: n % 2 && cells[center] >= 0 ? views.filter((view) => state[view[center]] === cells[center]) : views,
  }));
  function matches(before: number[], map: number[]) {
    for (const face of constraints) {
      let found = false;
      orientation: for (const view of face.views) {
        for (const i of face.indices) if (before[map[view[i]]] !== face.cells[i]) continue orientation;
        found = true;
        break;
      }
      if (!found) return false;
    }
    return true;
  }
  // Occlusion can lower a one-turn score even when all known stickers fit.
  // Do not replace an ambiguous single turn with a longer sequence.
  if (turns.some((turn) => matches(state, turn.map))) return;
  const path: Turn[] = [];
  let unique: Turn[] | undefined;
  // Skip reordered turns on parallel layers and reducible consecutive
  // turns on the same layer. Stop immediately at the second explanation.
  function search(before: number[], depth: number): boolean {
    const prev = path.at(-1);
    for (const turn of turns) {
      if (prev && prev.axis === turn.axis && prev.layer >= turn.layer) continue;
      if (depth === 1) {
        if (!matches(before, turn.map)) continue;
        if (unique) return false;
        unique = [...path, turn];
      } else {
        path.push(turn);
        const next = turn.map.map((i) => before[i]);
        if (!search(next, depth - 1)) return false;
        path.pop();
      }
    }
    return true;
  }
  for (let depth = 2; depth <= (gap >= 0.18 ? 3 : 2); depth++) {
    if (!search(state, depth)) return;
    if (unique) return unique;
  }
}

export function inferMoves(n: number, scramble: string, samples: Observation[], range: Range) {
  if (!n || !scramble || !samples.length) return [];
  return track(prepareCube(n, scramble), samples, range);
}

// The edited model includes the scramble, any inspection rotations, and all
// accepted moves. Reacquire it near the last edit before proposing new turns.
export function resumeMoves(model: Cube, samples: Observation[], range: Range, lastTime: number) {
  if (lastTime < range.inspection || lastTime >= range.end) return [];
  return track(model, samples, range, lastTime);
}

function track(initial: Cube, samples: Observation[], range: Range, resumeFrom?: number) {
  const moves: TimedMove[] = [];
  const n = initial.size;
  const views = orientations(n),
    turns = turnTable(n);
  const start = Math.max(range.start, resumeFrom ?? range.start);
  // Allow for a small difference between the annotated time and the nearest
  // decoded frame. Never append a move at or before the last recorded time.
  const from = resumeFrom == null ? range.inspection : Math.max(range.inspection, resumeFrom - 0.025);
  let state = facelets(initial);
  let last = start,
    anchored = false;
  for (const sample of samples) {
    if (moves.length + initial.turns.length >= 1500) break;
    if (sample.time < from || sample.time > range.end) continue;
    // A guess after a tracking gap would invalidate every later state.
    if ((anchored || resumeFrom != null) && sample.time - last > 1.2) break;
    const visible = sample.faces.filter((f) => f.quality >= 0.64 && f.cells.length === n * n);
    if (!visible.length) continue;
    const score = (s: number[]) => visible.reduce((sum, f) => sum + compare(f.cells, s, views), 0) / visible.length;
    const current = score(state);
    if (current > 1 - Math.min(0.08, 0.4 / n) + 1e-8) {
      anchored = true;
      last = Math.max(sample.time, start);
      continue;
    }
    if (!anchored || sample.time - last < 0.045) continue;
    const options = turns
      .map(({ move, map }) => {
        const next = map.map((i) => state[i]);
        return { move, next, value: score(next) };
      })
      .sort((a, b) => b.value - a.value);
    const [best, second] = options;
    if (
      best.value >= (n >= 4 ? 0.94 : 0.96) &&
      best.value - current + 1e-8 >= Math.min(0.1, 0.4 / n) &&
      best.value - second.value >= Math.min(0.035, 0.8 / (n * n))
    ) {
      moves.push({ time: sample.time, move: best.move });
      state = best.next;
      last = sample.time;
    } else if (best.value < 0.94) {
      const gap = sample.time - last;
      const sequence = shortSequence(n, state, visible, views, turns, gap);
      if (!sequence || moves.length + initial.turns.length + sequence.length > 1500) continue;
      for (const [i, turn] of sequence.entries()) {
        const time = i === sequence.length - 1 ? sample.time : last + ((i + 1) * gap) / sequence.length;
        moves.push({ time, move: turn.move });
        state = turn.map.map((j) => state[j]);
      }
      last = sample.time;
    }
  }
  return moves;
}

export function suggestRange(samples: Observation[], duration: number, n: number, scramble?: string): Range {
  const clear = samples.filter((s) => s.faces.some(readable));
  const range = { inspection: 0, start: 0, end: duration };
  if (!clear.length || !n) return range;
  // Require several near-solid observations in the final run, then a loss of
  // the tracked area. A single grid on the timer or mat must not extend a solve.
  const late = samples.filter((s) => s.time >= duration * 0.4 && s.faces[0]?.quality >= 0.76);
  const solid = late.filter((s) => {
    const face = s.faces[0],
      center = face.cells[Math.floor(n / 2) * (n + 1)];
    return center >= 0 && face.cells.filter((c) => c === center).length >= n * n * 0.8;
  });
  for (let i = solid.length - 1; i >= 2; i--) {
    const last = solid[i],
      earlier = solid[i - 2];
    if (last.time - earlier.time > 1.1 || last.time - solid[i - 1].time > 0.45) continue;
    const moved =
      last.box &&
      earlier.box &&
      Math.hypot(last.box.x - earlier.box.x, last.box.y - earlier.box.y) > Math.max(earlier.box.w, earlier.box.h) * 1.7;
    if (moved) continue;
    if (!late.some((v) => v.time > last.time + 0.6)) range.end = Math.min(duration, last.time + 0.18);
    break;
  }
  // A solved cube often moves down onto the mat before the detector loses
  // it. Require sustained displacement to reject an isolated background grid.
  for (let i = solid.length - 1; i >= 2; i--) {
    const { time, box } = solid[i];
    if (!box || solid[i - 2].time < time - 1 || time < range.end - 2) continue;
    const after = samples.filter((s) => s.time > time && s.time <= time + 0.36 && s.box);
    if (after.length < 2 || after[0].time > time + 0.17) continue;
    if (after.every((s) => s.box!.y > box.y + box.h * 0.85)) {
      range.end = Math.min(range.end, after[0].time);
      break;
    }
  }
  if (scramble) {
    const state = facelets(prepareCube(n, scramble)),
      views = orientations(n);
    const matched = clear.filter(
      (s) => s.time < range.end && s.faces.some((f) => readable(f) && compare(f.cells, state, views) >= 0.94),
    );
    let last = matched[0]?.time;
    if (last != null) {
      for (const s of matched) {
        if (s.time - last > 1.5) break;
        last = s.time;
      }
      if (last < range.end - 0.25 && last > matched[0].time) range.start = last;
    }
  }
  return range;
}

export function nearest(samples: Observation[], time: number, minQuality = 0) {
  let lo = 0,
    hi = samples.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (samples[mid].time < time) lo = mid + 1;
    else hi = mid;
  }
  let li = lo - 1,
    ri = lo;
  if (minQuality) {
    while (li >= 0 && time - samples[li].time < 0.26 && !(samples[li].faces[0]?.quality >= minQuality)) li--;
    while (ri < samples.length && samples[ri].time - time < 0.26 && !(samples[ri].faces[0]?.quality >= minQuality))
      ri++;
  }
  const left = samples[li],
    right = samples[ri];
  const sample = !right || (left && time - left.time < right.time - time) ? left : right;
  if (sample && Math.abs(sample.time - time) < 0.26) return sample;
}
