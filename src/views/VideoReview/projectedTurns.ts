import { faceFit, faceTrack } from "./faceTrack";
import { handUsage } from "./handUsage";
import { cubeLayout } from "./cubeLayout";
import { liftEvidence } from "./liftEvidence";
import { layerOf, turnTable } from "./turnEvidence";
import { errors, evidence, fit, followPatch, identity, withinWindow, type Frame, type Path, type Read } from "./projectedEvidence";
import { bandPaths } from "./bandSearch";
import { anchor, bridge } from "./windowSearch";
import type { Range, Recognition, TimedMove } from "./recognition";
import type { Observation } from "./vision";

// A small continuity prior for intact cubies. A whole solved edge/corner
// is worth much less than one observed sticker. Never assume the solver's
// cross colour, an algorithm, a particular grip, or even a solved ending.
function blocks(initial: number[], weight: number) {
  const { edges, corners } = cubeLayout(3);
  const target = initial.map((_, i) => initial[9 * Math.floor(i / 9) + 4]);
  return (state: number[], map: number[]) => {
    let count = 0;
    for (const [i, j] of edges) if (state[map[i]] === target[i] && state[map[j]] === target[j]) count++;
    for (const [i, j, k] of corners)
      if (state[map[i]] === target[i] && state[map[j]] === target[j] && state[map[k]] === target[k]) count++;
    return count * weight;
  };
}

type Link = { path: Path; turn: number; score: number };

// Keep conventional grids as an independent proposal generator. As before,
// their weaker fit is discounted. All proposals are finally scored by fit(),
// with just one measurement per PTS regardless of the number of proposals.
function conventional(state: number[], map: number[], { rigid, local }: Frame) {
  const a = rigid ? rigid.values[errors(state, map, rigid)] : 0;
  const b = local ? local.values[errors(state, map, local)] : 0;
  return Math.max(a, b) + 0.55 * Math.min(a, b);
}

type SearchOptions = { fast?: boolean; windows?: boolean; lifted?: boolean; faces?: string; lock?: Map<Frame, Read[]> };

