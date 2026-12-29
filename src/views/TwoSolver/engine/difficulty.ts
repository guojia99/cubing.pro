import { type CubeModel, type State, FACES, SOLVED, token } from "./state";

export type Difficulty = { noPairs: boolean; minFace: number; minTcll: number };
export const DEFAULT_DIFFICULTY: Difficulty = { noPairs: false, minFace: 0, minTcll: 0 };
export const hasDifficulty = (filter: Difficulty) => filter.noPairs || filter.minFace > 0 || filter.minTcll > 0;

// A sticker is slot * 3 + side. Keep the four stickers in cyclic piece order
// so that a twisted, permuted EG layer cannot pass for a TCLL layer.
function stickerPositions(state: State) {
  const positions = new Uint8Array(24);
  for (let slot = 0; slot < 8; slot++) {
    const code = state[slot];
    for (let j = 0; j < 3; j++) positions[code - code % 3 + j] = slot * 3 + (code + j) % 3;
  }
  return positions;
}

const pack = (a: number, b: number, c: number, d: number) => ((a * 24 + b) * 24 + c) * 24 + d;

// Multi-source BFS. All orientations are goals, so opposite turns are
// equivalent to R/U/F plus a free rotation. Each half turn costs one move.
function distances(model: CubeModel, rings: number[][], tcll: boolean) {
  const moves = [..."RUF"].flatMap(face => [1, 2, 3].map(n => stickerPositions(model.apply(SOLVED, token(face, n)))));
  const depth = new Uint8Array(24 ** 4).fill(255);
  const queue: number[] = [];
  function visit(key: number, steps: number) {
    if (depth[key] !== 255) return;
    depth[key] = steps;
    queue.push(key);
  }
  for (const ring of rings) {
    if (tcll) {
      for (let i = 0; i < 4; i++) for (const twist of [1, 2]) {
        const [a, b, c, d] = ring.map((s, j) => j === i ? s - s % 3 + (s + twist) % 3 : s);
        visit(pack(a, b, c, d), 0);
      }
    } else {
      // The four rotations of each face already provide every first sticker.
      const [a, ...others] = ring;
      for (const b of others) for (const c of others) if (b !== c) {
        visit(pack(a, b, c, others.find(d => d !== b && d !== c)!), 0);
      }
    }
  }
  for (let i = 0; i < queue.length; i++) {
    const key = queue[i], steps = depth[key] + 1;
    const a = Math.floor(key / 24 ** 3), b = Math.floor(key / 24 ** 2) % 24, c = Math.floor(key / 24) % 24, d = key % 24;
    for (const m of moves) visit(pack(m[a], m[b], m[c], m[d]), steps);
  }
  return depth;
}

export function createDifficultyCheck(model: CubeModel) {
  const rings = model.rotations.map(({ state }) => {
    const map = stickerPositions(state);
    return [12, 15, 18, 21].map(s => map[s]);
  });
  const faces = [...new Map(rings.map(ring => [FACES[Math.floor(ring[0] / 3)][ring[0] % 3], ring])).values()];
  let face: Uint8Array | undefined, tcll: Uint8Array | undefined;
  return (state: State, filter: Difficulty) => {
    if (filter.noPairs) {
      const colors = model.stickers(state).flat();
      if (faces.some(ring => ring.some((s, i) => colors[s] === colors[ring[(i + 1) % 4]]))) return false;
    }
    if (!filter.minFace && !filter.minTcll) return true;
    const p = stickerPositions(state);
    for (const [a, b, c, d] of faces) {
      const key = pack(p[a], p[b], p[c], p[d]);
      if (filter.minFace && (face ??= distances(model, rings, false))[key] < filter.minFace) return false;
      if (filter.minTcll && (tcll ??= distances(model, rings, true))[key] < filter.minTcll) return false;
    }
    return true;
  };
}

export const MIN_STEPS = [0, 1, 2, 3, 4, 5];
export function readDifficulty(value?: Partial<Difficulty>): Difficulty {
  const steps = (n?: number) => n && MIN_STEPS.includes(n) ? n : 0;
  return { noPairs: value?.noPairs === true, minFace: steps(value?.minFace), minTcll: steps(value?.minTcll) };
}

// Sample permutations and twists directly. Only the accepted state needs a
// solve, even when the intersection of the three constraints is very rare.
export function sampleState(accept: (state: State) => boolean, random = Math.random): State | null {
  const state = SOLVED.slice();
  for (let attempt = 0; attempt < 250_000; attempt++) {
    state.set(SOLVED);
    let sum = 0;
    for (let i = 7; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      const twist = Math.floor(random() * 3);
      const piece = state[j];
      state[j] = state[i];
      state[i] = piece + twist;
      sum += twist;
    }
    state[0] += (3 - sum % 3) % 3;
    if (accept(state)) return state;
  }
  return null;
}
