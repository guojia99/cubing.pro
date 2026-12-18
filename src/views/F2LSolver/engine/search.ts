import type { CategoryId, FormulaRecord } from "./catalog";
import { matches, metrics, prepareIndexes, score, simplify, SLOTS } from "./candidates";
import {
  analyzeAlgorithm, applyAlgorithmToFacelets, applyTransform, compactRotations, FACES,
  inspectBottomStage, orientStateToBottom, stateFromCurrentView, stateKey,
  type CubeCheck, type CubieState, type Face, type ParsedMove,
} from "./cube";

export type SearchSettings = { bottom?: Face; categories: CategoryId[]; limit: number; timeoutMs: number };
export type SearchStep = ReturnType<typeof metrics> & {
  record: FormulaRecord;
  slots: string[];
  setup: string;
};
export type SearchSolution = {
  id: string;
  bottom: Face;
  front: Face;
  initialSolvedSlots: number;
  leadIn: string;
  steps: SearchStep[];
  moves: number;
  gripScore: number;
  stages: string[];
};
export type SearchProgress = { direction: number; totalDirections: number; bottom: Face; front: Face };
export type SearchResult = { solutions: SearchSolution[]; initialDirections: number; alreadySolvedDirections: number; timedOut: boolean };

type Node = {
  state: CubieState; solved: number[]; steps: SearchStep[]; stages: CubieState[];
  moves: number; tokens: ParsedMove[]; cost: number;
};
type Direction = { bottom: Face; front: Face; rotation: string; state: CubieState; solved: number[] };
const SLOT_NAMES = ["FR", "FL", "BL", "BR"];
const BEAM_WIDTH = 24;
const EXTRACTIONS = ["R U R'", "L' U' L", "L U L'", "R' U' R"].map(analyzeAlgorithm);

// Each trapped piece is in one of the other unsolved slots. A trigger on
// that slot brings it up without moving the cross or a completed pair.
function* extractions(node: Node) {
  const seen = new Set<string>();
  for (const { corner, edge } of SLOTS) {
    if (node.solved.includes(corner)) continue;
    let state = node.state;
    const setup: ParsedMove[] = [];
    for (const slot of SLOTS) {
      if (slot.corner === corner) continue;
      if (state.cp[slot.corner] !== corner && state.ep[slot.edge] !== edge) continue;
      const trigger = EXTRACTIONS[slot.corner - 4];
      state = applyTransform(state, trigger.transform);
      setup.push(...trigger.moves);
    }
    const id = stateKey(state);
    if (setup.length && !seen.has(id)) {
      seen.add(id);
      yield { state, setup };
    }
  }
}

function* extend(node: Node, indexes: ReturnType<typeof prepareIndexes>, state = node.state, setup: ParsedMove[] = []): Generator<Node> {
  let advanced = false;
  for (const { candidate, after, solved } of matches(state, node.solved, indexes)) {
    const { record } = candidate;
    const moves = setup.length ? simplify([...setup, ...candidate.moves]) : candidate.moves;
    const stats = setup.length ? metrics(moves) : (candidate.stats ??= metrics(moves));
    const slots = solved.filter((slot) => !node.solved.includes(slot)).map((slot) => SLOT_NAMES[slot - 4]);
    const step = { record, ...stats, slots, setup: setup.map((move) => move.text).join(" ") };
    advanced ||= slots.length > 0;
    yield {
      state: after, solved, steps: [...node.steps, step], stages: [...node.stages, after],
      moves: node.moves + stats.moveCount, tokens: [...node.tokens, ...moves],
      cost: node.cost + stats.moveCount + (100 - stats.gripScore) / 60,
    };
  }
  if (!advanced && !setup.length) {
    const standard = indexes.filter(({ category }) => category === "f2l");
    if (standard.length) for (const prep of extractions(node)) yield* extend(node, standard, prep.state, prep.setup);
  }
}

function replay(facelets: string, leadIn: string, node: Node) {
  const stages = [applyAlgorithmToFacelets(facelets, leadIn)];
  for (const [i, step] of node.steps.entries()) {
    const next = applyAlgorithmToFacelets(stages[i], step.execution);
    const actual = stateFromCurrentView(next);
    if ("error" in actual || stateKey(actual) !== stateKey(node.stages[i])) throw new Error("F2L replay mismatch");
    stages.push(next);
  }
  return stages;
}

