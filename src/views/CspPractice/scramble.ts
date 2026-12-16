import cstimer from "cstimer_module";

import { applySq1Scramble, canonicalSq1Alg } from "@/vendor/puzzle-drawing/shared/src/sq1_notation";

const MIN_SLICES = 9;
const MAX_ATTEMPTS = 64;

// sqrcsp expects the index in csTimer's scramble_sq1_new.js cspfilter, not the
// catalog position. Use the actual layer patterns so labels and locale don't matter.
const square = "cececece";
const kite = "cceceece";
const barrel = "cceeccee";
const scallop = "cccceeee";
const shield = "ccceecee";
const muffin = "ccecceee";
const rightPawn = "ccceceee";
const leftPawn = "ccceeece";
const rightFist = "cceecece";
const leftFist = "ccececee";
const sixEdges = [
  // 6, R4-2, 4-1-1, R5-1, L4-2, L5-1, 3-3, 3-1-2, 3-2-1, 2-2-2
  "ccceeeeee", "cceeceeee", "cececeeee", "cceceeeee", "cceeeecee",
  "cceeeeece", "cceeeceee", "ceceeceee", "ceceeecee", "ceeceecee",
];

function pairKey(a: string, b: string) {
  return [a, b].sort().join("/");
}

function pairs(layer: string, ...others: string[]) {
  return others.map((other) => pairKey(layer, other));
}

const CSTIMER_SHAPES = [
  ...pairs("cccccc", "cceeeeeeee", "ceceeeeeee", "ceeceeeeee", "ceeeeceeee", "ceeeceeeee"), // Star
  ...pairs(square, scallop, rightPawn, shield, barrel, rightFist, muffin, leftPawn, square, leftFist, kite),
  ...pairs(kite, scallop, rightPawn, shield, barrel, rightFist, muffin, leftPawn, leftFist, kite),
  ...pairs(barrel, scallop, rightPawn, shield, barrel, rightFist, muffin, leftPawn, leftFist),
  ...pairs(scallop, scallop, rightPawn, shield, rightFist, muffin, leftPawn, leftFist),
  ...pairs(shield, rightPawn, shield, rightFist, muffin, leftPawn, leftFist),
  ...pairs(muffin, rightPawn, rightFist, muffin, leftPawn, leftFist),
  ...pairs(rightPawn, rightPawn, leftPawn, rightFist),
  ...pairs(leftPawn, rightFist, leftPawn),
  ...pairs(leftFist, rightPawn, leftPawn),
  ...pairs(rightFist, rightFist, leftFist),
  ...pairs(leftFist, leftFist),
  ...pairs("cccccee", ...sixEdges), // paired edges
  ...pairs("ccccece", ...sixEdges), // L
  ...pairs("cccecce", ...sixEdges), // I
];

function readLayer(slots: number[]) {
  // A corner occupies two adjacent 30° slots but counts as just one piece.
  const pieces: number[] = [];
  let pattern = "";
  for (let i = 0; i < slots.length; i++) {
    if (slots[i] === slots[(i + 11) % 12]) continue;
    pieces.push(slots[i]);
    pattern += slots[i] === slots[(i + 1) % 12] ? "c" : "e";
  }
  // Align the piece order to the first lexicographically minimal rotation.
  // The first match matters for symmetric layers, especially Star.
  const shape = pieces.map((_, i) => pattern.slice(i) + pattern.slice(0, i)).sort()[0];
  const start = (pattern + pattern).indexOf(shape);
  return { shape, pieces: [...pieces.slice(start), ...pieces.slice(0, start)] };
}

function caseState(scramble: string) {
  const { pieces } = applySq1Scramble(scramble);
  const top = readLayer(pieces.slice(0, 12));
  const bottom = readLayer(pieces.slice(12));
  const order = [...top.pieces, ...bottom.pieces];
  // Compare the permutation of all 16 pieces with the catalog setup, not the
  // middle-layer orientation or the number of slices in the scramble.
  let parity = 0;
  for (let i = 0; i < order.length; i++) {
    for (let j = i + 1; j < order.length; j++) {
      if (order[i] > order[j]) parity ^= 1;
    }
  }
  return { top: top.shape, bottom: bottom.shape, parity, order };
}

export type CspScrambleRequest = { reference: string; previous?: string };

export function generateCspScramble({ reference, previous }: CspScrambleRequest): string | null {
  const target = caseState(reference);
  const index = CSTIMER_SHAPES.indexOf(pairKey(target.top, target.bottom));
  if (index < 0) return null;
  const lastOrder = previous ? caseState(previous).order : undefined;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const scramble = cstimer.getScramble("sqrcsp", 0, index);
    if (scramble.split("/").length - 1 < MIN_SLICES) continue;
    // csTimer samples both layer orders and both parities for the same index.
    const state = caseState(scramble);
    if (state.top !== target.top || state.bottom !== target.bottom || state.parity !== target.parity) continue;
    if (lastOrder?.every((piece, i) => state.order[i] === piece)) continue;
    return canonicalSq1Alg(scramble);
  }
  return null;
}
