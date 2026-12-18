import { parsePuzzleAlg } from "@/components/puzzles/model";
import { stripPushMarks, stripUpstreamMarks } from "@/vendor/puzzle-drawing/shared/src/alg_notation";
import { CUBE_FACE_LETTERS, cubeStickerIdFromPosit } from "@/vendor/puzzle-drawing/shared/src/cube_unfolded_svg";
import { doslice } from "@/vendor/puzzle-drawing/shared/src/nnn_sim";

export const FACES = ["U", "R", "F", "D", "L", "B"] as const;
export type Face = (typeof FACES)[number];
export type CubieState = { cp: number[]; co: number[]; ep: number[]; eo: number[] };
export type CubieTransform = CubieState;
export type CubeCheck = { state: CubieState; facelets: string; inputFacelets: string; alignment: string };
export type CubeError = { error: string };
export type ParsedMove = { family: string; amount: number; text: string };

export const SOLVED_FACELETS = FACES.map((face) => face.repeat(9)).join("");
const FACE_INDEX: Record<Face, number> = { U: 0, R: 1, F: 2, D: 3, L: 4, B: 5 };
const CORNER_FACELETS = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
] as const;
const EDGE_FACELETS = [
  [5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25],
  [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14],
] as const;
const CORNER_COLORS = CORNER_FACELETS.map((slots) => slots.map((index) => FACES[Math.floor(index / 9)]));
const EDGE_COLORS = EDGE_FACELETS.map((slots) => slots.map((index) => FACES[Math.floor(index / 9)]));

// Seed the site's csTimer simulator with sticker IDs, converting its mirrored
// D/L/B faces to the same outside-view URFDLB coordinates as the editor.
const SIM_TO_NET = Uint8Array.from({ length: 54 }, (_, index) => {
  const id = cubeStickerIdFromPosit(3, index);
  return FACE_INDEX[id[0] as Face] * 9 + Number(id.slice(1));
});
const SLICES: Record<string, Face> = { M: "L", E: "D", S: "F" };
const AXES: Record<string, [Face, Face]> = { x: ["R", "L"], y: ["U", "D"], z: ["F", "B"] };
function turnFace(family: string): Face {
  return AXES[family]?.[0] ?? SLICES[family] ?? family[0] as Face;
}
function composePermutations(first: Uint8Array, second: Uint8Array): Uint8Array {
  return Uint8Array.from(second, (source) => first[source]);
}
function applyPermutation(state: Uint8Array, permutation: Uint8Array): Uint8Array {
  const result = new Uint8Array(54);
  for (let i = 0; i < 54; i++) result[i] = state[permutation[i]];
  return result;
}
const MOVE_PERMUTATIONS = new Map<string, Uint8Array>();
function layerMove(family: string, amount: number): Uint8Array {
  const normalized = ((amount % 4) + 4) % 4;
  const key = `${family}:${normalized}`;
  const cached = MOVE_PERMUTATIONS.get(key);
  if (cached) return cached;
  const ids = SIM_TO_NET.slice();
  const axis = AXES[family];
  const face = CUBE_FACE_LETTERS.indexOf(turnFace(family));
  if (!SLICES[family]) doslice(face, 0, normalized, 3, ids);
  if (axis || SLICES[family] || family.endsWith("w")) doslice(face, 1, normalized, 3, ids);
  if (axis) doslice(CUBE_FACE_LETTERS.indexOf(axis[1]), 0, 4 - normalized, 3, ids);
  const result = new Uint8Array(54);
  ids.forEach((id, index) => { result[SIM_TO_NET[index]] = id; });
  MOVE_PERMUTATIONS.set(key, result);
  return result;
}

let rotationsCache: { text: string; permutation: Uint8Array }[] | null = null;
let rotationsByKey: Map<string, string> | null = null;
function cubeRotations(): { text: string; permutation: Uint8Array }[] {
  if (rotationsCache) return rotationsCache;
  const identity = Uint8Array.from({ length: 54 }, (_, i) => i);
  const queue: { text: string; permutation: Uint8Array }[] = [{ text: "", permutation: identity }];
  const seen = new Set<string>([identity.join(",")]);
  const generators: [string, Uint8Array][] = [
    ["x", 1], ["x'", -1], ["x2", 2], ["y", 1], ["y'", -1], ["y2", 2], ["z", 1], ["z'", -1], ["z2", 2],
  ].map(([text, amount]) => [text as string, layerMove((text as string)[0], amount as number)]);
  for (let cursor = 0; cursor < queue.length; cursor++) for (const [move, permutation] of generators) {
    const next = composePermutations(queue[cursor].permutation, permutation);
    const key = next.join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    queue.push({ text: `${queue[cursor].text} ${move}`.trim(), permutation: next });
  }
  rotationsCache = queue;
  rotationsByKey = new Map(queue.map((rotation) => [rotation.permutation.join(","), rotation.text]));
  return queue;
}

