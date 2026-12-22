import {
  cspAnswer, cspCaseState, cspLayouts, playCspMoves, randomCspTarget, solvesCsp, traceCsp, type CspParity,
} from "@/services/cubing-pro/algs/csp";
import { invertSq1Alg, type Sq1State } from "@/vendor/puzzle-drawing/shared/src/sq1_notation";
import { scrambleSq1State } from "./sq1Search";

const MIN_SLICES = 9;
const MAX_ATTEMPTS = 64;

export type CspScrambleRequest = {
  algs: readonly string[];
  parity: CspParity;
  caseNumber?: number;
  solutionZ2?: readonly boolean[];
  reference: string;
  previous?: string;
};

export function generateCspScramble({ algs, parity, caseNumber, solutionZ2, reference, previous }: CspScrambleRequest, random = Math.random): string | null {
  const example = playCspMoves(reference);
  if (!example || !reference.trim() || !algs.length || (solutionZ2 && solutionZ2.length !== algs.length)) return null;
  const expected = caseNumber ?? traceCsp(example).caseNumber;
  function matches(state: Sq1State) {
    const trace = traceCsp(state);
    return trace.parity === parity && trace.caseNumber === expected;
  }
  // A symmetric grip can align a formula from the opposite branch. Check each
  // original inverse against Matt's labels before adapting it to a random hold.
  if (!matches(example) || !algs.every(moves => {
    const setup = moves.trim() && playCspMoves(invertSq1Alg(moves));
    return setup && matches(setup) && solvesCsp(setup, moves);
  })) return null;
  const layouts = cspLayouts(example);
  if (!layouts.length) return null;
  const last = previous && playCspMoves(previous);
  const lastOrder = last ? cspCaseState(last).order : undefined;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const layout = layouts[Math.floor(random() * layouts.length)];
    const target = randomCspTarget(layout, parity, random);
    const { order } = cspCaseState(target);
    if (lastOrder?.every((piece, i) => piece === order[i])) continue;
    const scramble = scrambleSq1State(target);
    if (!scramble || scramble.split("/").length - 1 < MIN_SLICES) continue;
    const state = playCspMoves(scramble);
    if (!state || state.sliceSolved !== target.sliceSolved || !target.pieces.every((p, i) => p === state.pieces[i])) return null;
    if (!matches(state) || !algs.every((moves, i) => cspAnswer(state, moves, solutionZ2?.[i]))) return null;
    return scramble;
  }
  return null;
}
