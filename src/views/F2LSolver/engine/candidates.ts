import { evaluateErgonomics } from "@/views/TwoSolver/engine/ergonomics";
import type { CategoryId, FormulaRecord } from "./catalog";
import {
  analyzeAlgorithm, applyTransform, bottomPieces, inspectBottomStage, parseAlgorithm,
  type CubieState, type ParsedMove,
} from "./cube";

export const SLOTS = bottomPieces("D").slots;
export const SLOT_NAMES = ["FR", "FL", "BL", "BR"];
const AUFS = ["", "U", "U2", "U'"].map(analyzeAlgorithm);
const GRIPS = ["", "y", "y2", "y'"];
const ROTATION = /^[xyz]$/;

export function score(moves: ParsedMove[]) {
  let penalty = 0;
  const proxy = moves.map(({ family, text }) => {
    // The reference table is for outer turns. Approximate slices on their
    // corresponding axis and charge separately for wide and slice turns.
    const slice = ({ M: "R", E: "U", S: "F" } as Record<string, string>)[family];
    penalty += slice ? 5 : family.endsWith("w") ? 2 : 0;
    return (slice ?? family[0]) + text.slice(family.length);
  });
  return Math.max(1, Math.round(evaluateErgonomics(proxy).score - penalty));
}

export function simplify(moves: ParsedMove[]) {
  const result: ParsedMove[] = [];
  for (const move of moves) {
    const previous = result.at(-1);
    if (previous?.family !== move.family) {
      result.push(move);
      continue;
    }
    result.pop();
    const amount = (previous.amount + move.amount) % 4;
    if (amount) result.push({ family: move.family, amount, text: move.family + ["", "", "2", "'"][amount] });
  }
  return result;
}

export function metrics(moves: ParsedMove[]) {
  return {
    execution: moves.map((move) => move.text).join(" "),
    moveCount: moves.filter((move) => !ROTATION.test(move.family)).length,
    gripScore: score(moves),
  };
}

type Candidate = {
  record: FormulaRecord;
  transform: CubieState;
  moves: ParsedMove[];
  stats?: ReturnType<typeof metrics>;
};
type Index = Map<number, Candidate[]>;
const EO_ONLY = -1;
const cache = new WeakMap<FormulaRecord[], Map<CategoryId, Index>>();

// A transform describes the source position and orientation delta for each
// destination. Look up both pieces together, not all 4 AUFs of every formula.
function key(corner: number, edge: number, c: number, co: number, e: number, eo: number) {
  return (((((corner * 12 + edge) * 8 + c) * 3 + co) * 12 + e) * 2 + eo);
}

function buildIndex(records: FormulaRecord[], category: CategoryId) {
  const index: Index = new Map();
  // These two sets are published in one grip; the other sets already contain
  // alternatives for all four slots. Return to the route's frame after each.
  const pseudo = category === "pseudoslotting";
  const grips = pseudo || category === "sv" ? GRIPS : [""];
  for (const record of records) {
    if (record.category !== category) continue;
    for (const grip of grips) {
      const alg = grip ? analyzeAlgorithm(`${grip} ${record.rawAlg}`) : record;
      const stage = inspectBottomStage(alg.transform, "D");
      if (!stage.crossSolved) continue;
      const body = [...alg.moves, ...parseAlgorithm(alg.restoreRotation)];
      const affected = SLOTS.filter(({ corner }) => !stage.solvedSlots.includes(corner));
      for (const auf of AUFS) {
        const t = applyTransform(auf.transform, alg.transform);
        const candidate = { record, transform: t, moves: simplify([...auf.moves, ...body]) };
        // The ZBLS O cases orient the last layer when all pairs are in place.
        if (category === "zbls" && !affected.length) {
          const bucket = index.get(EO_ONLY) ?? [];
          bucket.push(candidate);
          index.set(EO_ONLY, bucket);
        }
        for (const { corner } of affected) for (const { corner: other, edge } of affected) {
          // A pseudo pair places a corner and the edge of a different slot.
          if (pseudo ? corner === other : corner !== other) continue;
          if (pseudo && ((t.cp[corner] === corner && !t.co[corner]) || (t.ep[edge] === edge && !t.eo[edge]))) continue;
          const id = key(corner, edge, t.cp[corner], t.co[corner], t.ep[edge], t.eo[edge]);
          const bucket = index.get(id) ?? [];
          bucket.push(candidate);
          index.set(id, bucket);
        }
      }
    }
  }
  return index;
}

export function prepareIndexes(records: FormulaRecord[], categories: CategoryId[]) {
  const indexes = cache.get(records) ?? new Map<CategoryId, Index>();
  cache.set(records, indexes);
  return categories.map((category) => {
    const index = indexes.get(category) ?? buildIndex(records, category);
    indexes.set(category, index);
    return { category, index };
  });
}

export function* matches(state: CubieState, solved: number[], indexes: ReturnType<typeof prepareIndexes>) {
  const open = SLOTS.filter(({ corner }) => !solved.includes(corner));
  const seen = new Set<Candidate>();
  for (const { category, index } of indexes) {
    if (!open.length && category === "zbls" && state.eo.some(Boolean)) {
      for (const candidate of index.get(EO_ONLY) ?? []) {
        const after = applyTransform(state, candidate.transform);
        if (!after.eo.some(Boolean)) yield { candidate, after, solved };
      }
    }
    const last = category === "zbls" || category === "wv" || category === "sv";
    if (last && open.length !== 1) continue;
    for (const { corner } of open) for (const { corner: other, edge } of open) {
      if (category === "pseudoslotting" ? corner === other : corner !== other) continue;
      const c = state.cp.indexOf(corner), e = state.ep.indexOf(edge);
      const id = key(corner, edge, c, (3 - state.co[c]) % 3, e, state.eo[e]);
      for (const candidate of index.get(id) ?? []) {
        if (seen.has(candidate)) continue;
        seen.add(candidate);
        const after = applyTransform(state, candidate.transform);
        if (last && (after.eo.some(Boolean) || (category !== "zbls" && after.co.some(Boolean)))) continue;
        const stage = inspectBottomStage(after, "D");
        if (solved.some((slot) => !stage.solvedSlots.includes(slot))) continue;
        yield { candidate, after, solved: stage.solvedSlots };
      }
    }
  }
}
