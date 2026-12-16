import type { AlgItem } from "@/services/cubing-pro/algs/algs";
import { getCustomAlgs } from "@/services/cubing-pro/algs/customAlgs";
import { buildAlgsKey, getAlgsSelection } from "./storage";

/** Resolve the saved solution ID/index or custom choice consistently for cards and exports. */
export function selectedFormula(cube: string, classId: string, setName: string, groupName: string, alg: AlgItem) {
  const key = buildAlgsKey(cube, classId, setName, groupName, alg.name);
  const selection = getAlgsSelection(key, alg);
  const custom = selection?.source === "custom" ? getCustomAlgs(key) : [];
  const formulas = custom.length ? custom : alg.algs;
  const index = selection?.index ?? 0;
  const selectedIdx = formulas[index] === undefined ? 0 : index;
  return {
    formulas,
    selectedIdx,
    formula: formulas[selectedIdx] ?? "",
    scramble: alg.scrambles?.[custom.length ? 0 : selectedIdx] ?? alg.scrambles?.[0] ?? "",
  };
}
