import { SkewbStateWCA } from "@/vendor/puzzle-drawing/shared/src/skewb_pyramid_svg";
import type { Context } from "./draw";
import { camera, dot, drawPanels, faces, turnAt, type Panel, type Vec } from "./puzzle3d";

type Turn = { axis: Vec; angle: number };
export type Skewb = { kind: "skewb"; turns: Turn[]; states: number[][] };

// WCA grips seen from UFR. A clockwise turn is negative about the outward axis.
const axes: Record<string, Vec> = { R: [1, -1, -1], U: [-1, 1, -1], L: [-1, -1, 1], B: [-1, -1, -1] };
export const skewbPalette = Array.from("URFDLB", (face) => faces.indexOf(face));

export function prepareSkewb(moves: string): Skewb {
  const model = new SkewbStateWCA();
  const states = [model.image.flat()];
  const turns = moves.trim().split(/\s+/).filter(Boolean).map((token) => {
    if (!/^[RULB]'?$/.test(token)) throw Error("Unknown Skewb turn");
    model.applyMove(token);
    states.push(model.image.flat());
    return { axis: axes[token[0]], angle: (token.endsWith("'") ? 1 : -1) * 2 * Math.PI / 3 };
  });
  return { kind: "skewb", turns, states };
}

// Normal, local right and local up in the model's URFDLB order. Each face has
// one diamond followed by four triangles in top-left to bottom-right order.
const bases: [Vec, Vec, Vec][] = [
  [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
  [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
];
export const skewbTiles = bases.flatMap(([normal, right, up]) => {
  const point = (x: number, y: number) => normal.map((v, i) => v + x * right[i] + y * up[i]) as Vec;
  const diamond = [point(0, 1), point(1, 0), point(0, -1), point(-1, 0)];
  const triangles = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([x, y]) => {
    const corner = point(x, y);
    return { normal, anchor: corner, corners: [corner, point(x, 0), point(0, y)] };
  });
  return [{ normal, anchor: normal, corners: diamond }, ...triangles];
});

// Rodrigues' rotation about a body diagonal. Axis components are all ±1.
function rotation(axis: Vec, angle: number) {
  const cos = Math.cos(angle), sin = Math.sin(angle) / Math.sqrt(3);
  return (v: Vec): Vec => {
    const along = dot(axis, v) * (1 - cos) / 3;
    return v.map((value, i) => {
      const j = (i + 1) % 3, k = (i + 2) % 3;
      return cos * value + along * axis[i] + sin * (axis[j] * v[k] - axis[k] * v[j]);
    }) as Vec;
  };
}

// The joint intersects six edge midpoints. The far half's cut surface becomes
// visible between the corners while the two hexagons are out of alignment.
const joint: Vec[] = [[1, -1, 0], [1, 0, -1], [0, 1, -1], [-1, 1, 0], [-1, 0, 1], [0, -1, 1]];
export function skewbGeometry(move?: Turn, fraction = 0) {
  const rotate = move && fraction ? rotation(move.axis, move.angle * fraction) : undefined;
  const tiles = skewbTiles.map(({ normal, anchor, corners }) => {
    if (move && rotate && dot(anchor, move.axis) > 0) {
      return { normal: rotate(normal), corners: corners.map(rotate), moving: true };
    }
    return { normal, corners, moving: false };
  });
  const cut = move && rotate ? joint.map((p) => p.map((v, i) => v * move.axis[i]) as Vec) : [];
  return { tiles, cut, rotate };
}

export function drawSkewb(c: Context, skewb: Skewb, x: number, y: number, scale: number, progress: number, time: number) {
  const { index, fraction } = turnAt(progress, skewb.turns.length);
  const move = skewb.turns[index];
  const { eye, project, visible, light } = camera(1, time, "right");
  const { tiles, cut, rotate } = skewbGeometry(move, fraction);
  const nearMoves = move && dot(eye, move.axis) > 0;
  const panels: Panel[] = [];
  if (rotate) {
    const corners = cut.map((p) => project(nearMoves ? p : rotate(p)));
    panels.push({ corners, depth: -Infinity, near: 0, home: -1, light: 0 });
  }
  tiles.forEach(({ normal, corners, moving }, i) => {
    if (!visible(normal)) return;
    const points = corners.map(project);
    panels.push({ corners: points, home: skewbPalette[skewb.states[index][i]], light: light(normal),
      near: rotate && moving === nearMoves ? 1 : 0, depth: points.reduce((z, p) => z + p[2], 0) / points.length,
      rounding: corners.length === 3 ? [0.055, 0.13, 0.13] : [0.12, 0.12, 0.12, 0.12] });
  });
  drawPanels(c, panels, x, y, scale, 0.85);
}
