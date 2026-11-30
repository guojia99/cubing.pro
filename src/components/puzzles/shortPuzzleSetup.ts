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
const pending = new Map<string, Promise<string | null>>();
let searchModule: Promise<SearchModule> | undefined;

function loadSearch() {
  if (!searchModule) {
    const basePath = typeof process === "undefined" ? "" : process.env.NEXT_PUBLIC_BASE_PATH ?? "";
    const url = new URL(`${basePath}/two-solver/scrambler/search.js`, window.location.origin).href;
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

async function dedicatedSolution(puzzle: DedicatedPuzzle, target: KPattern): Promise<Alg> {
  const search = await loadSearch();
  if (puzzle === "3x3x3") {
    const solved = target.kpuzzle.defaultPattern();
    const adjustment = threeByThreeCenterCorrection(solved, target);
    const solution = await search.experimentalSolve3x3x3IgnoringCenters(target.applyAlg(adjustment));
    return new Alg([adjustment.toString(), solution.toString()].filter(Boolean).join(" "));
  }
  const solverName = dedicatedSolvers[puzzle];
  return search[solverName](target);
}

async function twipsSolution(puzzle: PuzzleID, kpuzzle: KPuzzle, target: KPattern): Promise<Alg> {
  const search = await loadSearch();
  return search.experimentalSolveTwips(kpuzzle, target, {
    generatorMoves: allowedGeneratorMoves(puzzle, kpuzzle),
    maxDepth: 35,
  });
}

async function alternateTwipsSolution(
  puzzle: PuzzleID,
  kpuzzle: KPuzzle,
  target: KPattern,
  minimumDepth: number,
  forbiddenSignatures: ReadonlySet<string>,
): Promise<Alg> {
  const search = await loadSearch();
  const solution = await search.experimentalSolveTwips(kpuzzle, target, {
    generatorMoves: allowedGeneratorMoves(puzzle, kpuzzle),
    minDepth: minimumDepth,
    maxDepth: Math.min(35, minimumDepth + 8),
  });
  const scramble = standardScramble(puzzle, solution.invert());
  if (scramble.trim() && !forbiddenSignatures.has(sequenceSignature(puzzle, kpuzzle, scramble)) &&
      independentlyGeneratedSetup(puzzle, target.kpuzzle.defaultPattern(), target, forbiddenSignatures, solution)) {
    return solution;
  }
  throw new Error("Could not find a different state-matched scramble");
}

async function withinSearchDeadline<T>(search: Promise<T>): Promise<T | null> {
  let timer: number | undefined;
  try {
    return await Promise.race([search, new Promise<null>((resolve) => {
      timer = window.setTimeout(() => resolve(null), 4500);
    })]);
  } finally {
    window.clearTimeout(timer);
  }
}

function independentlyGeneratedSetup(
  puzzle: PuzzleID,
  solved: KPattern,
  target: KPattern,
  forbiddenSignatures: ReadonlySet<string>,
  candidate: Alg,
): string | null {
  const setup = standardScramble(puzzle, candidate.invert());
  if (!setup.trim()) return null;
  const signature = sequenceSignature(puzzle, solved.kpuzzle, setup);
  if (forbiddenSignatures.has(signature)) {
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

async function computeIndependentScramble(puzzle: PuzzleID, sourceSetup: string): Promise<string | null> {
  if (typeof window === "undefined") return null;
  const kpuzzle = await puzzleLoader(puzzle).kpuzzle();
  const solved = kpuzzle.defaultPattern();
  const source = parsePuzzleAlg(sourceSetup, puzzle, "setup");
  const target = applyPuzzleAlg(solved, source, puzzle);
  if (target.isIdentical(solved)) return null;
  const forbiddenSignatures = new Set([
    sequenceSignature(puzzle, kpuzzle, source.toString()),
    sequenceSignature(puzzle, kpuzzle, source.invert().toString()),
  ]);

  if (Object.hasOwn(dedicatedSolvers, puzzle)) {
    try {
      const solution = await withinSearchDeadline(dedicatedSolution(puzzle as DedicatedPuzzle, target));
      if (solution) {
        const setup = independentlyGeneratedSetup(puzzle, solved, target, forbiddenSignatures, solution);
        if (setup) return setup;
      }
    } catch {
      // The general KPuzzle search below can solve states outside a specialized solver's subgroup.
    }
  }

  let firstSolution: Alg | null = null;
  try {
    firstSolution = await withinSearchDeadline(twipsSolution(puzzle, kpuzzle, target));
  } catch {
    firstSolution = null;
  }
  if (firstSolution) {
    const setup = independentlyGeneratedSetup(puzzle, solved, target, forbiddenSignatures, firstSolution);
    if (setup) return setup;
  }

  try {
    const sourceMoveCount = Array.from(source.experimentalLeafMoves()).length;
    const solution = await withinSearchDeadline(alternateTwipsSolution(puzzle, kpuzzle, target, sourceMoveCount + 1, forbiddenSignatures));
    return solution ? independentlyGeneratedSetup(puzzle, solved, target, forbiddenSignatures, solution) : null;
  } catch {
    return null;
  }
}

/** Generate an independently searched scramble, rejecting the source formula and its inverse. */
export function generateIndependentScramble(puzzle: PuzzleID, sourceSetup: string): Promise<string | null> {
  if (!sourceSetup.trim()) return Promise.resolve(null);
  const key = JSON.stringify([puzzle, sourceSetup]);
  if (completed.has(key)) return Promise.resolve(completed.get(key)!);
  const inFlight = pending.get(key);
  if (inFlight) return inFlight;
  const result = computeIndependentScramble(puzzle, sourceSetup).then((scramble) => {
    completed.set(key, scramble);
    if (completed.size > cacheLimit) completed.delete(completed.keys().next().value!);
    return scramble;
  }).catch(() => null).finally(() => pending.delete(key));
  pending.set(key, result);
  return result;
}
