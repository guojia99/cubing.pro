import { prepareCube, type Cube } from "../Wca/Summary/cube";
import { agrees, calibrate, facelets, orientations, usable, type Pose } from "./pose";
import { handDirection } from "./motion";
export { facelets } from "./pose";
import { normalizeTurns } from "../Wca/Summary/specialPuzzles";
import type { Observation } from "./vision";

import type { Candidate } from "@/services/cubing-pro/wca/scrambles";
export type { Candidate };
export type Match = { candidate: Candidate; consistent: boolean; frames: number; bestTime?: number };
export type TimedMove = { time: number; move: string };
export type Range = { inspection: number; start: number; end: number };
export const cubeSize = (event: string) => (/^([2-7])\1\1/.test(event) ? Number(event[0]) : 0);

// Count independent, exact calibrations. A candidate must explain every
// informative frame explained by any candidate, including brief regrips.
export function rankScrambles(
  n: number,
  candidates: Candidate[],
  samples: Observation[],
  from: number,
  to: number,
): Match[] {
  const evidence = n
    ? samples.filter(
        (s) =>
          s.time >= from &&
          s.time <= to &&
          usable(n, s.faces) &&
          new Set(s.faces.flatMap((f) => f.cells.filter((c) => c >= 0))).size >= Math.min(3, n),
      )
    : [];
  const explained = new Set<number>();
  const matches = candidates.map((candidate) => {
    const hits: number[] = [];
    let possible = 0;
    if (evidence.length && candidate.moves.trim()) {
      try {
        const state = facelets(prepareCube(n, normalizeTurns(candidate.moves)));
        for (const [i, sample] of evidence.entries()) {
          const fits = orientations(n).filter((p) => agrees(state, sample.faces, p));
          if (!fits.length) continue;
          possible++;
          explained.add(i);
          // A symmetric reading cannot calibrate the pose, but must still
          // prevent another scramble being recommended as the only match.
          if (fits.length === 1) hits.push(i);
        }
      } catch {
        /* An invalid published entry remains available for manual review. */
      }
    }
    return { candidate, hits, possible };
  });
  return matches
    .map(({ candidate, hits, possible }) => {
      let frames = 0,
        last = -Infinity,
        bestTime: number | undefined,
        best = 0;
      for (const i of hits) {
        const { faces, time } = evidence[i];
        if (time - last >= 0.12) {
          frames++;
          last = time;
        }
        const known = faces.reduce((count, f) => count + f.cells.filter((c) => c >= 0).length, 0);
        if (known > best) {
          best = known;
          bestTime = time;
        }
      }
      return { candidate, frames, bestTime, consistent: possible > 0 && possible === explained.size };
    })
    .sort((a, b) => Number(b.consistent) - Number(a.consistent) || b.frames - a.frames);
}

export function recommendation(matches: Match[]) {
  const [first, next] = matches;
  if (first?.consistent && first.frames >= 2 && !next?.consistent) return first;
}

type Turn = { move: string; turn: Cube["turns"][number]; map: number[] };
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
          turns: [turn],
        } = prepareCube(n, move);
        const byPosition = new Map(states[1].map((t, i) => [t.center.join(), i]));
        table.push({ move, turn, map: states[0].map((t) => byPosition.get(t.center.join())!) });
      }
  return table;
}