// Compare no move and each admissible permutation at every source PTS.
// A regrip only changes the maximizing pose. Limit a single corrupted grid's
// influence; later observations can resolve several competing histories.
function search(initial: number[], frames: Frame[], { fast, windows, lifted, faces, lock }: SearchOptions = {}) {
  let saved: Path[] = [], start = -1;
  const turns = turnTable(3, lifted).filter((t) => !faces || faces.includes(t.move[0]));
  const layers = turns.map(t => layerOf(t.move));
  const prior = blocks(initial, lifted ? 0.025 : lock ? 0.02 : faces ? 0.008 : fast ? 0.035 : 0.058);
  // Consecutive turns branch almost twice as often as the ordinary track.
  // Keep the extra alternatives until another face becomes visible.
  const beamWidth = lifted ? 1024 : lock ? 250 : faces ? 256 : windows ? 384 : fast ? 512 : 260;
  const minSpacing = fast && !lock ? 0.025 : 0.05, sameLayer = fast ? 0.12 : 0.2;
  const moveCost = lifted ? 1.5 : lock ? 6 : faces ? 0.45 : fast ? 1 : 3.6, layerCost = lifted ? 3.5 : lock ? 1.5 : faces ? 0.1 : fast ? 1.7 : 2;
  let pool: Path[] = [{ state: initial, score: 0, moves: [], tied: false }];
  for (const [index, frame] of frames.entries()) {
    if (!frame.reads.length && (windows || (faces && !frame.pulse))) continue;
    const grids = lock?.get(frame);
    const scoreFrame = grids ? (s: number[], map: number[], f: Frame) => faceFit(s, map, f, grids) : windows || lock ? fit : conventional;
    const links: Link[] = [];
    const boundary = windows && anchor(frame);
    if (boundary && start >= 0 && (!lifted || frames.slice(start + 1, index).some(f => !f.reads.length))) {
      for (const path of bridge(saved, frames, start, index, { moveCost, layerCost, minSpacing, sameLayer, prior, lifted }))
        links.push({ path, turn: -1, score: path.score });
    }
    for (const path of pool) {
      const { state, score, moves } = path;
      const still = scoreFrame(state, identity, frame);
      links.push({ path, turn: -1, score: score + still + prior(state, identity) });
      const previous = moves.at(-1), elapsed = frame.time - (previous?.time ?? -Infinity);
      if (elapsed < minSpacing) continue;
      const recent = moves.slice(-4).map((m) => layerOf(m.move));
      for (let i = 0; i < turns.length; i++) {
        const { move, map } = turns[i];
        if (layers[i] === recent.at(-1) && elapsed < sameLayer - 1e-6) continue;
        const value = scoreFrame(state, map, frame), half = move.endsWith("2") ? 0.45 : 0;
        if (lifted ? value < still - 0.9 : value - half <= still - (faces ? 2.5 : 1)) continue;
        const penalty = moveCost + half + (turns[i].turn.skip ? 1 : 0) + (recent.includes(layers[i]) ? 0 : layerCost)
          - (windows ? (lifted ? 0.65 : 0.55) * frame.pulse : 0);
        links.push({ path, turn: i, score: score + value - penalty + prior(state, map) });
      }
    }
    links.sort((a, b) => b.score - a.score);
    const unique = new Map<string, Path>();
    for (const { path, turn, score } of links) {
      const t = turns[turn];
      const state = t ? t.map.map((i) => path.state[i]) : path.state;
      const key = String.fromCharCode(...state);
      const known = unique.get(key);
      if (known && known.score - score > 1e-7) continue;
      const moves = t ? [...path.moves, { time: frame.time, move: t.move }] : path.moves;
      if (known) {
        // A tie in timing is harmless. A tie in move order is not.
        if (path.tied || moves.length !== known.moves.length || moves.some((m, i) => m.move !== known.moves[i].move))
          known.tied = true;
      } else unique.set(key, { state, score, moves, tied: path.tied });
      if (unique.size >= beamWidth) break;
    }
    pool = [...unique.values()];
    if (boundary) { saved = pool; start = index; }
  }
  const [best, second] = pool;
  if (second && best.score - second.score < 1e-7) best.tied = true;
  return best;
}

// Re-evaluate the complete histories against the same measurements. The
// rigid-only beam protects against an incorrect side grid; the combined
// beam can see an exposed face when a finger obscures the silhouette.
function evaluate(initial: number[], moves: TimedMove[], frames: Frame[], moveCost: number) {
  let state = initial, step = 0, score = 0;
  const turns = turnTable(3, true);
  return frames.map((frame) => {
    const move = moves[step];
    const turn = move?.time === frame.time ? turns.find((t) => t.move === move.move) : undefined;
    const before = state;
    if (turn) {
      state = turn.map.map((i) => before[i]);
      step++;
      score -= moveCost;
    }
    const value = fit(state, identity, frame);
    score += value;
    return { frame, turn, before, state, step, score, value };
  });
}

// Same-axis pairs have the same endpoint in either order. On the same
// face they can even collapse into one turn or none. Score the intervening
// images against the best timing of these alternatives, without priors.
function unsupportedPair(rows: ReturnType<typeof evaluate>) {
  let previous = -1;
  for (const [i, { turn, state }] of rows.entries()) {
    if (!turn) continue;
    const start = previous;
    previous = i;
    if (start < 0) continue;
    const first = rows[start];
    if (first.turn?.turn.axis !== turn.turn.axis) continue;
    const swapped = layerOf(first.turn.move) !== layerOf(turn.move) ? turn.map.map((k) => first.before[k]) : undefined;
    // Compare both orders under the same timing freedom. Each ordering
    // of two distinct faces visits its intermediate state for at least a
    // source PTS (possibly fully occluded). Collapsing two turns on one
    // face, on the other hand, can skip the middle state altogether.
    const interval = rows.slice(start, i).map((row) => row.frame);
    function alignment(frames: Frame[], intermediate?: number[]) {
      let before = 0, middle = -Infinity, after = -Infinity;
      for (const frame of frames) {
        after = Math.max(intermediate ? middle : before, after) + fit(state, identity, frame);
        if (intermediate) middle = Math.max(before, middle) + fit(intermediate, identity, frame);
        before += fit(first.before, identity, frame);
      }
      return Math.max(intermediate ? middle : before, after);
    }
    let gain = alignment(interval, first.state) - alignment(interval, swapped);
    if (swapped && start && Math.abs(gain) <= 1e-7 && withinWindow(first.frame, rows[i].frame)) {
      const tracked = followPatch(first.before, rows[start - 1].frame, interval);
      gain = alignment(tracked, first.state) - alignment(tracked, swapped);
    }
    if (gain <= 1e-7) return first.frame.time;
  }
}