/** Use the shortest whole-cube rotation from the input's actual center colors. */
export function bottomView(facelets: string, bottom?: Face) {
  if (!bottom || facelets.length !== 54) return { facelets, rotation: "" };
  const view = cubeRotations().find(({ permutation }) => facelets[permutation[FACE_INDEX.D * 9 + 4]] === bottom);
  if (!view?.text) return { facelets, rotation: "" };
  return { facelets: Array.from(view.permutation, (source) => facelets[source]).join(""), rotation: view.text };
}

function parseCanonicalFacelets(input: string): { facelets: Uint8Array; error?: string } {
  const source = input.replace(/\s+/g, "").toUpperCase();
  if (source.length !== 54) return { facelets: new Uint8Array(54), error: "按 URFDLB 顺序输入 54 个贴纸颜色" };
  if ([...source].some((color) => !FACES.includes(color as Face))) return { facelets: new Uint8Array(54), error: "贴纸只能使用 U、R、F、D、L、B 六种颜色" };
  const facelets = Uint8Array.from([...source], (color) => FACE_INDEX[color as Face]);
  const centers = FACES.map((_, face) => facelets[face * 9 + 4]);
  if (new Set(centers).size !== 6) return { facelets, error: "六个中心块必须各有一种不同颜色" };
  for (let color = 0; color < 6; color++) {
    const count = facelets.filter((sticker) => sticker === color).length;
    if (count !== 9) return { facelets, error: `${FACES[color]} 颜色必须恰好出现 9 次（当前 ${count} 次）` };
  }
  return { facelets };
}

function canonicalizeCenters(facelets: Uint8Array): { facelets: Uint8Array; alignment: string } | null {
  for (const rotation of cubeRotations()) {
    const candidate = applyPermutation(facelets, rotation.permutation);
    if (FACES.every((_, face) => candidate[face * 9 + 4] === face)) return { facelets: candidate, alignment: rotation.text };
  }
  return null;
}
export function solvedCubieState(): CubieState {
  return { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: Array(8).fill(0), ep: Array.from({ length: 12 }, (_, i) => i), eo: Array(12).fill(0) };
}
function permutationParity(permutation: number[]): number {
  let parity = 0;
  for (let i = 0; i < permutation.length; i++) for (let j = i + 1; j < permutation.length; j++) if (permutation[i] > permutation[j]) parity ^= 1;
  return parity;
}
function stateFromFacelets(facelets: Uint8Array): CubieState | CubeError {
  const state = solvedCubieState();
  const usedCorners = new Set<number>(), usedEdges = new Set<number>();
  for (let position = 0; position < 8; position++) {
    let orientation = 0;
    while (orientation < 3 && facelets[CORNER_FACELETS[position][orientation]] % 3 !== 0) orientation++;
    if (orientation === 3) return { error: "角块缺少 U/D 颜色，贴纸组合不合法" };
    const ud = facelets[CORNER_FACELETS[position][orientation]];
    const first = facelets[CORNER_FACELETS[position][(orientation + 1) % 3]];
    const second = facelets[CORNER_FACELETS[position][(orientation + 2) % 3]];
    const cubie = CORNER_COLORS.findIndex((colors) => FACE_INDEX[colors[0]] === ud && FACE_INDEX[colors[1]] === first && FACE_INDEX[colors[2]] === second);
    if (cubie < 0 || usedCorners.has(cubie)) return { error: "角块颜色组合重复或不属于标准三阶角块" };
    usedCorners.add(cubie);
    state.cp[position] = cubie;
    state.co[position] = orientation % 3;
  }
  for (let position = 0; position < 12; position++) {
    const first = facelets[EDGE_FACELETS[position][0]], second = facelets[EDGE_FACELETS[position][1]];
    const cubie = EDGE_COLORS.findIndex((colors) =>
      (FACE_INDEX[colors[0]] === first && FACE_INDEX[colors[1]] === second) ||
      (FACE_INDEX[colors[0]] === second && FACE_INDEX[colors[1]] === first));
    if (cubie < 0 || usedEdges.has(cubie)) return { error: "棱块颜色组合重复或不属于标准三阶棱块" };
    usedEdges.add(cubie);
    state.ep[position] = cubie;
    state.eo[position] = FACE_INDEX[EDGE_COLORS[cubie][0]] === first ? 0 : 1;
  }
  if (state.co.reduce((sum, value) => sum + value, 0) % 3) return { error: "角块扭转总和不合法" };
  if (state.eo.reduce((sum, value) => sum + value, 0) % 2) return { error: "棱块翻转总和不合法" };
  if (permutationParity(state.cp) !== permutationParity(state.ep)) return { error: "角块与棱块置换奇偶性不一致" };
  return state;
}
function faceletsToString(facelets: Uint8Array): string { return [...facelets].map((value) => FACES[value]).join(""); }

