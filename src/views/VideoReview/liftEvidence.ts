import type { Projection } from "./cubeProjection";
import { physicalGrid } from "./pieceConstraints";
import { calibrate, orientations, validGrids, type Pose } from "./pose";
import { withinWindow, type Frame, type Read } from "./projectedEvidence";
import type { Observation } from "./vision";

// Yaw in the camera fit is folded into [-π/4, π/4]. Index the four
// possible near planes relative to the *measured* pickup, not a colour
// convention. A hand can rotate the puzzle through the fold in either way.
function headings(start: Pose) {
  const { right, down, normal } = start;
  return [right, normal.map((x) => -x), right.map((x) => -x), normal].map(
    (r) => orientations(3).find((p) => p.down.every((x, i) => x === down[i]) && p.right.every((x, i) => x === r[i]))!,
  );
}

// Do not use a change of centre by itself as evidence of a regrip. A
// slice turn can change the centre even when the camera hasn't moved at
// all. At a geometric fold keep both interpretations until the subsequent
// side-face measurements disambiguate them, then trace the poses back.
function headingsAt(initial: number[], views: Pose[], grids: (Projection | undefined)[]) {
  let yaw = 0,
    scores = [0, -Infinity, -Infinity, -Infinity];
  const parents = grids.map((p) => {
    const prev = [0, 1, 2, 3];
    if (!p || !validGrids(3, p.faces)) return prev;
    const diff = yaw - p.camera[3];
    yaw = p.camera[3];
    scores = scores.map((score, d) => {
      const from = (d - Math.sign(diff) + 4) % 4;
      if (Math.abs(diff) > 0.82 && scores[from] - 2.5 > score) {
        score = scores[from] - 2.5;
        prev[d] = from;
      }
      for (const f of p.faces) {
        const k = (f.edge ?? -1) + 1;
        if (k === 1 || k === 3 || f.cells[4] < 0 || f.occluded?.includes(4)) continue;
        if (initial[views[d].grids[k][4]] === f.cells[4]) score += Math.min(1, p.score / 7);
      }
      return score;
    });
    return prev;
  });
  let d = scores.indexOf(Math.max(...scores));
  const result: number[] = [];
  for (let i = parents.length - 1; i >= 0; i--) {
    result[i] = d;
    d = parents[i][d];
  }
  return result;
}

// In a tracked view the centre is a measured sticker too. It must move
// under a slice permutation, and its absence must not discard the rest of
// the patch. Never fill unmeasured sites from a neighbouring frame.
function inView(p: Projection, pose: Pose): Read | undefined {
  if (!validGrids(3, p.faces)) return;
  const positions: number[] = [],
    colours: number[] = [];
  let sides = 0;
  for (const f of physicalGrid(p.faces)) {
    const grid = pose.grids[(f.edge ?? -1) + 1];
    for (const [j, c] of f.cells.entries()) {
      if (c < 0 || f.occluded?.includes(j)) continue;
      positions.push(grid[j]);
      colours.push(c);
      if (j === 4) sides++;
    }
  }
  if (colours.length < 3) return;
  const weight = Math.min(1, Math.max(0.2, (p.score - 1) / 6)) * (p.layer ? 0.55 : 1);
  const values = Array.from({ length: colours.length + 1 }, (_, wrong) =>
    Math.max(0, (0.52 * colours.length - wrong) * weight),
  );
  return { poses: [positions], colours, sides, weight, values, projected: true };
}

export function liftEvidence(initial: number[], samples: Observation[], frames: Frame[]): Frame[] | undefined {
  const source = frames.map((f) => samples[f.index]);
  if (!source.length || source.filter((s) => s.lifted).length < Math.max(6, source.length * 0.6)) return;
  const grids = source.map((s) => (s.surface || s.lifted ? s.projection : undefined));
  const first = source.findIndex((s) => s.surface && s.projection && s.projection.score >= 5);
  if (first < 0 || !withinWindow(frames[0], frames[first]) || source.slice(0, first).some((s) => s.lifted)) return;
  const start = calibrate(3, initial, grids[first]!.faces);
  if (!start) return;
  const views = headings(start),
    directions = headingsAt(initial, views, grids);
  return frames.map(({ time, index, pulse }, i) => {
    const p = grids[i],
      reads: Read[] = [];
    if (p)
      for (const q of [p, ...(source[i].hypotheses ?? [])]) {
        // A second grid may fit on the other side of the same yaw fold.
        const offset = Math.round((p.camera[3] - q.camera[3]) / (Math.PI / 2));
        const read = inView(q, views[(directions[i] + offset + 4) % 4]);
        if (read) reads.push(read);
      }
    return { time, index, pulse, reads };
  });
}
