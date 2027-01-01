import { fitSurface } from "./cubeProjection";
import type { Box, Pixels } from "./vision";
import { physicalGrid } from "./pieceConstraints";
import { orientations } from "./pose";

// Find the dense cores of the stickers rather than joining the red rim to
// the printed mat. A white table, hands and the logo are not location cues.
function coreBox({ data, width, height }: Pixels, labels: Int8Array) {
  const step = 4, w = Math.floor(width / step), h = Math.floor(height / step);
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let n = 0;
    for (let dy = 1; dy < step; dy += 2) for (let dx = 1; dx < step; dx += 2) {
      const k = (y * step + dy) * width + x * step + dx, c = labels[k];
      const r = data[4 * k], g = data[4 * k + 1], b = data[4 * k + 2];
      if (c === 2 || c === 5 || (c === 4 && b < 0.3 * r) ||
          (c === 0 && ((b < r * 0.105 && g < r * 0.21) || (r > 188 && g < 0.255 * r && b < 0.18 * r))) ||
          (c === 3 && ((b < 0.20 * r && g < 0.70 * r) || (r > 228 && b < 0.3 * r)))) n++;
    }
    if (n >= 3) mask[y * w + x] = 1;
  }
  let best: Box | undefined, count = 0;
  const stack: number[] = [];
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    let l = w, t = h, r = 0, b = 0, num = 0;
    stack.push(i);
    mask[i] = 0;
    while (stack.length) {
      const k = stack.pop()!, x = k % w, y = Math.floor(k / w);
      l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); num++;
      for (let v = Math.max(y - 2, 0); v <= Math.min(y + 2, h - 1); v++)
        for (let u = Math.max(x - 2, 0); u <= Math.min(x + 2, w - 1); u++) {
          const p = v * w + u;
          if (!mask[p]) continue;
          mask[p] = 0;
          stack.push(p);
        }
    }
    const dx = r - l + 1, dy = b - t + 1, span = Math.max(dx, dy);
    if (num > count && span >= 16 && Math.min(dx, dy) >= 0.65 * span && num >= 0.36 * dx * dy) {
      best = { x: l * step, y: t * step, w: dx * step, h: dy * step };
      count = num;
    }
  }
  return best;
}

export function surfaceGrid(frame: Pixels, labels: Int8Array) {
  const box = coreBox(frame, labels);
  if (!box) return;
  const { width, height, data } = frame;
  // Shaded plastic can be a stop darker than the top. These extended
  // labels are local to the candidate and never feed segmentation or hands.
  const local = labels.slice();
  for (let y = box.y; y < box.y + box.h; y++) for (let x = box.x; x < box.x + box.w; x++) {
    const k = y * width + x, r = data[k * 4], g = data[k * 4 + 1], b = data[k * 4 + 2];
    if (b >= 92 && b > r * 0.665 && g >= r * 0.77 && g < r * 1.11 && b <= r * 1.11) local[k] = 1;
    else if (labels[k] === 3 && g >= r * 0.63 && b < 0.18 * r) local[k] = 4;
    else if (labels[k] === -1 && b >= 50 && g < b * 0.82 && r < b * 0.66) local[k] = 5;
  }
  const projection = fitSurface(width, height, local, box);
  const faces = projection.faces.filter(f => (f.gridQuality ?? 0) >= 0.22);
  // A logo often obscures the white centre. Two other centres still fix
  // the orientation; do not guess a label for the logo.
  if (projection.score < 11.7 || faces[0]?.edge != null || faces.filter(f => f.cells[4] >= 0).length < 2 ||
      faces.some(f => f.cells.filter(c => c >= 0).length < 8)) return;
  const colours = faces.flatMap(f => f.cells.filter(c => c >= 0));
  if (new Set(colours).size < 4 || !orientations(3).some(({ grids }) =>
      faces.every(f => f.cells[4] < 0 || Math.floor(grids[(f.edge ?? -1) + 1][4] / 9) === f.cells[4]))) return;
  if (physicalGrid(faces).some((f, i) => f.cells.some((c, j) => c !== faces[i].cells[j]))) return;
  return { box, projection: { ...projection, faces }, faces };
}
