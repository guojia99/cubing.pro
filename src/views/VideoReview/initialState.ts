import { cubeLayout, parity } from "./cubeLayout";
import { stableInspection } from "./inspectionCheck";
import { orientations, usable } from "./pose";
import type { Observation } from "./vision";

type Failure = "no-start" | "insufficient" | "ambiguous" | "conflict" | "limit";
export type InitialState = { readings: number; marked: number; filtered: number } & (
  | { status: Failure; state?: undefined; measured?: undefined }
  | { status: "unique"; state: number[]; measured: number }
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

// Pieces of one type cannot be used twice. Centers of the same colour in
// the same orbit are indistinguishable, so branch on colours, not labels.
function pieceGroup(slots: number[][], solved: number[], rotations: number) {
  const choices = slots.flatMap((slot, piece) => Array.from({ length: rotations }, (_, twist) => ({
    piece, twist, colors: slot.map((_, i) => solved[slot[(i + slot.length - twist) % slot.length]]),
  })));
  return { slots, rotations, choices };
}

// No competition, candidate, solve moves or scramble-derived timing enters
// this search. Every accepted measurement is mandatory in every solution.
export function reconstructInitial(n: number, samples: Observation[], from: number, start?: number): InitialState {
  if (!start || start <= from) return { status: "no-start", readings: 0, marked: 0, filtered: 0 };
  const manual = samples.filter((s) => s.marked && s.time >= from && s.time < start && usable(n, s.faces.slice(0, 1)));
  const stable = stableInspection(n, samples, from, start, true);
  const selected = inspectionViews(n, stable);
  const readings = [...selected,
    ...manual.map((s) => ({ time: s.time, faces: [s.faces[0]] }))];
  const details = { readings: readings.length, marked: manual.length, filtered: stable.length - selected.length };
  if (readings.length < 2) return { ...details, status: "insufficient" };
  const { fixed, solved, corners, edges, orbits, canonical } = cubeLayout(n);
  const groups = [pieceGroup(corners, solved, 3)];
  if (edges.length) groups.push(pieceGroup(edges, solved, 2));
  for (const { indices, partners } of orbits)
    groups.push(pieceGroup(indices.map((k, i) => partners ? [k, partners[i]] : [k]), solved, 1));

  const seen = new Set<string>();
  const views: Patch[][] = [];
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
      if (found && result.some((v, i) => found![i] !== v)) ambiguous = true;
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
  function possible() {
    for (const { slots, choices } of groups) {
      if (slots[0].length === 1) continue;
      let used = 0;
      for (const slot of slots) {
        const known = slot.filter((k) => cells[k] >= 0).length;
        if (known < 2) continue;
        const match = choices.find(({ colors }) => slot.every((k, j) => cells[k] < 0 || cells[k] === colors[j]));
        if (!match) return false;
        if (known === slot.length) {
          if (used & (1 << match.piece)) return false;
          used |= 1 << match.piece;
        }
      }
    }
    return true;
  }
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
      if (counts.every((c) => c <= n * n) && (!added.length || possible())) assemble(i + 1, count + added.length);
      for (const k of added) {
        counts[cells[k]]--;
        cells[k] = -1;
      }
    }
  }
  assemble(0, 0);
  if (budget < 0) return { ...details, status: "limit" };
  if (ambiguous) return { ...details, status: "ambiguous" };
  if (!found) return { ...details, status: "conflict" };
  if (measured < minimum) return { ...details, status: "insufficient" };
  return { ...details, status: "unique", state: found, measured };
}
