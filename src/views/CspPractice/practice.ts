import type { AlgItem } from "@/services/cubing-pro/algs/algs";
import { LOCAL_PRACTICE_CUBE, type FormulaPracticeConfig } from "@/services/cubing-pro/algs/formulaPracticeConfig";
import {
  appendFormulaPracticeRecord, clearFormulaPracticeHistory, createPracticeSession,
} from "@/services/cubing-pro/algs/formulaPracticeHistory";
import { ClientMessageError } from "@/services/cubing-pro/clientError";
import { PracticeTimer } from "@/views/Algs/components/formulaPracticeTimer";

export const CSP_SCOPE = [LOCAL_PRACTICE_CUBE, "CSP"] as const;
export const SETTINGS_KEY = "cubing.pro.csp-practice.settings.v1";

export type CspPracticeItem = {
  id: string;
  algIdx: number;
  alg: AlgItem;
  shapeName: string;
  variant: string;
  groupName: string;
  setName: string;
  reference: string;
};

export type PracticeQuestion = { item: CspPracticeItem; scramble: string };
export type ScrambleStatus = "idle" | "new" | "repeat" | "error";
export type CspSettings = Pick<FormulaPracticeConfig, "holdMs" | "inspection"> & {
  mode: "slices" | "shapes";
  parity: "all" | "Odd" | "Even";
  caseNameStyle: "original" | "translated";
  search: string;
  selectedIds: Set<string>;
};

export const DEFAULT_SETTINGS: CspSettings = {
  mode: "slices", parity: "all", caseNameStyle: "original", search: "", selectedIds: new Set(),
  holdMs: 0, inspection: false,
};

// Explicit allowlist: even the free-text search stays on this device. Never use
// the algorithm library backup here: that format includes solves and ratings.
export function cloudSettings({ mode, parity, caseNameStyle, selectedIds, holdMs, inspection }: CspSettings) {
  return { version: 1, mode, parity, caseNameStyle, selectedIds: [...selectedIds], holdMs, inspection };
}

export function parseSettings(raw: string, items: Pick<CspPracticeItem, "id">[], cloud = false): CspSettings {
  let data: Partial<Record<keyof CspSettings | "version", unknown>>;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new ClientMessageError("shared.error.backupFormat");
  }
  if (!data || typeof data !== "object" || Array.isArray(data) || (cloud && (
    data.version !== 1 || !Array.isArray(data.selectedIds) || data.selectedIds.some(id => typeof id !== "string")
    || (data.mode !== "shapes" && data.mode !== "slices")
    || (data.parity !== "all" && data.parity !== "Odd" && data.parity !== "Even")
    || (data.caseNameStyle !== "translated" && data.caseNameStyle !== "original")
    || (data.holdMs !== 0 && data.holdMs !== 300 && data.holdMs !== 550) || typeof data.inspection !== "boolean"
  ))) throw new ClientMessageError("shared.error.backupFormat");
  const ids = new Set(Array.isArray(data.selectedIds) ? data.selectedIds : []);
  return {
    mode: data.mode === "shapes" ? "shapes" : "slices",
    parity: data.parity === "Odd" || data.parity === "Even" ? data.parity : "all",
    caseNameStyle: data.caseNameStyle === "translated" ? "translated" : "original",
    search: !cloud && typeof data.search === "string" ? data.search : "",
    selectedIds: new Set(items.map(item => item.id).filter(id => ids.has(id))),
    holdMs: data.holdMs === 300 || data.holdMs === 550 ? data.holdMs : 0,
    inspection: data.inspection === true,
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
