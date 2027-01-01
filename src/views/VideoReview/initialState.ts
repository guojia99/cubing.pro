import { pieceGroup, possible, type Group } from "./pieceConstraints";
import { cubeLayout, parity } from "./cubeLayout";
import { stableInspection } from "./inspectionCheck";
import { orientations, usable, validGrids } from "./pose";
import { sameGrid, turnTable } from "./turnEvidence";
import { trackedOpening } from "./projectedTurns";
import type { Observation } from "./vision";

type Failure = "no-start" | "insufficient" | "ambiguous" | "conflict" | "limit";
export type InitialState = { readings: number; marked: number; filtered: number } & (
  | { status: Failure; state?: undefined; measured?: undefined }
  | { status: "unique"; state: number[]; measured: number; opening?: boolean }
);
type Patch = [number, number][];

// A flat patch of background can pass a single-face grid check, especially
// on 2x2. Prefer repeated corners from distinct views when available. Keep
// every side reading in those views: contradictory sides must fail assembly.
function inspectionViews(n: number, stable: Observation[]) {
  const last = new Map<string, Observation>();
  const repeated = new Set<Observation>();
  const anchors = new Set<string>();
  for (const reading of stable) {
    const { faces, time } = reading;
    if (faces.length !== 3 || faces[0].cells.some((c) => c < 0)) continue;
    const known = faces.flatMap((f) => f.cells.filter((c) => c >= 0));
    if (known.length < 2.25 * n * n || new Set(known).size < 4) continue;
    const anchor = faces[0].cells.join();
    const key = `${anchor}:${faces.slice(1).map((f) => f.edge).sort().join()}`;
    const prev = last.get(key);
    if (prev && time - prev.time <= 0.5) {
      repeated.add(prev);
      repeated.add(reading);
      anchors.add(anchor);
    }
    last.set(key, reading);
  }
  return anchors.size >= 2 ? [...repeated] : stable;
}

type Details = Pick<InitialState, "readings" | "marked" | "filtered">;

// Centre colours anchor the coordinate system. Seed it with multi-centre
// views; only let a one-centre view vote when its roll is distinguishable
// from the other three by independently measured non-centre stickers.
function inspectionConsensus(samples: Observation[], from: number, start: number, groups: Group[], alternatives: boolean, minVotes = 2) {
  const { solved } = cubeLayout(3);
  const readings: { time: number; choices: Patch[] }[] = [];
  for (const { time, faces, projection, hypotheses } of samples) {
    if (time < from || time >= start) continue;
    const other = alternatives ? hypotheses?.filter((q) => !q.layer && q.score >= 6).map((q) => q.faces) : [];
    for (const grids of [faces[0]?.quality >= 0.62 && faces, projection && projection.score >= 5.2 && projection.faces, ...(other ?? [])]) {
      if (!grids || !validGrids(3, grids)) continue;
      // The far row of a nearly edge-on side often samples the rim instead.
      const cells = grids.flatMap((f) => f.cells.flatMap((c, i) =>
        c < 0 || f.occluded?.includes(i) || (i >= 6 && f.edge != null && (f.gridQuality ?? 1) < 0.4) ? [] :
        [{ grid: (f.edge ?? -1) + 1, i, c }]));
      if (cells.length < 9 || new Set(cells.map(({ c }) => c)).size < 4 || !cells.some(({ i }) => i === 4)) continue;
      const choices: Patch[] = [];
      for (const pose of orientations(3)) {
        if (cells.some(({ grid, i, c }) => i === 4 && solved[pose.grids[grid][4]] !== c)) continue;
        const patch: Patch = cells.map(({ grid, i, c }) => [pose.grids[grid][i], c]);
        const state = solved.map(() => -1);
        for (const [k, c] of patch) state[k] = c;
        if (possible(groups, state)) choices.push(patch);
      }
      if (choices.length) readings.push({ time, choices });
    }
  }
  let known = solved.map(() => -1);
  const accepted = new Set<number>();
  for (let pass = 0; pass < 4; pass++) {
    accepted.clear();
    // Both grids use the same pixels. At most one vote per source time
    // per cell. Disagreement between the two fits makes that vote unknown.
    const votes = solved.map(() => new Map<number, number>());
    for (const { time, choices } of readings) {
      const ranked = choices.map((patch) => {
        let right = 0, wrong = 0;
        for (const [k, c] of patch) if (k % 9 !== 4 && known[k] >= 0) {
          if (known[k] === c) right++;
          else wrong++;
        }
        return { patch, right, wrong, score: right - 3 * wrong };
      }).sort((a, b) => b.score - a.score);
      const [best, second] = ranked;
      if (second && (best.score < 4 || best.score - second.score < 3)) continue;
      if (best.wrong >= 2 && best.wrong > best.right * 0.15) continue;
      accepted.add(time);
      for (const [k, c] of best.patch) {
        const before = votes[k].get(time);
        votes[k].set(time, before == null || before === c ? c : -1);
      }
    }
    const next = votes.map((row) => {
      const counts = [0, 0, 0, 0, 0, 0];
      for (const c of row.values()) if (c >= 0) counts[c]++;
      const peak = Math.max(...counts);
      return peak >= minVotes && peak >= counts.reduce((sum, count) => sum + count, 0) * 0.68 ? counts.indexOf(peak) : -1;
    });
    if (next.every((c, k) => c === known[k])) break;
    known = next;
  }
  const patch: Patch = [];
  known.forEach((c, k) => { if (c >= 0) patch.push([k, c]); });
  return { patch, readings: accepted.size };
}

