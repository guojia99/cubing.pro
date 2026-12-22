import type { AlgItem } from "@/services/cubing-pro/algs/algs";
import { shortestCspIndex } from "@/services/cubing-pro/algs/cspCatalog";
import { getCustomAlgs } from "@/services/cubing-pro/algs/customAlgs";
import { buildAlgsKey, getAlgsSelection } from "./storage";

function resolveLibraryVariantIndex(
  variant: AlgItem,
  selection: { index: number; solutionId?: string | null },
  alg: AlgItem,
): number {
  const variantIndex = selection.solutionId && variant.solutionIds
    ? variant.solutionIds.indexOf(selection.solutionId)
    : selection.index;
  const formula = variant.algs[variantIndex];
  if (formula === undefined) return -1;
  const byId = selection.solutionId ? alg.solutionIds?.indexOf(selection.solutionId) ?? -1 : -1;
  return byId >= 0 ? byId : alg.algs.indexOf(formula);
}

/** Read the canonical preference, falling back to the old per-algorithm keys. */
export function getGroupedFormulaPreferences(
  cube: string,
  classId: string,
  setName: string,
  groupName: string,
  alg: AlgItem,
) {
  const key = buildAlgsKey(cube, classId, setName, groupName, alg.name);
  const customFormulas = [...getCustomAlgs(key)];
  const legacyChoices: Array<{
    variant: AlgItem;
    selection: ReturnType<typeof getAlgsSelection>;
    customs: string[];
  }> = [];

  for (const variant of alg.catalogVariants ?? []) {
    const legacyKey = buildAlgsKey(cube, classId, setName, groupName, variant.name);
    if (legacyKey === key) continue;
    const customs = getCustomAlgs(legacyKey);
    for (const formula of customs) {
      if (!customFormulas.includes(formula)) customFormulas.push(formula);
    }
    legacyChoices.push({
      variant,
      selection: getAlgsSelection(legacyKey, variant),
      customs,
    });
  }

  const savedSelection = getAlgsSelection(key, alg);
  if (savedSelection) return { selection: savedSelection, customFormulas };

  for (const legacy of legacyChoices) {
    const selection = legacy.selection;
    if (!selection) continue;
    if (selection.source === "custom") {
      const formula = legacy.customs[selection.index];
      const index = formula === undefined ? -1 : customFormulas.indexOf(formula);
      if (index >= 0) return { selection: { source: "custom" as const, index }, customFormulas };
      continue;
    }
    const index = resolveLibraryVariantIndex(legacy.variant, selection, alg);
    if (index >= 0) {
      return {
        selection: { source: "library" as const, index, solutionId: alg.solutionIds?.[index] },
        customFormulas,
      };
    }
  }

  if (alg.cspCaseNumber && alg.algs.length) {
    const index = shortestCspIndex(alg.algs);
    return { selection: { source: "library" as const, index, solutionId: alg.solutionIds?.[index] }, customFormulas };
  }
  return { selection: null, customFormulas };
}

/** Resolve the saved solution ID/index or custom choice consistently for cards and exports. */
export function selectedFormula(cube: string, classId: string, setName: string, groupName: string, alg: AlgItem) {
  const { selection, customFormulas } = getGroupedFormulaPreferences(cube, classId, setName, groupName, alg);
  const custom = selection?.source === "custom" ? customFormulas : [];
  const formulas = custom.length ? custom : alg.algs;
  const index = selection?.index ?? 0;
  const selectedIdx = formulas[index] === undefined ? 0 : index;
  return {
    formulas,
    selectedIdx,
    solutionZ2: custom.length ? undefined : alg.solutionZ2,
    formula: formulas[selectedIdx] ?? "",
    scramble: alg.scrambles?.[custom.length ? 0 : selectedIdx] ?? alg.scrambles?.[0] ?? "",
  };
}
