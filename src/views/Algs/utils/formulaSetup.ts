import { useEffect, useState } from "react";
import { catalogStageSetup } from "@/components/puzzles/practiceSetup";
import { splitInitialAuf, type InitialAufParts } from "./initialAuf";

interface SetupRequest {
  cube: string;
  classId: string;
  groupName?: string;
  formulas: readonly string[];
  scrambles?: readonly string[];
  /** A personal entry can specify the solved state as an empty string. */
  exactSetup?: string;
  removeInitialAuf: boolean;
}

export interface FormulaSetup {
  setup: string;
  parts: InitialAufParts;
}

export async function prepareFormulaSetup({
  cube, classId, groupName, formulas, scrambles, exactSetup, removeInitialAuf,
}: SetupRequest, signal?: AbortSignal): Promise<FormulaSetup | null> {
  const model = await import("@/components/puzzles/model");
  if (signal?.aborted) return null;
  const puzzle = model.resolvePuzzle(cube, classId);
  if (!puzzle) return null;
  const first = formulas[0] ?? "";
  const parts = splitInitialAuf(cube, classId, first, removeInitialAuf);
  const fixedSetup = exactSetup ?? catalogStageSetup(classId, scrambles?.[0]);
  if (fixedSetup !== undefined) {
    model.applyPuzzleAlg((await model.puzzleLoader(puzzle).kpuzzle()).defaultPattern(), model.parsePuzzleAlg(fixedSetup, puzzle, "setup"), puzzle);
    return { setup: fixedSetup, parts };
  }
  if (puzzle === "square1" && /CS Solved/i.test(groupName ?? "") && !formulas.some((formula) => formula.trim())) {
    return { setup: "", parts };
  }

  for (const formula of formulas) {
    if (!formula.trim()) continue;
    const formulaParts = splitInitialAuf(cube, classId, formula, removeInitialAuf);
    try {
      const parsed = model.parsePuzzleAlg(formulaParts.formula, puzzle);
      if (parsed.experimentalLeafMoves().next().done) continue;
      const sourceSetup = puzzle === "2x2x2"
        ? (await model.preparePuzzle(puzzle, formulaParts.formula, "", "formula")).setup
        : await model.inversePuzzleAlg(formulaParts.formula, puzzle);
      if (signal?.aborted) return null;
      const source = model.parsePuzzleAlg(sourceSetup, puzzle, "setup");

      // FTO has no dedicated solver here, and full-state searches often time out.
      if (puzzle !== "fto") {
        const setup = await import("@/components/puzzles/shortPuzzleSetup")
          .then(({ generateIndependentScramble }) => generateIndependentScramble(puzzle, sourceSetup, signal, puzzle === "2x2x2" ? parsed.toString() : undefined))
          .catch(() => null);
        if (signal?.aborted) return null;
        if (setup !== null) return { setup, parts: formulaParts };
      }

      // A legacy library scramble can itself be the literal inverse.
      if (puzzle === "2x2x2") continue;
      if (scrambles?.length) {
        const solved = (await model.puzzleLoader(puzzle).kpuzzle()).defaultPattern();
        const target = model.applyPuzzleAlg(solved, source, puzzle);
        const setup = scrambles.find((candidate) => {
          if (typeof candidate !== "string" || !candidate.trim()) return false;
          try {
            const pattern = model.applyPuzzleAlg(solved, model.parsePuzzleAlg(candidate, puzzle, "setup"), puzzle);
            return pattern.isIdentical(target);
          } catch {
            return false;
          }
        });
        if (setup) return { setup, parts: formulaParts };
      }
      return { setup: sourceSetup, parts: formulaParts };
    } catch {
      continue;
    }
  }
  return null;
}

export function useFormulaSetup(active: boolean, request: SetupRequest) {
  const key = JSON.stringify(request);
  const [result, setResult] = useState<{ key: string; value: FormulaSetup | null } | null>(null);
  useEffect(() => {
    if (!active || result?.key === key) return;
    const controller = new AbortController();
    void prepareFormulaSetup(JSON.parse(key) as SetupRequest, controller.signal)
      .catch(() => null)
      .then((value) => { if (!controller.signal.aborted) setResult({ key, value }); });
    return () => controller.abort();
  }, [active, key, result?.key]);
  return { value: active && result?.key === key ? result.value : null, loading: active && result?.key !== key };
}
