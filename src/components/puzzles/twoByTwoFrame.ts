import { Alg } from "cubing/alg";
import type { KPattern } from "cubing/kpuzzle";
import { FACES, getModel } from "@/views/TwoSolver/engine/state";

/** A 2×2 has no centers. Relabel the solved colors *before* the inverse so
 * the grip, the case and every move of the displayed solution stay intact. */
export async function orientTwoByTwo(pattern: KPattern, inverse: Alg) {
  const model = await getModel();
  const { pieces, orientation } = pattern.patternData.CORNERS;
  const lower = pieces.slice(4).map((piece, i) => ({ piece, twist: orientation[i + 4] }));
  let best = model.rotations[0];
  let bestScore = -1;
  for (const rotation of model.rotations) {
    let down = 0, aligned = 0;
    for (const [index, { piece, twist }] of lower.entries()) {
      const code = rotation.state[piece];
      const home = Math.floor(code / 3);
      if (FACES[home][(3 - (code + twist) % 3) % 3] !== "D") continue;
      down++;
      if (home === index + 4) aligned++;
    }
    // A completed face or three placed corners identifies the working bottom.
    // Prefer matching side colors, then the original frame on ties.
    const score = down * 5 + aligned;
    if (down >= 3 && score > bestScore) {
      best = rotation;
      bestScore = score;
    }
  }
  if (!best.tokens.length) return { pattern, setup: inverse };
  const setup = new Alg(best.tokens.join(" ")).concat(inverse);
  return { setup, pattern: pattern.kpuzzle.defaultPattern().applyAlg(setup) };
}
