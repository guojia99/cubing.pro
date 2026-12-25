import { Request } from "@/services/cubing-pro/request";
import { CSP_REVISION, cspSliceGroup, shortestCspIndex } from "./cspCatalog";

export type AlgListItem = {
  name: string;
  image?: string;
  alg?: string;
  scramble?: string;
  caseCount?: number;
};

export type AlgCubeMap = {
  CubeKeys: string[];
  ClassMap: Record<string, AlgListItem[]>;
};

export type AlgItem = {
  name: string;
  algs: string[];
  caseId?: string;
  cspCaseNumber?: number;
  parity?: "Odd" | "Even";
  solutionZ2?: boolean[];
  solutionIds?: (string | null)[];
  image?: string;
  scrambles?: string[];
  /** Raw catalog entries combined into this case for the algorithm library UI. */
  catalogVariants?: AlgItem[];
  [key: string]: unknown;
};

export type AlgGroupItem = {
  name: string;
  groupId?: string;
  algs: AlgItem[];
};

export type AlgSetItem = {
  name: string;
  setId?: string;
  groups: AlgGroupItem[];
  groups_keys?: string[];
};

export type AlgClassDetail = {
  revision?: string;
  name: string;
  sets: AlgSetItem[];
  setKeys?: string[];
  [key: string]: unknown;
};

const CACHE_KEY_MAP = "alg_cubemap_cache_v3";
// Refresh pre-set-ID catalogs once while preserving the existing cache lifetime.
const CACHE_KEY_CLASS_PREFIX = "alg_class_cache_v3_";
const CACHE_TTL_MAP = 10 * 60 * 1000;
const CACHE_TTL_CLASS = 12 * 60 * 60 * 1000;
const CATALOG_ID = /^[0-9a-f]{16}$/;

export function algClassCacheKey(cube: string, classID: string, legacy = false) {
  return `${CACHE_KEY_CLASS_PREFIX}${cube}_${classID}${legacy ? "_legacy" : ""}`;
}

function isCatalogId(value: unknown): boolean {
  return typeof value === "string" && CATALOG_ID.test(value);
}

export function hasStableCatalogIds(data: AlgClassDetail | null): boolean {
  if (!Array.isArray(data?.sets)) return false;
  for (const set of data.sets) {
    if (!Array.isArray(set?.groups)) return false;
    for (const group of set.groups) {
      if (!isCatalogId(group?.groupId) || !Array.isArray(group.algs)) return false;
      for (const item of group.algs) {
        if (!Array.isArray(item?.algs)) return false;
        if (item.algs.length === 0) continue;
        const ids = item.solutionIds;
        if (!Array.isArray(ids) || ids.length !== item.algs.length) return false;
        for (const [index, moves] of item.algs.entries()) {
          if (typeof moves !== "string" || (moves !== "" && !isCatalogId(ids[index]))) return false;
        }
      }
    }
  }
  return true;
}

function getCached<T>(key: string, ttl: number): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const { data, ts } = JSON.parse(raw) as { data: T; ts: number };
    if (Date.now() - ts > ttl) {
      localStorage.removeItem(key);
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

function setCached<T>(key: string, data: T, ...legacyKeys: string[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify({ data, ts: Date.now() }));
    for (const legacyKey of legacyKeys) localStorage.removeItem(legacyKey);
  } catch {
    // storage full
  }
}

export async function getAlgCubeMap(): Promise<AlgCubeMap> {
  const cached = getCached<AlgCubeMap>(CACHE_KEY_MAP, CACHE_TTL_MAP);
  if (cached) return cached;

  const res = await Request.get<AlgCubeMap>("/public/algorithm/");
  setCached(CACHE_KEY_MAP, res.data, "alg_cubemap_cache_v2");
  return res.data;
}

export async function getAlgCubeClass(
  cube: string,
  classID: string,
  revision?: "legacy",
): Promise<AlgClassDetail> {
  const csp = cube === "sq1" && classID === "CSP";
  const legacy = csp && revision === "legacy";
  function cacheable(data: AlgClassDetail) {
    if (!hasStableCatalogIds(data)) return false;
    if (!csp || legacy) return !legacy || data.revision === "legacy";
    return data.revision === CSP_REVISION && data.sets.length > 0 && data.sets.every(set => set.groups.length > 0 && set.groups.every(group =>
      group.algs.length > 0 && group.algs.every(({ algs, cspCaseNumber, parity, solutionZ2, scrambles }) =>
        !!cspCaseNumber && Number.isInteger(cspCaseNumber) && cspCaseNumber >= 1 && cspCaseNumber <= 90 &&
        (parity === "Odd" || parity === "Even") && algs.length > 0 &&
        Array.isArray(solutionZ2) && solutionZ2.length === algs.length && solutionZ2.includes(false) &&
        Array.isArray(scrambles) && scrambles.length === algs.length &&
        algs.every((a, i) => a.trim() && typeof solutionZ2[i] === "boolean" && typeof scrambles[i] === "string" && scrambles[i].trim()) &&
        cspSliceGroup(algs[shortestCspIndex(algs)]) === group.name)));
  }
  const cacheKey = algClassCacheKey(cube, classID, legacy);
  const cached = getCached<AlgClassDetail>(cacheKey, CACHE_TTL_CLASS);
  if (cached && cacheable(cached)) return cached;

  const res = await Request.get<AlgClassDetail>(
    `/public/algorithm/${encodeURIComponent(cube)}/${encodeURIComponent(classID)}${legacy ? "?revision=legacy" : ""}`,
  );
  if (cacheable(res.data)) {
    setCached(cacheKey, res.data, `alg_class_cache_${cube}_${classID}`, `alg_class_cache_v2_${cube}_${classID}`);
  } else if (csp) {
    throw new Error("Incompatible CSP catalog revision");
  }
  return res.data;
}
