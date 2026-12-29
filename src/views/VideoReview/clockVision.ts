import { prepareClock } from "../Wca/Summary/specialPuzzles";
import type { Observation, Point } from "./vision";

type Disc = Point & { w: number; h: number; colour: number };
const cross = (u: Point, v: Point) => u.x * v.y - u.y * v.x;
const delta = (a: Point, b: Point) => ({ x: a.x - b.x, y: a.y - b.y });
const length = (u: Point) => Math.hypot(u.x, u.y);

// Red and white may be either the dial or the hand. Find solid discs in
// both polarities. Pins are rejected later by their diameter and spacing.
function discs(mask: Uint8Array, width: number, height: number) {
  const seen = new Uint8Array(mask.length),
    queue = new Int32Array(mask.length);
  const result: Disc[] = [];
  for (let start = 0; start < mask.length; start++) {
    const colour = mask[start];
    if (!colour || seen[start]) continue;
    let left = width,
      right = 0,
      top = height,
      bottom = 0,
      count = 1,
      sumX = 0,
      sumY = 0;
    queue[0] = start;
    seen[start] = 1;
    for (let j = 0; j < count; j++) {
      const i = queue[j],
        x = i % width,
        y = Math.floor(i / width);
      sumX += x;
      sumY += y;
      left = Math.min(x, left);
      right = Math.max(x, right);
      top = Math.min(y, top);
      bottom = Math.max(y, bottom);
      for (const k of [x ? i - 1 : -1, x + 1 < width ? i + 1 : -1, i - width, i + width]) {
        if (mask[k] !== colour || seen[k]) continue;
        seen[k] = 1;
        queue[count++] = k;
      }
    }
    const w = right - left + 1,
      h = bottom - top + 1;
    if (
      Math.min(w, h) < 13 ||
      w > width / 3 ||
      h > height / 3 ||
      Math.min(w / h, h / w) < 0.6 ||
      count < w * h * 0.48 ||
      count > w * h * 0.91
    )
      continue;
    // A highlight or a printed tick touching a disc can extend its bounding
    // box on one side. The component centroid is more stable in that case.
    result.push({ x: sumX / count, y: sumY / count, w, h, colour });
  }
  return result;
}

// Each lattice is centred at the middle dial. Its basis compensates for
// a tilted camera, perspective foreshortening and in-plane rotation.
function lattice(list: Disc[]) {
  let best: { u: Point; v: Point; grid: (Disc | undefined)[]; score: number } | undefined;
  for (const center of list) {
    const nearby = list.filter(
      (p) =>
        p.colour === center.colour &&
        Math.abs(p.w / center.w - 1) < 0.35 &&
        Math.abs(p.h / center.h - 1) < 0.35 &&
        length(delta(p, center)) < 3 * Math.max(center.w, center.h),
    );
    if (nearby.length < 7 || nearby.length > 24) continue;
    const axes = nearby
      .map((p) => delta(p, center))
      .filter((d) => {
        const pitch = Math.hypot(d.x / center.w, d.y / center.h);
        return pitch >= 1.1 && pitch <= 1.92;
      });
    for (const u of axes)
      for (const v of axes) {
        const det = cross(u, v);
        if (u.x < Math.abs(u.y) || det < length(u) * length(v) * 0.84) continue;
        const grid = Array<Disc | undefined>(9).fill(undefined);
        let score = 0;
        for (const p of nearby) {
          const d = delta(p, center),
            x = cross(d, v) / det,
            y = cross(u, d) / det;
          const col = Math.round(x),
            row = Math.round(y),
            error = Math.hypot(x - col, y - row);
          if (Math.abs(col) > 1 || Math.abs(row) > 1 || error > 0.24) continue;
          const i = 4 + row * 3 + col;
          if (grid[i]) continue;
          grid[i] = p;
          score += 1 - error;
        }
        if (score >= 6 && (!best || score > best.score)) best = { u, v, grid, score };
      }
  }
  return best;
}

