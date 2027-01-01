import { prepareCube } from "../Wca/Summary/cube";
import { normalizeTurns } from "../Wca/Summary/specialPuzzles";
import { agrees, facelets, orientations, usable } from "./pose";
import type { Range } from "./recognition";
import { absoluteTurn } from "./turnEvidence";
export { absoluteTurn } from "./turnEvidence";
import { sameGrid, type VideoAction } from "./videoActions";

export type ActionCheck = { status: "match" | "ambiguous" | "conflict"; move?: string };
type Path = { state: number[]; cost: number; history: string[] };
type Stop = {
  time: number;
  reason: "unknown" | "unreadable" | "gap" | "overlap" | "conflict" | "pruned" | "invalid" | "empty";
};
type Result = { checks: Map<VideoAction, ActionCheck>; stop?: Stop };

// The scramble-based estimate is a fallback for the diagnostic pass only.
export function actionCheckRange(
  range: Range,
  pickup: { start: number; end?: number } | undefined,
  from: number,
  to: number,
  manual = false,
) {
  if (range.execution != null) {
    const { inspection, execution: start, end } = range;
    return { source: manual ? "manual" : "video", range: { inspection, start, end } } as const;
  }
  if (manual || !pickup) return { source: manual ? "manual" : "scramble", range } as const;
  return { source: "video", range: { inspection: from, start: pickup.start, end: pickup.end ?? to } } as const;
}

// Diagnostic beam only. Do not add turns, bridge missing observations, or
// feed a pruned result into verified moves, project data, TPS or exports.
export function checkActions(n: number, actions: VideoAction[], scramble: string, range: Range): Result {
  const checks = new Map<VideoAction, ActionCheck>();
  if (!scramble.trim() || !Number.isInteger(n) || n < 2 || n > 7) return { checks };
  let initial: number[];
  try {
    initial = facelets(prepareCube(n, normalizeTurns(scramble)));
  } catch {
    return { checks, stop: { time: range.start, reason: "invalid" } };
  }
  const active = actions.filter((a) => a.time >= range.start && a.time <= range.end);
  if (!active.length) return { checks, stop: { time: range.start, reason: "empty" } };
  let stop: Stop | undefined;
  let paths: Path[] = [{ state: initial, cost: 0, history: [] }];
  const width = 12;
  let pruned = false;
  const views = orientations(n);
  for (const [i, action] of active.entries()) {
    const { before, after, candidates } = action;
    const time = action.time;
    if (!candidates.length || action.cross?.inFlight) {
      stop = { time, reason: "unknown" };
      break;
    }
    if (
      before.time < range.inspection ||
      after.time > range.end ||
      !usable(n, before.faces) ||
      !usable(n, after.faces) ||
      // Never interpret motion using a different anchor or corner order.
      (action.basis && action.basis !== before &&
        (!action.basis.faces[0] || !sameGrid(action.basis.faces[0], before.faces[0])))
    ) {
      stop = { time, reason: "unreadable" };
      break;
    }
    // The state at the next boundary is not known after a long blind gap.
    if (before.time - (i ? active[i - 1].after.time : range.start) > 0.25 || after.time - before.time > 0.25) {
      stop = { time, reason: "gap" };
      break;
    }
    if (i && (before.time < active[i - 1].time || active[i - 1].after.time > action.time)) {
      stop = { time, reason: "overlap" };
      break;
    }
    const next: Path[] = [];
    for (const path of paths) {
      for (const pose of views) {
        if (!agrees(path.state, before.faces, pose)) continue;
        // A rigid regrip can explain this event: do not force a turn.
        if (views.some((p) => agrees(path.state, after.faces, p))) {
          next.push({ ...path, cost: path.cost + 1, history: [...path.history, ""] });
        }
        for (const [rank, move] of candidates.entries()) {
          const turn = absoluteTurn(n, move, pose);
          if (!turn) continue;
          const state = turn.map.map((j) => path.state[j]);
          if (!agrees(state, after.faces, pose)) continue;
          next.push({ state, cost: path.cost + rank, history: [...path.history, turn.move] });
        }
      }
    }
    if (!next.length) {
      stop = { time, reason: pruned ? "pruned" : "conflict" };
      if (!pruned) checks.set(action, { status: "conflict" });
      break;
    }
    const unique = new Map<string, Path>();
    for (const path of next) {
      const key = JSON.stringify(path.history);
      if ((unique.get(key)?.cost ?? Infinity) > path.cost) unique.set(key, path);
    }
    if (unique.size > width) pruned = true;
    paths = [...unique.values()].sort((a, b) => a.cost - b.cost).slice(0, width);
  }
  for (const [i, move] of paths[0].history.entries()) {
    const unique = !pruned && move && paths.every((p) => p.history[i] === move);
    checks.set(active[i], unique ? { status: "match", move } : { status: "ambiguous" });
  }
  return { checks, stop };
}

export function crossCheck(n: number, actions: VideoAction[], scramble: string, range: Range) {
  return checkActions(n, actions, scramble, range).checks;
}
