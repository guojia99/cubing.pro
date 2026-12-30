import type { Context } from "./draw";
import { camera, drawPanels, faces, turnAt, type Panel, type Vec, type ViewAxes } from "./puzzle3d";

// Axes point right, up, towards the viewer. Integer facelet coordinates keep
// even layers and half-turns exact, including when seeking backwards in a film.
type Tile = { center: Vec; home: number };
type Turn = { axis: number; side: number; width: number; skip?: number; quarter: number };
export type Cube = { kind: "cube"; size: number; turns: Turn[]; states: Tile[][] };
const pair = (axis: number) => [(axis + 1) % 3, (axis + 2) % 3];

function parseTurn(token: string, size: number): Turn {
  // Inner blocks have two cuts. 2-3Rw keeps the outer layer fixed,
  // while 3R moves only the third slice. Both take one timeline step.
  const inner = /^([2-9])(?:-([2-9])([RUFLDB])w|([RUFLDB]))(2'?|')?$/.exec(token);
  if (inner) {
    const [, first, last, block, slice, amount] = inner;
    const width = +(last || first);
    if (width >= size || (last && width <= +first)) throw Error("Invalid slice");
    return { ...parseTurn((block || slice) + (amount || ""), size), width, skip: +first - 1 };
  }
  const match = /^(\d+)?([RUFLDBrufldbxyz])(w)?(2'?|')?$/.exec(token);
  if (!match) throw Error("Unknown turn");
  const [, layers, letter, wide, amount] = match;
  const rotation = "xyz".indexOf(letter);
  const index = rotation >= 0 ? rotation : faces.indexOf(letter.toUpperCase());
  const side = index < 3 ? 1 : -1;
  const width = rotation >= 0 ? size : +(layers || (wide || letter !== letter.toUpperCase() ? 2 : 1));
  if (width < 1 || width > size || (layers && !wide)) throw Error("Invalid layer");
  return { axis: index % 3, side, width, quarter: -side * (amount === "'" ? -1 : amount?.startsWith("2") ? 2 : 1) };
}
export function rotates(v: Vec, move: Turn, size: number) {
  // A full turn also carries the opposite face, whose surface coordinate
  // lies exactly on the threshold (unlike its cubie center).
  const distance = size - v[move.axis] * move.side;
  return move.width === size || (distance < 2 * move.width && (!move.skip || distance > 2 * move.skip));
}
function rotate(point: Vec, axis: number, angle: number): Vec {
  const [u, v] = pair(axis), cos = Math.cos(angle), sin = Math.sin(angle);
  const result: Vec = [...point];
  result[u] = cos * point[u] - sin * point[v];
  result[v] = sin * point[u] + cos * point[v];
  return result;
}
function solvedTiles(size: number) {
  const initial: Tile[] = [];
  for (let home = 0; home < 6; home++) {
    const axis = home % 3, [u, v] = pair(axis);
    for (let i = 1 - size; i < size; i += 2) for (let j = 1 - size; j < size; j += 2) {
      const center: Vec = [0, 0, 0];
      center[axis] = home < 3 ? size : -size;
      center[u] = i; center[v] = j;
      initial.push({ center, home });
    }
  }
  return initial;
}
export function prepareCube(size: number, moves: string, initial = solvedTiles(size)): Cube {
  const states = [initial];
  const turns = moves.trim() ? moves.trim().split(/\s+/).map((m) => parseTurn(m, size)) : [];
  for (const move of turns) {
    states.push(states[states.length - 1].map((tile) => !rotates(tile.center, move, size) ? tile : {
      home: tile.home, center: rotate(tile.center, move.axis, move.quarter * Math.PI / 2).map(Math.round) as Vec,
    }));
  }
  return { kind: "cube", size, turns, states };
}
export const plainCube = prepareCube(3, "");

const signs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

// A perspective camera and a two-part depth sort. The exposed cross-section
// covers the far slice while the near slice rotates, even on wide turns.
export function drawCube(c: Context, cube: Cube, x: number, y: number, scale: number, progress: number, time: number,
  cameraSide: "left" | "right" = "left", axes?: ViewAxes) {
  const { size, turns, states } = cube;
  const { index, fraction } = turnAt(progress, turns.length);
  const move = turns[index], angle = move ? move.quarter * Math.PI / 2 * fraction : 0;
  const { eye, project, visible, light } = camera(size, time, cameraSide, axes);
  const position = (p: Vec, moving: boolean) => project(moving ? rotate(p, move.axis, angle) : p);
  const panels: Panel[] = [];
  const cutting = move && !!angle && move.width < size;
  const nearMoves = cutting && eye[move.axis] * move.side > 0;
  const depthGroup = (center: Vec, turning: boolean) => {
    if (!cutting) return 0;
    if (!move.skip) return turning === nearMoves ? 1 : 0;
    if (turning) return 1;
    const outside = center[move.axis] * move.side > size - 2 * move.skip;
    return outside === nearMoves ? 2 : 0;
  };
  for (const { center, home } of states[index]) {
    const axis = center.findIndex((n) => Math.abs(n) === size), side = Math.sign(center[axis]);
    const turning = !!angle && rotates(center, move, size);
    const n: Vec = [0, 0, 0]; n[axis] = side;
    const normal = turning ? rotate(n, move.axis, angle) : n;
    if (!visible(normal)) continue;
    const [u, v] = pair(axis), rounding: number[] = [];
    const corners = signs.map(([du, dv]) => {
      const vertex: Vec = [...center]; vertex[u] += du; vertex[v] += dv;
      const inner = Math.max(Math.abs(vertex[u]), Math.abs(vertex[v])) < size;
      rounding.push(inner ? (size === 3 && !center[u] && !center[v] ? 0.32 : 0.22) : 0.055);
      return position(vertex, turning);
    });
    panels.push({ corners, rounding, depth: position(center, turning)[2], home,
      light: light(normal), near: depthGroup(center, turning) });
  }
  if (cutting) {
    const [u, v] = pair(move.axis);
    const cuts = move.skip ? [move.skip, move.width] : [move.width];
    if (!nearMoves) cuts.reverse();
    cuts.forEach((depth, i) => {
      const corners = signs.map(([du, dv]) => {
        const p: Vec = [0, 0, 0]; p[move.axis] = move.side * (size - 2 * depth);
        p[u] = du * size; p[v] = dv * size;
        return position(p, depth === move.width ? !!nearMoves : !nearMoves);
      });
      panels.push({ corners, depth: -Infinity, near: cuts.length - i, home: -1, light: 0 });
    });
  }
  drawPanels(c, panels, x, y, scale, 2.1 / size);
}
