import type { AlgGroupItem, AlgItem } from "./algs";
import aliases from "./cspLegacy.json";

export const CSP_REVISION = "squango-matt-v1";
export const cspSlices = (moves: string) => moves.split("/").length - 1;

export function shortestCspIndex(algs: readonly string[]) {
  return algs.reduce((best, moves, index) => cspSlices(moves) < cspSlices(algs[best]) ? index : best, 0);
}

export function cspSliceGroup(moves: string) {
  const count = cspSlices(moves);
  return `${count} Slice${count === 1 ? "" : "s"}`;
}

// Match the old setup, not its label. Matt reverses the labels on 48 shape pairs.
const original: Record<string, string[]> = aliases;
export function cspPracticeKey(group: Pick<AlgGroupItem, "groupId" | "name">, item: Pick<AlgItem, "caseId" | "name" | "cspCaseNumber">) {
  if (item.cspCaseNumber && original[item.name]) return original[item.name][0];
  const groupKey = item.caseId === "706f29003a5ab9f7" ? "0df59dc493621cb8" : group.groupId ?? group.name;
  return `${groupKey}:${item.caseId ?? item.name}`;
}

export function catalogStorageCase(set: string, group: string, name: string) {
  const legacy = set === "Cubeshape Parity" && original[name];
  return legacy ? { group: legacy[1], name: name.replace(/\((Odd|Even)\)$/, `(${legacy[2]})`) } : { group, name };
}