// A finger can hide the centre for the entire time a face is visible.
// Keep only the intersection of a repeated grid, with *all* possible
// orientations. Let the piece constraints resolve its position, if unique.
function repeatedFaces(samples: Observation[], from: number, start: number) {
  const readings = [];
  for (const [i, s] of samples.entries()) {
    const face = s.faces[0];
    if (s.time < from || s.time >= start || !face || face.cells[4] >= 0 || face.quality < 0.7 || !validGrids(3, [face])) continue;
    for (let j = i - 1; j >= 0 && samples[j].time >= Math.max(from, s.time - 0.15); j--) {
      const prev = samples[j].faces[0];
      if (!prev || samples[j].time >= s.time || prev.quality < 0.7 || !sameGrid(face, prev) ||
          prev.cells.some((c, k) => c >= 0 && face.cells[k] >= 0 && face.cells[k] !== c)) continue;
      const cells = face.cells.map((c, k) => prev.cells[k] === c && !prev.occluded?.includes(k) &&
        !face.occluded?.includes(k) ? c : -1);
      const seen = cells.filter((c) => c >= 0);
      if (seen.length < 6 || new Set(seen).size < 4) continue;
      readings.push({ faces: [{ ...face, cells }] });
      break;
    }
  }
  return readings;
}

// Do not fill unknown inspection cells from the end of the solve. If the
// inspection left a small, *exhaustive* set of legal states, the first one
// or two layer turns may expose the hidden stickers. Every visible cell must
// match; the opening moves are not carried over to the independent tracker.
const maxInitialStates = 12;
function distinguishOpening(states: number[][], samples: Observation[], start: number, end: number) {
  const turns = turnTable(3);
  type Opening = {
    index: number;
    state: number[];
    moves: string;
    previous?: Opening;
    times: Set<number>;
    uniqueTimes: Set<number>;
  };
  const paths: Opening[] = [];
  function add(index: number, state: number[], moves: string, previous?: Opening) {
    const path = { index, state, moves, previous, times: new Set<number>(), uniqueTimes: new Set<number>() };
    paths.push(path);
    return path;
  }
  states.forEach((state, index) => {
    const rest = add(index, state, "");
    for (const { move, map } of turns) {
      const first = add(index, map.map((k) => state[k]), move, rest);
      for (const next of turns) {
        if (next.move[0] !== move[0]) add(index, next.map.map((k) => first.state[k]), `${move} ${next.move}`, first);
      }
    }
  });
  const winners = new Set<number>();
  for (const { time, faces, projection } of samples) {
    if (time < start || time > Math.min(start + 1, end)) continue;
    let options: typeof paths | undefined;
    for (const grids of [faces[0]?.quality >= 0.72 && faces, projection && projection.score >= 5.8 && projection.faces]) {
      if (!grids || !validGrids(3, grids)) continue;
      const cells = grids.flatMap((f) => f.cells.flatMap((c, i) => c < 0 || f.occluded?.includes(i) ? [] :
        [{ grid: (f.edge ?? -1) + 1, i, c }]));
      if (cells.length < 16) continue;
      const centres = cells.filter(({ i }) => i === 4);
      if (centres.length < 2) continue;
      const poses = orientations(3).filter(({ grids }) => centres.every(({ grid, c }) => states[0][grids[grid][4]] === c));
      if (poses.length !== 1) continue;
      const patch: Patch = cells.map(({ grid, i, c }) => [poses[0].grids[grid][i], c]);
      const matches = paths.filter(({ state }) => patch.every(([k, c]) => state[k] === c));
      if (matches.length) options = options ? options.filter((p) => matches.includes(p)) : matches;
    }
    if (!options?.length) continue;
    const [path] = options;
    if (options.some((p) => p.moves !== path.moves)) continue;
    for (const match of options) match.times.add(time);
    if (options.length === 1 && path.previous) {
      winners.add(path.index);
      path.uniqueTimes.add(time);
    }
  }
  if (winners.size !== 1) return;
  for (const { index, uniqueTimes: times, previous } of paths) {
    if (times.size < 3 || Math.max(...times) - Math.min(...times) < 0.06) continue;
    let before = Math.min(...times);
    for (let prefix = previous; prefix; prefix = prefix.previous) {
      const earlier = [...prefix.times].filter((time) => time < before);
      if (earlier.length < 2) { before = -Infinity; break; }
      before = Math.min(...earlier);
    }
    if (Number.isFinite(before)) return states[index];
  }
}