// An unobserved turn can get a higher prior than staying still. Reject it
// unless omitting just that permutation makes the following frames worse,
// independent of both the search priors and the eventual six-face check.
function unsupported(rows: ReturnType<typeof evaluate>) {
  for (const [i, row] of rows.entries()) {
    if (!row.turn) continue;
    let alternative = row.before, gain = 0;
    for (let j = i; j < rows.length; j++) {
      const { frame, turn, value } = rows[j];
      if (!withinWindow(row.frame, frame)) break;
      if (j !== i && turn) alternative = turn.map.map((k) => alternative[k]);
      gain += value - fit(alternative, identity, frame);
    }
    if (gain < 2) return row.frame.time;
  }
}

// Beam pruning can place a transition on the first barely readable grid.
// Fit the timestamps again on both sides, including grids skipped by the
// proposal beam. Anchor each edit to the original source PTS, not to the
// previous edit, so repeated passes cannot drift across a long occlusion.
function align(rows: ReturnType<typeof evaluate>, netCost = 0) {
  const steps = rows.flatMap(({ turn, before, state }, at) => turn ? [{ turn, before, state, at, origin: at }] : []);
  const table = turnTable(3, true);
  const stamp = (i: number) => rows[i].frame;
  const allowed = (i: number, origin: number) => withinWindow(stamp(Math.min(i, origin)), stamp(Math.max(i, origin))) &&
    (i === origin || stamp(i).reads.length || stamp(i).pulse > 0);
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (let k = 0; k < steps.length; k++) {
      const a = steps[k], b = steps[k + 1];
      const left = steps[k - 1]?.at ?? -1, right = b?.at ?? rows.length;
      let gain = 0, best = -Infinity, at = a.at;
      for (let j = Math.max(left + 1, a.origin - 30); j < Math.min(right, a.origin + 31); j++) {
        const f = stamp(j);
        if (allowed(j, a.origin) && (left < 0 || f.time - stamp(left).time >= 0.025) &&
            (!b || stamp(right).time - f.time >= 0.025) &&
            (gain > best + 1e-7 || (Math.abs(gain - best) < 1e-7 && j === a.at))) {
          best = gain;
          at = j;
        }
        gain += fit(a.before, identity, f) - fit(a.state, identity, f);
      }
      if (a.at !== at) { a.at = at; changed = true; }
      if (!b || a.turn.turn.axis !== b.turn.turn.axis || !withinWindow(stamp(at), stamp(b.at))) continue;
      // Opposite layers commute, so only the intervening images can decide
      // their order. On a single layer compare the split with one net turn.
      const opposite = layerOf(a.turn.move) !== layerOf(b.turn.move);
      const swap = b.turn.map.map((i) => a.before[i]);
      let delta = 0, split = 0, peak = 0, cut = at;
      for (let j = at; j < b.at; j++) {
        const f = stamp(j), middle = fit(a.state, identity, f);
        if (opposite) delta += fit(swap, identity, f) - middle;
        else {
          const after = fit(b.state, identity, f);
          delta += after - middle;
          split += fit(a.before, identity, f) - after;
          if (split > peak + 1e-7 && allowed(j + 1, b.origin)) { peak = split; cut = j + 1; }
        }
      }
      if (opposite && delta > 1e-7) {
        [a.turn, b.turn] = [b.turn, a.turn];
        a.state = b.before = swap;
        changed = true;
      } else if (!opposite && delta + peak >= -1e-7) {
        const net = table.find((t) => t.map.every((s, i) => s === a.turn.map[b.turn.map[i]]));
        if (net) steps.splice(k, 2, { ...a, at: cut, origin: cut, turn: net, state: b.state });
        else steps.splice(k, 2);
        k--;
        changed = true;
      }
    }
    if (!changed) break;
  }
  // A short excursion on a layer and back can surround a turn on the
  // opposite layer. Neither pair alone can be collapsed. Only substitute
  // an exactly equivalent permutation when even the best intermediate
  // evidence fails to pay for the two extra moves. Never choose an order
  // between distinct commuting turns using the endpoint.
  for (let k = 0; netCost && k + 2 < steps.length; k++) {
    const [a, b, c] = steps.slice(k, k + 3);
    if (a.turn.turn.axis !== b.turn.turn.axis || a.turn.turn.axis !== c.turn.turn.axis || !withinWindow(stamp(a.at), stamp(c.at))) continue;
    const net = table.find(t => t.map.every((s, i) => s === a.turn.map[b.turn.map[c.turn.map[i]]]));
    if (!net) continue;
    let delta = 0, split = 0, peak = 0, cut = a.at;
    for (let j = a.at; j < c.at; j++) {
      const f = stamp(j), after = fit(c.state, identity, f);
      delta += fit(j < b.at ? a.state : b.state, identity, f) - after;
      split += fit(a.before, identity, f) - after;
      if (split > peak && allowed(j + 1, c.origin)) { peak = split; cut = j + 1; }
    }
    if (delta - peak < 2 * netCost) steps.splice(k, 3, { ...a, at: cut, turn: net, state: c.state });
  }
  return steps.map(({ at, turn }) => ({ time: stamp(at).time, move: turn.move }));
}

