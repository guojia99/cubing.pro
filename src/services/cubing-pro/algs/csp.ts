import {
  applySq1Move, applySq1Scramble, invertSq1Alg, parseSq1Tokens, simplifySq1Alg, SQ1_TOKEN_RE, type Sq1State,
} from "@/vendor/puzzle-drawing/shared/src/sq1_notation";
import shapeOrigins from "./cspOffsets.json";

export type CspParity = "Odd" | "Even";
export const PRACTICE_TRACE_STARTS = { top: 0, bottom: 7 } as const;

const solved = applySq1Scramble("");
const isCorner = (piece: number) => piece < 8 ? piece % 2 === 0 : piece % 2 === 1;
const isTop = (piece: number) => piece < 8;

/** The drawing engine swaps slots even when a slice cuts a corner. Reject it here. */
export function playCspMoves(moves: string, state = solved): Sq1State | null {
  if (moves.replace(SQ1_TOKEN_RE, "").trim()) return null;
  for (const token of parseSq1Tokens(moves)) {
    const p = state.pieces;
    if (token.kind === "slice" && (p[11] === p[0] || p[5] === p[6] || p[23] === p[12] || p[17] === p[18])) return null;
    state = applySq1Move(state, token);
  }
  return state;
}

function sum(values: number[]) {
  return values.reduce((total, n) => total + n, 0);
}

// The first three numbers in a four-color group can each contribute
// inversions. Retain their individual counts only when drawing the trace.
function inversions(pieces: number[], terms?: number[]) {
  let total = 0;
  for (let i = 0; i < pieces.length - 1; i++) {
    let count = 0;
    for (let j = i + 1; j < pieces.length; j++) {
      if (pieces[i] > pieces[j]) count++;
    }
    terms?.push(count);
    total += count;
  }
  return total;
}

function permutationParity(pieces: number[]) {
  return inversions(pieces) % 2;
}

function rotate<T>(pieces: T[], start: number) {
  return [...pieces.slice(start), ...pieces.slice(0, start)];
}

// Count each corner once, including when it wraps across the start of the layer.
function readPieces(slots: number[]) {
  return slots.filter((piece, i) => piece !== slots[(i + 11) % 12]);
}

function readLayer(slots: number[]) {
  const pieces = readPieces(slots);
  const pattern = pieces.map(p => isCorner(p) ? "c" : "e").join("");
  const shape = pieces.map((_, i) => pattern.slice(i) + pattern.slice(0, i)).sort()[0];
  // Use the first match: rotating a symmetric Star by one piece changes parity.
  return { shape, pieces: rotate(pieces, (pattern + pattern).indexOf(shape)) };
}

/** Compare states in a common orientation. Middle-layer flips do not affect CSP. */
export function cspCaseState({ pieces }: Sq1State) {
  const top = readLayer(pieces.slice(0, 12));
  const bottom = readLayer(pieces.slice(12));
  const order = [...top.pieces, ...bottom.pieces];
  const parity = permutationParity(order.filter(isCorner)) ^ permutationParity(order.filter(p => !isCorner(p)));
  return { top: top.shape, bottom: bottom.shape, parity, order };
}

// CubeRoot/CubingApp uses a counting origin per shape pair, not a single
// absolute permutation sign. Derived from validated setups by scripts/check-csp.ts.
const origins: Record<string, number> = shapeOrigins;
export function cspParity(state: Sq1State): CspParity | null {
  const { top, bottom, parity } = cspCaseState(state);
  const origin = origins[`${top}/${bottom}`];
  if (origin === undefined) return null;
  return (parity ^ origin) ? "Odd" : "Even";
}

// The first clockwise side sticker, in the drawing engine's piece ID order.
// On D corners this is SB, not SA. The fourth color follows from the first three.
const firstSide = ["F", "L", "L", "B", "B", "R", "R", "F", "F", "F", "R", "R", "B", "B", "L", "L"] as const;
export const CSP_SIDE_ORDER = ["L", "B", "R", "F"] as const;

function traceLayer(layer: number[], origin: number, requested: number) {
  const slots = rotate(layer, origin);
  // Both ends of the counting line must be seams. Advance clockwise past
  // illegal positions, just like the Trace tool's + control.
  const seam = (i: number) => slots[i % 12] !== slots[(i + 11) % 12];
  const positions = slots.map((_, i) => i).filter(i => seam(i) && seam(i + 6));
  const start = positions.find(i => i >= requested) ?? positions[0];
  return { start, positions, slot: (origin + start) % 12, pieces: readPieces(rotate(slots, start)) };
}

/** SpeedCubeDB resets both counters to zero on scramble input. In our slot
 * frame the top cut starts at slot 6 and the bottom cut at slot 0. */
