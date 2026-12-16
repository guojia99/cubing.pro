import { readStoredLocale } from "@/i18n";
import { translateShared } from "@/i18n/messages/shared";

import { LOCAL_PRACTICE_CUBE } from "./formulaPracticeConfig";

const KEY_PREFIX = "algs:formula_practice_proficiency:";

export type ProficiencyLevel = "mastered" | "skilled" | "average" | "unskilled" | "unknown";

export const PROFICIENCY_WEIGHTS: Record<ProficiencyLevel, number> = {
  mastered: 1,
  skilled: 2,
  average: 3,
  unskilled: 4,
  unknown: 5,
};

export const DEFAULT_PROFICIENCY: ProficiencyLevel = "average";

export const PROFICIENCY_LABELS: Record<ProficiencyLevel, string> = {
  get mastered() { return getProficiencyLabel("mastered"); },
  get skilled() { return getProficiencyLabel("skilled"); },
  get average() { return getProficiencyLabel("average"); },
  get unskilled() { return getProficiencyLabel("unskilled"); },
  get unknown() { return getProficiencyLabel("unknown"); },
};

export function getProficiencyLabel(level: ProficiencyLevel, locale: string = readStoredLocale()): string {
  return translateShared(locale, `shared.proficiency.${level}`);
}

type ProficiencyMap = Record<string, ProficiencyLevel>;

function storageKey(cube: string, classId: string): string {
  if (cube === LOCAL_PRACTICE_CUBE) return `cubing.pro.local-practice.proficiency:${encodeURIComponent(classId)}`;
  return `${KEY_PREFIX}${encodeURIComponent(cube)}-${encodeURIComponent(classId)}`;
}

export function getFormulaProficiency(cube: string, classId: string): ProficiencyMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(storageKey(cube, classId));
    if (!raw) return {};
    const data = JSON.parse(raw) as Record<string, string>;
    const valid: ProficiencyLevel[] = ["mastered", "skilled", "average", "unskilled", "unknown"];
    const result: ProficiencyMap = {};
    Object.entries(data).forEach(([key, val]) => {
      if (valid.includes(val as ProficiencyLevel)) {
        result[key] = val as ProficiencyLevel;
      }
    });
    return result;
  } catch {
    return {};
  }
}

export function setFormulaProficiency(
  cube: string,
  classId: string,
  formulaKey: string,
  level: ProficiencyLevel,
): boolean {
  if (!cube || !classId) return false;
  const map = getFormulaProficiency(cube, classId);
  map[formulaKey] = level;
  if (typeof window === "undefined") return false;
  try {
    localStorage.setItem(storageKey(cube, classId), JSON.stringify(map));
    return true;
  } catch { return false; }
}

export function getProficiencyLevel(
  cube: string,
  classId: string,
  formulaKey: string,
): ProficiencyLevel {
  return getFormulaProficiency(cube, classId)[formulaKey] ?? DEFAULT_PROFICIENCY;
}

export function getUnskilledFormulaKeys(cube: string, classId: string): string[] {
  const map = getFormulaProficiency(cube, classId);
  return Object.entries(map)
    .filter(([, level]) => level === "unskilled" || level === "unknown")
    .map(([key]) => key);
}
