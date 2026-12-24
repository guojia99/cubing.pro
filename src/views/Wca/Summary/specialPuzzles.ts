import { applySq1Move, applySq1Scramble, parseSq1Tokens } from "@/vendor/puzzle-drawing/shared/src/sq1_notation";
import type { Vec } from "./puzzle3d";

// Each cut selects the solid pieces on the positive side of its plane. A
// Square-1 pair turns two disjoint layers simultaneously, in their own grip.
export type Cut = { axis: Vec; distance: number; angle: number };
export type CutPuzzle = { kind: "minx" | "pyram" | "sq1"; turns: Cut[][] };
const up: Vec = [0, 1, 0], down: Vec = [0, -1, 0];
const rad = Math.PI / 180;
export const sliceAxis: Vec = [Math.cos(15 * rad), 0, Math.sin(15 * rad)];
export const minxDepth = 0.7;
export const pyramidAxes: Record<string, Vec> = {
  U: up, L: [-Math.sqrt(2 / 3), -1 / 3, Math.SQRT2 / 3],
  R: [Math.sqrt(2 / 3), -1 / 3, Math.SQRT2 / 3], B: [0, -1 / 3, -2 * Math.SQRT2 / 3],
};
export const minxAxes: Vec[] = [up, ...Array.from({ length: 5 }, (_, i): Vec => {
  const a = -i * 72 * rad;
  return [2 * Math.sin(a) / Math.sqrt(5), 1 / Math.sqrt(5), 2 * Math.cos(a) / Math.sqrt(5)];
})];
export function opposite([x, y, z]: Vec): Vec { return [-x, -y, -z]; }

// Some published sets use typographic primes or adjacent Megaminx turns.
// Keep the source notation untouched for display and sharing.
export function normalizeTurns(moves: string) {
  return moves.replace(/[’′]/g, "'").replace(/([RD](?:\+\+|--))(?=[RD])/g, "$1 ");
}

export function preparePolyhedron(kind: "minx" | "pyram", moves: string): CutPuzzle {
  const turns = normalizeTurns(moves).trim().split(/\s+/).map((token): Cut[] => {
    if (kind === "pyram" && /^[ULRBulrb]'?$/.test(token)) {
      const corner = token[0].toUpperCase();
      return [{ axis: pyramidAxes[corner], distance: corner === token[0] ? 1 / 9 : 5 / 9,
        angle: (token.endsWith("'") ? 120 : -120) * rad }];
    }
    if (kind === "minx") {
      if (/^U'?$/.test(token)) return [{ axis: up, distance: minxDepth, angle: (token === "U" ? -72 : 72) * rad }];
      // R and D leave the L and U caps fixed, respectively.
      if (/^[RD](\+\+|--)$/.test(token)) return [{ axis: token[0] === "R" ? opposite(minxAxes[2]) : down,
        distance: -minxDepth, angle: (token[1] === "+" ? -144 : 144) * rad }];
    }
    throw Error(`Unsupported ${kind} turn`);
  });
  return { kind, turns };
}

export function prepareSquare1(moves: string): CutPuzzle {
  if (!/^(?:\s*(?:\/|\(\s*-?[0-6]\s*,\s*-?[0-6]\s*\)))+\s*$/.test(moves)) throw Error("Invalid Square-1 scramble");
  let state = applySq1Scramble("");
  const turns = parseSq1Tokens(moves.replaceAll("/", " / ")).map((token): Cut[] => {
    const { pieces } = state;
    state = applySq1Move(state, token);
    if (token.kind === "turn") {
      return [
        { axis: up, distance: 0.25, angle: -token.top * 30 * rad },
        { axis: down, distance: 0.25, angle: -token.bot * 30 * rad },
      ];
    }
    if (token.kind !== "slice" || [0, 6, 12, 18].some((i) => pieces[i] === pieces[i % 12 === 0 ? i + 11 : i - 1])) {
      throw Error("Blocked Square-1 slice");
    }
    return [{ axis: sliceAxis, distance: 0, angle: Math.PI }];
  });
  return { kind: "sq1", turns };
}

// Dials stay in physical face order even after y2. Each raised pin drives a
// 2x2 square on the facing side and its mirrored corner on the reverse side.
const pins: Record<string, number> = { UL: 1, UR: 2, DL: 4, DR: 8, U: 3, R: 10, D: 12, L: 5, ALL: 15 };
type ClockState = { hours: number[]; flipped: boolean; pins: number };
export type ClockPuzzle = { kind: "clock"; turns: number[]; states: ClockState[] };
function physicalPins(mask: number, flipped: boolean) {
  return flipped ? 15 ^ (((mask & 5) << 1) | ((mask & 10) >> 1)) : mask;
}
export function prepareClock(moves: string): ClockPuzzle {
  const turns: number[] = [];
  const states: ClockState[] = [{ hours: Array(18).fill(0), flipped: false, pins: 0 }];
  let tail = 0;
  for (const token of moves.trim().split(/\s+/)) {
    const state = states[states.length - 1], { flipped } = state;
    if (/^[UD][LR]$/.test(token)) { tail |= pins[token]; continue; }
    if (tail) throw Error("Unexpected turn after final Clock pins");
    if (token === "y2") {
      turns.push(state.pins);
      states.push({ ...state, flipped: !flipped });
      continue;
    }
    const match = /^(UL|UR|DL|DR|U|R|D|L|ALL)([0-6])([+-])$/.exec(token);
    if (!match) throw Error("Invalid Clock turn");
    const mask = pins[match[1]], amount = Number(match[2]) * (match[3] === "+" ? 1 : -1);
    const hours = state.hours.slice(), driven = new Set<number>();
    [0, 1, 3, 4].forEach((start, pin) => {
      if (!(mask & (1 << pin))) return;
      for (const delta of [0, 1, 3, 4]) driven.add(start + delta);
      hours[(flipped ? 0 : 9) + [2, 0, 8, 6][pin]] -= amount;
    });
    for (const dial of driven) hours[(flipped ? 9 : 0) + dial] += amount;
    const active = physicalPins(mask, flipped);
    turns.push(active);
    states.push({ hours, flipped, pins: active });
  }
  if (!turns.length) throw Error("Empty Clock scramble");
  const last = states[states.length - 1];
  const final = physicalPins(tail, last.flipped);
  if (tail) {
    turns.push(final);
    states.push({ ...last, pins: final });
  } else last.pins = final;
  return { kind: "clock", turns, states };
}
