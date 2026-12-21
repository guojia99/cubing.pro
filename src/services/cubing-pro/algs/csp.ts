import {
  applySq1Move, applySq1Scramble, invertSq1Alg, parseSq1Tokens, simplifySq1Alg, SQ1_TOKEN_RE, type Sq1State,
} from "@/vendor/puzzle-drawing/shared/src/sq1_notation";
import offsets from "./cspOffsets.json";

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

function permutationParity(pieces: number[]) {
  let odd = 0;
  for (let i = 0; i < pieces.length; i++) {
    for (let j = i + 1; j < pieces.length; j++) {
      if (pieces[i] > pieces[j]) odd ^= 1;
    }
  }
  return odd;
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
const origins: Record<string, number> = offsets;
export function cspParity(state: Sq1State) {
  const { top, bottom, parity } = cspCaseState(state);
  const origin = origins[`${top}/${bottom}`];
  if (origin === undefined) return null;
  return (parity ^ origin) ? "Odd" : "Even";
}

/** SpeedCubeDB Trace (top=0, bot=7) in our 30° slot frame. Separate the
 * interleaving of the two face colors from the order within each color. */
export function traceCsp(state: Sq1State) {
  const order = [...readPieces(rotate(state.pieces.slice(0, 12), 6)), ...readPieces(state.pieces.slice(12))];
  const corners = order.filter(isCorner);
  const edges = order.filter(p => !isCorner(p));
  function alternating(pieces: number[]) {
    const colors = pieces.filter((_, i) => i % 2 === 0).map(p => isTop(p) ? "U" : "D");
    return { colors, bit: colors.filter(color => color === "U").length % 2 };
  }
  function sideOrder(pieces: number[], top: boolean) {
    const group = pieces.filter(p => isTop(p) === top);
    // First side sticker of each piece in the renderer's solved ID order.
    const colors = group.map(p => "FLLBBRRFFRRBBLLF"[p]);
    // The trace starts the U-corner cycle one corner past our solved origin.
    const bit = permutationParity(group) ^ Number(top && pieces === corners);
    return { colors, bit };
  }
  const steps = {
    mixedCorners: alternating(corners), mixedEdges: alternating(edges),
    bottomCorners: sideOrder(corners, false), topCorners: sideOrder(corners, true),
    bottomEdges: sideOrder(edges, false), topEdges: sideOrder(edges, true),
  };
  const count = Object.values(steps).reduce((total, step) => total + step.bit, 0);
  const parity = cspParity(state);
  // Moving from the fixed trace origin to the case's counting origin can
  // switch the sign. Show that contribution separately, not as a seventh piece group.
  const adjustment = parity === null ? null : (count % 2) ^ Number(parity === "Odd");
  return { steps, count, adjustment, parity };
}

const square = cspCaseState(solved);
export function solvesCsp(state: Sq1State, alg: string) {
  const result = playCspMoves(alg, state);
  if (!result) return false;
  const { top, bottom, parity } = cspCaseState(result);
  return top === square.top && bottom === square.bottom && parity === square.parity;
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
