import { useEffect, useState } from "react";
import { splitInitialAuf, type InitialAufParts } from "./initialAuf";

interface SetupRequest {
  cube: string;
  classId: string;
  groupName?: string;
  formulas: readonly string[];
  removeInitialAuf: boolean;
}

export interface FormulaSetup {
  setup: string;
  parts: InitialAufParts;
}

export async function prepareFormulaSetup({
  cube, classId, groupName, formulas, removeInitialAuf,
}: SetupRequest): Promise<FormulaSetup | null> {
  const model = await import("@/components/puzzles/model");
  const puzzle = model.resolvePuzzle(cube, classId);
  if (!puzzle) return null;
  const first = formulas[0] ?? "";
  const parts = splitInitialAuf(cube, classId, first, removeInitialAuf);
  if (puzzle === "square1" && /CS Solved/i.test(groupName ?? "") && !formulas.some((formula) => formula.trim())) {
    return { setup: "", parts };
  }

  const { generateIndependentScramble } = await import("@/components/puzzles/shortPuzzleSetup");
  for (const formula of formulas) {
    if (!formula.trim()) continue;
    const formulaParts = splitInitialAuf(cube, classId, formula, removeInitialAuf);
    try {
      const parsed = model.parsePuzzleAlg(formulaParts.formula, puzzle);
      if (parsed.experimentalLeafMoves().next().done) continue;
      const sourceSetup = await model.inversePuzzleAlg(formulaParts.formula, puzzle);
      const setup = await generateIndependentScramble(puzzle, sourceSetup);
      if (setup !== null) return { setup, parts: formulaParts };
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
    let current = true;
    void prepareFormulaSetup(JSON.parse(key) as SetupRequest)
      .catch(() => null)
      .then((value) => { if (current) setResult({ key, value }); });
    return () => { current = false; };
  }, [active, key, result?.key]);
  return { value: active && result?.key === key ? result.value : null, loading: active && result?.key !== key };
}
