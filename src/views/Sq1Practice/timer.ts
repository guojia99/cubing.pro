import {
  appendFormulaPracticeRecord, clearFormulaPracticeHistory, createPracticeSession,
} from "@/services/cubing-pro/algs/formulaPracticeHistory";
import { PracticeTimer } from "@/views/Algs/components/formulaPracticeTimer";

export function createSq1Timer(scope: readonly [string, string]) {
  return new PracticeTimer({
    now: () => performance.now(), random: Math.random, weight: () => 1,
    create: () => createPracticeSession(...scope, { mode: "random", selectedFormulas: [] }),
    append: (_, sessionId, input) => appendFormulaPracticeRecord(...scope, sessionId, input),
    clear: () => clearFormulaPracticeHistory(...scope),
  });
}
