import { gridPoint } from "./motion";
import type { Box, Face, Pixels, Point } from "./vision";

// A nearly solved stickerless puzzle can have just one saturated side.
// Search for an isolated light face separately: putting white into the
// ordinary colour mask would join puzzles to the timer, table or wall.
export const tintedWhite = -2;
function neutral(c: number) {
  return c === 1 || c === tintedWhite;
}

const distance = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);
function extreme(points: Point[], value: (p: Point) => number) {
  return points.reduce((a, b) => value(a) > value(b) ? a : b);
}

// Recover the four extrema on either side of a diagonal. Rounded corners
// and the small holes between pieces should not change the outline.
function* whiteQuads({ width: w, height: h, data }: Pixels, labels: Int8Array) {
  const cols = Math.ceil(w / 2), rows = Math.ceil(h / 2);
  const mask = new Uint8Array(cols * rows);
  for (let y = 1; y < rows - 1; y++) for (let x = 1; x < cols - 1; x++) {
    const i = 2 * (y * w + x);
    if (neutral(labels[i]) && data[4 * i + 1] >= 160) mask[y * cols + x] = 1;
  }
  for (let start = 0; start < mask.length; start++) {
    if (mask[start] !== 1) continue;
    const stack = [start], boundary: Point[] = [];
    let count = 0, sx = 0, sy = 0;
    mask[start] = 2;
    while (stack.length) {
      const i = stack.pop()!, x = 2 * (i % cols), y = 2 * Math.floor(i / cols);
      sx += x; sy += y; count++;
      let rim = false;
      for (const j of [i - 1, i + 1, i - cols, i + cols]) {
        if (!mask[j]) rim = true;
        else if (mask[j] === 1) { mask[j] = 2; stack.push(j); }
      }
      if (rim) boundary.push({ x, y });
    }
    if (count < 300 || count > mask.length * 0.22) continue;
    const center = { x: sx / count, y: sy / count };
    const a = extreme(boundary, p => distance(center, p));
    const c = extreme(boundary, p => distance(a, p));
    const cross = (p: Point) => (p.x - a.x) * (c.y - a.y) - (p.y - a.y) * (c.x - a.x);
    const b = extreme(boundary, cross), d = extreme(boundary, p => -cross(p));
    const area = (cross(b) - cross(d)) / 2;
    if (area < 1400 || count * 4 < area * 0.8 || count * 4 > area * 1.24) continue;
    const quad = [a, b, c, d];
    const sides = quad.map((p, i) => distance(p, quad[(i + 1) % 4]));
    if (Math.min(...sides) < 24 || Math.max(...sides) > 2.4 * Math.min(...sides)) continue;
    yield quad;
  }
}

// A bright rectangle next to a colour is not an order vote. Look for
// recessed junctions at thirds, away from the centre logo. Check for
// extra seams between them so a denser lattice cannot vote as a 3x3.
function junctions(frame: Pixels, corners: Point[]) {
  const { data, width, height } = frame;
  const radius = Math.max(2, Math.round(distance(corners[0], corners[2]) * 0.035));
  function dark(u: number, v: number) {
    const p = gridPoint(corners, 1, 0, u - 0.5, v - 0.5);
    let low = 255, high = 0;
    for (let y = Math.max(0, Math.round(p.y) - radius); y <= Math.min(height - 1, p.y + radius); y++)
      for (let x = Math.max(0, Math.round(p.x) - radius); x <= Math.min(width - 1, p.x + radius); x++) {
        const g = data[4 * (y * width + x) + 1];
        low = Math.min(low, g); high = Math.max(high, g);
      }
    return high - low;
  }
  const junctions = [], extra = [];
  for (const u of [1 / 3, 2 / 3]) for (const v of [1 / 3, 2 / 3]) {
    junctions.push(dark(u, v));
    extra.push(dark(u, 2 * v - 0.5), dark(2 * u - 0.5, v));
  }
  // Normal seam shadows are lighter than the holes where four pieces meet.
  const third = junctions.sort((a, b) => b - a)[2];
  return third >= 50 && extra.filter(v => v >= Math.max(40, third * 0.5)).length <= 1;
}