// A cut in a compilation can leave the previous attempt on screen at the
// start of inspection. Only separate a uniform multi-face prefix across a
// real detection gap, never just because a later view disagrees with it.
function afterCut(stable: Observation[], inspection: Observation[]) {
  for (let i = 0; i + 1 < stable.length; i++) {
    const { faces, time } = stable[i];
    const centres = new Set<number>();
    for (const { cells } of faces) {
      const seen = cells.filter((c) => c >= 0);
      if (new Set(seen).size > 1) return;
      if (cells[4] >= 0 && seen.length >= 8) centres.add(cells[4]);
    }
    if (centres.size < 2) return;
    if (stable[i + 1].time - time < 0.6) continue;
    let last = time;
    for (const s of inspection) {
      if (s.time <= time || !(s.faces.length || s.projection || s.hypotheses?.length)) continue;
      if (s.time - last >= 0.6) return stable.slice(i + 1);
      if (s.time >= stable[i + 1].time) break;
      last = s.time;
    }
  }
}

export function reconstructInitial(n: number, samples: Observation[], from: number, start?: number, openingEnd?: number): InitialState {
  if (!start || start <= from) return { status: "no-start", readings: 0, marked: 0, filtered: 0 };
  if (!Number.isInteger(n) || n < 2 || n > 7) return { status: "insufficient", readings: 0, marked: 0, filtered: 0 };
  const manual = samples.filter((s) => s.marked && s.time >= from && s.time < start && usable(n, s.faces.slice(0, 1)));
  const stable = stableInspection(n, samples, from, start, true);
  const selected = inspectionViews(n, stable);
  const readings = [...selected,
    ...manual.map((s) => ({ time: s.time, faces: [s.faces[0]] }))];
  const details = { readings: readings.length, marked: manual.length, filtered: stable.length - selected.length };
  const { solved, corners, edges, orbits } = cubeLayout(n);
  const groups = [pieceGroup(corners, solved, 3)];
  if (edges.length) groups.push(pieceGroup(edges, solved, 2));
  for (const { indices, partners } of orbits)
    groups.push(pieceGroup(indices.map((k, i) => partners ? [k, partners[i]] : [k]), solved, 1));

  const exact = assembleViews(n, groups, readings, details);
  if (exact.state || n !== 3 || manual.length) return exact;
  const inspection = samples.filter((s) => s.time >= from && s.time < start);
  // Before pickup, repeated unobstructed views can be stronger evidence
  // than partially covered grids accumulated during inspection.
  const surfaces = inspection.filter(s => s.surface);
  if (surfaces.length >= 3) {
    const { patch, readings } = inspectionConsensus(surfaces, from, start, groups, false, 3);
    if (patch.length >= 4 * n * n) {
      const clean = completeInspection(n, groups, [[patch]], { readings, marked: 0, filtered: 0 });
      if (clean.state) return clean;
    }
  }
  if (exact.status === "conflict") {
    const remaining = afterCut(stable, inspection);
    if (remaining) {
      const views = inspectionViews(n, remaining);
      const clean = assembleViews(n, groups, views, { ...details, readings: views.length, filtered: stable.length - views.length });
      if (clean.state) return clean;
    }
  }
  if (!inspection.some((s) => s.projection || s.hypotheses?.length)) return exact;
  const recover = (consensus: ReturnType<typeof inspectionConsensus>): InitialState => {
    if (consensus.patch.length < 4 * n * n) return exact;
    const stats = { readings: consensus.readings, marked: 0, filtered: 0 };
    const result = completeInspection(n, groups, [[consensus.patch]], stats);
    if (result.status !== "ambiguous") return result;
    const extra = repeatedFaces(samples, from, start);
    if (!extra.length && openingEnd == null) return result;
    const options = openingEnd == null ? undefined : new Map<string, number[]>();
    const refined = assembleViews(n, groups, extra, stats, consensus.patch, options);
    if (refined.status !== "ambiguous" || openingEnd == null || !options || options.size > maxInitialStates || options.size < 2) return refined;
    const states = [...options.values()];
    const state = distinguishOpening(states, samples, start, openingEnd) ?? trackedOpening(states, samples, start, openingEnd);
    return state ? { ...stats, status: "unique", state, measured: consensus.patch.length, opening: true } : refined;
  };
  const rigid = inspectionConsensus(inspection, from, start, groups, false);
  const primary = recover(rigid);
  if (primary.state || !inspection.some((s) => s.hypotheses?.length)) return primary;
  const all = inspectionConsensus(inspection, from, start, groups, true);
  const combined = recover(all);
  if (combined.state) return combined;
  // If a few contradictory cells invalidate BOTH assemblies, keep only
  // independently stable labels. The intersection must still reconstruct a
  // unique legal cube; never edit a colour to force a solution.
  if (primary.status === "conflict" && combined.status === "conflict") {
    const labels = new Map(rigid.patch);
    const patch = all.patch.filter(([k, c]) => labels.get(k) === c);
    const shared = recover({ patch, readings: Math.min(rigid.readings, all.readings) });
    if (shared.state) return shared;
    // Both detectors can see the very same foreshortened border for two
    // or three frames. Require persistence, not a replacement colour. The
    // reduced patch must itself admit exactly one physical completion.
    const persistent = inspectionConsensus(inspection, from, start, groups, false, 4);
    if (persistent.patch.length >= 4 * n * n) {
      const strict = completeInspection(n, groups, [[persistent.patch]], { ...details, readings: persistent.readings });
      if (strict.state) return strict;
    }
  }
  return primary;
}

