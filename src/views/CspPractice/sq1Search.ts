/**
 * Two-phase Square-1 search following csTimer's scramble_sq1_new.js
 * (cs0x7f/cstimer@26d1dd1079074f3a6f95ff9d1423dc95377b4396).
 * The npm scrambler only accepts a shape index. Search from a supplied state
 * instead, building the two distance tables once in the drawing engine's frame.
 */
import { applySq1Move, applySq1Scramble, simplifySq1Alg, type Sq1State } from "@/vendor/puzzle-drawing/shared/src/sq1_notation";

// A positive move turns U, a negative move turns D, and zero slices.
function move(state: Sq1State, turn: number) {
  return applySq1Move(state, turn === 0 ? { kind: "slice" }
    : { kind: "turn", top: Math.max(turn, 0), bot: Math.max(-turn, 0) });
}

// Phase 1 preserves the sign of all 16 pieces in addition to the shape.
// This distinguishes the two ways back to square, independently of CSP names.
function shapeKey({ pieces }: Sq1State) {
  let seams = 0, sign = 0;
  for (let i = 0; i < 24; i++) {
    if (pieces[i] === pieces[i - 1]) continue;
    seams |= 1 << i;
    for (let j = 0; j < i; j++) {
      if (pieces[j] !== pieces[j - 1] && pieces[j] > pieces[i]) sign ^= 1;
    }
  }
  return seams * 2 + sign;
}

type Shape = { distance: number; moves: { turn: number; next: Shape }[] };

function buildShapes() {
  const shapes = new Map<number, Shape>();
  const queue: { state: Sq1State; shape: Shape }[] = [];
  function visit(state: Sq1State, distance: number) {
    const key = shapeKey(state);
    let shape = shapes.get(key);
    if (!shape) {
      shape = { distance, moves: [] };
      shapes.set(key, shape);
      queue.push({ state, shape });
    }
    return shape;
  }
  // The four sliceable square grips that can enter the permutation phase.
  for (const grip of ["", "(1,0)", "(0,2)", "(1,2)"]) visit(applySq1Scramble(grip), 0);
  for (const { state, shape } of queue) {
    const add = (turn: number) => shape.moves.push({ turn, next: visit(move(state, turn), shape.distance + 1) });
    add(0);
    for (const start of [0, 12]) {
      const seam = (slot: number) => state.pieces[start + slot] !== state.pieces[start + (slot + 11) % 12];
      for (let amount = 1; amount < 12; amount++) {
        if (seam(12 - amount) && seam((18 - amount) % 12)) add(start === 0 ? amount : -amount);
      }
    }
  }
  return shapes;
}

// Lehmer rank, shared by the corner and edge permutations in phase 2.
function rank(pieces: number[]) {
  let index = 0;
  for (let i = 0; i < 7; i++) {
    index *= 8 - i;
    for (let j = i + 1; j < 8; j++) if (pieces[i] > pieces[j]) index++;
  }
  return index;
}

function buildPermutations() {
  const count = 40320; // 8!
  const top = new Uint16Array(count), bottom = new Uint16Array(count), slice = new Uint16Array(count);
  for (let i = 0; i < count; i++) {
    const remaining = [0, 1, 2, 3, 4, 5, 6, 7];
    const [a, b, c, d, e, f, g, h] = [5040, 720, 120, 24, 6, 2, 1, 1].map(factorial =>
      remaining.splice(Math.floor(i / factorial) % remaining.length, 1)[0]);
    top[i] = rank([d, a, b, c, e, f, g, h]);
    bottom[i] = rank([a, b, c, d, h, e, f, g]);
    slice[i] = rank([a, b, e, f, c, d, g, h]);
  }
  // Distance to solved for one permutation plus the middle layer flip.
  const distance = new Int8Array(count * 2).fill(-1);
  const queue = [0];
  distance[0] = 0;
  for (const index of queue) {
    const permutation = index >> 1, flip = index & 1;
    const visit = (next: number) => {
      if (distance[next] !== -1) return;
      distance[next] = distance[index] + 1;
      queue.push(next);
    };
    visit(slice[permutation] * 2 + (1 - flip));
    for (const turns of [top, bottom]) {
      let next = permutation;
      for (let i = 1; i < 4; i++) {
        next = turns[next];
        visit(next * 2 + flip);
      }
    }
  }
  return { top, bottom, slice, distance };
}