export function parseFaceletInput(input: string): CubeCheck | CubeError {
  const parsed = parseCanonicalFacelets(input);
  if (parsed.error) return { error: parsed.error };
  const canonical = canonicalizeCenters(parsed.facelets);
  if (!canonical) return { error: "中心块颜色方向不是可由整颗转体还原的标准三阶方向" };
  const state = stateFromFacelets(canonical.facelets);
  if ("error" in state) return state;
  return {
    state,
    facelets: faceletsToString(canonical.facelets),
    inputFacelets: faceletsToString(parsed.facelets),
    alignment: canonical.alignment,
  };
}

export function cubeToFacelets(state: CubieState): string {
  const facelets = Uint8Array.from({ length: 54 }, (_, index) => Math.floor(index / 9));
  for (let position = 0; position < 8; position++) {
    const cubie = state.cp[position], orientation = state.co[position];
    for (let sticker = 0; sticker < 3; sticker++) facelets[CORNER_FACELETS[position][(sticker + orientation) % 3]] = FACE_INDEX[CORNER_COLORS[cubie][sticker]];
  }
  for (let position = 0; position < 12; position++) {
    const cubie = state.ep[position], orientation = state.eo[position];
    for (let sticker = 0; sticker < 2; sticker++) facelets[EDGE_FACELETS[position][(sticker + orientation) % 2]] = FACE_INDEX[EDGE_COLORS[cubie][sticker]];
  }
  return faceletsToString(facelets);
}

export function parseAlgorithm(text: string): ParsedMove[] {
  if (!text.trim()) return [];
  if (text.length > 2000) throw new RangeError("公式长度超过 2000 个字符");
  const alg = parsePuzzleAlg(text, "3x3x3");
  const result: ParsedMove[] = [];
  for (const leaf of alg.experimentalLeafMoves()) {
    if (result.length >= 250) throw new RangeError("公式展开后超过 250 步");
    const raw = leaf.quantum.toString();
    if (!/^(?:[URFDLB]w?|[urfdlbMESxyz])$/.test(raw) || !leaf.amount) throw new RangeError(`Unsupported 3×3 move: ${leaf}`);
    const family = /^[urfdlb]$/.test(raw) ? `${raw.toUpperCase()}w` : raw;
    const amount = ((leaf.amount % 4) + 4) % 4;
    if (amount) result.push({ family, amount, text: family + ["", "", "2", "'"][amount] });
  }
  return result;
}

