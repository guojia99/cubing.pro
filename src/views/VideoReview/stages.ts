import {
  applySq1Move,
  applySq1Scramble,
  isSq1Solved,
  parseSq1Tokens,
} from "@/vendor/puzzle-drawing/shared/src/sq1_notation";
import { parseFtoEifAlgorithm, isFtoEifSolved } from "@/vendor/puzzle-drawing/shared/src/fto_notation";
import { prepareCube, type Cube } from "../Wca/Summary/cube";
import { prepareSkewb } from "../Wca/Summary/skewb";
import { preparePolyhedron, prepareSquare1, normalizeTurns, prepareClock } from "../Wca/Summary/specialPuzzles";
import type { Puzzle } from "../Wca/Summary/puzzleModel";
import { orientations } from "./pose";
import { polyhedronStages } from "./polyhedra";
import { cubeSize, facelets, type TimedMove } from "./recognition";

export type Translate = (cn: string, en: string) => string;
export const stageNames = {
  inspection: ["观察", "Inspection"],
  solve: ["还原", "Solve"],
  centers2: ["前两中心", "First two centers"],
  yau3: ["Yau 前三棱", "First 3 cross edges"],
  centers: ["其余中心", "Last centers"],
  yau4: ["Yau 最后一条十字棱", "Last cross edge"],
  edges8: ["剩余八棱", "Last 8 edges"],
  edges: ["合棱", "Edge pairing"],
  cross: ["十字", "Cross"],
  f2l: ["F2L", "F2L"],
  oll: ["OLL", "OLL"],
  pll: ["PLL", "PLL"],
  layer: ["第一层", "First layer"],
  last: ["最后一层", "Last layer"],
  shape: ["复形", "Cube shape"],
  finish: ["完成", "Finish"],
  base: ["底面", "Base"],
  tips: ["小角", "Tips"],
  blocks: ["造块", "Blocks"],
  stars: ["星形", "Star"],
  firstSide: ["正面", "First side"],
  secondSide: ["背面", "Second side"],
} as const;
export type Stage = keyof typeof stageNames;
export type Marker = { time: number; stage: Stage; estimated?: boolean };
export type Note = { time: number; text: string };
export type Fto = { kind: "fto"; algorithms: string[] };
export type Model = Puzzle | Fto;
export function stageLabel(stage: Stage, tr: Translate) {
  const [cn, en] = stageNames[stage];
  return tr(cn, en);
}
export function stages(event: string): Stage[] {
  const n = cubeSize(event);
  if (n === 2) return ["layer", "last", "finish"];
  if (n >= 3)
    return [
      ...(n >= 4 ? (["centers2", "yau3", "centers", "yau4", "edges8", "edges"] as const) : []),
      "cross",
      "f2l",
      "oll",
      "pll",
      "finish",
    ];
  switch (event) {
    case "sq1":
      return ["shape", "solve", "finish"];
    case "skewb":
      return ["layer", "last", "finish"];
    case "pyram":
      return ["base", "last", "tips", "finish"];
    case "minx":
      return ["stars", "f2l", "last", "finish"];
    case "fto":
      return ["blocks", "centers", "last", "finish"];
    case "clock":
      return ["firstSide", "secondSide", "finish"];
    default:
      return ["solve", "finish"];
  }
}

