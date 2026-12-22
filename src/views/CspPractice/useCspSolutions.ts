import { useSyncExternalStore } from "react";
import { cspAnswer, traceCsp } from "@/services/cubing-pro/algs/csp";
import { shortestCspIndex } from "@/services/cubing-pro/algs/cspCatalog";
import type { Sq1State } from "@/vendor/puzzle-drawing/shared/src/sq1_notation";
import { buildAlgsKey, getAlgsSelection, setAlgsSelection } from "@/views/Algs/utils/storage";
import type { CspPracticeItem } from "./practice";

function subscribe(refresh: () => void) {
  window.addEventListener("storage", refresh);
  window.addEventListener("algs-selection", refresh);
  return () => {
    window.removeEventListener("storage", refresh);
    window.removeEventListener("algs-selection", refresh);
  };
}

export function useCspSolutions(item?: CspPracticeItem) {
  const key = item && buildAlgsKey("sq1", "CSP", item.setName, item.groupName, item.alg.name);
  const alg = item?.alg;
  const fallback = alg ? shortestCspIndex(alg.algs) : 0;
  const preferred = useSyncExternalStore(subscribe, () => {
    const selection = key && getAlgsSelection(key, alg);
    return selection && selection.source === "library" ? selection.index : fallback;
  }, () => fallback);
  const choose = (index: number) => {
    const solutionId = alg?.solutionIds?.[index];
    if (key && solutionId) setAlgsSelection(key, { index, solutionId, source: "library" });
  };
  return { preferred, choose };
}

export function orderedSolutions(item: CspPracticeItem, preferred: number) {
  return [preferred, ...item.alg.algs.map((_, i) => i).filter(i => i !== preferred)];
}

export function answersForGrip(state: Sq1State, item: CspPracticeItem, preferred: number) {
  const trace = traceCsp(state);
  if (trace.parity !== item.variant || trace.caseNumber !== item.alg.cspCaseNumber) return [];
  const answers: string[] = [];
  for (const i of orderedSolutions(item, preferred)) {
    const answer = cspAnswer(state, item.alg.algs[i], item.alg.solutionZ2?.[i]);
    if (!answer) return [];
    answers.push(answer);
  }
  return answers;
}
