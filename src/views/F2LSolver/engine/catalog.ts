import type { FormulaItem } from "../../Algs/types";
import { groupFormulaItemsByCase } from "../../Algs/utils/formulaPracticeCases";
import { analyzeAlgorithm, type CubieTransform, type ParsedMove } from "./cube";

export const CATEGORY_IDS = ["f2l", "advancedF2l", "pseudoslotting", "zbls", "wv", "sv"] as const;
export type CategoryId = (typeof CATEGORY_IDS)[number];
export const CATEGORY_NAMES: Record<CategoryId, string> = {
  f2l: "F2L", advancedF2l: "Advanced F2L", pseudoslotting: "Pseudoslotting", zbls: "ZBLS", wv: "WV", sv: "SV",
};

export type FormulaRecord = {
  id: string;
  category: CategoryId;
  classId: string;
  item: FormulaItem;
  libraryIndex: number;
  rawAlg: string;
  moves: ParsedMove[];
  restoreRotation: string;
  transform: CubieTransform;
};
export type CatalogProgress = { category: CategoryId; done: number; total: number };
export type CatalogLoad = { records: FormulaRecord[]; skipped: number; total: number };

type RawCatalog = {
  key: CategoryId;
  classId: string;
  records: { name: string; group: string; set: string; algs: string[] }[];
};

export async function loadFormulaCatalog(
  onProgress: (progress: CatalogProgress) => void = () => {},
): Promise<CatalogLoad> {
  const records: FormulaRecord[] = [];
  let skipped = 0, total = 0;
  const catalogs = await Promise.all(CATEGORY_IDS.map(async (category) => {
    const response = await fetch(`/f2l-solver/data/${category}.json`);
    if (!response.ok) throw new Error(`${category} 公式数据载入失败 (${response.status})`);
    const catalog = await response.json() as RawCatalog;
    if (catalog.key !== category || !catalog.records.length) throw new Error(`Invalid ${category} catalog`);
    return catalog;
  }));
  for (const catalog of catalogs) {
    const category = catalog.key;
    let done = 0;
    // Share one library case across its variants. The worker sends only the cases used by the routes.
    const items = groupFormulaItemsByCase(catalog.records.map(({ set, group, name, algs }) => ({
      setName: set, groupName: group, alg: { name, algs },
    })));
    const categoryTotal = items.reduce((sum, item) => sum + item.alg.algs.length, 0);
    for (const item of items) for (const [libraryIndex, rawAlg] of item.alg.algs.entries()) {
      done++;
      total++;
      try {
        const parsed = analyzeAlgorithm(rawAlg);
        records.push({
          id: `${category}:${item.alg.name}:${done}`,
          category,
          classId: catalog.classId,
          item,
          libraryIndex,
          rawAlg,
          ...parsed,
        });
      } catch {
        skipped++;
      }
      if (done % 200 === 0) onProgress({ category, done, total: categoryTotal });
    }
    onProgress({ category, done, total: categoryTotal });
  }
  return { records, skipped, total };
}