function readHand(p: Disc, u: Point, v: Point, hsv: Uint8Array, width: number) {
  let dx = 0,
    dy = 0,
    count = 0;
  // Ignore the pivot, bezel and hour marks. The opposite-colour pixels
  // must form a narrow ray with a unique nearest hour.
  const height = hsv.length / (3 * width);
  for (let y = Math.max(0, Math.ceil(p.y - 0.44 * p.h)); y < height && y <= p.y + 0.44 * p.h; y++) {
    for (let x = Math.max(0, Math.ceil(p.x - 0.44 * p.w)); x < width && x <= p.x + 0.44 * p.w; x++) {
      // Thin hands lose saturation in 4:2:0 video. Apply the local contrast
      // test inside the dial, away from the background used to find discs.
      const i = (y * width + x) * 3,
        h = hsv[i],
        s = hsv[i + 1],
        value = hsv[i + 2];
      const hand = p.colour === 2 ? (h <= 12 || h >= 160) && s >= 64 && value >= 80 : s <= 98 && value >= 152;
      if (!hand) continue;
      const a = x - p.x,
        b = y - p.y,
        radius = Math.hypot(a / p.w, b / p.h);
      if (radius < 0.19 || radius > 0.38) continue;
      const norm = Math.hypot(a, b);
      dx += a / norm;
      dy += b / norm;
      count++;
    }
  }
  if (count < Math.max(4, p.w * p.h * 0.008) || Math.hypot(dx, dy) < 0.89 * count) return -1;
  const direction = { x: dx, y: dy };
  const hour = (Math.atan2(cross(direction, v), cross(direction, u)) * 6) / Math.PI;
  return Math.abs(hour - Math.round(hour)) < 0.36 ? (Math.round(hour) + 12) % 12 : -1;
}

export function detectClock(hsv: Uint8Array, width: number, height: number, time: number): Observation {
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i++) {
    const h = hsv[3 * i],
      s = hsv[3 * i + 1],
      v = hsv[3 * i + 2];
    if ((h <= 10 || h >= 167) && s >= 85 && v >= 88) mask[i] = 1;
    else if (s <= 62 && v >= 145) mask[i] = 2;
  }
  const sample: Observation = { time, faces: [] };
  const found = lattice(discs(mask, width, height));
  if (!found) return sample;
  const { u, v, grid } = found;
  const visible = grid.filter((p): p is Disc => !!p);
  const x = Math.min(...visible.map((p) => p.x - p.w / 2)),
    y = Math.min(...visible.map((p) => p.y - p.h / 2));
  sample.box = {
    x,
    y,
    w: Math.max(...visible.map((p) => p.x + p.w / 2)) - x,
    h: Math.max(...visible.map((p) => p.y + p.h / 2)) - y,
  };
  sample.dialCenters = grid.map((p) => p && { x: p.x, y: p.y });
  sample.dials = grid.map((p) => (p ? readHand(p, u, v, hsv, width) : -1));
  return sample;
}

export function readableClock(dials?: number[]): dials is number[] {
  if (dials?.length !== 9) return false;
  const known = dials.filter((v) => v >= 0);
  return known.length >= 7 && new Set(known).size >= 3;
}

// A single circular pattern is not sufficient to switch events. Require
// independent readings of the same dial grid with no conflicting hours.
export function repeatedClock(readings: number[][]) {
  return readings.some((a, i) =>
    readings.slice(0, i).some((b) => {
      let overlap = 0;
      for (let j = 0; j < 9; j++) {
        if (a[j] < 0 || b[j] < 0) continue;
        if (a[j] !== b[j]) return false;
        overlap++;
      }
      return overlap >= 7;
    }),
  );
}

// A quarter turn of the device rotates both the grid positions and the hands.
export function clockViews(moves: string) {
  const hours = prepareClock(moves).states.at(-1)!.hours;
  const result: number[][] = [];
  for (const start of [0, 9]) {
    let side = hours.slice(start, start + 9).map((v) => ((v % 12) + 12) % 12);
    for (let i = 0; i < 4; i++) {
      result.push(side);
      side = [6, 3, 0, 7, 4, 1, 8, 5, 2].map((k) => (side[k] + 3) % 12);
    }
  }
  return result;
}
