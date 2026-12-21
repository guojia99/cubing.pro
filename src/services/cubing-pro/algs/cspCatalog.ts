import type { AlgGroupItem, AlgItem } from "./algs";

export function cspSliceGroup(moves: string) {
  const count = moves.split("/").length - 1;
  return `${count} Slice${count === 1 ? "" : "s"}`;
}

// 3-2-1 / Parallel Edges (Even) moved to 5 Slices. Keep the original
// storage keys for practice history, selections, ratings and custom moves.
export function cspPracticeKey(group: Pick<AlgGroupItem, "groupId" | "name">, item: Pick<AlgItem, "caseId" | "name">) {
  const groupKey = item.caseId === "706f29003a5ab9f7" ? "0df59dc493621cb8" : group.groupId ?? group.name;
  return `${groupKey}:${item.caseId ?? item.name}`;
}

export function catalogStorageGroup(set: string, group: string, name: string) {
  return set === "Cubeshape Parity" && group === "5 Slices" && name === "3-2-1 / Parallel Edges (Even)"
    ? "4 Slices" : group;
}