let shapes: ReturnType<typeof buildShapes> | undefined;
let permutations: ReturnType<typeof buildPermutations> | undefined;

// A square consists of triplets CCE or ECC. The middle slot is always a
// corner, and each solved triplet's corner and edge share the same ID >> 1.
function solveSquare({ pieces, sliceSolved }: Sq1State, path: number[]) {
  const { top, bottom, slice, distance } = permutations ??= buildPermutations();
  const topEdge = pieces[0] !== pieces[1], bottomEdge = pieces[12] !== pieces[13];
  const corners = [], edges = [];
  for (let i = 0; i < 24; i += 3) {
    corners.push(pieces[i + 1] >> 1);
    edges.push(pieces[pieces[i] === pieces[i + 1] ? i + 2 : i] >> 1);
  }
  const corner = rank(corners), edge = rank(edges), middle = Number(!sliceSolved);
  const estimate = (c: number, e: number, flip: number) => Math.max(distance[c * 2 + flip], distance[e * 2 + flip]);

  function search(c: number, e: number, u: boolean, d: boolean, flip: number, left: number, last: number): boolean {
    if (left === 0) return !u && d && !c && !e && !flip;
    if (last !== 0 && u === d && estimate(slice[c], slice[e], 1 - flip) < left) {
      path.push(0);
      if (search(slice[c], slice[e], u, d, 1 - flip, left - 1, 0)) return true;
      path.pop();
    }
    // Between slices, turn U before D. A 1-unit step moves only edges,
    // the next 2-unit step moves only corners (or vice versa).
    for (let layer = last + 1; layer <= 2; layer++) {
      const upper = layer === 1, turns = upper ? top : bottom;
      let edgeFirst = upper ? u : d, nextC = c, nextE = e, amount = 0;
      const limit = !upper && left > 6 ? 6 : 12;
      while (true) {
        amount += edgeFirst ? 2 : 1;
        if (amount >= limit) break;
        if (edgeFirst) nextC = turns[nextC];
        else nextE = turns[nextE];
        edgeFirst = !edgeFirst;
        const bound = estimate(nextC, nextE, flip);
        if (bound > left) break;
        if (bound === left) continue;
        path.push(upper ? amount : -amount);
        if (search(nextC, nextE, upper ? edgeFirst : u, upper ? d : edgeFirst, flip, left - 1, layer)) return true;
        path.pop();
      }
    }
    return false;
  }
  for (let depth = estimate(corner, edge, middle); depth < Math.min(17, 32 - path.length); depth++) {
    if (search(corner, edge, topEdge, bottomEdge, middle, depth, 0)) return true;
  }
  return false;
}

/** Generate a scramble for an exact, sliceable target, including its middle layer. */
export function scrambleSq1State(target: Sq1State): string | null {
  const initial = (shapes ??= buildShapes()).get(shapeKey(target));
  if (!initial) return null;
  const path: number[] = [];
  function search(shape: Shape, left: number, last: number): boolean {
    if (shape.distance === 0 && left < 4) return left === 0 && solveSquare(path.reduce(move, target), path);
    for (const { turn, next } of shape.moves) {
      if (next.distance >= left || turn <= -6) continue;
      const layer = turn === 0 ? 0 : turn > 0 ? 1 : 2;
      if (layer === 0 ? last === 0 : last >= layer) continue;
      path.push(turn);
      if (search(next, left - 1, layer)) return true;
      path.pop();
    }
    return false;
  }
  // Bound searches in the worker. A failed search can draw a fresh square.
  for (let depth = initial.distance; depth < 32; depth++) {
    if (search(initial, depth, -1)) {
      return simplifySq1Alg(path.reverse().map(turn => turn === 0 ? "/" : turn > 0 ? `(${-turn},0)` : `(0,${turn})`).join(" "), "wca");
    }
  }
  return null;
}
