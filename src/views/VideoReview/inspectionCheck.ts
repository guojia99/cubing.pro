import { prepareCube } from "../Wca/Summary/cube";
import { normalizeTurns } from "../Wca/Summary/specialPuzzles";
import { agrees, facelets, orientations, usable } from "./pose";
import { sameGrid } from "./videoActions";
import type { Observation } from "./vision";

// Freeze the inspection evidence before looking at any scramble. A reading
// is the intersection of two adjacent measurements, never a filled grid.
export function stableInspection(n: number, samples: Observation[], from: number, start: number, forAssembly = false) {
  const readings: Observation[] = [];
  if (!Number.isInteger(n) || n < 2 || n > 7 || from >= start) return readings;
  let last = -Infinity;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1],
      b = samples[i];
    if (b.time >= start) break;
    if (a.time < from || b.time - last < 0.12 || b.time <= a.time || b.time - a.time > 0.05) continue;
    if (!usable(n, a.faces) || !usable(n, b.faces)) continue;
    if (a.faces[0].corners.length !== 4 || !sameGrid(a.faces[0], b.faces[0], 0.6 / n)) continue;
    const faces = b.faces.flatMap((face) => {
      const prev = a.faces.find((f) => f.edge === face.edge);
      if (!prev || prev.corners.length !== 4 || !sameGrid(prev, face, 0.6 / n)) return [];
      const cells = face.cells.map((c, k) => (prev.cells[k] === c ? c : -1));
      if (face.edge != null && cells.filter((c) => c >= 0).length < 2) return [];
      return [{ ...face, cells }];
    });
    const known = faces.flatMap((f) => f.cells.filter((c) => c >= 0));
    if (known.length < Math.ceil(0.75 * n * n)) continue;
    if (!forAssembly && (known.length < 5 || new Set(known).size < 3)) continue;
    readings.push({ time: b.time, faces });
    last = b.time;
  }
  return readings;
}

// Count non-fitting and symmetric views too. A hit here checks only the
// visible initial state, not a move or the continuity of a solve.
export function checkInspection(n: number, readings: Observation[], scramble: string) {
  if (!Number.isInteger(n) || n < 2 || n > 7 || !scramble.trim()) return;
  let state: number[];
  try {
    state = facelets(prepareCube(n, normalizeTurns(scramble)));
  } catch {
    return;
  }
  const views = orientations(n);
  const covered = new Set<number>();
  let matched = 0,
    ambiguous = 0,
    best = 0,
    bestTime: number | undefined,
    mismatchTime: number | undefined;
  for (const { time, faces } of readings) {
    const poses = views.filter((p) => agrees(state, faces, p));
    if (poses.length === 0) {
      mismatchTime ??= time;
      continue;
    }
    if (poses.length !== 1) {
      ambiguous++;
      continue;
    }
    matched++;
    let visible = 0;
    for (const f of faces) {
      const grid = poses[0].grids[(f.edge ?? -1) + 1];
      for (const [k, c] of f.cells.entries()) {
        if (c < 0) continue;
        covered.add(grid[k]);
        visible++;
      }
    }
    if (visible > best) {
      bestTime = time;
      best = visible;
    }
  }
  return { total: readings.length, matched, ambiguous, covered: covered.size, bestTime, mismatchTime };
}