function conventionalGrid(frame: Frame) {
  const full = (r?: Read) => r && r.sides && r.colours.length >= 6 ? r : undefined;
  const rigid = full(frame.rigid), local = full(frame.local);
  if (rigid || local) return { ...frame, rigid, local };
}

// A sticker hidden throughout inspection can reappear several turns into
// the pickup. Independently track every legal completion. The opening is
// bounded and excludes the finish; only return an initial state, never a
// prescribed prefix for the subsequent full-length tracking pass.
export function trackedOpening(states: number[][], samples: Observation[], start: number, end: number) {
  const until = Math.min(start + 2, end - 1);
  if (until <= start) return;
  const frames: Frame[] = [], classic: Frame[] = [];
  for (const [i, s] of samples.entries()) {
    if (s.time < start - 1e-6 || s.time > until) continue;
    const prev = frames.at(-1)?.time;
    if (s.time - (prev ?? start) > 0.09 || (prev != null && s.time <= prev)) return;
    const f = evidence(samples, i, states[0]); // All completions share the fixed centres.
    frames.push(f);
    const grid = conventionalGrid(f);
    if (grid) classic.push(grid);
  }
  if (classic.length < 6) return;
  const ranked = states.map((initial) => {
    const path = search(initial, classic, { fast: true });
    const rows = evaluate(initial, path.moves, frames, 1.5);
    return { initial, path, rows, score: rows.at(-1)!.score };
  }).sort((a, b) => b.score - a.score);
  const [{ initial, path, rows, score }, second] = ranked;
  if (path.tied || path.moves.length < 2 || score - second.score < 3 || unsupportedPair(rows) != null || unsupported(rows) != null) return;
  // Compare the SAME permutation history and same grid, not just scores
  // from different beams. Every distinguishing read must exclude all rivals.
  const rivals = ranked.slice(1).map((p) => evaluate(p.initial, path.moves, frames, 0));
  let last: Frame | undefined;
  const times: number[] = [];
  for (const [i, { frame, state, step }] of rows.entries()) {
    if (last && !withinWindow(last, frame)) return;
    const exact = frame.reads.filter((r) => r.sides >= 2 && r.weight >= 0.45 && r.colours.length >= 12 && !errors(state, identity, r));
    if (!exact.length) continue;
    if (!last && (step || frame.time > start + 0.1)) return;
    last = frame;
    if (step && exact.some((r) => rivals.every((other) => errors(other[i].state, identity, r)))) times.push(frame.time);
    if (times.length >= 3 && times.at(-1)! - times[0] >= 0.06) return initial;
  }
}

