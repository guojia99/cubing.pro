import { prepareCube, type Cube } from "../Wca/Summary/cube";
import { agrees, calibrate, facelets, orientations, usable, type Pose } from "./pose";
import { projectedTurns } from "./projectedTurns";
import { firstLayerTurn } from "./turnStart";
import { motionBounds, overheadPickup, placement, videoPickup } from "./solveMotion";
import { absoluteTurn, corroborateTurn, turnTable, type Turn } from "./turnEvidence";
export { turnTable } from "./turnEvidence";
import { handDirection } from "./motion";
import { cubeLayout } from "./cubeLayout";
export { facelets } from "./pose";
import { normalizeTurns } from "../Wca/Summary/specialPuzzles";
import type { Observation } from "./vision";
import type { RateCheck } from "./frameRate";

import type { Candidate } from "@/services/cubing-pro/wca/scrambles";
export type { Candidate };
export type Match = { candidate: Candidate; consistent: boolean; frames: number; bestTime?: number; partial?: boolean; exact?: boolean; confidence?: number };
type Inspection = Match & { inspection: number; start: number; next?: number };
export type TimedMove = { time: number; move: string };
// start is always the clock start; execution excludes timed memorisation.
export type Range = { inspection: number; start: number; execution?: number; end: number };
export const events = ["222", "333", "444", "555", "666", "777", "333oh", "333bf", "444bf", "555bf"];
export const cubeSize = (event: string) => events.includes(event) ? Number(event[0]) : 0;
export const scanMode = cubeSize;

const inspectionWindow = (n: number) => (n >= 6 ? 20 : 15);
export function inspectionEnd(n: number, range: Range) {
  if (range.execution != null) return range.execution;
  if (range.start > range.inspection) return range.start;
  // Include setting the puzzle down after a long introduction/inspection.
  return Math.min(range.inspection + inspectionWindow(n), range.end);
}

type Reading = { time: number; known: number; fits: Map<number, number>; partial?: boolean; weak?: boolean };

// A projected side face can extend into the hand. In the absence of a full
// match, compare just the measured grid against *all* poses and competitors.
// This evidence is for suggesting a scramble only. It cannot calibrate a
// pose or supply a single sticker to the turn tracker.
function primaryView(n: number, sample: Observation) {
  const face = sample.faces[0];
  if (n < 3 || !face?.gridQuality || face.quality < 0.56) return;
  const visible = face.cells.filter((c) => c >= 0);
  const minimum = Math.max(7, Math.ceil(n * n * 0.35));
  if (visible.length < minimum || new Set(visible).size < 3) return;
  return { face, known: visible.length, minimum };
}

function primaryReading(n: number, time: number, view: NonNullable<ReturnType<typeof primaryView>>, states: (number[] | undefined)[]): Reading | undefined {
  const { face: { cells }, known, minimum } = view;
  // A mismatch costs three votes in addition to the missing match. For
  // a 3x3 this requires exact agreement. Include ties within a single cube.
  let winner = -1,
    best = minimum - 1,
    runnerUp = 0;
  for (const [index, state] of states.entries()) {
    if (!state) continue;
    for (const { grids } of orientations(n)) {
      let score = known;
      for (let k = 0; k < cells.length; k++) {
        if (cells[k] >= 0 && cells[k] !== state[grids[0][k]]) score -= 4;
        if (score < minimum - 1) break;
      }
      if (score > best) {
        runnerUp = winner === -1 ? runnerUp : best;
        best = score;
        winner = index;
      } else if (score > runnerUp) runnerUp = score;
    }
  }
  if (winner >= 0 && best - runnerUp >= 2)
    return { time, known: best, fits: new Map([[winner, 1]]), partial: true };
}

