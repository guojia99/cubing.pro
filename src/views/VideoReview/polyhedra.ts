import { dot, type Vec } from "../Wca/Summary/puzzle3d";
import { minxAxes, opposite, pyramidAxes, type Cut, type CutPuzzle } from "../Wca/Summary/specialPuzzles";
import type { Stage } from "./stages";

// The display model and the sticker simulation share the same cut planes.
// Keep positions discrete by matching each rotated normal to a face axis.
function closest(axes: Vec[], v: Vec) {
  return axes.findIndex((a) => dot(a, v) > 0.999);
}
function permutation(axes: Vec[], { axis, angle }: Cut) {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  return axes.map((v) => {
    const rotated = v.map((x, k) => {
      const j = (k + 1) % 3,
        l = (k + 2) % 3;
      return c * x + s * (axis[j] * v[l] - axis[l] * v[j]) + (1 - c) * dot(v, axis) * axis[k];
    }) as Vec;
    return closest(axes, rotated);
  });
}

type Piece = { position: number[]; face: number[]; colour: number[]; tip: boolean };
export function polyhedronStages(model: CutPuzzle) {
  const pyram = model.kind === "pyram";
  const axes = pyram ? Object.values(pyramidAxes) : [...minxAxes, ...minxAxes.map(opposite)];
  const ids = axes.map((_, i) => i),
    pieces: Piece[] = [];
  function add(position: number[], tip = false) {
    // A tetrahedron vertex touches all faces except the one opposite it.
    const face = pyram ? ids.filter((id) => !position.includes(id)) : position;
    pieces.push({ position, face, colour: face, tip });
  }
  for (const i of ids) {
    add([i]);
    if (pyram) add([i], true);
    for (let j = 0; j < i; j++) {
      if (!pyram && dot(axes[i], axes[j]) < 0) continue;
      add([i, j]);
      if (!pyram)
        for (let k = 0; k < j; k++) if (dot(axes[i], axes[k]) > 0 && dot(axes[j], axes[k]) > 0) add([i, j, k]);
    }
  }
  function stage(): Stage {
    const centers = ids.map((i) =>
      pyram ? i : pieces.find((p) => p.position.length === 1 && p.position[0] === i)!.colour[0],
    );
    const incorrect = pieces.filter((p) => p.face.some((f, j) => p.colour[j] !== centers[f]));
    if (!incorrect.length) return "finish";
    if (pyram) {
      if (incorrect.every((p) => p.tip)) return "tips";
      return ids.some((i) => incorrect.every((p) => p.tip || !p.face.includes(i))) ? "last" : "base";
    }
    let result: Stage = "stars";
    for (const i of ids) {
      if (incorrect.some((p) => p.face.length === 2 && p.face.includes(i))) continue;
      if (!incorrect.some((p) => p.face.some((f) => dot(axes[f], axes[i]) > 0))) return "last";
      result = "f2l";
    }
    return result;
  }
  const history: Stage[] = ["finish"];
  for (const turns of model.turns) {
    for (const cut of turns) {
      const wide = cut.distance < 0,
        axis = closest(axes, wide ? opposite(cut.axis) : cut.axis);
      const perm = permutation(axes, cut);
      for (const piece of pieces) {
        if (piece.position.includes(axis) === wide || (pyram && cut.distance > 0.5 && !piece.tip)) continue;
        piece.position = piece.position.map((id) => perm[id]);
        piece.face = piece.face.map((id) => perm[id]);
      }
    }
    history.push(stage());
  }
  return history;
}