/** Parse the site's imported formula notation after removing its presentation marks. */
export function parseLibraryAlgorithm(text: string): ParsedMove[] {
  // ZBLS lists use [U] for AUF. Do not rewrite commutators or player input.
  return parseAlgorithm(stripPushMarks(stripUpstreamMarks(text)).replace(/\[(U2?'?)\]/g, "$1"));
}

export function applyAlgorithmToFacelets(facelets: string, text: string): string {
  const parsed = parseCanonicalFacelets(facelets);
  if (parsed.error) throw new Error(parsed.error);
  let state = parsed.facelets;
  for (const move of parseAlgorithm(text)) state = applyPermutation(state, layerMove(move.family, move.amount));
  return faceletsToString(state);
}

/** Only expanded routes need intermediate turns. Use the solver's actual sticker
 * permutations so wide moves, slices and regrips animate in the same frame. */
export function turnFrames(facelets: string, text: string) {
  const parsed = parseCanonicalFacelets(facelets);
  if (parsed.error) throw new Error(parsed.error);
  let state = parsed.facelets;
  return parseAlgorithm(text).map((move) => {
    const { family, amount } = move;
    const permutation = layerMove(family, amount);
    state = applyPermutation(state, permutation);
    const face = turnFace(family);
    const center = FACE_INDEX[face] * 9 + 4;
    // A turning face's center rotates in place; a regrip also turns its opposite.
    const moving = Array.from(permutation, (from, i) => from !== i || !!AXES[family] || (!SLICES[family] && i === center));
    return { facelets: faceletsToString(state), move, face, moving };
  });
}

export type TurnFrame = ReturnType<typeof turnFrames>[number];

export function parseScramble(text: string, start = SOLVED_FACELETS): CubeCheck | CubeError {
  try {
    return parseFaceletInput(applyAlgorithmToFacelets(start, text));
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

export function stateFromCurrentView(facelets: string): CubieState | CubeError {
  const parsed = parseCanonicalFacelets(facelets);
  if (parsed.error) return { error: parsed.error };
  const centers = FACES.map((_, face) => parsed.facelets[face * 9 + 4]);
  if (new Set(centers).size !== 6) return { error: "六个中心块必须各有一种不同颜色" };
  const relabel = new Uint8Array(6);
  centers.forEach((color, face) => { relabel[color] = face; });
  return stateFromFacelets(Uint8Array.from(parsed.facelets, (color) => relabel[color]));
}

export function compactRotations(...sequences: string[]): string {
  const identity = Uint8Array.from({ length: 54 }, (_, index) => index);
  let permutation: Uint8Array = identity;
  for (const sequence of sequences) {
    for (const move of parseAlgorithm(sequence)) {
      if (!(move.family === "x" || move.family === "y" || move.family === "z")) throw new RangeError("Expected cube rotations");
      permutation = composePermutations(permutation, layerMove(move.family, move.amount));
    }
  }
  cubeRotations();
  return rotationsByKey?.get(permutation.join(",")) ?? "";
}

export function applyTransform(state: CubieState, transform: CubieTransform): CubieState {
  return {
    cp: transform.cp.map((source) => state.cp[source]),
    co: transform.cp.map((source, destination) => (state.co[source] + transform.co[destination]) % 3),
    ep: transform.ep.map((source) => state.ep[source]),
    eo: transform.ep.map((source, destination) => (state.eo[source] + transform.eo[destination]) % 2),
  };
}
export type AnalyzedAlgorithm = { transform: CubieTransform; restoreRotation: string; moves: ParsedMove[] };
export function analyzeAlgorithm(text: string): AnalyzedAlgorithm {
  const moves = parseLibraryAlgorithm(text);
  let facelets: Uint8Array = Uint8Array.from([...SOLVED_FACELETS], (color) => FACE_INDEX[color as Face]);
  for (const move of moves) facelets = applyPermutation(facelets, layerMove(move.family, move.amount));
  const canonical = canonicalizeCenters(facelets);
  if (!canonical) throw new Error("公式结束时中心排列无法通过整颗转体还原");
  const transform = stateFromFacelets(canonical.facelets);
  if ("error" in transform) throw new Error(`公式不能映射为合法三阶状态：${transform.error}`);
  return { transform, restoreRotation: canonical.alignment, moves };
}

export type BottomStage = { crossSolved: boolean; solvedSlots: number[]; slots: { corner: number; edge: number }[] };
const BASES = FACES.map((bottom) => {
  const cross = EDGE_COLORS.flatMap((colors, index) => colors.includes(bottom) ? [index] : []);
  const cornerPositions = CORNER_COLORS.map((colors, index) => ({ colors, index })).filter(({ colors }) => colors.includes(bottom));
  const slots = cornerPositions.map(({ colors, index: corner }) => {
    const sides = colors.filter((face) => face !== bottom);
    const edge = EDGE_COLORS.findIndex((edgeColors) => edgeColors.includes(sides[0]) && edgeColors.includes(sides[1]));
    return { corner, edge };
  });
  return { cross, slots };
});
export function bottomPieces(bottom: Face) {
  return BASES[FACE_INDEX[bottom]];
}
export function inspectBottomStage(state: CubieState, bottom: Face): BottomStage {
  const { cross, slots } = bottomPieces(bottom);
  const crossSolved = cross.every((index) => state.ep[index] === index && !state.eo[index]);
  const solvedSlots = slots.filter(({ corner, edge }) => state.cp[corner] === corner && !state.co[corner] && state.ep[edge] === edge && !state.eo[edge]).map(({ corner }) => corner);
  return { crossSolved, solvedSlots, slots };
}
export function stateKey(state: CubieState): string { return `${state.cp.join(",")}|${state.co.join("")}|${state.ep.join(",")}|${state.eo.join("")}`; }

export function orientStateToBottom(state: CubieState, bottom: Face): { state: CubieState; rotation: string; front: Face }[] {
  const source = Uint8Array.from([...cubeToFacelets(state)], (color) => FACE_INDEX[color as Face]);
  const variants: { state: CubieState; rotation: string; front: Face }[] = [];
  for (const rotation of cubeRotations()) {
    const rotated = applyPermutation(source, rotation.permutation);
    const centers = FACES.map((_, face) => rotated[face * 9 + 4]);
    if (centers[FACE_INDEX.D] !== FACE_INDEX[bottom]) continue;
    const relabel = new Uint8Array(6);
    centers.forEach((color, face) => { relabel[color] = face; });
    const normalized = Uint8Array.from(rotated, (color) => relabel[color]);
    const transformed = stateFromFacelets(normalized);
    if ("error" in transformed) continue;
    variants.push({ state: transformed, rotation: rotation.text, front: FACES[centers[FACE_INDEX.F]] });
  }
  return variants;
}
