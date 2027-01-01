import { cubeLayout } from "./cubeLayout";
import { orientations } from "./pose";
import type { Face } from "./vision";

// Pieces of one type cannot be used twice. Centers of the same colour in
// the same orbit are indistinguishable, so branch on colours, not labels.
export function pieceGroup(slots: number[][], solved: number[], rotations: number) {
  const choices = slots.flatMap((slot, piece) => Array.from({ length: rotations }, (_, twist) => ({
    piece, twist, colors: slot.map((_, i) => solved[slot[(i + slot.length - twist) % slot.length]]),
  })));
  return { slots, rotations, choices };
}

export type Group = ReturnType<typeof pieceGroup>;
// Only cyclic rotations are possible: a corner cannot be reflected. When
// reading a noisy grid, discard both copies of a duplicated complete piece,
// not whichever one happened to be visited last. Assembly uses strict mode.
export function possible(groups: Group[], cells: number[], reject?: Set<number>) {
  for (const { slots, choices } of groups) {
    if (slots[0].length === 1) continue;
    const used = new Map<number, number[]>();
    for (const slot of slots) {
      const known = slot.filter((k) => cells[k] >= 0).length;
      if (known < 2) continue;
      const match = choices.find(({ colors }) => slot.every((k, j) => cells[k] < 0 || cells[k] === colors[j]));
      if (!match) {
        if (!reject) return false;
        for (const k of slot) reject.add(k);
      } else if (known === slot.length) {
        const other = used.get(match.piece);
        if (other) {
          if (!reject) return false;
          for (const k of [...slot, ...other]) reject.add(k);
        }
        used.set(match.piece, slot);
      }
    }
  }
  return !reject?.size;
}

let pieces: Group[] | undefined;
// Whole-cube rotations preserve adjacency and chirality. Any one reference
// pose suffices, even if the centre of the near face is under a fingertip.
export function physicalGrid(faces: Face[]) {
  const { solved, corners, edges } = cubeLayout(3);
  pieces ??= [pieceGroup(corners, solved, 3), pieceGroup(edges, solved, 2)];
  const { grids } = orientations(3)[0];
  const cells = solved.map(() => -1), reject = new Set<number>();
  for (const f of faces) {
    const grid = grids[(f.edge ?? -1) + 1];
    f.cells.forEach((c, i) => { if (!f.occluded?.includes(i)) cells[grid[i]] = c; });
  }
  if (possible(pieces, cells, reject)) return faces;
  // A glancing face can sample across the seam. Keep a distinctly more
  // frontal observation only if removing the grazing side alone resolves
  // every contradiction. Equal-quality conflicts remain unknown on both.
  const quality = Math.max(...faces.map((f) => f.gridQuality ?? 0));
  const retain = new Set<number>();
  for (const f of faces) {
    if (quality - (f.gridQuality ?? quality) <= 0.35) continue;
    for (const k of grids[(f.edge ?? -1) + 1]) if (reject.has(k)) cells[k] = -1;
  }
  if (possible(pieces, cells)) for (const k of reject) if (cells[k] >= 0) retain.add(k);
  return faces.map((f) => {
    const grid = grids[(f.edge ?? -1) + 1];
    return { ...f, cells: f.cells.map((c, i) => reject.has(grid[i]) && !retain.has(grid[i]) ? -1 : c) };
  });
}
