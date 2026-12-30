import { cubeLayout, parity } from "./cubeLayout";
import { replaySetup } from "./orbitSetup";

// The order of slots in the F2L engine differs from cubing.js. Read the
// reduced 2x2 (even) or 3x3 (odd) frame directly in the latter's order.
function framePieces(slots: number[][], order: number[], state: number[], solved: number[]) {
  const colors = order.map((i) => slots[i].map((k) => solved[k]));
  const orientation: number[] = [];
  const pieces = order.map((i) => {
    const slot = slots[i];
    for (let twist = 0; twist < slot.length; twist++) {
      const piece = colors.findIndex((c) => c.every((v, j) => state[slot[(j + twist) % slot.length]] === v));
      if (piece < 0) continue;
      orientation.push(twist);
      return piece;
    }
    throw Error("Invalid piece");
  });
  if (new Set(pieces).size !== order.length || orientation.reduce((a, b) => a + b, 0) % slots[0].length)
    throw Error("Invalid piece orientation or permutation");
  return { pieces, orientation };
}

export async function equivalentScramble(n: number, state: number[], search: typeof import("cubing/search")) {
  const { corners, edges, solved, fixed } = cubeLayout(n);
  if (state.length !== solved.length || fixed.some((k) => state[k] !== solved[k])) throw Error("Invalid frame");
  const CORNERS = framePieces(corners, [0, 3, 2, 1, 4, 5, 6, 7], state, solved);
  const EDGES = edges.length ? framePieces(edges, [1, 0, 3, 2, 5, 4, 7, 6, 8, 9, 11, 10], state, solved) : undefined;
  if (EDGES && parity(CORNERS.pieces) !== parity(EDGES.pieces)) throw Error("Invalid parity");
  const [{ puzzles }, { KPattern }] = await Promise.all([import("cubing/puzzles"), import("cubing/kpuzzle")]);
  const kp = await puzzles[EDGES ? "3x3x3" : "2x2x2"].kpuzzle();
  const pattern = new KPattern(kp, { ...kp.defaultPattern().patternData, CORNERS, ...(EDGES ? { EDGES } : {}) });
  const solution = EDGES
    ? await search.experimentalSolve3x3x3IgnoringCenters(pattern)
    : await search.experimentalSolve2x2x2(pattern);
  // Return only the fully replayed setup, never a putative video solution.
  return replaySetup(n, state, solution.toString());
}
