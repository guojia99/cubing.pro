import { evaluateErgonomics, SCORE_VERSION } from "./ergonomics";
import { type CubeModel, isRotation, isSetupRotation, moveCount, parseMoves, SOLVED, type State } from "./state";
import { describe, matchesStructure } from "./structure";
import { COLORS, METHODS, type MethodId, type SearchOptions, type SearchResult, type Solution } from "./types";

export const TRAINING_VERSION = `base-v1:${SCORE_VERSION}`;
export const HISTORY_KEY = "cubing.pro.two-solver.scored.v1";
export const HISTORY_LIMIT = 200;
export type TrainingMode = "base" | "full";
export type Target = { method: MethodId; color: string };
export type Attempt = { moves: string[]; boundary: number | null };
export type Reference = { count: number; alg: string; name: string };
export type Benchmarks = { base: Reference; full: Reference; reason: SearchResult["reason"] };
export type Challenge = Target & {
  mode: TrainingMode; scramble: string; options: SearchOptions; benchmarks: Benchmarks;
};
export type Score = {
  failure: "base" | "unsolved" | "boundary" | null;
  value: number | null; base: number; total: number; baseEfficiency: number; totalEfficiency: number; smoothness: number;
};
export type TrainingRecord = Challenge & Attempt & {
  version: string; id: string; date: number; elapsedMs: number; score: Score;
};

export function isBase(model: CubeModel, state: State, target: Target) {
  return matchesStructure(target.method, describe(model, state, target.color));
}

/** Search verifies full executions, but ranks by cost. A cancelled execution may
 * never visit its source base, so compare the two stages independently. */
export function benchmarks(model: CubeModel, initial: State, target: Target, result: SearchResult): Benchmarks | null {
  if (result.reason === "cancelled") return null;
  let base: { candidate: Solution; grip: string[]; count: number } | undefined;
  let full: Solution | undefined;
  for (const candidate of result.solutions) {
    if (candidate.method !== target.method || candidate.color !== target.color) continue;
    const original = parseMoves(candidate.original);
    const tail = parseMoves([candidate.base, candidate.preAuf, candidate.algorithm, candidate.postAuf].filter(Boolean).join(" "));
    if (tail.length > original.length || tail.some((move, index) => original[original.length - tail.length + index] !== move)) continue;
    const grip = original.slice(0, original.length - tail.length);
    const baseState = model.applySequence(initial, [...grip, ...parseMoves(candidate.base)]);
    if (!isBase(model, baseState, target)) continue;
    const execution = [...parseMoves(candidate.orientation), ...parseMoves(candidate.execution)];
    if (!model.solved(model.applySequence(initial, execution))) continue;
    const baseCount = moveCount(parseMoves(candidate.base));
    if (!base || baseCount < base.count) base = { candidate, grip, count: baseCount };
    const fullCount = moveCount(execution);
    if (!full || fullCount < moveCount([...parseMoves(full.orientation), ...parseMoves(full.execution)])) full = candidate;
  }
  if (!base || !full) return null;
  return {
    base: { count: base.count, alg: [...base.grip, ...parseMoves(base.candidate.base)].join(" "), name: base.candidate.caseName },
    full: { count: moveCount([...parseMoves(full.orientation), ...parseMoves(full.execution)]), alg: `${full.orientation} ${full.execution}`.trim(), name: full.caseName },
    reason: result.reason,
  };
}

/** Track the virtual centers through any whole-cube moves in the scramble.
 * The same scramble keeps the same physical state whichever color is chosen. */
export function practiceRotation(model: CubeModel, scramble: string, color: string): string | undefined {
  const frame = model.applySequence(SOLVED, parseMoves(scramble).filter(isRotation));
  const grip = model.rotations.find(({ tokens }) => model.stickers(model.applySequence(frame, tokens))[4][0] === color);
  if (!grip) throw new Error("Unknown practice color");
  return grip.tokens[0]; // BFS: any face can be brought to D in zero or one rotation.
}

export function initialState(model: CubeModel, scramble: string, setupRotation?: string) {
  const state = model.applySequence(SOLVED, parseMoves(scramble));
  return setupRotation ? model.apply(state, setupRotation) : state;
}

const efficiency = (reference: number, actual: number) => actual ? Math.min(100, 100 * reference / actual) : 100;

