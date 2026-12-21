import { amount, moveCount, token } from "../TwoSolver/engine/state";

// Two versions of CubeRoot's 2x2 1-Look describe the same cases. A heading
// refers to the starting shape, not the family of the last-layer algorithm.
const groups = {
  insert: ["R U R'", "L' U' L", "R U' R'", "L' U L", "R U2 R'", "L' U2 L"],
  variation: ["U' R U R'", "R2 U' R'", "L2 U' L", "R2 U2 R'", "L U L", "R' U R'", "F L' U L", "F' L' U' L"],
  slot: [
    "F' R' F R", "R U R' F'", "R' U R U R'", "F R U' R'", "R' F' R F", "R U' R' U' R",
    "R U2 R'", "R' U' R", "R U' R'", "R' F R F'", "R' U2 R", "R U R'", "R' U R", "F R' F' R",
    "R2 U' R2", "R2 U R2", "R2 U R2 U' R2", "R2 U R2 U' F2 R2",
  ],
  dd: [
    "R' U2 R U' R'", "R' U' R U2 R'", "R U2 R' U R", "R U R' U2 R", "R' U R2 U' R", "R U' R2 U R'",
    "R U2 R2 U R2", "F R2 U' R2",
  ],
  ud1: [
    "R'", "R", "R2 F' R F", "R' F R U' R'", "R U R' U' R2", "R' U' R U R'", "L2 F L' F'", "L F' L' U L",
    "R' U' R U R2", "R U R' U' R", "R2 U' R' U R' F'", "R U' R2", "R' U R U' R'", "R2 F R F'",
    "R U R' U' F", "R' U R2", "R U' R' U R", "L2 F' L' F",
  ],
  ud3: ["F R U' R U R2", "R2 U R'", "B' R' U R' U' R2", "R2 U' R", "R' D R", "L D' L'", "R U' R", "R' U R'"],
  uu2: ["R2", "R2 U' R2 U' R2", "U' R2 U R2 U R2", "R' U' R U' R2", "R U R' U R2"],
  uu1: [
    "R' U2 R'", "R' U' R2", "R' U R U' R", "R U2 R", "R U R2", "R U' R' U R'", "R2 U R U' R", "R' U' R'",
    "L' F U' F'", "R2 U' R' U R'", "R U R", "L F' L F", "R2 F R U' R'", "R2 U R' U' R", "L2 F' L' U L", "R2 U' R U R'",
  ],
  uu0: [
    "R2 U2 R'", "R2 U2 R", "U' R' U' R2 U R'", "U' R U R2 U' R", "R U' R U R'", "R' U R' U' R",
    "R U R U2 R'", "R' U' R' U2 R", "R2 U' R'", "R2 U R", "R U2 R2 U' R2", "R' U2 R2 U R2", "F' R2 U' R2",
    "F L2 U L2", "R U' R' U R' U' R", "R' U R U' R U R'", "R U' R U R2", "R' U2 R' U' R", "L F' L' U L' U' L2",
    "R' U R' U2 R", "R' U2 R' U R", "R' U' F R F'", "R' U R' U' R2", "R U2 R U R'", "R' F R U' R U R2",
    "R U' R U2 R'", "R U2 R U' R'", "R U F' U' F",
  ],
  twisted: ["R2 U R' F' R'", "L2 U' L F L", "R2 U R2 F'", "F U2 R"],
  diagonalUD: ["R D R'", "R F R'", "U' R F U R'", "F' R' F", "x R U R' F' R'", "x U' R U' R' U x'", "x R U' R' U R' x'"],
  diagonalUU: ["x U L U' L x'", "x U' R' U R' x'", "x2 R U' R' U L' x", "x2 L' U L U' R x", "R2 F R2", "L2 F' L2"],
  other: ["F R2", "R' F' R' F' U' R'", "F' U2 R", "R2 F' R'", "U' F' R2", "U F' R2", "R F U2 R"],
  // Reverse BFS on the four bottom-color stickers, one shortest representative
  // per shape still missing at its minimum depth (whole-cube rotations free).
  supplement: [
    // 2 HTM
    "U' R'", "U R'", "U2 R'", "U' R2", "U2 R2",
    // 3 HTM
    "F' U' R'", "F' U R'", "F2 U R'", "F2 U2 R'", "F' U2 R2", "F2 U2 R2",
    // 4 HTM
    "U' R' U' R'", "U2 R' U' R'", "F' R' U' R'", "F R' U' R'", "F2 R' U' R'", "F2 R U' R'", "U' R2 U' R'",
    "F' R2 U' R'", "F2 R2 U' R'", "U' F' U' R'", "U F' U' R'", "U2 F' U' R'", "R' F U' R'", "U F U' R'",
    "U2 F U' R'", "R' F2 U' R'", "R F2 U' R'", "U' F2 U' R'", "U F2 U' R'", "U2 F2 U' R'", "U' R' U R'",
    "U2 R' U R'", "F' R' U R'", "U R2 U R'", "U2 R2 U R'", "R' F' U R'", "R F' U R'", "R2 F' U R'",
    "R' F U R'", "R F U R'", "R2 F U R'", "U' F U R'", "U F U R'", "U2 F U R'", "U' F2 U R'",
    "U2 F2 U R'", "U' R' U2 R'", "F' R U2 R'", "F R U2 R'", "U' R2 U2 R'", "U R2 U2 R'", "U F' U2 R'",
    "U2 F' U2 R'", "R F U2 R'", "U' F U2 R'", "R F2 U2 R'", "R2 F2 U2 R'", "U' F2 U2 R'", "U F2 U2 R'",
    "F' R' U' R2", "U' R U' R2", "F R U' R2", "F2 R U' R2", "U' R2 U' R2", "U R2 U' R2", "U' F2 U2 R2",
    "U' R' F' R2", "U2 R' F' R2", "U' R F' R2", "U2 R F' R2", "F' R2 F' R2",
    // 5 HTM
    "F' U' R' U' R'", "F2 U' R' U' R'", "F' U R' U' R'", "F U2 R' U' R'", "U F' R' U' R'", "R2 F R' U' R'", "R' U' R2 U' R'",
    "U2 F' R2 U' R'", "R' U F' U' R'", "U R' F U' R'", "U2 R' F U' R'", "F' R2 F U' R'", "F2 R2 F U' R'", "U R' F2 U' R'",
    "U2 R' F2 U' R'", "R U' F2 U' R'", "F U2 F2 U' R'", "F U R2 U R'", "F' R' F' U R'", "R2 U' F' U R'", "U' R2 F U R'",
    "R U' F2 U R'", "F' U2 F' U2 R'", "U' R2 F2 U2 R'", "R' F R U' R2", "F' U' R' F' R2",
  ],
};

export type Group = keyof typeof groups;
export type Pattern = { group: Group; alg: string; moves: number; mirror: boolean };

/** Reflect the entire grip across the M plane. x keeps its sign. */
export function mirrorAlg(alg: string) {
  return alg.split(" ").map(m => token(m[0] === "R" ? "L" : m[0] === "L" ? "R" : m[0], (m[0] === "x" ? 1 : -1) * amount(m))).join(" ");
}

export function patterns() {
  const entries = new Map<string, Pattern>();
  for (const mirror of [false, true]) for (const [group, algorithms] of Object.entries(groups)) {
    for (const source of algorithms) {
      const alg = mirror ? mirrorAlg(source) : source;
      if (!entries.has(alg)) entries.set(alg, { group: group as Group, alg, moves: moveCount(alg.split(" ")), mirror });
    }
  }
  return [...entries.values()];
}