function assembleViews(n: number, groups: Group[], readings: Pick<Observation, "faces">[], details: Details, seed?: Patch, options?: Map<string, number[]>): InitialState {
  if (!seed && readings.length < 2) return { ...details, status: "insufficient" };
  const { fixed, solved } = cubeLayout(n);
  const seen = new Set<string>();
  const views: Patch[][] = seed ? [[seed]] : [];
  for (const { faces } of readings) {
    const key = faces.map((f) => `${f.edge ?? -1}:${f.cells.join(",")}`).join("/");
    if (seen.has(key)) continue;
    seen.add(key);
    if (seen.size > 160) return { ...details, status: "limit" };
    const choices = new Map<string, Patch>();
    for (const pose of orientations(n)) {
      const patch: Patch = [];
      for (const f of faces) {
        const grid = pose.grids[(f.edge ?? -1) + 1];
        for (const [i, color] of f.cells.entries()) if (color >= 0) patch.push([grid[i], color]);
      }
      if (patch.some(([k, c]) => c > 5 || !Number.isInteger(c) || (fixed.includes(k) && solved[k] !== c))) continue;
      patch.sort((a, b) => a[0] - b[0]);
      choices.set(patch.join(), patch);
    }
    if (!choices.size) return { ...details, status: "conflict" };
    views.push([...choices.values()]);
  }
  return completeInspection(n, groups, views, details, options);
}

