import type { AlgItem } from "@/services/cubing-pro/algs/algs";
import type { CspParity } from "@/services/cubing-pro/algs/csp";
import { LOCAL_PRACTICE_CUBE, type FormulaPracticeConfig } from "@/services/cubing-pro/algs/formulaPracticeConfig";
import {
  appendFormulaPracticeRecord, clearFormulaPracticeHistory, createPracticeSession,
} from "@/services/cubing-pro/algs/formulaPracticeHistory";
import type { ProficiencyLevel } from "@/services/cubing-pro/algs/formulaPracticeProficiency";
import { ClientMessageError } from "@/services/cubing-pro/clientError";
import { PracticeTimer } from "@/views/Algs/components/formulaPracticeTimer";
import { cspLayers, CUSTOM_NAME_LIMIT, type CspCustomNames } from "./caseNames";

export const CSP_SCOPE = [LOCAL_PRACTICE_CUBE, "CSP"] as const;
export const SETTINGS_KEY = "cubing.pro.csp-practice.settings.v1";
const LAST_SYNC_KEY = `${SETTINGS_KEY}.last-sync`;

export type CspPracticeItem = {
  id: string;
  algIdx: number;
  alg: AlgItem;
  shapeName: string;
  variant: CspParity;
  groupName: string;
  setName: string;
  reference: string;
};

export type PracticeQuestion = { item: CspPracticeItem; scramble: string; replayOf?: string };

/** Link to the exact CSP formula so the library opens its formula dialog at that entry. */
export function cspFormulaLink(item: CspPracticeItem, formulaIndex?: number): string | null {
  const index = formulaIndex ?? item.alg.algs.findIndex((formula) => formula.trim());
  if (index < 0) return null;
  const rawAlg = item.alg.algs[index];
  if (!rawAlg?.trim()) return null;

  const solutionId = item.alg.solutionIds?.[index];
  const params = solutionId && /^[0-9a-f]{16}$/.test(solutionId)
    ? new URLSearchParams({ solutionId })
    : new URLSearchParams({ set: item.setName, group: item.groupName, case: item.alg.name, alg: rawAlg });
  return `/algs/sq1/CSP/?${params.toString()}`;
}
export type ScrambleStatus = "idle" | "new" | "error";
export const SCRAMBLE_PREVIEW_SCALE = { min: 50, max: 200, step: 10 } as const;
export type CspSettings = Pick<FormulaPracticeConfig, "holdMs" | "inspection"> & {
  mode: "slices" | "shapes";
  parity: "all" | CspParity;
  caseNameStyle: "original" | "translated" | "custom";
  customNames: CspCustomNames;
  showScramblePreview: boolean;
  scramblePreviewScale: number;
  showParity: boolean;
  layerFilters: string[];
  search: string;
  selectedIds: Set<string>;
};

export const DEFAULT_SETTINGS: CspSettings = {
  mode: "slices", parity: "all", caseNameStyle: "original", customNames: {}, layerFilters: [], search: "", selectedIds: new Set(),
  holdMs: 0, inspection: false, showScramblePreview: true, scramblePreviewScale: 100, showParity: true,
};

// Explicit allowlist: even the free-text search stays on this device. Never use
// the algorithm library backup here: that format includes solves and ratings.
export function cloudSettings({
  mode, parity, caseNameStyle, customNames, layerFilters, selectedIds, holdMs, inspection, showScramblePreview, scramblePreviewScale, showParity,
}: CspSettings) {
  return {
    version: 1, mode, parity, caseNameStyle, customNames, layerFilters, selectedIds: [...selectedIds],
    holdMs, inspection, showScramblePreview, scramblePreviewScale, showParity,
  };
}

/** Compare the last successful transfer for this account, so an unchanged backup
 * cannot overwrite newer local edits on every visit. Manual downloads always apply. */
export function rememberCloudSync(userId: number, raw: string): boolean {
  const snapshot = `${userId}:${raw}`;
  try {
    if (localStorage.getItem(LAST_SYNC_KEY) === snapshot) return false;
    localStorage.setItem(LAST_SYNC_KEY, snapshot);
  } catch {
    // Sync still works without browser storage.
  }
  return true;
}

type Catalog = Pick<CspPracticeItem, "id" | "shapeName">[];

function catalogLayers(items: Catalog) {
  return new Set(items.flatMap(item => cspLayers(item.shapeName)));
}

/** Match canonical layer IDs, keeping each case only once even if both faces match. */
export function filterPracticeItems<T extends Pick<CspPracticeItem, "shapeName" | "variant">>(
  items: readonly T[], { mode, parity, layerFilters }: Pick<CspSettings, "mode" | "parity" | "layerFilters">,
) {
  const byLayer = mode === "shapes" && layerFilters.length > 0;
  return items.filter(item => (parity === "all" || item.variant === parity)
    && (!byLayer || cspLayers(item.shapeName).some(id => layerFilters.includes(id))));
}

