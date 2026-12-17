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
  set: string;
  group: string;
  caseName: string;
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
    const categoryTotal = catalog.records.reduce((sum, record) => sum + record.algs.length, 0);
    for (const item of catalog.records) for (const rawAlg of item.algs) {
      done++;
      total++;
      try {
        const parsed = analyzeAlgorithm(rawAlg);
        records.push({
          id: `${category}:${item.name}:${done}`,
          category,
          classId: catalog.classId,
          set: item.set,
          group: item.group,
          caseName: item.name,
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

export function formulaLink(record: Pick<FormulaRecord, "classId" | "set" | "group" | "caseName" | "rawAlg">): string {
  const query = new URLSearchParams({ set: record.set, group: record.group, case: record.caseName, alg: record.rawAlg });
  return `/algs/333/${encodeURIComponent(record.classId)}/?${query.toString()}`;
}
