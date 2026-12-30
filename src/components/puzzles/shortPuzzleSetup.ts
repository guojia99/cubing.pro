import { wrap } from "comlink";
import { Alg } from "cubing/alg";
import type { KPattern, KPuzzle } from "cubing/kpuzzle";
import type { PuzzleID } from "cubing/twisty";
import { applyPuzzleAlg, parsePuzzleAlg, puzzleLoader } from "./model";

const dedicatedSolvers = {
  "2x2x2": "experimentalSolve2x2x2",
  "3x3x3": "experimentalSolve3x3x3IgnoringCenters",
  skewb: "solveSkewb",
  pyraminx: "solvePyraminx",
  megaminx: "solveMegaminx",
} as const;

type SearchModule = typeof import("cubing/search");
type DedicatedPuzzle = keyof typeof dedicatedSolvers;
const cacheLimit = 256;
const completed = new Map<string, string | null>();
interface PendingSearch {
  controller: AbortController;
  result: Promise<string | null>;
  subscribers: number;
}
const pending = new Map<string, PendingSearch>();
let searchModule: Promise<SearchModule> | undefined;

function searchAsset(file: string) {
  const basePath = typeof process === "undefined" ? "" : process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  return new URL(`${basePath}/two-solver/scrambler/${file}`, window.location.origin).href;
}

export function loadSearch() {
  if (!searchModule) {
    const url = searchAsset("search.js");
    searchModule = (import(/* webpackIgnore: true */ url) as Promise<SearchModule>).then((search) => {
      search.setSearchDebug({ logPerf: false, prioritizeEsbuildWorkaroundForWorkerInstantiation: true });
      return search;
    }).catch((error) => {
      searchModule = undefined;
      throw error;
    });
  }
  return searchModule;
}

function centersKey(pattern: KPattern): string {
  return pattern.patternData.CENTERS.pieces.join(",");
}

const centerRotations = new Map<string, Alg>();
function threeByThreeCenterCorrection(solved: KPattern, target: KPattern): Alg {
  if (centersKey(solved) === centersKey(target)) return new Alg();
  if (!centerRotations.size) {
    const queue = [{ pattern: solved, moves: new Alg() }];
    for (const { pattern, moves } of queue) {
      const key = centersKey(pattern);
      if (centerRotations.has(key)) continue;
      centerRotations.set(key, moves.invert());
      for (const move of ["x", "x2", "x'", "y", "y2", "y'", "z", "z2", "z'"]) {
        const next = pattern.applyMove(move);
        if (!centerRotations.has(centersKey(next))) {
          queue.push({ pattern: next, moves: moves.concat(new Alg(move)) });
        }
      }
    }
  }
  const correction = centerRotations.get(centersKey(target));
  if (!correction) throw new Error("Invalid center orientation");
  return correction;
}

function allowedGeneratorMoves(puzzle: PuzzleID, kpuzzle: KPuzzle): string[] {
  if (puzzle === "square1") return ["U_SQ_", "D_SQ_", "_SLASH_"];
  if (puzzle === "fto") return ["U", "D", "R", "L", "F", "B", "BL", "BR"];
  return Object.keys(kpuzzle.definition.moves).filter((name) =>
    /^(?:[URFDLB]|[2-7][URFDLB]|[xyz])$/.test(name),
  );
}

function sequenceSignature(puzzle: PuzzleID, kpuzzle: KPuzzle, text: string): string {
  const parsed = parsePuzzleAlg(text, puzzle, "setup");
  const moves: { quantum: string; amount: number }[] = [];
  for (const move of parsed.experimentalLeafMoves()) {
    const quantum = move.quantum.toString();
    const order = kpuzzle.moveToTransformation(quantum).repetitionOrder();
    let amount = move.amount % order;
    if (Math.abs(amount) === order / 2) amount = order / 2;
    else if (amount > order / 2) amount -= order;
    else if (amount < -order / 2) amount += order;
    const previous = moves.at(-1);
    if (previous?.quantum === quantum) {
      previous.amount = (previous.amount + amount) % order;
      if (Math.abs(previous.amount) === order / 2) previous.amount = order / 2;
      else if (previous.amount > order / 2) previous.amount -= order;
      else if (previous.amount < -order / 2) previous.amount += order;
      if (!previous.amount) moves.pop();
    } else if (amount) {
      moves.push({ quantum, amount });
    }
  }
  return moves.map((move) => move.quantum + ":" + move.amount).join(" ");
}

function standardScramble(puzzle: PuzzleID, algorithm: Alg): string {
  if (puzzle === "square1") return square1Scramble(algorithm);
  return algorithm.toString().replace(/\b((?:[2-7])?[URFDLB]|BL|BR)v\b/g, "$1'");
}

