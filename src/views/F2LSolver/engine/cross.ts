import { score, SLOTS, SLOT_NAMES } from "./candidates";
import {
  analyzeAlgorithm, bottomPieces, bottomView, FACES, inspectBottomStage, parseAlgorithm, parseScramble,
  solvedCubieState, stateFromCurrentView, type CubeCheck, type CubieState, type Face,
} from "./cube";

// An oriented edge or corner has 24 locations. Group the four D edges in
// two pairs and each F2L corner with its edge, so each move costs six lookups.
const PAIR = 24 * 24;
const MAX_DEPTH = 9;
const INITIAL_BUDGET = 48_000;
const EXTENSION_BUDGET = 14_000;
const MAX_SEEDS = 10;
function edgeKey(state: CubieState, piece: number) {
  const p = state.ep.indexOf(piece);
  return p * 2 + state.eo[p];
}
function coordinates(state: CubieState) {
  const cross = bottomPieces("D").cross.reduce((key, piece) => key * 24 + edgeKey(state, piece), 0);
  const slots = SLOTS.map(({ corner, edge }) => {
    const p = state.cp.indexOf(corner);
    return (p * 3 + state.co[p]) * 24 + edgeKey(state, edge);
  });
  return { cross, slots };
}
const goal = coordinates(solvedCubieState());

function buildTable() {
  const turns = FACES.flatMap((face, index) => ["", "2", "'"].map((suffix) => {
    const { ep, eo, cp, co } = analyzeAlgorithm(face + suffix).transform;
    const edge = new Uint8Array(24), corner = new Uint8Array(24);
    ep.forEach((source, destination) => {
      edge[2 * source] = 2 * destination + eo[destination];
      edge[2 * source + 1] = 2 * destination + 1 - eo[destination];
    });
    cp.forEach((source, destination) => {
      for (let i = 0; i < 3; i++) corner[3 * source + i] = 3 * destination + (i + co[destination]) % 3;
    });
    const pair = Uint16Array.from({ length: PAIR }, (_, i) => edge[Math.floor(i / 24)] * 24 + edge[i % 24]);
    const slot = Uint16Array.from({ length: PAIR }, (_, i) => corner[Math.floor(i / 24)] * 24 + edge[i % 24]);
    return { index, suffix, pair, slot };
  }));
  // Reverse breadth-first search over all reachable crosses (half-turn metric).
  const distance = new Int8Array(PAIR * PAIR).fill(-1);
  const queue = new Uint32Array(distance.length);
  queue[0] = goal.cross;
  distance[queue[0]] = 0;
  let end = 1;
  for (let i = 0; i < end; i++) {
    const key = queue[i], first = Math.floor(key / PAIR), second = key % PAIR;
    for (const { pair } of turns) {
      const next = pair[first] * PAIR + pair[second];
      if (distance[next] !== -1) continue;
      distance[next] = distance[key] + 1;
      queue[end++] = next;
    }
  }
  // Reverse standard side-U-side' insertions, including mirrors, back slots
  // and optional AUF. Each is indexed by the exact two pieces it inserts.
  const inserts = SLOTS.map(() => new Map<number, number[]>());
  for (const auf of [[], [0], [1], [2]]) for (const side of [1, 2, 4, 5]) {
    for (const direction of [0, 2]) for (const u of [0, 1, 2]) {
      const moves = [...auf, side * 3 + direction, u, side * 3 + 2 - direction];
      const inverse = moves.slice().reverse().map((id) => turns[id + 2 - 2 * (id % 3)]);
      goal.slots.forEach((key, i) => {
        const start = inverse.reduce((value, turn) => turn.slot[value], key);
        if (start !== key && !inserts[i].has(start)) inserts[i].set(start, moves);
      });
    }
  }
  return { turns, distance, inserts };
}
let table: ReturnType<typeof buildTable> | undefined;

// Search with the chosen color down, but output both algorithms in the
// player's original grip, including after rotations, slices or wide moves.
function crossView(cube: CubeCheck, bottom: Face) {
  const view = bottomView(cube.inputFacelets, bottom).facelets;
  const state = stateFromCurrentView(view);
  if ("error" in state) throw new Error(state.error);
  const centers = FACES.map((_, i) => cube.inputFacelets[i * 9 + 4]);
  const { turns } = table ??= buildTable();
  const tokens = turns.map(({ index, suffix }) => FACES[centers.indexOf(view[index * 9 + 4])] + suffix);
  return { ...coordinates(state), tokens };
}

export type CrossCandidate = {
  bottom: Face; algorithm: string; moves: number; gripScore: number; slots: string[];
  next?: { slot: string; algorithm: string; moves: number };
};
type Path = { moves: number[]; mask: number; next?: { slot: number; moves: number[] } };

function solvedMask(slots: number[]) {
  return slots.reduce((mask, key, i) => key === goal.slots[i] ? mask | (1 << i) : mask, 0);
}
function count(mask: number) {
  return (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1) + (mask >> 3);
}

