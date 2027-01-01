import { prepareCube, type Cube } from "../Wca/Summary/cube";
import { type Vec } from "../Wca/Summary/puzzle3d";
import type { Face } from "./vision";

export function facelets(cube: Cube, index = cube.turns.length) {
  const byPosition = new Map(cube.states[index].map((t) => [t.center.join(), t.home]));
  return cube.states[0].map((t) => byPosition.get(t.center.join())!);
}

// A single rigid orientation indexes the anchor and all four possible neighbours.
// Their first row runs backwards along the shared edge. Rows then run away
// from the camera, along the negative normal of the anchor.
export type Pose = { grids: number[][]; right: Vec; down: Vec; normal: Vec };
const cache = new Map<number, Pose[]>();
const neg = (a: Vec) => a.map((v) => -v) as Vec;
export function orientations(n: number) {
  const cached = cache.get(n);
  if (cached) return cached;
  const positions = prepareCube(n, "").states[0];
  const indices = new Map(positions.map(({ center }, i) => [center.join(), i]));
  const views: Pose[] = [];
  for (let side = 0; side < 6; side++) {
    let grid = Array.from({ length: n * n }, (_, i) => side * n * n + (side < 3 ? i : i + n - 1 - 2 * (i % n)));
    for (let r = 0; r < 4; r++) {
      const origin = positions[grid[0]].center;
      const along = (index: number) => origin.map((v, i) => (positions[grid[index]].center[i] - v) / 2) as Vec;
      const right = along(1),
        down = along(n),
        normal = origin.map((v) => Math.trunc(v / n)) as Vec;
      const edges = [right, down, neg(right), neg(down)];
      const adjacent = edges.map((tangent, e) => {
        const out = edges[(e + 3) % 4];
        return grid.map((_, i) => {
          const x = n - 1 - (i % n) * 2,
            y = n - 1 - Math.floor(i / n) * 2;
          const p = out.map((v, k) => v * n + x * tangent[k] + y * normal[k]);
          return indices.get(p.join())!;
        });
      });
      views.push({ grids: [grid, ...adjacent], right, down, normal });
      grid = grid.map((_, i) => grid[(n - 1 - (i % n)) * n + Math.floor(i / n)]);
    }
  }
  cache.set(n, views);
  return views;
}

export function validGrids(n: number, faces: Face[]) {
  if (!faces.length || faces[0].edge != null || faces.length > 3) return false;
  const edges = new Set<number>();
  for (const [i, f] of faces.entries()) {
    if (f.cells.length !== n * n || f.cells.some((c) => !Number.isInteger(c) || c < -1 || c > 5)) return false;
    if (i) {
      if (f.edge == null || !(f.edge >= 0 && f.edge < 4) || !Number.isInteger(f.edge) || edges.has(f.edge % 2))
        return false;
      edges.add(f.edge % 2);
    }
  }
  return true;
}

export function usable(n: number, faces: Face[]) {
  if (!validGrids(n, faces) || faces[0].quality < 0.56) return false;
  let seen = 0;
  for (const f of faces) for (const c of f.cells) if (c >= 0) seen++;
  return seen >= Math.ceil(n * n * 0.65);
}

export function agrees(state: number[], faces: Face[], pose: Pose) {
  for (const f of faces) {
    const indices = pose.grids[(f.edge ?? -1) + 1];
    for (let i = 0; i < indices.length; i++) {
      if (f.cells[i] >= 0 && f.cells[i] !== state[indices[i]]) return false;
    }
  }
  return true;
}

export function calibrate(n: number, state: number[], faces: Face[]) {
  if (!usable(n, faces)) return;
  let match: Pose | undefined;
  for (const pose of orientations(n)) {
    if (!agrees(state, faces, pose)) continue;
    if (match) return;
    match = pose;
  }
  return match;
}

// Project the complete model back onto the measured grids only after a
// unique match. Unknown cells stay unknown in the original observation.
export function alignedFaces(model: Cube, index: number, faces: Face[]) {
  const state = facelets(model, index);
  const pose = calibrate(model.size, state, faces);
  if (!pose || faces.some((f) => f.corners.length !== 4)) return;
  return faces.map((f) => ({ ...f, cells: pose.grids[(f.edge ?? -1) + 1].map((i) => state[i]) }));
}

export const palette = ["#dc2e3d", "#f9fafc", "#05a469", "#ff8026", "#ffdb32", "#1761c8"];

// Read each face head-on with U above F, B above U, and F above D.
const net = [
  { label: "U", side: 1, col: 2, row: 1, up: -3 },
  { label: "L", side: 3, col: 1, row: 2, up: 2 },
  { label: "F", side: 2, col: 2, row: 2, up: 2 },
  { label: "R", side: 0, col: 3, row: 2, up: 2 },
  { label: "B", side: 5, col: 4, row: 2, up: 2 },
  { label: "D", side: 4, col: 2, row: 3, up: 3 },
];
export function unfolded(model: Cube, index: number) {
  return unfoldState(model.size, facelets(model, index));
}

export function unfoldState(n: number, state: number[]) {
  return net.map((face) => {
    const view = orientations(n).find(
      (p) => Math.floor(p.grids[0][0] / (n * n)) === face.side && p.down[Math.abs(face.up) - 1] === -Math.sign(face.up),
    )!;
    return { ...face, cells: view.grids[0].map((i) => state[i]) };
  });
}