export function scoreAttempt(model: CubeModel, challenge: Challenge, attempt: Attempt): Score {
  const { moves, boundary } = attempt;
  const { mode, benchmarks: reference } = challenge;
  const end = mode === "base" ? moves.length : boundary;
  const validEnd = end !== null && Number.isInteger(end) && end >= 0 && end <= moves.length;
  const prefix = moves.slice(0, validEnd ? end : 0);
  const state = initialState(model, challenge.scramble, challenge.options.setupRotation);
  const base = moveCount(prefix), total = moveCount(moves);
  const failure = !validEnd ? "boundary" : !isBase(model, model.applySequence(state, prefix), challenge) ? "base"
    : mode === "full" && !model.solved(model.applySequence(state, moves)) ? "unsolved" : null;
  const baseEfficiency = efficiency(reference.base.count, base);
  const totalEfficiency = efficiency(reference.full.count, total);
  const smoothness = evaluateErgonomics(moves).score;
  const weighted = mode === "base" ? baseEfficiency * .75 : baseEfficiency * .35 + totalEfficiency * .4;
  return { failure, value: failure ? null : Math.round(weighted + smoothness * .25),
    base, total, baseEfficiency, totalEfficiency, smoothness };
}

export const emptyAttempt: Attempt = { moves: [], boundary: null };
export type InputAction = { type: "append"; moves: string[] } | { type: "mark"; at: number | null }
  | { type: "undo" | "clear" | "prime" | "double" };

/** Keep raw turns, including repeated faces. A modifier changes one turn;
 * undoing past the marker invalidates it instead of silently moving it. */
export function editAttempt(attempt: Attempt, action: InputAction): Attempt {
  const { moves, boundary } = attempt;
  switch (action.type) {
    case "append": {
      const next = moves.concat(action.moves);
      return next.length <= 200 && moveCount(next) <= 100 ? { ...attempt, moves: next } : attempt;
    }
    case "mark": return { ...attempt, boundary: action.at };
    case "clear": return emptyAttempt;
    case "undo": return { moves: moves.slice(0, -1), boundary: boundary === moves.length ? null : boundary };
    case "prime": case "double": {
      const last = moves.at(-1);
      if (!last) return attempt;
      const suffix = action.type === "double" ? "2" : "'";
      return { ...attempt, moves: [...moves.slice(0, -1), last[0] + (last.endsWith(suffix) ? "" : suffix)] };
    }
  }
}

export function averageScore(records: TrainingRecord[]) {
  const graded = records.flatMap(r => r.score.value === null ? [] : [r.score.value]);
  return graded.length ? Math.round(graded.reduce((sum, value) => sum + value, 0) / graded.length) : null;
}

/** Local records are untrusted. Only restore bounded canonical notation for replay. */
export function readRecords(raw: string | null): TrainingRecord[] {
  const rows: unknown = JSON.parse(raw || "[]");
  if (!Array.isArray(rows)) throw new Error("Invalid history");
  const notation = (alg: unknown) => typeof alg === "string" && alg.length <= 4000 && /^(?:[URFDLBxyz](?:2|')? ?)*$/.test(alg);
  const reference = (r?: Reference) => !!r && Number.isInteger(r.count) && r.count >= 0 && notation(r.alg) && typeof r.name === "string";
  const percentage = (n: number) => Number.isFinite(n) && n >= 0 && n <= 100;
  return rows.slice(0, HISTORY_LIMIT).filter((r: TrainingRecord) =>
    r?.version === TRAINING_VERSION && typeof r.id === "string" && Number.isFinite(new Date(r.date).getTime()) && Number.isFinite(r.elapsedMs)
    && ["full", "base"].includes(r.mode) && METHODS.some(m => m.id === r.method) && COLORS.some(c => c.id === r.color)
    && notation(r.scramble) && Array.isArray(r.moves) && r.moves.length <= 200 && r.moves.every((m: unknown) => typeof m === "string" && /^[URFDLBxyz](?:2|')?$/.test(m))
    && (r.boundary === null || (Number.isInteger(r.boundary) && r.boundary >= 0 && r.boundary <= r.moves.length))
    && reference(r.benchmarks?.base) && reference(r.benchmarks?.full) && ["complete", "time", "limit", "cancelled"].includes(r.benchmarks.reason)
    && Number.isFinite(r.options?.maxSolutions) && (r.options.setupRotation === undefined || isSetupRotation(r.options.setupRotation))
    && r.score && [null, "base", "unsolved", "boundary"].includes(r.score.failure)
    && (r.score.value === null || percentage(r.score.value)) && [r.score.base, r.score.total, r.score.baseEfficiency, r.score.totalEfficiency, r.score.smoothness].every(percentage));
}