// After a run of unambiguous multi-face matches, the hands can hide
// every side except one even though parts of the grid remain visible.
// Detect loss of lock on the observations, not on the cube's end state.
function lostTrack(rows: ReturnType<typeof evaluate>) {
  let last = -1, streak = 0, moving = 0, visible = 0, restart = -1;
  for (const [i, { frame, state }] of rows.entries()) {
    if (!frame.reads.some((r) => r.sides >= 2 && r.weight >= 0.4 && r.colours.length >= 9 && !errors(state, identity, r))) {
      if (frame.pulse > 0.35) moving++;
      if (frame.reads.length) visible++;
      continue;
    }
    if (streak >= 2 && frame.time - rows[last].frame.time >= 0.7 &&
        moving > (i - last) * 0.5 && visible > (i - last) * 0.75) restart = last;
    streak = i === last + 1 ? streak + 1 : 1;
    last = i;
    moving = visible = 0;
  }
  return restart;
}

// A small beam per grip prevents one nearly uniform face from consuming
// all the alternatives. Include all eight choices of one side per axis.
// These are cheap proposals only: the unrestricted beams stay in the race.
function reopen(path: Path, initial: number[], frames: Frame[]) {
  const rows = evaluate(initial, path.moves, frames, 1.5);
  const at = lostTrack(rows);
  if (at < 0 || frames.at(-1)!.time - frames[at].time > 3) return [];
  const { step, state } = rows[at];
  const prefix = path.moves.slice(0, step), suffix = frames.slice(at + 1);
  const options: Path[] = [];
  for (const x of "RL") for (const y of "UD") for (const z of "FB") {
    const next = search(state, suffix, { fast: true, faces: x + y + z });
    options.push({ ...next, moves: prefix.concat(next.moves) });
  }
  options.push(...bandPaths({ state, moves: prefix, score: 0, tied: false }, frames, at));
  return options;
}