// Count exact calibrations. Symmetric views cannot calibrate a pose, but
// must still prevent another scramble being recommended as the only match.
function rankReadings(candidates: Candidate[], readings: Reading[]): Match[] {
  const exact = readings.filter((r) => !r.partial);
  const ranked = candidates
    .map((candidate, i) => {
      let frames = 0,
        last = -Infinity,
        bestTime: number | undefined,
        best = 0;
      let consistent = exact.length > 0;
      for (const { time, known, fits } of exact) {
        const orientations = fits.get(i);
        if (!orientations) consistent = false;
        if (orientations !== 1) continue;
        if (time - last >= 0.12) {
          frames++;
          last = time;
        }
        if (known > best) {
          best = known;
          bestTime = time;
        }
      }
      return { candidate, frames, bestTime, consistent };
    })
    .sort((a, b) => Number(b.consistent) - Number(a.consistent) || b.frames - a.frames);
  if (!readings.some((r) => r.partial || r.weak) || candidates.length < 2) return ranked;
  const strict = recommendation(ranked);
  // Only repeated, separated observations may supplement the strict result.
  // A competing exact observation vetoes a partial recommendation. The
  // exception is up to two isolated 5–6 sticker camera readings on a 2x2, where
  // collisions are common. Require multiple stronger views in that case.
  const votes = candidates.map(() => ({ count: 0, last: -Infinity, best: 0, time: 0 }));
  for (const { time, known, fits } of readings) {
    if (fits.size !== 1) continue;
    const [i, poses] = fits.entries().next().value!;
    if (poses !== 1) continue;
    const vote = votes[i];
    if (time - vote.last >= 0.12) {
      vote.count++;
      vote.last = time;
    }
    if (known > vote.best) {
      vote.best = known;
      vote.time = time;
    }
  }
  if (strict) {
    // Repeated, distinct contradictory grids warrant a manual choice even
    // if the projected side happened to fit a different candidate twice.
    if (votes.some((v, k) => candidates[k] !== strict.candidate && v.count >= 3))
      return ranked.map((m) => ({ ...m, consistent: false }));
    return ranked;
  }
  const i = votes.findIndex((v) => v.count >= 3);
  if (i < 0 || votes.some((v, k) => k !== i && v.count >= 2)) return ranked;
  const conflict = exact.filter((r) => !r.fits.has(i));
  if (
    conflict.length &&
    (conflict.some((r) => !r.weak) || conflict.length > 2 || votes[i].count < 5 || votes[i].best < 8)
  )
    return ranked;
  return [
    { candidate: candidates[i], consistent: true, frames: votes[i].count, bestTime: votes[i].time, partial: true },
    ...ranked.filter((m) => m.candidate !== candidates[i]).map((m) => ({ ...m, consistent: false })),
  ];
}

function evidenceCount(n: number, sample: Observation) {
  if (!n || !usable(n, sample.faces)) return 0;
  // A partial single face can be a local patch. Check the number of visible
  // cells before comparing any of their colours to published scrambles.
  const known = sample.faces.flatMap((f) => f.cells.filter((c) => c >= 0));
  // Even a fully visible 2x2 face frequently occurs in multiple scrambles.
  return known.length >= Math.max(5, Math.ceil(n * n * 0.75)) && new Set(known).size >= 3 ? known.length : 0;
}

