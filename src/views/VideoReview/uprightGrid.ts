import type { Box, Pixels, Point } from "./vision";

// A cube resting on the mat often has two visible vertical faces. Combining
// their parallel edges in a single Hough histogram aliases the sticker pitch.
// Fit one of those faces directly in image space. These are sampling grids,
// not estimates of the physical silhouette for projecting neighbouring faces.
const adjustments = [
  [0, 2, 4, 6],
  [1, 3, 5, 7],
  [2, 4],
  [0, 6],
  [1, 3],
  [5, 7],
  [0, 2],
  [4, 6],
  [1, 7],
  [3, 5],
  [0],
  [1],
  [2],
  [3],
  [4],
  [5],
  [6],
  [7],
];

export function uprightGrid(frame: Pixels, n: number, box: Box) {
  const { width, height, data } = frame;
  const { x, y, w, h } = box;
  if (h / w < 0.84 || h / w > 1.26 || w < n * 9 || x < 2 || y < 2 || x + w + 3 >= width || y + h + 4 >= height) return;
  function difference(i: number, j: number) {
    return Math.max(
      Math.abs(data[i] - data[j]),
      Math.abs(data[i + 1] - data[j + 1]),
      Math.abs(data[i + 2] - data[j + 2]),
    );
  }
  // A good grid has high contrast between stickers but low contrast within
  // each sticker. Clip inter-cell contrast so a single outline cannot win.
  const centers = new Int32Array(n * n);
  function contrast(q: number[]) {
    const [x0, y0, x1, y1, x2, y2, x3, y3] = q;
    const vertical = Math.round(((y3 - y0 + y2 - y1) * 0.125) / n);
    let edges = 0,
      inside = 0;
    for (let row = 0, k = 0; row < n; row++) {
      const v = (row + 0.5) / n,
        ax = x0 + (x3 - x0) * v,
        ay = y0 + (y3 - y0) * v,
        dx = (x1 + (x2 - x1) * v - ax) / n,
        dy = (y1 + (y2 - y1) * v - ay) / n;
      const horizontal = Math.round(dx * 0.25);
      for (let col = 0; col < n; col++, k++) {
        const u = col + 0.5,
          cx = Math.round(ax + dx * u),
          cy = Math.round(ay + dy * u);
        if (cx < Math.abs(horizontal) || cx >= width - Math.abs(horizontal) || cy < vertical || cy >= height - vertical)
          return -Infinity;
        const px = (cx + cy * width) * 4;
        centers[k] = px;
        inside +=
          difference(px - horizontal * 4, px + horizontal * 4) +
          difference(px - vertical * width * 4, px + vertical * width * 4);
        if (col) edges += Math.min(140, difference(px, centers[k - 1]));
        if (row) edges += Math.min(140, difference(px, centers[k - n]));
      }
    }
    return (edges - 1.4 * inside) / (n * n);
  }
  // Search both sides of the front corner with different amounts of tilt.
  // Then refine translation, pitch and perspective from the pixels alone.
  const seeds: { points: number[]; score: number }[] = [];
  for (const fraction of [0.51, 0.55, 0.59, 0.63, 0.67, 0.71])
    for (const tilt of [0.23, 0.27, 0.31, 0.35, 0.39, 0.43])
      for (const sign of [-1, 1]) {
        const side = x + (sign < 0 ? w - 3 : 3),
          fold = side + sign * (w - 6) * fraction,
          dip = tilt * h;
        const points = [
          side,
          y + dip * fraction,
          fold,
          y + dip - 2,
          fold,
          y + h,
          side,
          y + h - dip * (1 - fraction) - 6,
        ];
        seeds.push({ points, score: contrast(points) });
      }
  seeds.sort((a, b) => b.score - a.score);
  if (seeds[0].score < -25) return;
  // A frontal square is also a possible explanation for this outline.
  // Compare its sampling contrast before committing to a smaller face.
  const front = contrast([x, y, x + w, y, x + w, y + h, x, y + h]);
  let best = Math.max(85, front),
    corners: Point[] | undefined;
  for (const seed of seeds.slice(0, 22)) {
    let { points, score } = seed;
    for (const step of [3, 2, 1, 1])
      for (const indices of adjustments) {
        let winner = points;
        for (const direction of [-1, 1]) {
          const test = points.slice();
          for (const i of indices) test[i] += direction * step;
          const next = contrast(test);
          if (next > score) {
            winner = test;
            score = next;
          }
        }
        points = winner;
      }
    if (score <= best) continue;
    const grid = Array.from({ length: 4 }, (_, i) => ({ x: points[2 * i], y: points[2 * i + 1] }));
    if (grid[0].x > grid[1].x) grid.reverse();
    if (
      grid.some((p, i) => {
        const next = grid[(i + 1) % 4],
          prev = grid[(i + 3) % 4];
        return (
          p.x < 0 ||
          p.y < 0 ||
          p.x >= width ||
          p.y >= height ||
          (next.x - p.x) * (prev.y - p.y) - (next.y - p.y) * (prev.x - p.x) < w * h * 0.14
        );
      })
    )
      continue;
    best = score;
    corners = grid;
  }
  if (corners) return { corners, gridQuality: Math.min(1, best / 150) };
}