function read(corners: Point[], width: number, labels: Int8Array, edge?: number): Face {
  const cells = Array.from({ length: 9 }, (_, i) => {
    const votes = [0, 0, 0, 0, 0, 0];
    for (const dx of [-0.28, 0, 0.28]) for (const dy of [-0.28, 0, 0.28]) {
      const p = gridPoint(corners, 3, i, dx, dy);
      const x = Math.round(p.x), y = Math.round(p.y);
      if (x < 0 || x >= width || y < 0 || y >= labels.length / width) continue;
      const c = labels[y * width + x];
      if (neutral(c)) votes[1]++;
      else if (c >= 0) votes[c]++;
    }
    return votes.findIndex(n => n >= 5);
  });
  return { corners, cells, edge, quality: cells.filter(c => c >= 0).length / 9, gridQuality: 1 };
}

export type WhiteAnchor = { box: Box; faces: Face[]; side: number };

export function whiteAnchor(frame: Pixels, labels: Int8Array): WhiteAnchor | undefined {
  const { width, height } = frame;
  for (const quad of whiteQuads(frame, labels)) {
    if (!junctions(frame, quad)) continue;
    for (let i = 0; i < 4; i++) {
      const top = quad.map((_, j) => quad[(i + j) % 4]);
      const [, , b, a] = top, length = distance(a, b);
      if (length < 48 || length < distance(top[0], a) * 0.9) continue;
      const ux = (b.x - a.x) / length, uy = (b.y - a.y) / length;
      const at = (u: number, v: number) => ({ x: a.x + u * ux - v * uy, y: a.y + u * uy + v * ux });
      const vivid = (u: number, v: number) => {
        const { x, y } = at(u, v);
        if (x < 0 || y < 0 || x >= width || y >= height) return false;
        const c = labels[(y | 0) * width + (x | 0)];
        return c >= 0 && c !== 1;
      };
      // Measure the far edge on independent rays, allowing a sticker seam.
      const depths = [];
      for (let j = 1; j <= 9; j++) {
        let last = 0;
        for (let v = 1; v <= length * 1.15 && v - last < length * 0.13; v++)
          if (vivid(length * j / 10, v)) last = v;
        depths.push(last);
      }
      const depth = depths.sort((x, y) => x - y)[4];
      if (depth < length * 0.3 || depth >= length || depths[7] - depths[1] > length * 0.15) continue;
      const widthAt = (start: number, step: number) => {
        let u = start;
        while (!vivid(u, depth * 0.91) && Math.abs(u - start) < length * 0.5) u += step;
        return u;
      };
      const left = widthAt(-0.22 * length, 1), right = widthAt(1.22 * length, -1);
      if (right - left < 0.76 * length || right - left > 1.12 * length) continue;
      const front = [a, b, at(right, depth), at(left, depth)];
      if (front.some(p => p.x < 0 || p.y < 0 || p.x > width || p.y > height)) continue;
      const faces = [read(top, width, labels), read(front, width, labels, 2)];
      if (faces[0].cells.filter(c => c === 1).length < 8 || faces[0].cells[4] !== 1 ||
          faces[1].quality < 0.87 || faces[1].cells[4] < 0 || faces[1].cells[4] % 3 === 1) continue;
      const points = [...top, ...front], xs = points.map(p => p.x), ys = points.map(p => p.y);
      const x = Math.floor(Math.min(...xs)), y = Math.floor(Math.min(...ys));
      const box = { x, y, w: Math.ceil(Math.max(...xs)) - x, h: Math.ceil(Math.max(...ys)) - y };
      return { box, faces, side: length };
    }
  }
}