// Display-only comparison, independent of the strict voting used for confirmation.
// Pick the clearest grid in each time bin: a burst at 120 fps should not have
// more influence than the same view at 30 fps. Each frame can have a new pose.
type View = { sample: Observation; known: number };
function visualScores(n: number, views: View[], from: number, to: number, states: (number[] | undefined)[]) {
  const bins = new Map<number, View>();
  const span = Math.max(0.15, (to - from) / 80);
  for (const view of views) {
    const { sample, known } = view;
    if (sample.time < from || sample.time > to) continue;
    const bin = Math.floor((sample.time - from) / span), prev = bins.get(bin);
    if (!prev || known * sample.faces[0].quality > prev.known * prev.sample.faces[0].quality) bins.set(bin, view);
  }
  if (!bins.size) return [];
  const scores = states.map(() => 0);
  let total = 0;
  for (const { sample, known } of bins.values()) {
    const cells = sample.faces.flatMap((face) => face.cells.flatMap((color, k) =>
      color < 0 ? [] : [{ grid: (face.edge ?? -1) + 1, k, color }]));
    const poses = orientations(n).map(({ grids }) => cells.map(({ grid, k }) => grids[grid][k]));
    const weight = known * sample.faces[0].quality;
    total += weight;
    for (const [id, state] of states.entries()) {
      if (!state) continue;
      let errors = known;
      for (const pose of poses) {
        let wrong = 0;
        for (let k = 0; k < known && wrong < errors; k++) if (state[pose[k]] !== cells[k].color) wrong++;
        errors = Math.min(errors, wrong);
        if (!errors) break;
      }
      // Penalize mismatches: even an unrelated state can match several cells
      // when taking its best of 24 orientations.
      scores[id] += weight * Math.max(0, 1 - 1.5 * errors / known);
    }
  }
  return scores.map((sum) => sum / total * Math.min(1, bins.size / 3));
}

function unmasked(sample: Observation): Observation {
  if (!sample.faces.some((f) => f.occluded?.length)) return sample;
  return { ...sample, faces: sample.faces.map((f) => f.occluded?.length
    ? { ...f, cells: f.cells.map((c, k) => f.occluded!.includes(k) ? -1 : c) } : f) };
}