export type CspRating = ProficiencyLevel | "unrated";

/** A rating belongs to a catalog case (including its parity), independent of solve history. */
export function cspProficiencyStats<T extends Pick<CspPracticeItem, "id" | "variant">>(
  items: T[], levels: Record<string, ProficiencyLevel>,
) {
  const cases = new Map(items.map(item => [item.id, item]));
  const groups: Record<CspRating, T[]> = { mastered: [], skilled: [], average: [], unskilled: [], unknown: [], unrated: [] };
  for (const item of cases.values()) groups[levels[item.id] ?? "unrated"].push(item);
  const rows = (Object.keys(groups) as CspRating[]).map(level => ({
    level, items: groups[level],
    odd: groups[level].filter(item => item.variant === "Odd").length,
    even: groups[level].filter(item => item.variant === "Even").length,
  }));
  return { total: cases.size, rated: cases.size - groups.unrated.length, rows };
}

/** Only store a name for a single layer from the full catalog, independent of parity or position. */
export function cleanCustomNames(value: unknown, items: Catalog, strict = false): CspCustomNames {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    if (strict) throw new ClientMessageError("shared.error.backupFormat");
    return {};
  }
  const layers = catalogLayers(items);
  const names: [string, string][] = [];
  for (const [id, name] of Object.entries(value)) {
    if (!layers.has(id)) continue;
    if (typeof name !== "string" || name.length > CUSTOM_NAME_LIMIT || /[\r\n]/.test(name)) {
      if (strict) throw new ClientMessageError("shared.error.backupFormat");
      continue;
    }
    if (name.trim()) names.push([id, name.trim()]);
  }
  return Object.fromEntries(names);
}

/** Pass current settings when restoring a cloud backup. Older backups have no layer names. */
export function parseSettings(raw: string, items: Catalog, local?: CspSettings): CspSettings {
  let data: Partial<Record<keyof CspSettings | "version", unknown>>;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new ClientMessageError("shared.error.backupFormat");
  }
  const scale = data?.scramblePreviewScale;
  const { min, max, step } = SCRAMBLE_PREVIEW_SCALE;
  const validScale = typeof scale === "number" && scale >= min && scale <= max && (scale - min) % step === 0;
  if (!data || typeof data !== "object" || Array.isArray(data) || (local && (
    data.version !== 1 || !Array.isArray(data.selectedIds) || data.selectedIds.some(id => typeof id !== "string")
    || (data.layerFilters !== undefined && (!Array.isArray(data.layerFilters) || data.layerFilters.some(id => typeof id !== "string")))
    || (data.mode !== "shapes" && data.mode !== "slices")
    || (data.parity !== "all" && data.parity !== "Odd" && data.parity !== "Even")
    || (data.caseNameStyle !== "translated" && data.caseNameStyle !== "original" && data.caseNameStyle !== "custom")
    || (data.holdMs !== 0 && data.holdMs !== 300 && data.holdMs !== 550) || typeof data.inspection !== "boolean"
    || (data.showScramblePreview !== undefined && typeof data.showScramblePreview !== "boolean")
    || (scale !== undefined && !validScale)
    || (data.showParity !== undefined && typeof data.showParity !== "boolean")
  ))) throw new ClientMessageError("shared.error.backupFormat");
  const ids = new Set(Array.isArray(data.selectedIds) ? data.selectedIds : []);
  const layers = catalogLayers(items);
  return {
    mode: data.mode === "shapes" ? "shapes" : "slices",
    parity: data.parity === "Odd" || data.parity === "Even" ? data.parity : "all",
    caseNameStyle: data.caseNameStyle === "translated" || data.caseNameStyle === "custom" ? data.caseNameStyle : "original",
    customNames: data.customNames === undefined ? local?.customNames ?? {} : cleanCustomNames(data.customNames, items, !!local),
    layerFilters: Array.isArray(data.layerFilters) ? [...new Set(data.layerFilters)].filter(id => layers.has(id)) : [],
    search: local?.search ?? (typeof data.search === "string" ? data.search : ""),
    selectedIds: new Set(items.map(item => item.id).filter(id => ids.has(id))),
    holdMs: data.holdMs === 300 || data.holdMs === 550 ? data.holdMs : 0,
    inspection: data.inspection === true,
    showScramblePreview: data.showScramblePreview !== false,
    scramblePreviewScale: validScale ? scale : DEFAULT_SETTINGS.scramblePreviewScale,
    showParity: data.showParity !== false,
  };
}

export function createCspTimer() {
  return new PracticeTimer({
    now: () => performance.now(), random: Math.random, weight: () => 1,
    create: () => createPracticeSession(...CSP_SCOPE, { mode: "random", selectedFormulas: [] }),
    append: (_, sessionId, input) => appendFormulaPracticeRecord(...CSP_SCOPE, sessionId, input),
    clear: () => clearFormulaPracticeHistory(...CSP_SCOPE),
  });
}