async function dedicatedSolution(puzzle: DedicatedPuzzle, target: KPattern, signal: AbortSignal): Promise<Alg> {
  const search = await loadSearch();
  signal.throwIfAborted();
  if (puzzle === "3x3x3") {
    const solved = target.kpuzzle.defaultPattern();
    const adjustment = threeByThreeCenterCorrection(solved, target);
    const solution = await search.experimentalSolve3x3x3IgnoringCenters(target.applyAlg(adjustment));
    return new Alg([adjustment.toString(), solution.toString()].filter(Boolean).join(" "));
  }
  const solverName = dedicatedSolvers[puzzle];
  return search[solverName](target);
}

interface TwipsWorker {
  solveTwipsToString(
    definition: KPuzzle["definition"], pattern: KPattern["patternData"],
    options: { generatorMoves: string[]; minDepth?: number; maxDepth: number },
  ): Promise<string>;
}

// cubing 0.63.3's experimentalSolveTwips retains its dedicated worker even after
// completion. Own the bundled Comlink worker so we can also stop a running WASM search.
async function twipsSetup(
  puzzle: PuzzleID,
  target: KPattern,
  alternateDepth: number,
  forbiddenSignatures: ReadonlySet<string>,
  signal: AbortSignal,
): Promise<string | null> {
  const worker = new Worker(searchAsset("search-worker-entry.js"), { type: "module" });
  try {
    const failed = new Promise<never>((_, reject) => {
      worker.onerror = worker.onmessageerror = reject;
    });
    const ready = new Promise<void>((resolve, reject) => {
      worker.addEventListener("message", ({ data }) => {
        if (data === "comlink-exposed") resolve();
        else reject(new Error("Unexpected search worker handshake"));
      }, { once: true });
    });
    const search = ready.then(async () => {
      const api = wrap<TwipsWorker>(worker);
      const { kpuzzle } = target;
      const definition = { ...kpuzzle.definition };
      delete definition.experimentalIsPatternSolved; // Functions cannot cross the worker boundary.
      const generatorMoves = allowedGeneratorMoves(puzzle, kpuzzle);
      const solved = kpuzzle.defaultPattern();
      for (const minDepth of [undefined, alternateDepth]) {
        if (signal.aborted || (minDepth && minDepth > 35)) return null;
        const options = minDepth ? { generatorMoves, minDepth, maxDepth: Math.min(35, minDepth + 8) }
          : { generatorMoves, maxDepth: 35 };
        const solution = await api.solveTwipsToString(definition, target.patternData, options);
        const setup = independentlyGeneratedSetup(puzzle, solved, target, forbiddenSignatures, new Alg(solution));
        if (setup) return setup;
      }
      return null;
    });
    return await withinSearchDeadline(Promise.race([search, failed]), signal);
  } finally {
    worker.terminate();
  }
}

async function withinSearchDeadline<T>(search: Promise<T>, signal: AbortSignal): Promise<T | null> {
  let stop!: () => void;
  const stopped = new Promise<null>((resolve) => { stop = () => resolve(null); });
  const timer = window.setTimeout(stop, 4500);
  signal.addEventListener("abort", stop, { once: true });
  try {
    return await Promise.race([search, stopped]);
  } finally {
    window.clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }
}

function independentlyGeneratedSetup(
  puzzle: PuzzleID,
  solved: KPattern,
  target: KPattern,
  forbiddenSignatures: ReadonlySet<string>,
  candidate: Alg,
  sourceMoveCount = 0,
): string | null {
  const setup = standardScramble(puzzle, candidate.invert());
  if (!setup.trim()) return null;
  // A specialized solver can shorten the source (e.g. R' R' R' to R) without changing its normalized signature.
  const shorter = sourceMoveCount > 0 && Array.from(candidate.experimentalLeafMoves()).length < sourceMoveCount;
  if ((!shorter || puzzle === "2x2x2") && forbiddenSignatures.has(sequenceSignature(puzzle, solved.kpuzzle, setup))) {
    return null;
  }
  try {
    const identical = applyPuzzleAlg(solved, parsePuzzleAlg(setup, puzzle, "setup"), puzzle).isIdentical(target);
    return identical ? setup : null;
  } catch {
    return null;
  }
}

