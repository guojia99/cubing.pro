import { physicalGrid } from "./pieceConstraints";
import { validGrids } from "./pose";
import { errors, fit, read, withinWindow, type Frame, type Read } from "./projectedEvidence";
import type { Face, Observation } from "./vision";

type Patch = { centre: number; uniform: boolean; grid: Read };

// Keep the visible face even when the side grids disagree. Check the whole
// set of pieces first, then remove the sides, not the other way around.
function patches(sample: Observation, initial: number[]) {
  const result: Patch[] = [];
  function add(faces: Face[], weight: number) {
    if (weight < 0.35 || !validGrids(3, faces)) return;
    const face = physicalGrid(faces)[0];
    const centre = face.cells[4];
    if (centre < 0 || face.occluded?.includes(4)) return;
    const grid = read([face], initial, weight, true);
    // With exactly one known centre, read preserves the same four poses
    // in the same order, independent of which other sites are occluded.
    if (!grid || grid.poses.length !== 4 || grid.colours.length < 5) return;
    const uniform = grid.colours.filter(c => c === centre).length >= 6;
    result.push({ centre, uniform, grid });
  }
  if (sample.faces.length) add(sample.faces, sample.faces[0].quality * 0.9);
  for (const p of [sample.projection, ...(sample.hypotheses ?? [])])
    if (p) add(p.faces, Math.min(1, (p.score - 3) / 6));
  return result.sort((a, b) => b.grid.values[0] - a.grid.values[0]);
}

// Detect a regrip *from the images*. A long nearly uniform face provides a
// quiet cut for restarting the beam, but no information about roll. Require
// a different, sustained, non-uniform face afterwards. Count PTS, not grids.
export function faceTrack(initial: number[], samples: Observation[], frames: Frame[]) {
  const views = frames.map(f => patches(samples[f.index], initial));
  for (let i = frames.length - 1; i >= 0; i--) {
    const face = views[i][0];
    if (!face?.uniform) continue;
    let first = i;
    while (first && frames[i].time - frames[first - 1].time <= 0.5 && withinWindow(frames[first - 1], frames[i])) first--;
    const hold = views.slice(first, i + 1);
    if (hold.length < 10 || hold.filter(v => v.some(p => p.uniform && p.centre === face.centre)).length < 0.75 * hold.length) continue;
    for (let j = i + 1; j < frames.length && withinWindow(frames[i], frames[j]); j++) {
      const centre = views[j][0]?.centre;
      if (centre == null || centre === face.centre) continue;
      const next = views.slice(j, j + 30);
      if (next.length < 20 || !withinWindow(frames[j], frames[j + next.length - 1]) ||
        next.filter(v => v[0]?.centre === centre && !v[0].uniform).length < 0.65 * next.length) continue;
      const from = (first + i) >> 1;
      const rotations = Array.from({ length: 4 }, () => new Map<Frame, Read[]>());
      let last = frames[j];
      for (let k = from; k < frames.length; k++) {
        if (k >= j && !withinWindow(last, frames[k])) break;
        const visible = views[k].filter(v => v.centre === centre);
        if (!visible.length) continue;
        if (k >= j) last = frames[k];
        rotations.forEach((map, r) => map.set(frames[k], visible.map(({ grid }) => ({ ...grid, poses: [grid.poses[r]] }))));
      }
      return { from, rotations };
    }
  }
}

// A proposal-only preference: never add these pixels a second time when
// comparing paths, establishing a match or checking a turn in reverse.
export function faceFit(state: number[], map: number[], frame: Frame, grids: Read[]) {
  let best = 0;
  for (const grid of grids) best = Math.max(best, grid.values[errors(state, map, grid)]);
  return fit(state, map, frame) + best;
}
