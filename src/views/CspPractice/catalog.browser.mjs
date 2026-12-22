import { createRequire } from "node:module";
import { invertSq1Alg } from "../../vendor/puzzle-drawing/shared/src/sq1_notation.ts";
import { CSP_REVISION, cspSliceGroup, shortestCspIndex } from "../../services/cubing-pro/algs/cspCatalog.ts";
export { playCspMoves, solvesCsp } from "../../services/cubing-pro/algs/csp.ts";

const cases = createRequire(import.meta.url)("../../../scripts/fixtures/squango.json");
const id = number => number.toString(16).padStart(16, "0");

export function groupsFor(...branches) {
  const groups = new Map();
  for (const [number, parity] of branches) {
    const item = cases[number - 1];
    const algs = item[parity].map(alg => alg.replace(/^z2 /, ""));
    const name = cspSliceGroup(algs[shortestCspIndex(algs)]);
    const key = number * 2 + Number(parity === "Even");
    if (!groups.has(name)) groups.set(name, { groupId: id(parseInt(name, 10)), name, algs: [] });
    groups.get(name).algs.push({
      caseId: id(key), cspCaseNumber: number, parity, name: `${item.name} (${parity})`, algs,
      scrambles: algs.map(alg => invertSq1Alg(alg)), solutionIds: algs.map((_, i) => id(key * 100 + i)),
      solutionZ2: item[parity].map(alg => alg.startsWith("z2 ")),
    });
  }
  return [...groups.values()];
}

export const cspCatalog = groups => ({
  name: "CSP", revision: CSP_REVISION, sets: [{ name: "Cubeshape Parity", groups }],
});