export function tokens(event: string, input: string) {
  const text = normalizeTurns(input).trim();
  if (!text) return [];
  if (text.length > 12000) throw Error("Notation too long");
  if (event === "fto") {
    const parsed = parseFtoEifAlgorithm(text);
    if (parsed.invalid.length || !parsed.tokens.length) throw Error("Invalid FTO turn");
    return parsed.tokens;
  }
  if (event === "sq1") {
    const units = text.replace(/\s/g, "").match(/\(-?[0-6],-?[0-6]\)|\//g);
    if (!units || units.join("") !== text.replace(/\s/g, "")) throw Error("Invalid pair");
    return units;
  }
  return text.split(/\s+/);
}

export function prepareModel(event: string, scramble: string, moves: TimedMove[]): Model {
  const initial = tokens(event, scramble);
  if (!initial.length || initial.length + moves.length > 1500) throw Error("Invalid length");
  const turns = [...initial, ...moves.map((m) => m.move)];
  const all = turns.join(" ");
  switch (event) {
    case "sq1":
      return prepareSquare1(all);
    case "skewb":
      return prepareSkewb(all);
    case "pyram":
    case "minx":
      return preparePolyhedron(event, all);
    case "clock": {
      const start = prepareClock(initial.join(" "));
      if (!moves.length) return start;
      // Pins at the end of an older WCA scramble do not denote timed turns.
      const pin = /^[UD][LR]$/;
      if (moves.some((m) => pin.test(m.move))) throw Error("Expected a dial turn");
      return prepareClock(turns.filter((t) => !pin.test(t)).join(" "));
    }
    case "fto":
      return {
        kind: "fto",
        algorithms: Array.from({ length: moves.length + 1 }, (_, i) => turns.slice(0, initial.length + i).join(" ")),
      };
    default:
      return prepareCube(cubeSize(event), all);
  }
}

// Keep the base colour across regrips. On even cubes the unfinished side
// centres give no reference at all. The relative order of the cross edges
// still has to belong to one of the four rotations of that base colour.
function pairedCross(n: number, state: number[], base: number, colour: number) {
  const views = orientations(n),
    { grids } = views[4 * base];
  const [top, bottom, left, right] = strips(n, grids[0]);
  const sides = [top, right, bottom, left].map((row, i) => {
    if (row.some((k) => state[k] !== colour)) return -1;
    const other = grids[i + 1].slice(1, n - 1);
    const c = state[other[0]];
    return other.every((k) => state[k] === c) ? c : -1;
  });
  let best = 0;
  for (let rotation = 0; rotation < 4; rotation++) {
    const reference = views[4 * colour + rotation].grids;
    const match = sides.filter((c, k) => c === Math.floor(reference[k + 1][0] / (n * n)));
    best = Math.max(best, match.length);
  }
  return best;
}

type Reduction = { bases?: number[]; centersDone?: boolean; crossDone?: boolean };

// The color scheme can change with regrips. Check the stickers on both
// sides of each cross edge against the current centers, for every possible base.
export function cubeStage(cube: Cube, index: number, reduction: Reduction = {}): Stage {
  const n = cube.size,
    state = facelets(cube, index),
    positions = cube.states[0];
  const rows = Array.from({ length: 6 }, (_, i) => state.slice(i * n * n, (i + 1) * n * n));
  const uniform = (a: number[]) => a.every((v) => v === a[0]);
  if (rows.every(uniform)) return "finish";
  const centers = rows.map((row) => row[Math.floor(n / 2) * (n + 1)]);
  if (n > 3) {
    const complete = rows.map((row) =>
      uniform(row.filter((_, k) => k >= n && k < n * (n - 1) && k % n !== 0 && k % n !== n - 1)),
    );
    const count = complete.filter(Boolean).length;
    if (count < 2 && !reduction.centersDone) return "centers2";
    const bases = complete.flatMap((done, base) => {
      const opposite = (base + 3) % 6;
      if (!done || !complete[opposite] || centers[opposite] !== (centers[base] + 3) % 6) return [];
      return [{ colour: centers[base], pairs: pairedCross(n, state, base, centers[base]) }];
    });
    if (count < 6 && !reduction.centersDone) {
      const three = bases.filter((b) => b.pairs >= 3).map((b) => b.colour);
      if (three.length) reduction.bases ??= three;
      return reduction.bases ? "centers" : "yau3";
    }
    reduction.centersDone = true;
    // The last edge can be inserted during a slice which temporarily
    // splits the other centres. Follow the same base, even through that cut.
    if (reduction.bases && bases.some((b) => b.pairs === 4 && reduction.bases!.includes(b.colour)))
      reduction.crossDone = true;
    if (count < 6 || rows.some((row) => strips(n, row).some((edge) => !uniform(edge)))) {
      if (!reduction.bases) return "edges";
      return reduction.crossDone ? "edges8" : "yau4";
    }
  }
  let progress = 0;
  for (let base = 0; base < 6; base++) {
    const axis = base % 3,
      sign = base < 3 ? 1 : -1,
      top = (base + 3) % 6;
    if (n === 2) {
      if (!uniform(rows[base])) continue;
      const sides = new Map<number, number>();
      if (
        positions.every(({ center, home }, i) => {
          if (center[axis] * sign <= 0) return true;
          if (!sides.has(home)) sides.set(home, state[i]);
          return sides.get(home) === state[i];
        })
      )
        return "last";
      continue;
    }
    let cross = true,
      f2l = true;
    positions.forEach(({ center, home }, i) => {
      const height = center[axis] * sign;
      if (height <= 1 - n || state[i] === centers[home]) return;
      f2l = false;
      const edge = center.filter((v) => Math.abs(v) === n - 1).length === 1;
      if (edge && height >= n - 1) cross = false;
    });
    if (cross) progress = Math.max(progress, f2l ? (uniform(rows[top]) ? 3 : 2) : 1);
  }
  if (n === 2) return "layer";
  return (["cross", "f2l", "oll", "pll"] as const)[progress];
}

function strips(n: number, cells: number[]) {
  const seq = Array.from({ length: n - 2 }, (_, i) => i + 1);
  return [
    seq.map((i) => cells[i]),
    seq.map((i) => cells[n * (n - 1) + i]),
    seq.map((i) => cells[n * i]),
    seq.map((i) => cells[n * i + n - 1]),
  ];
}

export function isSquareShape(pieces: number[]) {
  // Four double-width corners spaced at 90 degrees on each ring.
  return [0, 12].every((off) =>
    [0, 1, 2].some((phase) =>
      Array.from({ length: 12 }, (_, i) => i).every(
        (i) => (pieces[off + i] === pieces[off + ((i + 1) % 12)]) === (i % 3 === phase),
      ),
    ),
  );
}

export function modelMarkers(event: string, scramble: string, model: Model, moves: TimedMove[], start: number) {
  const markers: Marker[] = [];
  let sq = event === "sq1" ? applySq1Scramble(tokens(event, scramble).join(" ")) : null;
  const poly = model.kind === "minx" || model.kind === "pyram" ? polyhedronStages(model) : null;
  const order = stages(event);
  const reduction: Reduction = {};
  for (let i = 0; i <= moves.length; i++) {
    const index = model.kind === "fto" ? i : model.turns.length - moves.length + i;
    let stage: Stage = poly?.[index] ?? order[0];
    if (model.kind === "cube") stage = cubeStage(model, index, reduction);
    if (model.kind === "sq1" && sq) {
      if (i) sq = applySq1Move(sq, parseSq1Tokens(moves[i - 1].move)[0]);
      stage = isSq1Solved(sq) ? "finish" : isSquareShape(sq.pieces) ? "solve" : "shape";
    }
    if (model.kind === "fto" && i === moves.length && isFtoEifSolved(model.algorithms[i])) stage = "finish";
    if (model.kind === "skewb") {
      const s = model.states[index];
      const faces = Array.from({ length: 6 }, (_, k) => s.slice(k * 5, k * 5 + 5));
      const solved = faces.filter((face) => face.every((v) => v === face[0])).length;
      stage = solved === 6 ? "finish" : solved ? "last" : "layer";
    }
    if (model.kind === "clock")
      stage = model.states[index].hours.every((v) => v % 12 === 0)
        ? "finish"
        : model.states[index].flipped
          ? "secondSide"
          : "firstSide";
    if (stage === "finish" && i !== moves.length) continue;
    // A later algorithm can temporarily break a completed layer.
    if (!markers.length || order.indexOf(stage) > order.indexOf(markers.at(-1)!.stage))
      markers.push({ time: i ? moves[i - 1].time : start, stage });
  }
  const firstEdges = markers.find((m) => m.stage === "yau3");
  if (firstEdges && !markers.some((m) => m.stage === "centers")) firstEdges.stage = "centers";
  return markers;
}
