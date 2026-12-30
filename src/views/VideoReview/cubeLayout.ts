import { CORNER_FACELETS, EDGE_FACELETS } from "../F2LSolver/engine/cubieSlots";
import { prepareCube } from "../Wca/Summary/cube";
import { facelets, unfoldState } from "./pose";

// A permutation reads source stickers at destination positions. Keep the
// renderer, image projection, cubie constraints and scramble replay in sync.
export function permutation(n: number, moves: string) {
  const numbered = prepareCube(n, "").states[0].map((tile, home) => ({ ...tile, home }));
  return facelets(prepareCube(n, moves, numbered));
}

function buildLayout(n: number) {
  const area = n * n;
  const solved = facelets(prepareCube(n, ""));
  const net = unfoldState(n, solved.map((_, i) => i));
  const standard = [..."URFDLB"].flatMap((label) => net.find((f) => f.label === label)!.cells);
  const scale = (k: number) => (k === 1 ? Math.floor(n / 2) : (k * (n - 1)) / 2);
  const slot = (i: number) => standard[Math.floor(i / 9) * area + scale(Math.floor((i % 9) / 3)) * n + scale(i % 3)];
  const corners = CORNER_FACELETS.map((indices) => indices.map(slot));
  const edges = n % 2 ? EDGE_FACELETS.map((indices) => indices.map(slot)) : [];
  const fixed = n % 2 ? net.map((f) => f.cells[(area - 1) / 2]) : [];
  const rotations = ["", "x", "x2", "x'", "z", "z'"].flatMap((x) =>
    ["", "y", "y2", "y'"].map((y) => permutation(n, `${x} ${y}`)),
  );
  // Even cubes have no fixed centers. Use the oriented DBL corner to pick
  // one representative of the 24 equivalent whole-cube rotations.
  const anchor = fixed.length ? fixed : corners[6];
  function canonical(state: number[]) {
    const rotation = rotations.find((r) => anchor.every((k) => state[r[k]] === solved[k]));
    if (rotation && state.length === solved.length) return rotation.map((k) => state[k]);
  }

  // Three-cycles on a large cube only permute pieces within their own orbit.
  // A wing has two stickers, with an ordered colour pair unique in its orbit.
  const tiles = prepareCube(n, "").states[0];
  const position = new Map(tiles.map(({ center }, i) => [center.join(), i]));
  const orbits = [];
  for (let d = 2; d <= Math.floor(n / 2); d++) {
    for (let e = 1; e <= Math.ceil(n / 2); e++) {
      const x = n + 1 - 2 * d;
      const seed = position.get([x, n, n + 1 - 2 * e].join())!;
      const indices = rotations.map((p) => p[seed]);
      const mate = position.get([x, n - 1, n].join())!;
      const partners = e === 1 ? rotations.map((p) => p[mate]) : undefined;
      const labels = (s: number[]) => indices.map((k, i) => partners ? 6 * s[k] + s[partners[i]] : s[k]);
      const left = e === 1 ? "L" : `${e}L`;
      orbits.push({
        indices, partners, labels, target: labels(solved), wing: !!partners, slice: `${d}R`,
        cycle: `${d}R U ${left} U' ${d}R' U ${left}' U'`,
      });
    }
  }
  return { solved, standard, corners, edges, fixed, canonical, orbits };
}

const layouts = new Map<number, ReturnType<typeof buildLayout>>();
export function cubeLayout(n: number) {
  if (!Number.isInteger(n) || n < 2 || n > 7) throw Error("Unsupported cube size");
  if (!layouts.has(n)) layouts.set(n, buildLayout(n));
  return layouts.get(n)!;
}

export function parity(p: number[]) {
  let odd = 0;
  for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) if (p[i] > p[j]) odd ^= 1;
  return odd;
}
