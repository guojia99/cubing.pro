import { cubeLayout, parity, permutation } from "./cubeLayout";
import { prepareCube } from "../Wca/Summary/cube";
import { facelets } from "./pose";

type Orbit = ReturnType<typeof cubeLayout>["orbits"][number];
const inverse = (moves: string[]) => moves.slice().reverse().map((m) =>
  m.endsWith("2") ? m : m.endsWith("'") ? m.slice(0, -1) : m + "'",
);

// Conjugate a single known 3-cycle to any ordered triple. Only search
// placements of three pieces (24*23*22), never full big-cube states.
function cycleTable(n: number, { indices, cycle }: Orbit) {
  const encode = (a: number, b: number, c: number) => (a * 24 + b) * 24 + c;
  const local = (moves: string) => {
    const p = permutation(n, moves);
    return indices.map((k) => indices.indexOf(p[k]));
  };
  const turns: { move: string; p: number[] }[] = [];
  for (let layer = 1; layer <= Math.floor(n / 2); layer++) {
    for (const face of "RUFLDB") for (const suffix of ["", "'", "2"]) {
      const move = (layer === 1 ? "" : layer) + face + suffix;
      const p = local(move);
      if (p.some((v, i) => v !== i)) turns.push({ move, p });
    }
  }
  const p = local(cycle);
  const seed = p.findIndex((v, i) => i !== v);
  const queue = [encode(seed, p[seed], p[p[seed]])];
  const prev = new Int16Array(24 ** 3).fill(-1), via = new Int8Array(prev.length);
  prev[queue[0]] = queue[0];
  for (const k of queue) {
    const a = Math.floor(k / 576), b = Math.floor(k / 24) % 24, c = k % 24;
    for (let j = 0; j < turns.length; j++) {
      const t = turns[j].p;
      const next = encode(t[a], t[b], t[c]);
      if (prev[next] !== -1) continue;
      prev[next] = k;
      via[next] = j;
      queue.push(next);
    }
  }
  return (a: number, b: number, c: number) => {
    let best: string[] | undefined;
    // Cyclic permutations and the inverse give six equivalent setups.
    for (const invert of [false, true]) {
      const triple = invert ? [a, c, b] : [a, b, c];
      for (let i = 0; i < 3; i++) {
        const setup: string[] = [];
        let k = encode(triple[i], triple[(i + 1) % 3], triple[(i + 2) % 3]);
        if (prev[k] < 0) continue;
        while (prev[k] !== k) {
          setup.push(turns[via[k]].move);
          k = prev[k];
        }
        if (!best || 2 * setup.length + 8 < best.length) {
          const seedMoves = cycle.split(" ");
          best = [...setup, ...(invert ? inverse(seedMoves) : seedMoves), ...inverse(setup)];
        }
      }
    }
    if (!best) throw Error("Unreachable orbit");
    return best;
  };
}
const cycles = new WeakMap<Orbit, ReturnType<typeof cycleTable>>();

// Destination of the piece currently at each position. Prefer already
// placed centers. Identical centers can absorb odd permutation parity.
function destinations(orbit: Orbit, state: number[]) {
  const { target, wing } = orbit;
  const labels = orbit.labels(state);
  const p = labels.map((v, i) => v === target[i] ? i : -1);
  for (const [i, v] of labels.entries()) {
    if (p[i] !== -1) continue;
    p[i] = target.findIndex((t, j) => t === v && !p.includes(j));
    if (p[i] < 0) throw Error("Invalid orbit colours");
  }
  if (!wing && parity(p)) {
    const a = p.findIndex((v, i) => v !== i);
    const b = labels.findIndex((v, i) => i !== a && v === labels[a]);
    [p[a], p[b]] = [p[b], p[a]];
  }
  return p;
}

// cubing.js solves the corner / central-edge frame. Remaining independent
// wing and center orbits are sorted without disturbing that frame.
export function replaySetup(n: number, state: number[], frameSolution: string) {
  const { orbits } = cubeLayout(n);
  const solution = frameSolution.trim().split(/\s+/).filter(Boolean);
  let current = permutation(n, frameSolution).map((i) => state[i]);
  for (const orbit of orbits) {
    if (!orbit.wing || !parity(destinations(orbit, current))) continue;
    solution.push(orbit.slice);
    current = permutation(n, orbit.slice).map((i) => current[i]);
  }
  for (const orbit of orbits) {
    const p = destinations(orbit, current);
    if (parity(p)) throw Error("Odd wing permutation");
    while (true) {
      const a = p.findIndex((v, i) => v !== i);
      if (a < 0) break;
      const b = p[a];
      // Pair two transpositions when no longer cycle starts at a.
      const c = p[b] !== a ? p[b] : p.findIndex((v, i) => v !== i && i !== a && i !== b);
      if (c < 0) throw Error("Unpaired transposition");
      if (!cycles.has(orbit)) cycles.set(orbit, cycleTable(n, orbit));
      solution.push(...cycles.get(orbit)!(a, c, b));
      [p[a], p[b], p[c]] = [p[c], p[a], p[b]];
    }
  }
  const moves = inverse(solution).join(" ");
  const replay = facelets(prepareCube(n, moves));
  if (state.length !== replay.length || replay.some((c, i) => state[i] !== c)) throw Error("Setup did not reproduce every sticker");
  return moves;
}
