import { FACES } from "../TwoSolver/engine/state";
import type { Target } from "./training";

// Face-local row-major order, as viewed from outside. Unfold B to the right of R.
export const net = [
  ["U", 2, 0, [2, 1, 3, 0]], ["L", 0, 2, [2, 3, 6, 5]], ["F", 2, 2, [3, 0, 5, 4]],
  ["R", 4, 2, [0, 1, 4, 7]], ["B", 6, 2, [1, 2, 7, 6]], ["D", 2, 4, [5, 4, 6, 7]],
] as const;
export const cells = net.flatMap(([face, x, y, slots]) => slots.map((slot, index) => ({
  face, slot, cell: slot * 3 + FACES[slot].indexOf(face), x: x + index % 2, y: y + Math.floor(index / 2),
})));

// Use the same net as the answer sheet, with a small gap between faces.
const pitch = 32;
export const right = 330;
const coordinate = (n: number) => 20 + n * pitch + 5 * Math.floor(n / 2);
export const grid = cells.map(({ x, y, ...cell }) => ({ ...cell, x: coordinate(x), y: coordinate(y) }));
export const faceOrigins = net.map(([face, x, y]) => ({ face, x: coordinate(x), y: coordinate(y) }));
const at = (id: number) => grid.find(p => p.cell === id)!;
type Point = { x: number; y: number };

// On a 2×2 face any three squares are connected. Two squares must share an edge.
export function connectedWhites(pins: (typeof grid[number])[]) {
  const indexed = pins.map((p, i) => ({ ...p, i }));
  return net.flatMap(([face]) => {
    const members = indexed.filter(p => p.face === face);
    if (members.length < 2) return [];
    const [a, b] = members;
    if (members.length === 2 && a.x !== b.x && a.y !== b.y) return [];
    members.sort((a, b) => a.y - b.y || a.x - b.x);
    return [{ face, indices: members.map(p => p.i) }];
  });
}

// The last part of the curve is hidden by the sticker. Align the arrowhead
// with the visible segment at the edge, not the tangent at the hidden centre.
function arrowhead(points: Point[], to: Point) {
  function edge(radius: number) {
    const distance = (p: Point) => Math.max(Math.abs(p.x - to.x), Math.abs(p.y - to.y));
    const i = points.findLastIndex(p => distance(p) >= radius);
    const a = points[i], b = points[i + 1] ?? to;
    // Follow the segment out of the square until it hits the first edge.
    const ratio = (axis: "x" | "y") => {
      const delta = a[axis] - b[axis];
      return delta ? (to[axis] + Math.sign(delta) * radius - b[axis]) / delta : Infinity;
    };
    const t = Math.min(ratio("x"), ratio("y"));
    return { x: b.x + t * (a.x - b.x), y: b.y + t * (a.y - b.y) };
  }
  const tip = edge(18), tail = edge(31);
  const angle = Math.atan2(tip.y - tail.y, tip.x - tail.x) * 180 / Math.PI;
  return { tip, angle };
}

// Choose gentle curves that clear the other numbered stickers. Penalize
// running alongside another arrow more than crossing it briefly.
export function routes(tracks: Target[]) {
  const links = tracks.map(({ path }) => {
    const end = at(path.at(-1)!);
    return { from: at(path[0]), to: { ...end, x: end.x + right } };
  });
  const pins = links.flatMap(({ from, to }) => [from, to]);
  const ink: Point[] = [];
  return links.map(({ from, to }) => {
    const obstacles = pins.filter(p => p !== from && p !== to);
    const offsets = [0, -52, 52, -64, 64, -95, 95, -104, 104, -138, 138, -160, 160, -200, 200];
    let best = { score: Infinity, d: "", points: [] as Point[] };
    for (const side of [-10, 10, -26, 26]) for (const a of offsets) for (const b of offsets) {
      if (side !== -10 && best.score < 500) continue;
      const u = { x: from.x + (a ? side : 48), y: from.y + a }, v = { x: to.x - (b ? side : 48), y: to.y + b };
      let score = Math.abs(a) + Math.abs(b) + Math.abs(a - b) * .35;
      if (score >= best.score) continue;
      const points: Point[] = [];
      for (let i = 1; i < 40; i++) {
        const t = i / 40, s = 1 - t;
        const x = s ** 3 * from.x + 3 * s * t * (s * u.x + t * v.x) + t ** 3 * to.x;
        const y = s ** 3 * from.y + 3 * s * t * (s * u.y + t * v.y) + t ** 3 * to.y;
        if (y < -29 || y > 227) score += 10000;
        for (const p of obstacles) {
          const distance = Math.max(Math.abs(p.x - x), Math.abs(p.y - y));
          if (distance < 21) score += distance < 17 ? 50000 : 5000;
        }
        for (const p of ink) if ((p.x - x) ** 2 + (p.y - y) ** 2 < 13 ** 2) score += 14;
        if (score >= best.score) break;
        points.push({ x, y });
      }
      if (score >= best.score) continue;
      const { tip, angle } = arrowhead(points, to);
      // Allow room for the broad end of the arrow, and prefer the middle of an edge.
      const ux = Math.cos(angle * Math.PI / 180), uy = Math.sin(angle * Math.PI / 180);
      if (ux * (to.x - tip.x) + uy * (to.y - tip.y) < 0) continue;
      for (const dy of [-8, 8]) {
        const x = tip.x - ux * 15 - uy * dy, y = tip.y - uy * 15 + ux * dy;
        if (obstacles.some(p => Math.abs(p.x - x) < 19 && Math.abs(p.y - y) < 19)) score += 500;
      }
      const offset = Math.min(Math.abs(to.x - tip.x), Math.abs(to.y - tip.y));
      score += Math.max(0, offset - 10) ** 2 * 3;
      if (score < best.score) best = { score, d: `M${from.x} ${from.y} C${u.x} ${u.y} ${v.x} ${v.y} ${to.x} ${to.y}`, points };
    }
    ink.push(...best.points);
    return { from, to, d: best.d, ...arrowhead(best.points, to) };
  });
}
