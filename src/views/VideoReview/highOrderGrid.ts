import type { Box, Pixels, Point } from "./vision";

// Candidate ratio, never assumed solely from the puzzle order.
export const outerWidth = 1.6;

export function cellPosition(n: number, index: number, offset: number, rim: number) {
  if (rim === 1) return (index + 0.5 + offset) / n;
  const span = n - 2 + 2 * rim;
  if (index === 0) return (0.5 * rim + offset) / span;
  if (index === n - 1) return 1 - (0.5 * rim - offset) / span;
  return (index - 0.5 + rim + offset) / span;
}

export function contrastMeter({ width, height, data }: Pixels, n: number) {
  const centers = new Int32Array(n * n);
  function diff(a: number, b: number) {
    return Math.max(
      Math.abs(data[a] - data[b]),
      Math.abs(data[a + 1] - data[b + 1]),
      Math.abs(data[a + 2] - data[b + 2]),
    );
  }
  return (corners: Point[], rim = 1) => {
    const [a, b, c, d] = corners;
    let edges = 0,
      inside = 0;
    const size = 0.22 / (n - 2 + 2 * rim);
    const du = 4 * (Math.round((b.x - a.x) * size) + width * Math.round((b.y - a.y) * size));
    const dv = 4 * (Math.round((d.x - a.x) * size) + width * Math.round((d.y - a.y) * size));
    const marginX = Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(d.x - a.x)) * size),
      marginY = Math.ceil(Math.max(Math.abs(b.y - a.y), Math.abs(d.y - a.y)) * size);
    for (let row = 0, k = 0; row < n; row++) {
      const v = cellPosition(n, row, 0, rim),
        left = a.x + (d.x - a.x) * v,
        top = a.y + (d.y - a.y) * v,
        dx = b.x + (c.x - b.x) * v - left,
        dy = b.y + (c.y - b.y) * v - top;
      for (let col = 0; col < n; col++, k++) {
        const u = cellPosition(n, col, 0, rim),
          x = Math.round(left + u * dx),
          y = Math.round(top + u * dy);
        if (x < marginX || x >= width - marginX || y < marginY || y >= height - marginY) return -Infinity;
        const i = 4 * (x + y * width);
        centers[k] = i;
        inside += diff(i - du, i + du) + diff(i - dv, i + dv);
        if (col) edges += Math.min(140, diff(i, centers[k - 1]));
        if (row) edges += Math.min(140, diff(i, centers[k - n]));
      }
    }
    return (edges - 1.5 * inside) / (n * n);
  };
}

// In strongly yellow-shifted footage both red and orange move into the
// next hue band. Require two saturated modes, a valley between them, and
// independent green and blue support. A normal orange sticker is not red.
export function correctCast({ width, height, data }: Pixels, box: Box, colours: Int8Array) {
  const left = Math.max(0, box.x - 4),
    top = Math.max(0, box.y - 4),
    right = Math.min(width, box.x + box.w + 4),
    bottom = Math.min(height, box.y + box.h + 4);
  let red = 0,
    orange = 0,
    other = 0,
    blue = 0,
    green = 0,
    normalRed = 0;
  for (let y = top; y < bottom; y += 2)
    for (let x = left; x < right; x += 2) {
      const i = x + y * width,
        r = data[i * 4],
        g = data[i * 4 + 1],
        b = data[i * 4 + 2];
      if (colours[i] === 5) blue++;
      if (colours[i] === 2) green++;
      if (r >= 145 && g < 0.25 * r && b < 0.44 * r) normalRed++;
      if (r < 170 || b > 0.2 * r || g > r * 0.94) continue;
      if (g >= r * 0.31 && g < r * 0.48) red++;
      else if (g >= r * 0.72) orange++;
      else other++;
    }
  const minimum = Math.max(12, box.w * box.h * 0.003);
  if (Math.min(red, orange, green, blue) < minimum || normalRed >= minimum * 0.5 || other > (red + orange) * 0.2)
    return false;
  for (let y = top; y < bottom; y++)
    for (let x = left; x < right; x++) {
      const i = x + y * width,
        r = data[i * 4],
        g = data[i * 4 + 1],
        b = data[i * 4 + 2];
      if (r < 140 || b > r * 0.26 || g > r * 0.96) continue;
      if (g < r * 0.51) colours[i] = 0;
      else if (g > r * 0.67) colours[i] = 3;
    }
  return true;
}

// Test an upright front independently of the projected top face. In a
// shallow view the top has about the height of one row; the strongest
// horizontal lines can then be displaced by a whole sticker. Use the raw
// inter-cell contrast and penalise variation inside each sampled sticker.
export function frontalGrid(frame: Pixels, n: number, box: Box) {
  const { width, height } = frame;
  const { x, y, w, h } = box;
  if (w < n * 12 || h < w * 0.75 || h > w * 1.5) return;
  let best = 95,
    corners: Point[] | undefined;
  const contrast = contrastMeter(frame, n);
  for (const span of [w * 0.94, w * 0.89, w])
    for (const ratio of [0.94, 0.88, 1])
      for (let offset = -0.06; offset <= 0.15; offset += 0.03) {
        const end = y + h + offset * w,
          start = end - span * ratio,
          left = x + (w - span) / 2;
        if (start < y - w * 0.12 || start < 0 || left < 0 || left + span > width || end > height + (span * 0.25) / n)
          continue;
        const grid = [
          { x: left, y: start },
          { x: left + span, y: start },
          { x: left + span, y: end },
          { x: left, y: end },
        ];
        const score = contrast(grid) - 50 * Math.abs(offset);
        if (score > best) {
          best = score;
          corners = grid;
        }
      }
  if (corners) return { corners, gridQuality: Math.min(1, best / 150) };
}
