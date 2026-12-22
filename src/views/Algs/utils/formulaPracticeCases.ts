import type { FormulaItem } from "../types";
import { buildFormulaKey } from "@/services/cubing-pro/algs/formulaPracticeSelection";
import { getFormulaCaseName } from "./formulaCaseName";

export { getFormulaCaseName };

export function legacyFormulaKey(item: FormulaItem): string {
  return buildFormulaKey(item.setName, item.groupName, item.alg.name);
}

function getSourceItems(item: FormulaItem): FormulaItem[] {
  if (item.variants?.length) {
    return item.variants.flatMap(getSourceItems);
  }
  if (item.alg.catalogVariants?.length) {
    return item.alg.catalogVariants.map((alg) => ({
      setName: item.setName,
      groupName: item.groupName,
      alg,
    }));
  }
  return [item];
}

/**
 * Collapse catalog rows such as "Case (Alg 1)" and "Case (Alg 2)" into one
 * practice item while retaining each original row for preference migration.
 */
export function groupFormulaItemsByCase(items: FormulaItem[]): FormulaItem[] {
  const grouped = new Map<string, FormulaItem[]>();
  for (const item of items.flatMap(getSourceItems)) {
    const caseName = getFormulaCaseName(item.alg.name);
    const key = JSON.stringify([item.setName, item.groupName, caseName]);
    const variants = grouped.get(key);
    if (variants) variants.push(item);
    else grouped.set(key, [item]);
  }

  return [...grouped.values()].map((variants) => {
    const first = variants[0];
    const caseName = getFormulaCaseName(first.alg.name);
    // No merge required. Preserve the source ID and keep solution IDs, setups
    // and CSP grip flags aligned, even if two slots contain the same moves.
    if (variants.length === 1 && first.alg.name === caseName) return first;
    const algorithms: Array<{ formula: string; solutionId: string | null }> = [];
    const seenFormulas = new Set<string>();
    const scrambles: string[] = [];
    const seenScrambles = new Set<string>();

    for (const variant of variants) {
      for (const [index, formula] of variant.alg.algs.entries()) {
        if (seenFormulas.has(formula)) continue;
        seenFormulas.add(formula);
        algorithms.push({ formula, solutionId: variant.alg.solutionIds?.[index] ?? null });
      }
      for (const scramble of variant.alg.scrambles ?? []) {
        if (seenScrambles.has(scramble)) continue;
        seenScrambles.add(scramble);
        scrambles.push(scramble);
      }
    }

    const hasSolutionIds = variants.some((variant) => Array.isArray(variant.alg.solutionIds));
    const image = variants.find((variant) => variant.alg.image)?.alg.image;
    return {
      setName: first.setName,
      groupName: first.groupName,
      variants,
      alg: {
        ...first.alg,
        name: caseName,
        caseId: undefined,
        catalogVariants: variants.map((variant) => variant.alg),
        algs: algorithms.map(({ formula }) => formula),
        ...(hasSolutionIds ? { solutionIds: algorithms.map(({ solutionId }) => solutionId) } : { solutionIds: undefined }),
        scrambles: scrambles.length ? scrambles : undefined,
        image,
      },
    };
  });
}