function searchBottom(cube: CubeCheck, bottom: Face) {
  const { turns, distance, inserts } = table ??= buildTable();
  const initial = crossView(cube, bottom);
  const existing = initial.cross === goal.cross ? solvedMask(initial.slots) : 0;
  const groups = Array.from({ length: 5 }, () => new Map<number, Path>());
  const moves: number[] = [];

  function collect(slots: number[], required: number, minimum: number) {
    const mask = solvedMask(slots), n = count(mask);
    if ((mask & required) !== required || n < minimum) return;
    // Deduplicate executions leaving exactly the same F2L pieces, including
    // permutations of independent moves and differences only in the last layer.
    const key = slots.reduce((value, slot) => value * PAIR + slot, 0);
    const group = groups[n];
    if ((group.get(key)?.moves.length ?? Infinity) <= moves.length) return;
    let next: Path["next"];
    for (let i = 0; i < 4; i++) {
      const insert = inserts[i].get(slots[i]);
      if (insert && (!next || insert.length < next.moves.length)) next = { slot: i, moves: insert };
    }
    group.set(key, { moves: [...moves], mask, next });
  }

  // Iterative deepening with the exact cross distance as a lower bound. A
  // fixed budget per seed gives every color a turn even on slow devices.
  function explore(prefix: number[], required: number, minimum: number, budget: number) {
    let { cross, slots } = initial;
    moves.length = 0;
    for (const id of prefix) {
      const { pair, slot } = turns[id];
      cross = pair[Math.floor(cross / PAIR)] * PAIR + pair[cross % PAIR];
      slots = slots.map((value) => slot[value]);
      moves.push(id);
    }
    function visit(key: number, a: number, b: number, c: number, d: number, left: number, last: number) {
      if (!left) return collect([a, b, c, d], required, minimum);
      const first = Math.floor(key / PAIR), second = key % PAIR;
      for (let id = 0; id < turns.length; id++) {
        const { index, pair, slot } = turns[id];
        // Opposite faces commute. A final U belongs to the next insertion.
        if (index === last || last === index + 3 || (index === 0 && left === 1)) continue;
        const next = pair[first] * PAIR + pair[second];
        if (distance[next] >= left) continue;
        moves.push(id);
        visit(next, slot[a], slot[b], slot[c], slot[d], left - 1, index);
        moves.pop();
        if (--budget <= 0) return;
      }
    }
    const [a, b, c, d] = slots;
    for (let depth = distance[cross]; depth <= MAX_DEPTH && budget > 0; depth++) {
      visit(cross, a, b, c, d, depth, prefix.length ? turns[prefix[prefix.length - 1]].index : -1);
    }
  }

  if (count(existing) === SLOTS.length) collect(initial.slots, existing, SLOTS.length);
  else explore([], existing, count(existing), INITIAL_BUDGET);
  const ranked = (a: Path, b: Path) => a.moves.length - b.moves.length || (a.next?.moves.length ?? 5) - (b.next?.moves.length ?? 5);
  // Replan the tail of promising paths to integrate the next pair. Keep the
  // solved slots at the end, but allow breaking them during the sequence.
  for (let n = count(existing); n < 3; n++) {
    if (groups[n + 1].size >= 12) continue;
    const seeds = [...groups[n].values()].sort(ranked);
    const tried = new Set<string>();
    for (const seed of seeds) {
      const prefix = seed.moves.slice(0, -2);
      const key = `${seed.mask}:${prefix.join(",")}`;
      if (tried.has(key)) continue;
      tried.add(key);
      explore(prefix, seed.mask, n + 1, EXTENSION_BUDGET);
      if (tried.size >= MAX_SEEDS) break;
    }
  }
  const text = (ids: number[]) => ids.map((id) => initial.tokens[id]).join(" ");
  return groups.flatMap((group) => {
    const paths = [...group.values()].sort(ranked);
    // Reserve space for easy continuations even if a shorter cross exists.
    const selected = new Set([...paths.slice(0, 3), ...paths.filter((path) => path.next).slice(0, 2)]);
    return [...selected].map(({ moves, next, mask }): CrossCandidate => {
      const algorithm = text(moves);
      const slots = SLOT_NAMES.filter((_, i) => mask & (1 << i));
      const candidate: CrossCandidate = { bottom, algorithm, slots, moves: moves.length, gripScore: score(parseAlgorithm(algorithm)) };
      if (next) candidate.next = { slot: SLOT_NAMES[next.slot], algorithm: text(next.moves), moves: next.moves.length };
      verify(cube, candidate);
      return candidate;
    });
  });
}

function verify(cube: CubeCheck, candidate: CrossCandidate) {
  const { bottom, algorithm, slots, next } = candidate;
  const after = parseScramble(algorithm, cube.inputFacelets);
  if ("error" in after) throw new Error(after.error);
  const stage = inspectBottomStage(after.state, bottom);
  if (!stage.crossSolved || stage.solvedSlots.length !== slots.length) throw new Error("Invalid cross");
  if (!next) return;
  const result = parseScramble(next.algorithm, after.inputFacelets);
  if ("error" in result) throw new Error(result.error);
  const final = inspectBottomStage(result.state, bottom);
  if (!final.crossSolved || final.solvedSlots.length !== slots.length + 1 ||
      !stage.solvedSlots.every((slot) => final.solvedSlots.includes(slot))) throw new Error("Invalid insertion");
}

export function searchCrossCandidates(cube: CubeCheck, bottoms: readonly Face[]) {
  return bottoms.flatMap((bottom) => searchBottom(cube, bottom)).sort((a, b) =>
    a.moves - b.moves || b.slots.length - a.slots.length || (a.next?.moves ?? 5) - (b.next?.moves ?? 5) || b.gripScore - a.gripScore);
}