export function traceCsp(state: Sq1State, starts = { top: 0, bottom: 0 }) {
  const top = traceLayer(state.pieces.slice(0, 12), 6, starts.top);
  const bottom = traceLayer(state.pieces.slice(12), 0, starts.bottom);
  const order = [...top.pieces, ...bottom.pieces];
  const corners = order.filter(isCorner);
  const edges = order.filter(p => !isCorner(p));
  function alternating(pieces: number[]) {
    const group = pieces.filter((_, i) => i % 2 === 0);
    const colors = group.map(p => isTop(p) ? "U" : "D");
    const numbers = group.map(p => Number(isTop(p)));
    const value = sum(numbers);
    return { kind: "mixed" as const, pieces: group, colors, numbers, value, bit: value % 2 };
  }
  function sideOrder(pieces: number[], upper: boolean) {
    const group = pieces.filter(p => isTop(p) === upper);
    const colors = group.map(p => firstSide[p]);
    const numbers = colors.map(color => CSP_SIDE_ORDER.indexOf(color) + 1);
    const terms: number[] = [];
    const value = inversions(numbers, terms);
    return { kind: "side" as const, pieces: group, colors, numbers, terms, value, bit: value % 2 };
  }
  const steps = {
    mixedCorners: alternating(corners), mixedEdges: alternating(edges),
    bottomCorners: sideOrder(corners, false), topCorners: sideOrder(corners, true),
    bottomEdges: sideOrder(edges, false), topEdges: sideOrder(edges, true),
  };
  const count = sum(Object.values(steps).map(step => step.bit));
  // Derive the correction from the shape and the change in reading order,
  // not from the expected answer. LBRF shifts U corners by one place vs ID
  // order; the reversed four-piece D cycles have even sign.
  const canonical = cspCaseState(state);
  const origin = origins[`${canonical.top}/${canonical.bottom}`];
  const baseline = origin === undefined ? null : origin ^ 1;
  function readOrder(group: number[], reference: number[]) {
    const numbers = group.map(p => reference.indexOf(p) + 1);
    return { numbers, inversions: inversions(numbers) };
  }
  const offsets = {
    corners: readOrder(corners, canonical.order.filter(isCorner)),
    edges: readOrder(edges, canonical.order.filter(p => !isCorner(p))),
  };
  const shift = (offsets.corners.inversions + offsets.edges.inversions) % 2;
  const adjustment = baseline === null ? null : baseline ^ shift;
  const parity = adjustment === null ? null : (count + adjustment) % 2 ? "Odd" : "Even";
  return { top, bottom, steps, count, baseline, offsets, shift, adjustment, parity };
}

export type CspTrace = ReturnType<typeof traceCsp>;
export type CspTraceStep = CspTrace["steps"][keyof CspTrace["steps"]];

/** Uniformly sample square permutations with matching corner/edge signs.
 * Each swap changes sign. Pairing opposite signs by a fixed edge swap gives
 * every allowed result exactly two preimages. The middle flips independently.
 */
export function randomCspSquare(random = Math.random): Sq1State {
  const ids = Array.from(new Set(solved.pieces));
  const corners = ids.filter(isCorner), edges = ids.filter(p => !isCorner(p));
  let sign = 0;
  for (const group of [corners, edges]) {
    for (let i = group.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      if (i !== j) sign ^= 1;
      [group[i], group[j]] = [group[j], group[i]];
    }
  }
  if (sign) [edges[0], edges[1]] = [edges[1], edges[0]];
  return {
    pieces: solved.pieces.map(p => (isCorner(p) ? corners : edges)[p >> 1]),
    sliceSolved: random() < 0.5,
  };
}

/** Check PLL parity directly after the formula, independently of the shape
 * origins used by recognition. Align alternating layers to solved ID order
 * (corner first on U, edge first on D). A quarter turn moves two pieces and
 * leaves the sign of the combined 16-piece permutation unchanged. */
export function solvesCsp(state: Sq1State, alg: string) {
  const result = playCspMoves(alg, state);
  if (!result) return false;
  const order: number[] = [];
  for (const start of [0, 12]) {
    const layer = readPieces(result.pieces.slice(start, start + 12));
    if (layer.length !== 8 || layer.some((p, i) => isCorner(p) === isCorner(layer[(i + 1) % 8]))) return false;
    order.push(...(isCorner(layer[0]) === (start === 0) ? layer : rotate(layer, 1)));
  }
  return permutationParity(order) === 0;
}

// The positions of the internal seams of corners completely determine a layer.
function matchingTurns(from: number[], to: number[]) {
  const seams = (slots: number[]) => slots.map((p, i) => p === slots[(i + 11) % 12]);
  const source = seams(from);
  const target = seams(to);
  return [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6].filter(turn =>
    target.every((seam, i) => seam === source[(i - turn + 12) % 12]));
}

/** Align the actual scramble to the inverse algorithm's grip. Equivalent shapes
 * can have several alignments; only accept one that also avoids PLL parity. */
export function alignCspAlgorithm(state: Sq1State, alg: string): string | null {
  if (!alg.trim() || alg.replace(SQ1_TOKEN_RE, "").trim()) return null;
  if (solvesCsp(state, alg)) return alg;
  const setup = playCspMoves(invertSq1Alg(alg));
  if (!setup) return null;
  const tops = matchingTurns(state.pieces.slice(0, 12), setup.pieces.slice(0, 12));
  const bottoms = matchingTurns(state.pieces.slice(12), setup.pieces.slice(12));
  for (const top of tops) {
    for (const bottom of bottoms) {
      const aligned = simplifySq1Alg(`(${top},${bottom}) ${alg}`, "wca");
      if (solvesCsp(state, aligned)) return aligned;
    }
  }
  return null;
}