// Compute the expensive pose comparisons once per video and round. Updating
// the inspection bounds only selects the corresponding rows of evidence.
export function indexScrambles(n: number, candidates: Candidate[], samples: Observation[]) {
  const states: (number[] | undefined)[] = new Array(candidates.length).fill(undefined);
  const matchers = candidates.map(({ moves }, i) => {
    if (!n || !moves.trim()) return;
    try {
      const state = facelets(prepareCube(n, normalizeTurns(moves)));
      states[i] = state;
      return (sample: Observation) => {
        let count = 0;
        for (const pose of orientations(n)) if (agrees(state, sample.faces, pose)) count++;
        return count;
      };
    } catch {
      // An invalid published entry remains available for manual review.
      return;
    }
  });
  const allowPrimary = n >= 3 && states.filter(Boolean).length >= 2;
  const readings: Reading[] = [], views: View[] = [];
  const ids = new Map(candidates.map((c, i) => [c, i]));
  if (matchers.length)
    for (const raw of samples) {
      let sample = unmasked(raw);
      const projection = n === 3 && raw.projection;
      if (projection && projection.score >= 6.5) {
        const projected = { ...raw, faces: projection.faces };
        // One vote per source frame. Prefer a rigid, multi-face reading
        // over a single grid when it agrees with a published candidate.
        if (evidenceCount(n, projected) >= 11 && matchers.some((m) => m?.(projected))) sample = projected;
      }
      const known = evidenceCount(n, sample);
      if (known) views.push({ sample, known });
      if (!known && (n < 3 || !usable(n, sample.faces))) continue;
      const fits = new Map<number, number>();
      if (known)
        for (const [i, match] of matchers.entries()) {
          const count = match?.(sample);
          if (count) fits.set(i, count);
        }
      if (fits.size)
        readings.push({ time: sample.time, known, fits, weak: n === 2 && known < 7 && !!sample.faces[0].gridQuality });
      else {
        const primary = primaryView(n, sample);
        if (!primary) continue;
        // A masked high-order grid can still support a primary-face vote.
        // Compare that same view for everyone, even the candidates with no votes.
        if (!known) views.push({ sample: { ...sample, faces: [primary.face] }, known: primary.known });
        if (!allowPrimary) continue;
        const supplement = primaryReading(n, sample.time, primary, states);
        if (supplement) readings.push(supplement);
      }
    }
  const rank = (from: number, to: number, recovered?: number[]) => {
    const ranked = rankReadings(
      candidates,
      readings.filter((s) => s.time >= from && s.time <= to),
    );
    if (!n) return ranked;
    if (!recovered) {
      const scores = visualScores(n, views, from, to, states);
      // A soft visual match is worth at most 60%; only separated supporting
      // frames contribute the rest. Reserve 100% for a full six-face match.
      return ranked.map((m): Match => {
        const id = ids.get(m.candidate)!;
        if (!states[id] || (scores[id] == null && !m.frames)) return m;
        const support = m.frames / (m.frames + 2);
        const confidence = Math.min(99, Math.round(60 * (scores[id] ?? 0) + 40 * support));
        return { ...m, confidence };
      }).sort((a, b) => Number(b.consistent) - Number(a.consistent) ||
        (b.confidence ?? -1) - (a.confidence ?? -1) || b.frames - a.frames);
    }
    const { canonical } = cubeLayout(n);
    const target = canonical(recovered);
    const exact = new Set(candidates.filter((_, i) => {
      const candidate = states[i] && canonical(states[i]);
      return target && candidate?.every((c, k) => c === target[k]);
    }));
    return ranked.map((m) => ({ ...m, partial: false, consistent: exact.has(m.candidate), exact: exact.has(m.candidate),
      confidence: states[ids.get(m.candidate)!] && target ? (exact.has(m.candidate) ? 100 : 0) : undefined }))
      .sort((a, b) => Number(b.exact) - Number(a.exact));
  };
  return {
    rank,
    selectInspection(group: Inspection, duration: number) {
      const { inspection, start, candidate } = group,
        end = group.next ?? duration;
      const fallback = { range: { inspection, start, end }, time: group.bestTime ?? inspection, pendingStart: true };
      if (!n) return fallback;
      // Work entirely in the selected interval. Use absolute source times
      // again for seeking, rate checking and the user's subsequent edits.
      const clip = samples
        .filter((s) => s.time >= inspection && s.time < end)
        .map((s) => ({ ...s, time: s.time - inspection }));
      const firstTurn = firstLayerTurn(clip, n);
      const local = suggestRange(clip, end - inspection, n, normalizeTurns(candidate.moves), firstTurn ?? null);
      if (local.start <= 0 || local.end <= local.start) return fallback;
      const proposed = { inspection, start: inspection + local.start, end: Math.min(end, inspection + local.end) };
      // Moving the pickup time must never silently change the suggestion.
      const checked = recommendation(rank(inspection, proposed.start));
      if (checked?.candidate !== candidate || checked.bestTime == null) return fallback;
      return { range: proposed, time: checked.bestTime, pendingStart: firstTurn == null && !videoPickup(clip, n, 0, end - inspection) };
    },
    inspections() {
      // Separate attempts only across a sustained absence of ANY match.
      // A contradictory reading in the same group vetoes the recommendation.
      const groups: Reading[][] = [];
      for (const row of readings) {
        const group = groups.at(-1);
        if (!group || row.time - group.at(-1)!.time > 5) groups.push([row]);
        else group.push(row);
      }
      if (groups.length < 2) return [];
      // A brief 2x2 glimpse during the solve can coincide with an unrelated
      // scramble. Only trim trailing weak bursts too short to confirm any
      // candidate on their own, well separated from the previous evidence.
      const windows = groups.map((group) => {
        if (n !== 2) return group;
        let end = group.length;
        while (end > 1 && group[end - 1].weak) {
          let k = end - 1;
          while (k > 0 && group[k].time - group[k - 1].time <= 1.5 && group[k - 1].weak) k--;
          if (!k || group[k].time - group[k - 1].time <= 1.5 || group[end - 1].time - group[k].time >= 0.12) break;
          end = k;
        }
        return group.slice(0, end);
      });
      const picks = windows.map((group) => recommendation(rankReadings(candidates, group)));
      const found: Inspection[] = [];
      for (let i = 0; i < windows.length; i++) {
        let match = picks[i];
        if (!match) continue;
        const inspection = windows[i][0].time;
        // Long occlusion between inspection and setting the cube down can
        // split one attempt. Both groups and their entire union (including
        // any weak reads between them) must independently agree.
        const first = i;
        while (picks[i + 1]?.candidate === match.candidate) {
          const end = windows[i + 1].at(-1)!.time;
          if (end - inspection > inspectionWindow(n)) break;
          const union = groups
            .slice(first, i + 2)
            .flat()
            .filter((r) => r.time >= inspection && r.time <= end);
          const merged = recommendation(rankReadings(candidates, union));
          if (merged?.candidate !== match.candidate) break;
          match = merged;
          i++;
        }
        found.push({ ...match, inspection, start: windows[i].at(-1)!.time, next: groups[i + 1]?.[0].time });
      }
      // Long regrips of one puzzle are not a compilation of solves.
      return new Set(found.map((item) => item.candidate.moves)).size > 1 ? found : [];
    },
  };
}

