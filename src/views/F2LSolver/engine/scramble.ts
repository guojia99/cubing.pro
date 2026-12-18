import { bottomPieces, inspectBottomStage, parseScramble, type Face } from "./cube";

export type ScrambleSettings = { bottom?: Face; solvedSlots: 0 | 1 | 2 | 3 | null; previousFacelets?: string };

function customMask(bottom: Face, count: number) {
  const { cross, slots } = bottomPieces(bottom);
  // csTimer's 333custom uses our cubie order: 12 edges, then 8 corners.
  // Zero fixes a piece's permutation and its orientation 20 entries later.
  const mask = Array<number>(40).fill(1);
  function fix(piece: number) {
    mask[piece] = mask[piece + 20] = 0;
  }
  cross.forEach(fix);
  const remaining = [...slots];
  for (let i = 0; i < count; i++) {
    const [{ edge, corner }] = remaining.splice(Math.floor(Math.random() * remaining.length), 1);
    fix(edge);
    fix(12 + corner);
  }
  return mask;
}

export function generateF2LScramble(
  { bottom = "D", solvedSlots, previousFacelets }: ScrambleSettings,
  getScramble: typeof import("cstimer_module").getScramble,
): string | null {
  const mask = solvedSlots === null || (bottom === "D" && solvedSlots === 0) ? null : customMask(bottom, solvedSlots);
  // Free pieces can solve another pair by chance. Check the actual scramble
  // before showing it, and never return the same position twice in a row.
  for (let attempt = 0; attempt < 12; attempt++) {
    const raw = mask ? getScramble("333custom", 0, mask) : getScramble(solvedSlots === null ? "333" : "f2l", 0);
    const scramble = raw.trim().replace(/\s+/g, " ");
    if (!scramble.split(" ").every((move) => /^[URFDLB][2']?$/.test(move))) continue;
    const cube = parseScramble(scramble);
    if ("error" in cube || cube.facelets === previousFacelets) continue;
    if (solvedSlots === null) return scramble;
    const stage = inspectBottomStage(cube.state, bottom);
    if (stage.crossSolved && stage.solvedSlots.length === solvedSlots) return scramble;
  }
  return null;
}
