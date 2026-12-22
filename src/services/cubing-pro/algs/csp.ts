import {
  applySq1Move, applySq1Scramble, invertSq1Alg, parseSq1Tokens, simplifySq1Alg, SQ1_TOKEN_RE, type Sq1State,
} from "@/vendor/puzzle-drawing/shared/src/sq1_notation";
import matt from "./cspMatt.json";

export const CSP_PRESET = matt.preset;
export type CspParity = "Odd" | "Even";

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
  return { top: top.shape, bottom: bottom.shape, order };
}

// Matt's clockwise sticker, using the renderer's piece IDs. The orange,
// blue, red, green order reproduces all four SquanGo permutation tables,
// including the reversed sign for lower corners.
const clockwiseSide = ["L", "L", "B", "B", "R", "R", "F", "F", "F", "R", "R", "B", "B", "L", "L", "F"] as const;
export const CSP_SIDE_ORDER = ["B", "L", "F", "R"] as const;
const shapeNumbers: Record<string, number> = matt.shapes;
const origins = new Set(Object.keys(matt.tracingPositions));

function traceLayer(layer: number[], bottom: boolean) {
  // The reference reads its hex string backwards. In the physical slot
  // frame this is clockwise from slot 6 on both faces.
  const slots = rotate(layer, 6);
  const starts = slots.map((_, i) => i).filter(i => slots[i] !== slots[(i + 11) % 12]);
  const pieces = starts.map(i => slots[i]);
  const pattern = pieces.map(p => isCorner(p) ? "1" : "0").join("");
  const matches = pieces.map((_, i) => i).filter(i => origins.has(pattern.slice(i) + pattern.slice(0, i)));
  // U searches 0, -1, +1, -2, +2 ... in piece units. On D choose the
  // matching piece closest to the center of hex slot 5, breaking ties forward.
  function rank(i: number) {
    if (!bottom) return Math.min(i * 2, (pieces.length - i) * 2 - 1);
    const width = isCorner(pieces[i]) ? 2 : 1;
    const forward = (12 - starts[i] - width - 5.5 + 12) % 12;
    const distance = Math.min(forward, Math.max(0, 12 - forward - width));
    return distance * 24 + forward;
  }
  const start = matches.sort((a, b) => rank(a) - rank(b))[0] ?? 0;
  return { slot: (6 + starts[start]) % 12, pieces: rotate(pieces, start), matched: matches.length > 0 };
}

export function traceCsp(state: Sq1State) {
  const top = traceLayer(state.pieces.slice(0, 12), false);
  const bottom = traceLayer(state.pieces.slice(12), true);
  const bottomFirst = top.pieces.filter(isCorner).length > 4;
  const order = bottomFirst ? [...bottom.pieces, ...top.pieces] : [...top.pieces, ...bottom.pieces];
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
    const colors = group.map(p => clockwiseSide[p]);
    const numbers = colors.map(color => CSP_SIDE_ORDER.indexOf(color) + 1);
    const terms: number[] = [];
    const value = inversions(numbers, terms);
    return { kind: "side" as const, pieces: group, colors, numbers, terms, value, bit: value % 2 };
  }
  const steps = {
    topEdges: sideOrder(edges, true), bottomEdges: sideOrder(edges, false),
    topCorners: sideOrder(corners, true), bottomCorners: sideOrder(corners, false),
    mixedEdges: alternating(edges), mixedCorners: alternating(corners),
  };
  const count = sum(Object.values(steps).map(step => step.bit));
  const shape = cspCaseState(state);
  const caseNumber = shapeNumbers[[shape.top, shape.bottom].sort().join("/")];
  const adjustment = Number(matt.evilCases.includes(caseNumber));
  const parity: CspParity | null = !caseNumber || !top.matched || !bottom.matched ? null
    : (count + adjustment) % 2 ? "Odd" : "Even";
  return { top, bottom, bottomFirst, steps, count, caseNumber, adjustment, parity };
}

export function cspParity(state: Sq1State) {
  return traceCsp(state).parity;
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

/** A z2 grip swaps the layers and uses the other slice. Align in that frame,
 * then replay on the original state before exposing an answer. */
export function cspAnswer(state: Sq1State, moves: string, preferZ2 = false) {
  for (const flip of [preferZ2, !preferZ2]) {
    const frame = flip ? { ...state, pieces: rotate(state.pieces, 12) } : state;
    const aligned = alignCspAlgorithm(frame, moves);
    if (!aligned) continue;
    const answer = flip ? `z2 ${aligned}` : aligned;
    if (solvesCsp(state, answer)) return answer;
  }
  return null;
}

/** One representative of each sliceable seam layout, including swapped layers. */
export function cspLayouts(reference: Sq1State) {
  const layouts = new Map<string, number[]>();
  for (const flip of [false, true]) {
    const slots = flip ? rotate(reference.pieces, 12) : reference.pieces;
    for (let u = 0; u < 12; u++) for (let d = 0; d < 12; d++) {
      const pieces = [...rotate(slots.slice(0, 12), -u), ...rotate(slots.slice(12), -d)];
      const seams = pieces.map((p, i) => Number(p === pieces[Math.floor(i / 12) * 12 + (i + 11) % 12]));
      if (seams[0] || seams[6] || seams[12] || seams[18]) continue;
      const key = seams.join("");
      if (!layouts.has(key)) layouts.set(key, pieces);
    }
  }
  return [...layouts.values()];
}

/** Shuffle labels within piece types, then pair opposite signs by a fixed
 * edge transposition. Every target of the requested parity is equally likely. */
export function randomCspTarget(layout: number[], parity: CspParity, random: () => number): Sq1State {
  const square = randomCspSquare(random);
  const labels: number[] = [];
  solved.pieces.forEach((piece, i) => { labels[piece] = square.pieces[i]; });
  const target = { pieces: layout.map(piece => labels[piece]), sliceSolved: square.sliceSolved };
  if (cspParity(target) !== parity) {
    target.pieces = target.pieces.map(piece => piece === 1 ? 3 : piece === 3 ? 1 : piece);
  }
  return target;
}