export function rankScrambles(
  n: number,
  candidates: Candidate[],
  samples: Observation[],
  from: number,
  to: number,
): Match[] {
  const relevant = samples.filter((s) => s.time >= from && s.time <= to);
  return indexScrambles(n, candidates, relevant).rank(from, to);
}

export function recommendation(matches: Match[]) {
  const [first, next] = matches;
  if (first?.exact !== undefined) return first.exact && !next?.exact ? first : undefined;
  if (first?.consistent && first.frames >= 2 && !next?.consistent) return first;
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

export type Failure = "initial" | "gap" | "conflict" | "ambiguous" | "unfinished" | "interference" | "visibility" | "clarity" | NonNullable<RateCheck["failure"]>;
type VisualCheck = { failure?: Failure; time?: number; resolvedTurns: number };
export type Recognition = { moves: TimedMove[]; failure?: Failure; time?: number; visual?: VisualCheck };
export function recognize(
  n: number,
  scramble: string,
  samples: Observation[],
  range: Range,
  rate: RateCheck,
): Recognition {
  const blocked = { moves: [], failure: rate.failure, time: rate.time };
  if (rate.failure === "unknown-fps") return blocked;
  if (rate.failure && (!n || !scramble.trim() || !samples.length)) return blocked;
  if (!n || !scramble.trim() || !samples.length) return { moves: [], failure: "initial" };
  let initial: Cube;
  try {
    initial = prepareCube(n, normalizeTurns(scramble));
  } catch {
    return rate.failure ? blocked : { moves: [], failure: "initial" };
  }
  const tracking = range.execution == null ? range : { ...range, start: range.execution };
  const direct = track(initial, samples, tracking);
  const projected = n === 3 && direct.failure && !rate.failure && samples.some((s) => s.projection || s.hypotheses?.length)
    ? projectedTurns(facelets(initial), samples, tracking) : undefined;
  const result = projected || direct;
  if (!result.failure) {
    const replay = prepareCube(n, [normalizeTurns(scramble), ...result.moves.map((m) => m.move)].join(" "));
    if (!verifySolution(replay, result.moves)) {
      result.failure = "unfinished";
      result.time = range.end;
    }
  }
  // Diagnose the first visual break even on low-rate recordings. Never
  // publish an unverified prefix as a timeline, including on a rate failure.
  const visual = { failure: result.failure, time: result.time, resolvedTurns: projected && result.failure ? 0 : result.moves.length };
  if (rate.failure) return { ...blocked, visual };
  return result.failure ? { ...result, moves: [], visual } : result;
}

// A user-entered prefix is a new anchor. An exact continuation is kept in
// the editor for review and never changes the automatic recognition result.
export function resumeMoves(model: Cube, samples: Observation[], range: Range, lastTime: number) {
  if (lastTime < range.inspection || lastTime >= range.end) return [];
  return track(model, samples, range, lastTime).moves;
}

const maxGap = 0.25;
const pathLimit = 12;
type Path = { state: number[]; pose: Pose; pending: TimedMove[] };
type Choice = { state: number[]; pose: Pose; turn?: Turn };

// Enumerate the *whole* set, including no turn. An overflow means we cannot
// decide. Never drop the least likely option and declare the rest unique.
function choices(path: Path, sample: Observation, turns: Turn[], views: Pose[]) {
  const options: Choice[] = [];
  for (const pose of views) if (agrees(path.state, sample.faces, pose)) options.push({ state: path.state, pose });
  for (const turn of turns) {
    // Reject on the first measured mismatch before allocating up to 294
    // stickers for a candidate that will never become a path.
    let state: number[] | undefined;
    view: for (const pose of views) {
      for (const f of sample.faces) {
        const indices = pose.grids[(f.edge ?? -1) + 1];
        for (let i = 0; i < indices.length; i++)
          if (f.cells[i] >= 0 && f.cells[i] !== path.state[turn.map[indices[i]]]) continue view;
      }
      state ??= turn.map.map((i) => path.state[i]);
      options.push({ state, pose, turn });
      if (options.length > pathLimit) return options;
    }
  }
  return options;
}

// A small colour error on an occluded grid can leave exactly one legal
// turn even on a stationary puzzle. Check every rigid regrip, including
// poses different from the last observation. Only test the measured cells.
function tooCloseToStill(n: number, state: number[], faces: Observation["faces"], views: Pose[]) {
  if (n < 3 || faces[0].gridQuality == null) return false;
  let seen = 0;
  for (const f of faces) for (const c of f.cells) if (c >= 0 && ++seen >= 2 * n * n) return false;
  return views.some((pose) => {
    let changed = 0;
    for (const f of faces) {
      const indices = pose.grids[(f.edge ?? -1) + 1];
      for (const [i, color] of f.cells.entries())
        if (color >= 0 && color !== state[indices[i]] && ++changed >= 3) return false;
    }
    return true;
  });
}

function oppositeWindings(a: Choice, b: Choice) {
  const x = a.turn?.turn,
    y = b.turn?.turn;
  return (
    x &&
    y &&
    a.pose === b.pose &&
    x.axis === y.axis &&
    x.side === y.side &&
    x.width === y.width &&
    x.skip === y.skip &&
    Math.abs(x.quarter) === 1 &&
    x.quarter === -y.quarter
  );
}

// A single failed automatic fit can occur between two stationary frames.
// Only bridge it if BOTH neighbouring full views resolve to the identical
// pose and the next frame admits no legal turn. Never bridge a calibration,
// a hand signal, a clear contradictory reading or a cut.
function isolatedFit(
  n: number,
  path: Path,
  before: Observation,
  current: Observation,
  after: Observation | undefined,
  turns: Turn[],
  views: Pose[],
) {
  const face = current.faces[0];
  if (
    !after ||
    !face.gridQuality ||
    face.quality >= 0.68 ||
    current.faces.reduce((k, f) => k + f.cells.filter((c) => c >= 0).length, 0) >= n * n ||
    before.contacts?.length ||
    current.contacts?.length ||
    !(before.time < current.time && current.time < after.time) ||
    after.time - before.time > 0.08 + 1e-6
  )
    return false;
  for (const frame of [before, after]) {
    if (
      !usable(n, frame.faces) ||
      frame.faces.filter((f) => f.quality >= 0.75 && f.cells.filter((v) => v >= 0).length >= Math.ceil(n * n * 0.7))
        .length < 2 ||
      calibrate(n, path.state, frame.faces) !== path.pose
    )
      return false;
  }
  const next = choices(path, after, turns, views);
  return next.length === 1 && !next[0].turn;
}

function track(initial: Cube, samples: Observation[], range: Range, resumeFrom?: number): Recognition {
  const n = initial.size,
    moves: TimedMove[] = [],
    start = Math.max(range.start, resumeFrom ?? range.start);
  const fail = (failure: Failure, time: number): Recognition => ({ moves, failure, time });
  const state = facelets(initial),
    turns = turnTable(n),
    views = orientations(n);
  let previous: Observation | undefined, uncertainSince: number | undefined;
  let previousIndex = -1;
  let paths: Path[] = [];
  for (const [i, sample] of samples.entries()) {
    const { time, faces } = sample;
    if (
      time < Math.max(range.inspection, (resumeFrom ?? start) - (resumeFrom != null ? 0.025 : maxGap)) ||
      time > range.end
    )
      continue;
    if (!usable(n, faces)) continue;
    if (!previous || time <= start || (sample.parked && previous.parked && time - start < maxGap)) {
      if (!previous && time > start + 0.05) return fail("initial", start);
      const pose = calibrate(n, state, faces);
      if (pose) {
        previousIndex = i;
        previous = sample;
        paths = [{ state, pose, pending: [] }];
      } else if (previous && time >= start) return fail("conflict", time);
      continue;
    }
    if (time - previous.time > maxGap + 1e-6) return fail("gap", previous.time);
    if (uncertainSince !== undefined && time - uncertainSince > maxGap + 1e-6) return fail("ambiguous", uncertainSince);
    const next: Path[] = [];
    for (const path of paths) {
      let options = choices(path, sample, turns, views);
      if (options.length > pathLimit) return fail("ambiguous", uncertainSince ?? time);
      if (faces.length < 2 && (paths.length !== 1 || options.length > 1))
        return fail("ambiguous", time);
      // Hand evidence is valid only between consecutive decoded frames from
      // one known pose. It cannot select the layer or resolve a regrip.
      const first = options[0],
        second = options[1];
      if (
        paths.length === 1 &&
        first?.turn &&
        previous === samples[i - 1] &&
        previous.contactTime === time &&
        (!second || (options.length === 2 && oppositeWindings(first, second)))
      ) {
        const direction = handDirection(previous, path.pose, initial, first.turn.turn);
        if (!second && direction < 0) return fail("conflict", time);
        if (second && direction) options = [direction < 0 ? second : first];
      }
      // Stop the whole decision, never discard one of several histories
      // because another path happens to change more visible stickers.
      if (paths.length === 1 && options.length === 1 && options[0].turn &&
          (faces.length < 2 || tooCloseToStill(n, path.state, faces, views))) {
        // A thin view is acceptable only for a unique state transition AND
        // an independent, unique camera-relative sticker permutation. Never
        // substitute flow, eliminate an alternative or assume a regrip here.
        if (second || first.pose !== path.pose) return fail("ambiguous", time);
        const match = corroborateTurn(n, samples, previousIndex, i);
        if (!match?.stickers || match.stickers.explained < 2 ||
            absoluteTurn(n, match.move, path.pose)?.move !== first.turn?.move)
          return fail("ambiguous", time);
      }
      for (const { state, pose, turn } of options) {
        if (next.length >= pathLimit) return fail("ambiguous", uncertainSince ?? time);
        const pending = turn ? [...path.pending, { time, move: turn.move }] : path.pending;
        if (initial.turns.length + moves.length + pending.length > 1500) return fail("gap", time);
        next.push({ state, pose, pending });
      }
    }
    if (!next.length) {
      if (
        paths.length === 1 &&
        previous === samples[i - 1] &&
        samples[i + 1]?.time <= range.end &&
        isolatedFit(n, paths[0], previous, sample, samples[i + 1], turns, views)
      )
        continue;
      return fail("conflict", time);
    }
    // Retain different histories even if they reach the same cube. Only
    // further observations may eliminate a path, never the solved-state test.
    if (next.length === 1) {
      moves.push(...next[0].pending);
      next[0].pending = [];
      uncertainSince = undefined;
    } else uncertainSince ??= time;
    paths = next;
    previousIndex = i;
    previous = sample;
  }
  if (!previous) return fail("initial", start);
  if (uncertainSince !== undefined) return fail("ambiguous", uncertainSince);
  if (range.end - previous.time > maxGap + 1e-6) return fail("gap", previous.time);
  if (previous.faces.length < 2) return fail("unfinished", previous.time);
  return { moves };
}

export function suggestRange(
  samples: Observation[], duration: number, n: number, scramble?: string,
  firstTurn: number | null = firstLayerTurn(samples, n) ?? null,
): Range {
  const clear = samples.filter((s) => usable(n, s.faces));
  const range = { inspection: 0, start: 0, end: duration };
  const pickup = n >= 4 ? overheadPickup(samples, n, duration) : n === 3 && samples.some((s) => s.projection || s.closeSide) ? videoPickup(samples, n, 0, duration) : undefined;
  if (pickup) {
    const end = pickup.end ?? motionBounds(samples, pickup.start, duration, n, pickup.start)?.end ?? duration;
    return { inspection: 0, start: pickup.start, end };
  }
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
    const matched = clear.filter((s) => {
      if (s.time >= range.end) return false;
      if (n === 2 && !evidenceCount(n, s)) return false;
      if (calibrate(n, state, s.faces)) return true;
      // Use a well observed primary face for timing if the projected side
      // is covered. The tracker still requires a full pose calibration.
      return (
        n >= 3 &&
        s.faces.length > 1 &&
        !!s.faces[0].gridQuality &&
        s.faces[0].cells.filter((c) => c >= 0).length >= Math.max(7, Math.ceil(n * n * 0.65)) &&
        !!calibrate(n, state, [s.faces[0]])
      );
    });
    let last = matched[0]?.time;
    if (last != null) {
      let reacquired: number | undefined;
      for (const s of matched) {
        if (s.time - last > 5) break;
        if (s.time - last > 1.5) {
          // A hand may cover the cube before pickup. Re-anchor only after
          // sustained evidence of the same scramble within this inspection.
          if (!evidenceCount(n, s)) continue;
          if (reacquired === undefined || s.time - reacquired > 1.5) reacquired = s.time;
          if (s.time - reacquired < 0.12) continue;
        }
        reacquired = undefined;
        last = s.time;
      }
      // Long occlusions during inspection can split a short early glimpse
      // from a much clearer parked cube. Require a continuous series of
      // real measured grids before reopening that window.
      let run = 0,
        first = 0,
        previous = -Infinity;
      for (const s of matched) {
        // Allow the timer setup immediately after the candidate window.
        // Only a previously identified scramble can extend this estimate.
        if (s.time > inspectionEnd(n, range) + 3) break;
        if (!s.faces[0].gridQuality) continue;
        if (s.time - previous > 0.15) {
          run = 0;
          first = s.time;
        }
        previous = s.time;
        if (++run >= 5 && s.time - first >= 0.16) last = Math.max(last, s.time);
      }
      if (last < range.end - 0.25 && last > matched[0].time) {
        const bounds = motionBounds(samples, last, range.end, n, inspectionEnd(n, range));
        range.start = last;
        if (bounds) {
          Object.assign(range, bounds);
          const anchor = matched.find((s) => s.time === last)!;
          range.end = placement(samples, n, range.start, range.end, anchor);
        }
      }
    }
  }
  // A scramble match and timer pickup can bound the search, but neither
  // may move a measured first layer turn back into inspection.
  if (firstTurn != null && firstTurn < duration) {
    range.start = firstTurn;
    if (range.end <= firstTurn) range.end = duration;
    const bounds = motionBounds(samples, firstTurn, range.end, n, firstTurn);
    if (bounds && bounds.end > firstTurn) range.end = bounds.end;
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
  if (
    sample &&
    Math.abs(sample.time - time) <= 0.05 &&
    (!minQuality || sample.faces[0]?.quality >= minQuality)
  )
    return sample;
}