function completeInspection(n: number, groups: Group[], views: Patch[][], details: Details, candidates?: Map<string, number[]>): InitialState {
  const { fixed, solved, canonical } = cubeLayout(n);
  const minimum = 4 * n * n;
  if (views.reduce((sum, v) => sum + v[0].length, 0) < minimum) return { ...details, status: "insufficient" };
  views.sort((a, b) => a.length - b.length || b[0].length - a[0].length);
  if (!fixed.length) views[0] = [views[0][0]];

  let budget = 40000, ambiguous = false;
  let found: number[] | undefined, measured = solved.length;
  function complete(state: number[], count: number, g = 0, cornerParity = 0) {
    if (g === groups.length) {
      const result = canonical(state);
      if (!result) return;
      if (candidates) {
        candidates.set(result.join(""), result);
        if (candidates.size > maxInitialStates) ambiguous = true;
      } else if (found && result.some((v, i) => found![i] !== v)) ambiguous = true;
      found = result;
      measured = Math.min(measured, count);
      return;
    }
    const { slots, choices, rotations } = groups[g];
    const rows = slots.map((slot, pos) => ({
      slot, pos, options: choices.filter(({ colors }) => slot.every((k, j) => state[k] < 0 || colors[j] === state[k])),
    })).sort((a, b) => a.options.length - b.options.length);
    const pieces: number[] = [];
    function place(i: number, used: number, sum: number) {
      if (i === rows.length) {
        if (sum % rotations || (rotations === 2 && parity(pieces) !== cornerParity)) return;
        complete(state, count, g + 1, g ? cornerParity : parity(pieces));
        return;
      }
      const { slot, pos, options } = rows[i];
      const old = slot.map((k) => state[k]);
      let tried = 0;
      for (const { piece, twist, colors } of options) {
        if (used & (1 << piece)) continue;
        if (slot.length === 1 && (tried & (1 << colors[0]))) continue;
        if (ambiguous || --budget < 0) return;
        tried |= 1 << colors[0];
        pieces[pos] = piece;
        slot.forEach((k, j) => (state[k] = colors[j]));
        place(i + 1, used | (1 << piece), sum + twist);
        slot.forEach((k, j) => (state[k] = old[j]));
      }
    }
    place(0, 0, 0);
  }
  const cells = solved.map(() => -1);
  const counts = new Array<number>(6).fill(0);
  const visited = new Set<string>();
  function assemble(i: number, count: number) {
    const key = `${i}:${cells.join("")}`;
    if (visited.has(key)) return;
    visited.add(key);
    if (i === views.length) {
      const state = cells.slice();
      for (const k of fixed) state[k] = solved[k];
      complete(state, count);
      return;
    }
    for (const patch of views[i]) {
      if (ambiguous || --budget < 0) return;
      if (patch.some(([k, c]) => cells[k] >= 0 && cells[k] !== c)) continue;
      const added: number[] = [];
      for (const [k, c] of patch) if (cells[k] < 0) {
        cells[k] = c;
        counts[c]++;
        added.push(k);
      }
      if (counts.every((c) => c <= n * n) && (!added.length || possible(groups, cells))) assemble(i + 1, count + added.length);
      for (const k of added) {
        counts[cells[k]]--;
        cells[k] = -1;
      }
    }
  }
  assemble(0, 0);
  if (budget < 0) return { ...details, status: "limit" };
  if (ambiguous || (candidates?.size ?? 0) > 1) return { ...details, status: "ambiguous" };
  if (!found) return { ...details, status: "conflict" };
  if (measured < minimum) return { ...details, status: "insufficient" };
  return { ...details, status: "unique", state: found, measured };
}
