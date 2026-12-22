import { getFormulaCaseName } from "../Algs/utils/formulaCaseName";
import { describe, matchesStructure } from "../TwoSolver/engine/structure";
import { SOLVED, invert, moveCount, parseMoves, type CubeModel } from "../TwoSolver/engine/state";
import { METHODS, type MethodData, type MethodId } from "../TwoSolver/engine/types";

export const studyMethods = METHODS.filter(({ family }) => ["EG", "TCLL", "LS"].includes(family));
export type StudyCase = { method: MethodId; name: string; number: string; finish: string[] };
export type Subset = { name: string; cases: StudyCase[] };

function shorter(candidate: string[], previous: string[]) {
  const diff = moveCount(candidate) - moveCount(previous);
  return diff < 0 || (diff === 0 && candidate.length < previous.length);
}

/** Align the white pattern within a subset, so changing the case exposes the
 * side colors. The reference formula must undo any initial U adjustment. */
export function studySubsets(model: CubeModel, { method, records }: MethodData): Subset[] {
  const groups = new Map<string, { mask: number; cases: Map<string, StudyCase> }>();
  const ls = method.startsWith("LS");
  const tcll = method.startsWith("TCLL");
  for (const { name, group, algs } of records) for (const raw of algs) {
    let moves: string[];
    try { moves = parseMoves(raw); } catch { continue; }
    if (!moves.length) continue;
    const target = model.applySequence(SOLVED, invert(moves));
    const info = describe(model, target, "D");
    if (!matchesStructure(method, info)) continue;
    // Keep the twisted corner or the open slot at DFR for every card.
    if (ls && info.twists[0] !== -1) continue;
    if (tcll && info.twists[0] === 0) continue;
    const subset = groups.get(group);
    const label = getFormulaCaseName(name);
    const previous = subset?.cases.get(label);
    for (const auf of [[], ["U"], ["U2"], ["U'"]]) {
      const state = model.applySequence(target, auf);
      if (ls && !model.stickers(state)[0].includes("D")) continue;
      const mask = model.mask(state, "U");
      if (subset && mask !== subset.mask) continue;
      const finish = [...invert(auf), ...moves];
      // The snapshot has several algorithms per case. Prefer fewer turns,
      // then fewer grip changes, while retaining the catalog order on ties.
      if (!previous || shorter(finish, previous.finish)) {
        const entry = subset ?? { mask, cases: new Map<string, StudyCase>() };
        entry.cases.set(label, { method, name: label, number: label.slice(label.lastIndexOf(" ") + 1), finish });
        groups.set(group, entry);
      }
      break;
    }
  }
  return Array.from(groups, ([name, { cases }]) => ({
    name, cases: Array.from(cases.values()).sort((a, b) => Number(a.number) - Number(b.number)),
  }));
}
