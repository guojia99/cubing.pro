import {
  cspCaseState, cspParity, playCspMoves, PRACTICE_TRACE_STARTS, randomCspSquare, solvesCsp, traceCsp, type CspParity,
} from "@/services/cubing-pro/algs/csp";
import { invertSq1Alg } from "@/vendor/puzzle-drawing/shared/src/sq1_notation";
import { scrambleSq1State } from "./sq1Search";

const MIN_SLICES = 9;
const MAX_ATTEMPTS = 64;

export type CspScrambleRequest = {
  algs: readonly string[];
  parity: CspParity;
  reference: string;
  previous?: string;
};

export function generateCspScramble({ algs, parity, reference, previous }: CspScrambleRequest, random = Math.random): string | null {
  // A catalog setup is a consistency check only. Never infer or change the
  // requested variant from it, or repair a different grip after the draw.
  const example = playCspMoves(reference);
  if (!example || cspParity(example) !== parity || !algs.length ||
      !algs.every(alg => alg.trim() && solvesCsp(example, alg))) return null;
  const setup = invertSq1Alg(algs[Math.floor(random() * algs.length)]);
  const last = previous && playCspMoves(previous);
  const lastOrder = last ? cspCaseState(last).order : undefined;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const target = playCspMoves(setup, randomCspSquare(random));
    if (!target || target.grip || target.smallSliceFlipped || !playCspMoves("/", target)) return null;
    // Symmetric shapes can admit the same solution in more than one grip.
    // Compare corner positions before normalizing either layer for recognition.
    if (target.pieces.some((p, i) => (p === target.pieces[i - 1]) !== (example.pieces[i] === example.pieces[i - 1]))) return null;
    const { order } = cspCaseState(target);
    if (lastOrder?.every((piece, i) => piece === order[i])) continue;
    const scramble = scrambleSq1State(target);
    if (!scramble || scramble.split("/").length - 1 < MIN_SLICES) continue;

    // Check the actual text sent to the trainer, including every cut and the
    // middle layer. All displayed solutions must work without extra turns.
    const state = playCspMoves(scramble);
    if (!state || state.sliceSolved !== target.sliceSolved || !target.pieces.every((p, i) => p === state.pieces[i])) return null;
    if (cspParity(state) !== parity || traceCsp(state, PRACTICE_TRACE_STARTS).parity !== parity ||
        !algs.every(alg => solvesCsp(state, alg))) return null;
    return scramble;
  }
  return null;
}