// Start at the actual solved colour orientation (it can differ after regrips),
// undo the solution and check all 6 n² stickers at every boundary, including
// the initial scramble. An unsolved terminal state cannot seed a reverse pass.
export function verifySolution(model: Cube, moves: TimedMove[]) {
  const n = model.size,
    initial = model.turns.length - moves.length;
  if (initial < 0 || !moves.length) return false;
  const end = facelets(model),
    palette = Array.from({ length: 6 }, (_, i) => end[i * n * n]);
  if (new Set(palette).size !== 6 || !end.every((v, i) => v === palette[Math.floor(i / (n * n))])) return false;
  const reverse = moves
    .map(({ move }) => move.replace(/2'$/, "2"))
    .reverse()
    .map((m) => (m.endsWith("2") ? m : m.endsWith("'") ? m.slice(0, -1) : m + "'"));
  const undo = prepareCube(n, reverse.join(" "));
  for (let i = 1; i <= moves.length; i++) {
    const forward = facelets(model, model.turns.length - i);
    if (!facelets(undo, i).every((c, k) => palette[c] === forward[k])) return false;
  }
  return true;
}

export type Failure = "initial" | "gap" | "conflict" | "ambiguous" | "unfinished";
export type Recognition = { moves: TimedMove[]; failure?: Failure; time?: number };
export function recognize(n: number, scramble: string, samples: Observation[], range: Range): Recognition {
  if (!n || !scramble.trim() || !samples.length) return { moves: [], failure: "initial" };
  let initial: Cube;
  try {
    initial = prepareCube(n, normalizeTurns(scramble));
  } catch {
    return { moves: [], failure: "initial" };
  }
  const result = track(initial, samples, range);
  if (result.failure) return { ...result, moves: [] };
  const replay = prepareCube(n, [normalizeTurns(scramble), ...result.moves.map((m) => m.move)].join(" "));
  if (!verifySolution(replay, result.moves)) return { moves: [], failure: "unfinished", time: range.end };
  return result;
}

// A user-entered prefix is a new anchor. An exact continuation is kept in
// the editor for review and never changes the automatic recognition result.
export function resumeMoves(model: Cube, samples: Observation[], range: Range, lastTime: number) {
  if (lastTime < range.inspection || lastTime >= range.end) return [];
  return track(model, samples, range, lastTime).moves;
}

const maxGap = 0.25;
function track(initial: Cube, samples: Observation[], range: Range, resumeFrom?: number): Recognition {
  const n = initial.size,
    moves: TimedMove[] = [],
    start = Math.max(range.start, resumeFrom ?? range.start);
  const fail = (failure: Failure, time: number): Recognition => ({ moves, failure, time });
  let state = facelets(initial);
  let previous: Observation | undefined, pose: Pose | undefined;
  const turns = turnTable(n),
    views = orientations(n);
  for (const [i, sample] of samples.entries()) {
    const { time, faces } = sample;
    if (
      time < Math.max(range.inspection, (resumeFrom ?? start) - (resumeFrom != null ? 0.025 : maxGap)) ||
      time > range.end
    )
      continue;
    if (!usable(n, faces)) continue;
    if (!previous || time <= start) {
      if (time > start + 0.05) return fail("initial", start);
      const aligned = calibrate(n, state, faces);
      if (aligned) {
        previous = sample;
        pose = aligned;
      } else if (previous && time >= start) return fail("conflict", time);
      continue;
    }
    if (time - previous.time > maxGap + 1e-6) return fail("gap", previous.time);
    const still = views.filter((v) => agrees(state, faces, v));
    // Unchanged visible stickers need not mean the cube stood still.
    // Count a stationary pose and all legal motions in the same search.
    if (still.length > 1) return fail("ambiguous", time);
    if (!pose || initial.turns.length + moves.length >= 1500) return fail("gap", time);
    const options: { turn: Turn; next: number[]; view: Pose }[] = [];
    for (const turn of turns) {
      const next = turn.map.map((i) => state[i]);
      for (const view of views) {
        if (!agrees(next, faces, view)) continue;
        // Optical flow belongs to this exact pair of frames. Skipped or
        // manually inserted observations must not inherit a stale direction.
        if (
          previous === samples[i - 1] &&
          previous.contactTime === time &&
          handDirection(previous, pose, initial, turn.turn) < 0
        )
          continue;
        options.push({ turn, next, view });
        if (still.length || options.length > 1) return fail("ambiguous", time);
      }
    }
    if (still.length) {
      pose = still[0];
      previous = sample;
      continue;
    }
    if (!options.length) return fail("conflict", time);
    if (faces.length < 2) return fail("ambiguous", time);
    const only = options[0];
    moves.push({ time, move: only.turn.move });
    state = only.next;
    pose = only.view;
    previous = sample;
  }
  if (!previous) return fail("initial", start);
  if (range.end - previous.time > maxGap + 1e-6) return fail("gap", previous.time);
  if (previous.faces.length < 2) return fail("unfinished", previous.time);
  return { moves };
}

export function suggestRange(samples: Observation[], duration: number, n: number, scramble?: string): Range {
  const clear = samples.filter((s) => usable(n, s.faces));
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
    if (!box || solid[i - 2].time < time - 1 || time < range.end - 5) continue;
    const after = samples.filter((s) => s.time > time && s.time <= time + 0.36 && s.box && s.faces[0]?.quality >= 0.65);
    if (after.length < 2 || after[0].time > time + 0.17) continue;
    const placed = after.filter((s) => s.box!.y > box.y + box.h * 0.85);
    if (placed.length >= 2 && placed.length >= after.length * 0.75) {
      range.end = Math.min(range.end, placed[0].time);
      break;
    }
  }
  if (scramble) {
    const state = facelets(prepareCube(n, scramble));
    const matched = clear.filter((s) => s.time < range.end && calibrate(n, state, s.faces));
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
  const left = samples[lo - 1],
    right = samples[lo];
  const sample = !right || (left && time - left.time < right.time - time) ? left : right;
  if (sample && Math.abs(sample.time - time) <= 0.05 && (!minQuality || sample.faces[0]?.quality >= minQuality))
    return sample;
}