function square1Scramble(algorithm: Alg): string {
  const output: string[] = [];
  let top = 0;
  let bottom = 0;
  const appendTurn = () => {
    if (top || bottom) output.push(`(${top}, ${bottom})`);
    top = 0;
    bottom = 0;
  };
  for (const move of algorithm.experimentalLeafMoves()) {
    if (move.quantum.family === "U_SQ_") top += move.amount;
    else if (move.quantum.family === "D_SQ_") bottom += move.amount;
    else if (move.quantum.family === "_SLASH_") {
      appendTurn();
      output.push("/");
    } else throw new Error(`Unsupported Square-1 solver move: ${move}`);
  }
  appendTurn();
  return output.join(" ");
}

async function computeIndependentScramble(puzzle: PuzzleID, sourceSetup: string, signal: AbortSignal, formula?: string): Promise<string | null> {
  if (typeof window === "undefined") return null;
  const kpuzzle = await puzzleLoader(puzzle).kpuzzle();
  if (signal.aborted) return null;
  const solved = kpuzzle.defaultPattern();
  const source = parsePuzzleAlg(sourceSetup, puzzle, "setup");
  const target = applyPuzzleAlg(solved, source, puzzle);
  if (target.isIdentical(solved)) return null;
  const sourceMoveCount = Array.from(source.experimentalLeafMoves()).length;
  const forbiddenSignatures = new Set([
    sequenceSignature(puzzle, kpuzzle, source.toString()),
    sequenceSignature(puzzle, kpuzzle, source.invert().toString()),
  ]);

  if (puzzle === "2x2x2" && formula) {
    const solution = new Alg(formula);
    forbiddenSignatures.add(sequenceSignature(puzzle, kpuzzle, formula));
    forbiddenSignatures.add(sequenceSignature(puzzle, kpuzzle, solution.invert().toString()));
  }

  if (Object.hasOwn(dedicatedSolvers, puzzle)) {
    try {
      const solution = await withinSearchDeadline(dedicatedSolution(puzzle as DedicatedPuzzle, target, signal), signal);
      if (!solution) return null;
      const setup = independentlyGeneratedSetup(puzzle, solved, target, forbiddenSignatures, solution, sourceMoveCount);
      if (setup) return setup;
      if (puzzle === "2x2x2") {
        // The optimum can be the exact inverse. Search from a few other
        // positions and undo the offset; never pad the inverse with a cancel.
        const alternative = await withinSearchDeadline((async () => {
          for (const offset of ["R U F", "F2 U' R2 U F' R", "U2 F R' F2 U' R F2"]) {
            signal.throwIfAborted();
            const tail = await dedicatedSolution(puzzle, target.applyAlg(offset), signal);
            const candidate = new Alg(`${offset} ${tail}`).experimentalSimplify({ cancel: true, puzzleSpecificSimplifyOptions: { quantumMoveOrder: () => 4 } });
            const alternate = independentlyGeneratedSetup(puzzle, solved, target, forbiddenSignatures, candidate);
            if (alternate) return alternate;
          }
          return null;
        })(), signal);
        if (alternative) return alternative;
      }
    } catch {
      // The general KPuzzle search below can solve states outside a specialized solver's subgroup.
    }
  }

  if (signal.aborted) return null;
  return twipsSetup(puzzle, target, sourceMoveCount + 1, forbiddenSignatures, signal);
}

/** Generate an independently searched scramble, rejecting the source formula and its inverse. */
export function generateIndependentScramble(puzzle: PuzzleID, sourceSetup: string, signal?: AbortSignal, formula?: string): Promise<string | null> {
  if (signal?.aborted || !sourceSetup.trim()) return Promise.resolve(null);
  const key = JSON.stringify([puzzle, sourceSetup, formula]);
  if (completed.has(key)) return Promise.resolve(completed.get(key)!);
  let job = pending.get(key);
  if (!job) {
    const controller = new AbortController();
    const result = computeIndependentScramble(puzzle, sourceSetup, controller.signal, formula).then((scramble) => {
      if (controller.signal.aborted) return null;
      completed.set(key, scramble);
      if (completed.size > cacheLimit) completed.delete(completed.keys().next().value!);
      return scramble;
    }).catch(() => null).finally(() => {
      if (!controller.signal.aborted) pending.delete(key);
    });
    job = { controller, result, subscribers: 0 };
    pending.set(key, job);
  }
  // A detail view and a practice question may still need the same search.
  job.subscribers++;
  if (!signal) return job.result;
  return new Promise((resolve) => {
    const cancel = () => {
      if (--job.subscribers === 0 && pending.get(key) === job) {
        pending.delete(key);
        job.controller.abort();
      }
      resolve(null);
    };
    signal.addEventListener("abort", cancel, { once: true });
    void job.result.then((value) => {
      signal.removeEventListener("abort", cancel);
      resolve(value);
    });
  });
}