// This is a fallback for noisy native 3x3 frames, not an editor or a solver.
// Do not select a runner-up because it solves the cube. The caller separately
// checks the winning path's terminal state and undoes every permutation.
export function projectedTurns(initial: number[], samples: Observation[], range: Range): Recognition | undefined {
  const { inspection, start, end } = range;
  const anchors = new Set<number>();
  const observations: Frame[] = [], classic: Frame[] = [];
  let seen = start, last = -Infinity;
  for (const [i, s] of samples.entries()) {
    if (s.time < inspection || s.time > end || (s.time < start - 1e-6 && anchors.size >= 2)) continue;
    const frame = evidence(samples, i, initial);
    if (s.time <= start + 0.1 && frame.reads.some((r) => r.projected && r.weight >= 0.34 && r.sides &&
        r.colours.length + r.sides >= 10 && r.poses.filter((pose) => pose.every((k, j) => initial[k] === r.colours[j])).length === 1))
      anchors.add(Math.floor(s.time * 15));
    if (s.time < start - 1e-6) continue;
    // Losing the silhouette is not a decoder gap. Keep all intervening
    // PTS for motion and enforce the 30-frame limit on matched grids below.
    const previousPTS = observations.at(-1)?.time ?? start;
    if (s.time - previousPTS > 0.09) return { failure: "gap", time: previousPTS, moves: [] };
    if (s.box || s.projection || s.hypotheses?.length) seen = s.time;
    frame.time = Math.max(start, s.time);
    observations.push(frame);
    if (s.time - last < 0.025) continue;
    const grid = conventionalGrid(frame);
    if (!grid) continue;
    classic.push(grid);
    last = s.time;
  }
  const tracked = liftEvidence(initial, samples, observations);
  const frames = tracked ?? observations;
  const primary = classic.filter((f) => f.rigid).map((f) => ({ ...f, local: undefined }));
  const readable = frames.filter((f) => f.reads.some((r) => r.sides && r.colours.length >= 6));
  if (anchors.size < 2 || readable.length < 6 || readable.length > 1500 || end - seen > 0.45) return;
  const usage = handUsage(samples, start, end);
  const fast = !!tracked || (usage?.event === "333" && usage.both >= 0.35);
  const paths = [search(initial, frames, { fast, windows: true, lifted: !!tracked })];
  if (!tracked && primary.length >= 6) paths.push(search(initial, primary));
  if (!tracked && classic.some((f) => f.local)) paths.push(search(initial, classic));
  if (!tracked && fast && classic.length) {
    const path = search(initial, classic, { fast: true });
    paths.push(path);
    if (!path.tied) paths.push(...reopen(path, initial, frames));
    const track = range.execution == null ? undefined : faceTrack(initial, samples, frames);
    if (track) {
      const suffix = frames.slice(track.from);
      const prefix = search(initial, classic.filter(f => f.time < suffix[0].time), { fast: true });
      if (!prefix.tied) for (const lock of track.rotations) {
        const next = search(prefix.state, suffix, { fast: true, lock });
        paths.push({ ...next, moves: prefix.moves.concat(next.moves) });
      }
    }
  }
  const candidates = paths.map((path) => {
    let rows = evaluate(initial, path.moves, frames, fast ? 1.5 : 4);
    if (fast && !path.tied) {
      path = { ...path, moves: align(rows, range.execution == null ? 0 : 1.5) };
      rows = evaluate(initial, path.moves, frames, 1.5);
    }
    const unsupportedAt = unsupportedPair(rows) ?? unsupported(rows);
    return { ...path, rows, unsupportedAt, score: rows.at(-1)!.score };
  }).sort((a, b) => b.score - a.score);
  // Reject unsupported histories before comparing their scores. A fit on
  // a noisy extra grid can win by adding a turn with no lasting evidence.
  // The solved status of the candidate is deliberately not inspected here.
  const supportedPaths = candidates.filter((p) => !p.tied && p.unsupportedAt == null);
  const [best, other] = supportedPaths.length ? supportedPaths : candidates;
  const { moves, rows } = best;
  if (best.tied || (other && best.score - other.score < 1e-7 &&
      (moves.length !== other.moves.length || moves.some((m, i) => m.move !== other.moves[i].move))))
    return { failure: "ambiguous", time: end, moves: [] };
  if (!moves.length) return { failure: "unfinished", time: end, moves: [] };
  let supported = 0, previous = start, terminal = false, lastMatch = frames[0];
  for (const { frame, state, step } of rows) {
    const matches = frame.reads.filter((r) => r.sides && r.colours.length >= 6 && r.weight >= 0.25 &&
      errors(state, identity, r) <= r.colours.length * 0.25);
    if (!matches.length) continue;
    if (!withinWindow(lastMatch, frame)) return { failure: "gap", time: previous, moves: [] };
    previous = frame.time;
    lastMatch = frame;
    supported++;
    if (step === moves.length && frame.time >= end - 0.6 && matches.some((r) => r.projected && r.sides >= 2 &&
      (r.colours.length >= 10 || (r.colours.length === 9 && !errors(state, identity, r))))) terminal = true;
  }
  if (supported < readable.length * 0.45 || end - previous > 0.6 || !terminal)
    return { failure: "visibility", time: previous, moves: [] };
  const time = best.unsupportedAt;
  if (time != null) return { failure: "ambiguous", time, moves: [] };
  return { moves };
}
