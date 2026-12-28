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
import { polyhedronStages } from "./polyhedra";
import { cubeSize, facelets, type TimedMove, type Range } from "./recognition";
import type { Observation } from "./vision";

export type Translate = (cn: string, en: string) => string;
export const stageNames = {
  inspection: ["观察", "Inspection"],
  solve: ["还原", "Solve"],
  centers2: ["前两中心", "First two centers"],
  yau3: ["Yau 前三棱", "First 3 cross edges"],
  centers: ["其余中心", "Last centers"],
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
      ...(n >= 4 ? (["centers2", "yau3", "centers", "edges"] as const) : []),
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

// The color scheme can change with regrips. Check the stickers on both
// sides of each cross edge against the current centers, for every possible base.
export function cubeStage(cube: Cube, index: number): Stage {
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
    if (count < 2) return "centers2";
    if (count < 6) {
      // With two opposite centers complete, three paired edges on the same
      // base before the last centers distinguish Yau from ordinary reduction.
      const hasThree = complete.some((done, base) => {
        if (!done || !complete[(base + 3) % 6]) return false;
        const axis = base % 3,
          sign = base < 3 ? 1 : -1;
        let paired = 0;
        for (let side = 0; side < 6; side++) {
          const other = side % 3,
            sideSign = side < 3 ? 1 : -1;
          if (other === axis) continue;
          const across = 3 - axis - other;
          let colour = n % 2 || complete[side] ? centers[side] : undefined;
          if (
            positions.every(({ center, home }, k) => {
              if (center[axis] * sign < n - 1 || center[other] * sideSign < n - 1 || Math.abs(center[across]) >= n - 1)
                return true;
              if (home === base) return state[k] === centers[base];
              colour ??= state[k];
              return state[k] === colour;
            })
          )
            paired++;
        }
        return paired >= 3;
      });
      return hasThree ? "centers" : "yau3";
    }
    for (const row of rows) for (const edge of strips(n, row)) if (!uniform(edge)) return "edges";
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
  for (let i = 0; i <= moves.length; i++) {
    const index = model.kind === "fto" ? i : model.turns.length - moves.length + i;
    let stage: Stage = poly?.[index] ?? order[0];
    if (model.kind === "cube") stage = cubeStage(model, index);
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

// When full tracking drops out, only suggest phase boundaries supported by
// several visible faces. These are editable hints, never confirmed turns.
export function visibleMarkers(n: number, samples: Observation[], range: Range): Marker[] {
  if (n < 3) return [];
  const seen = new Map<number, number>();
  const result: Marker[] = [];
  const votes = new Map<Stage, number[]>();
  const order = stages(String(n).repeat(3));
  function vote(stage: Stage, time: number, required = 3) {
    if (result.length && order.indexOf(stage) <= order.indexOf(result.at(-1)!.stage)) return;
    const history = (votes.get(stage) || []).filter((t) => time - t < 1.5);
    if (!history.length || time - history.at(-1)! > 0.07) history.push(time);
    votes.set(stage, history);
    if (history.length >= required && history[0] > (result.at(-1)?.time ?? range.start))
      result.push({ stage, time: history[0], estimated: true });
  }
  for (const sample of samples) {
    if (sample.time <= range.start || sample.time >= range.end) continue;
    const face = sample.faces[0];
    if (!face || face.quality < 0.7) continue;
    const a = face.cells,
      c = a[Math.floor(n / 2) * n + Math.floor(n / 2)];
    if (c < 0) continue;
    const center = a.filter((_, i) => i >= n && i < n * (n - 1) && i % n > 0 && i % n < n - 1);
    if (!center.every((v) => v === c)) continue;
    const edges = strips(n, a),
      aligned = edges.filter((s) => s.every((v) => v === c)).length;
    if (n > 3) {
      seen.set(c, (seen.get(c) ?? 0) + 1);
      const count = [...seen.values()].filter((v) => v >= 2).length;
      if (count >= 1) vote("centers", sample.time, 3);
      if (count >= 4 || (count >= 2 && edges.some((s) => s[0] >= 0 && s.every((v) => v === s[0]))))
        vote("edges", sample.time, 3);
      if (edges.every((s) => s[0] >= 0 && s.every((v) => v === s[0]))) vote("cross", sample.time, 5);
    }
    if (n > 3 && !result.some((m) => m.stage === "cross")) continue;
    if (aligned === 4) vote("f2l", sample.time);
    const full = a.every((v) => v === c);
    if (
      !full &&
      [0, 1, 2, 3].some((k) => a.every((v, i) => v === c || [i < n, i >= n * (n - 1), i % n === 0, i % n === n - 1][k]))
    )
      vote("oll", sample.time);
    if (full) vote("pll", sample.time, 2);
  }
  return result;
}