function rank(node: Node) { return node.cost - node.solved.length * 8; }

function solveDirection(direction: Direction, initial: CubeCheck, indexes: ReturnType<typeof prepareIndexes>, deadline: number, limit: number) {
  const { bottom, front, state, solved } = direction;
  const leadIn = compactRotations(initial.alignment, direction.rotation);
  const complete = new Map<string, Node>();
  const seen = new Map<string, number>();
  let beam: Node[] = [{ state, solved, steps: [], stages: [], moves: 0, tokens: [], cost: 0 }];
  let timedOut = false;
  // Four insertions, with room for intermediate pseudo pairs.
  for (let depth = 0; depth < 8 && beam.length; depth++) {
    const next = new Map<string, Node>();
    for (const node of beam) {
      if (Date.now() >= deadline) { timedOut = true; break; }
      for (const child of extend(node, indexes)) {
        if (child.solved.length === 4) {
          // The same execution may appear in F2L and a matching LS set.
          // Keep the more specific last-slot source, not a duplicate route.
          const key = child.steps.map((step) => step.execution).join(" ");
          if (!complete.has(key) || child.steps.at(-1)?.record.category !== "f2l") complete.set(key, child);
          continue;
        }
        const key = stateKey(child.state);
        if ((seen.get(key) ?? Infinity) <= child.cost) continue;
        seen.set(key, child.cost);
        next.set(key, child);
      }
    }
    if (timedOut || complete.size >= limit) break;
    beam = [...next.values()].sort((a, b) => rank(a) - rank(b)).slice(0, BEAM_WIDTH);
  }
  const ranked = [...complete].sort(([, a], [, b]) => a.moves - b.moves || a.cost - b.cost);
  // Preserve alternatives (e.g. a WV finish), even if many ordinary
  // insertions are shorter. Final sorting is controlled by the player.
  const methods = new Set<CategoryId>();
  const preferred = ranked.filter(([, node]) => {
    const categories = node.steps.map((step) => step.record.category);
    const novel = categories.some((category) => !methods.has(category));
    for (const category of categories) methods.add(category);
    return novel;
  });
  const solutions = [...new Set([...preferred, ...ranked])].slice(0, limit).map(([key, node]) => ({
    id: `${bottom}:${front}:${key}`, bottom, front, initialSolvedSlots: solved.length, leadIn,
    steps: node.steps, moves: node.moves, gripScore: score(node.tokens),
    stages: replay(initial.inputFacelets, leadIn, node),
  }));
  return { solutions, timedOut };
}

export function searchF2LSolutions(
  initial: CubeCheck, records: FormulaRecord[], settings: SearchSettings,
  onProgress: (progress: SearchProgress) => void = () => {},
): SearchResult {
  const directions: Direction[] = [];
  let alreadySolvedDirections = 0;
  for (const bottom of settings.bottom ? [settings.bottom] : FACES) {
    const stage = inspectBottomStage(initial.state, bottom);
    if (!stage.crossSolved) continue;
    for (const view of orientStateToBottom(initial.state, bottom)) {
      if (stage.solvedSlots.length === 4 && !(settings.categories.includes("zbls") && view.state.eo.some(Boolean))) {
        alreadySolvedDirections++;
        continue;
      }
      directions.push({ bottom, ...view, solved: inspectBottomStage(view.state, "D").solvedSlots });
    }
  }
  const indexes = directions.length ? prepareIndexes(records, settings.categories) : [];
  const start = Date.now();
  const groups: SearchSolution[][] = [];
  let timedOut = false;
  for (const [i, direction] of directions.entries()) {
    const deadline = start + settings.timeoutMs * (i + 1) / directions.length;
    onProgress({ direction: i + 1, totalDirections: directions.length, bottom: direction.bottom, front: direction.front });
    const result = solveDirection(direction, initial, indexes, deadline, settings.limit);
    timedOut ||= result.timedOut;
    groups.push(result.solutions);
  }
  const solutions: SearchSolution[] = [];
  for (let i = 0; solutions.length < settings.limit && groups.some((group) => group[i]); i++) {
    for (const group of groups) if (group[i] && solutions.length < settings.limit) solutions.push(group[i]);
  }
  return { solutions, initialDirections: directions.length + alreadySolvedDirections, alreadySolvedDirections, timedOut };
}
