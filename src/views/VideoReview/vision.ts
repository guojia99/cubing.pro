import { liftTracker } from "./liftTrack";
import { surfaceGrid } from "./surfaceGrid";
import { stickerTracker } from "./stickerTrack";
import { projectionTracker, type Camera, type Projection } from "./cubeProjection";
import { closeTracker } from "./closeTrack";
import { tintedWhite, whiteAnchor } from "./whiteFace";
import { uprightGrid } from "./uprightGrid";
import { contrastMeter, correctCast, frontalGrid, cellPosition, outerWidth } from "./highOrderGrid";
import type { Contact } from "./motion";
import { gripContact, type Hand } from "./hands";
import type { Flow, Stroke } from "./flow";
// Coordinates are in analysis pixels. Facelets use the same RUFLDB palette as
// the site's 3D model. -1 means occluded/unreadable, never a seventh colour.
export type Pixels = Pick<ImageData, "width" | "height" | "data"> & { hsv?: Uint8Array };
export type Point = { x: number; y: number };
export type Box = Point & { w: number; h: number };
export function validRegion(r: Box) {
  return (
    !!r &&
    [r.x, r.y, r.w, r.h].every(Number.isFinite) &&
    r.x >= 0 &&
    r.y >= 0 &&
    r.w >= 0.05 &&
    r.h >= 0.05 &&
    r.x + r.w <= 1 &&
    r.y + r.h <= 1
  );
}
export type Face = {
  cells: number[];
  corners: Point[];
  quality: number;
  edge?: number;
  gridQuality?: number;
  rim?: number;
  // True per-sticker image sites when the layer is not in a single plane.
  sites?: Point[];
  occluded?: number[];
};
export type Observation = {
  time: number;
  marked?: boolean;
  surface?: boolean;
  parked?: boolean;
  lifted?: boolean;
  projection?: Projection;
  hypotheses?: Projection[];
  closeSide?: number;
  box?: Box;
  faces: Face[];
  // Secondary geometric fits are only for comparing an entered solution.
  alternates?: Face[][];
  // [] = measured, no hand present. undefined = detector unavailable.
  hands?: Hand[];
  flow?: Flow;
  stroke?: Stroke;
  contacts?: Contact[];
  contactTime?: number;
  activity?: { upper: number; lower: number };
};

// Keep tinted white separate until the grid scale is known. Neither white
// label contributes to the saturated component used to find the cube.
export function colour(r: number, g: number, b: number, warm: boolean) {
  const hi = Math.max(r, g, b),
    lo = Math.min(r, g, b),
    delta = hi - lo;
  if (hi > 150 && delta < hi * 0.27 && b >= r * 0.94 && g >= r * 0.96) return 1;
  // Warm indoor lighting and chroma subsampling tint small white stickers.
  // Exclude the more strongly red/orange skin tones from this extra band.
  if (lo >= 144 && hi - lo <= 56 && g >= r * 0.87 && b >= r * 0.74) return warm ? 1 : tintedWhite;
  if (hi < 70 || delta < hi * 0.48) return -1;
  if (hi === b && g < b * 0.82 && r < b * 0.66) return 5;
  if (hi === g && b < 0.78 * g && r < 0.73 * g) return 2;
  if (b < hi * 0.57 && g > 0.76 * hi && r > 0.75 * hi) return 4;
  if (hi === r && g < 0.3 * r && b < 0.6 * r) return 0;
  if (hi === r && g > 0.31 * r && g < 0.6 * r && b < 0.25 * r && g - b > 18) return 3;
  if (hi === r && g < 0.76 * r && b < 0.67 * g && g - b > 32) return 3;
  return -1;
}

type Grip = { hands: Hand[]; previous?: Box };

function segment(frame: Pixels, recoverShadows = false, warm = false, grip?: Grip) {
  const { width: w, height: h, data, hsv } = frame;
  // Join saturated patches across sticker seams. White is a valid reading,
  // but including it here would connect the puzzle to a light table or wall.
  const step = Math.max(3, Math.round(Math.min(w, h) / 75));
  const cols = Math.ceil(w / step),
    rows = Math.ceil(h / step);
  const mask = new Uint8Array(cols * rows),
    colours = new Int8Array(w * h);
  // Small stickers split into islands under compression. Join them on a
  // finer mask only for localisation; do not loosen the cell readings.
  const fineStep = 3,
    fineCols = Math.ceil(w / fineStep);
  const fine = grip?.hands.some((hand) => hand.span < 60)
    ? new Uint8Array(fineCols * Math.ceil(h / fineStep))
    : undefined;
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      const r = data[i * 4],
        g = data[i * 4 + 1],
        b = data[i * 4 + 2];
      const c = colour(r, g, b, warm);
      colours[i] = c;
      if (
        fine &&
        (c === 2 ||
          c === 4 ||
          c === 5 ||
          (c === 1 && Math.min(r, g, b) >= 185) ||
          (r >= 90 && ((g < r * 0.46 && b < r * 0.6) || (c === 3 && b < r * 0.24))))
      )
        fine[Math.floor(y / fineStep) * fineCols + Math.floor(x / fineStep)]++;
      // HSV keeps brightness independent from saturation. Use a stricter
      // mask on warm backgrounds such as wooden tables and yellow mats.
      const vivid = hsv
        ? hsv[3 * i + 2] >= 103 && hsv[3 * i + 1] >= (hsv[3 * i] >= 8 && hsv[3 * i] <= 24 ? 191 : 163)
        : Math.max(r, g, b) >= 103 && Math.min(r, g, b) < Math.max(r, g, b) * 0.36;
      // The stickers on a face turned away from the light can be much
      // darker than the top. Do not extend through skin, blue mats or white.
      const shadow = recoverShadows && (c === 0 || c === 2 || c === 4 || (c === 3 && b < r * 0.18));
      if (shadow || (vivid && ((c >= 0 && c !== 1 && (c !== 3 || r > 215)) || (g < 0.42 * r && b < 0.65 * r))))
        mask[Math.floor(y / step) * cols + Math.floor(x / step)]++;
    }
  const patches = components(frame, colours, mask, step, recoverShadows ? 0.19 : 0.28);
  if (fine) patches.push(...components(frame, colours, fine, fineStep, 0.2));
  const box = grip ? gripBox(patches, grip) : patches[0]?.box;
  return { colours, box, patches };
}

type Patch = { box: Box; score: number; seen: number };

function components(frame: Pixels, colours: Int8Array, mask: Uint8Array, step: number, density: number) {
  const { width: w, height: h, data } = frame;
  const cols = Math.ceil(w / step),
    rows = Math.ceil(h / step);
  const threshold = step * step * density;
  const patches: Patch[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (mask[start] < threshold) continue;
    let left = cols,
      right = 0,
      top = rows,
      bottom = 0,
      count = 0;
    const stack = [start];
    while (stack.length) {
      const i = stack.pop()!;
      if (mask[i] < threshold) continue;
      count += mask[i];
      mask[i] = 0;
      const x = i % cols,
        y = Math.floor(i / cols);
      left = Math.min(x, left);
      right = Math.max(x, right);
      top = Math.min(y, top);
      bottom = Math.max(y, bottom);
      for (let a = Math.max(x - 1, 0); a <= Math.min(x + 1, cols - 1); a++) {
        for (let j = y - 1; j <= y + 1; j++) if (mask[j * cols + a] >= threshold) stack.push(j * cols + a);
      }
    }
    const bw = (right - left + 1) * step,
      bh = (bottom - top + 1) * step;
    if (Math.min(bw, bh) < 18 || Math.max(bw / bh, bh / bw) > 2.35 || count < bw * bh * 0.17) continue;
    const histogram = new Uint32Array(6);
    for (let y = top * step; y < Math.min(h, (bottom + 1) * step); y += 3) {
      for (let x = left * step; x < Math.min(w, (right + 1) * step); x += 3) {
        const c = colours[y * w + x];
        const i = (y * w + x) * 4;
        if (c >= 0 && c !== 1 && Math.max(data[i], data[i + 1], data[i + 2]) >= 103) histogram[c]++;
      }
    }
    // A parked, solved puzzle can be larger than the one being inspected.
    // Ignore isolated coloured pixels when ranking the diversity of a patch.
    const seen = histogram.filter((v) => v >= Math.max(2, count / 450)).length;
    const score = count * Math.min(1, (seen / 4) ** 3);
    if (seen >= 2) patches.push({ box: { x: left * step, y: top * step, w: bw, h: bh }, score, seen });
  }
  return patches.sort((a, b) => b.score - a.score);
}

// In a wide shot the largest colourful component is often clothing or a
// sponsor board. Check each hand separately: the second may be the judge's.
function gripBox(patches: Patch[], { hands, previous }: Grip) {
  let best = 0,
    selected: Box | undefined;
  for (const { box, score, seen } of patches) {
    const size = Math.max(box.w, box.h);
    // A thin strip can be the exposed part of a tracked puzzle, but cannot
    // establish a new one when a hand reaches for something else.
    if (!previous && size > Math.min(box.w, box.h) * 1.8) continue;
    if (previous) {
      const distance = Math.hypot(
        box.x + box.w / 2 - previous.x - previous.w / 2,
        box.y + box.h / 2 - previous.y - previous.h / 2,
      );
      const last = Math.max(previous.w, previous.h);
      if (distance > last || size > last * 1.7 || size < last * 0.5) continue;
    }
    const near = hands.filter((hand) => gripContact(hand, box));
    if (!near.length && (!previous || hands.length || seen < 3)) continue;
    const ratio = near.length ? size / Math.max(...near.map((h) => h.span)) : 1;
    const rank = score * Math.min(1, 1.8 / ratio) ** 3 * Math.max(1, near.length);
    if (rank > best) {
      best = rank;
      selected = box;
    }
  }
  return selected;
}

// A finger can split the visible stickers into separate islands, or join
// them to a saturated sleeve. Re-measure their extent around the last grip
// before a tiny island becomes the next frame's scale reference. This mask
// is only a box proposal: all grid colours are still read from this frame.
function gripExtent(frame: Pixels, colours: Int8Array, last: Box, hands: Hand[]): Box | undefined {
  const gripping = hands.filter(hand => gripContact(hand, last));
  if (!gripping.length) return;
  const span = Math.min(Math.max(last.w, last.h), 1.32 * Math.max(...gripping.map(hand => hand.span)));
  const cx = last.x + last.w / 2, cy = last.y + last.h / 2;
  const radius = Math.ceil(span * 0.78), left = Math.round(cx) - radius, top = Math.round(cy) - radius;
  const xs = new Uint16Array(radius * 2), ys = new Uint16Array(radius * 2);
  const { width, height, data } = frame;
  let count = 0;
  for (let y = Math.max(0, top); y < Math.min(height, top + ys.length); y++) {
    for (let x = Math.max(0, left); x < Math.min(width, left + xs.length); x++) {
      const i = y * width + x, c = colours[i];
      if (c < 0) continue;
      const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
      // Exclude dark fabric, skin, and desaturated reflections.
      if (c === 1 ? Math.min(r, g, b) < 190 : Math.max(r, g, b) < (c === 5 ? 175 : 135) || Math.min(r, g, b) > 83) continue;
      xs[x - left]++;
      ys[y - top]++;
      count++;
    }
  }
  if (count < span * span * 0.16) return;
  function bounds(histogram: Uint16Array) {
    let lo = 0, hi = histogram.length - 1, a = count * 0.035, b = a;
    while (a >= histogram[lo]) a -= histogram[lo++];
    while (b >= histogram[hi]) b -= histogram[hi--];
    return [lo, hi - lo + 1];
  }
  const [x, w] = bounds(xs), [y, h] = bounds(ys);
  const box = { x: x + left, y: y + top, w, h };
  if (Math.max(w, h) < 0.74 * span || Math.min(w, h) < 0.48 * span || Math.max(w, h) > 1.35 * span ||
      Math.hypot(box.x + w / 2 - cx, box.y + h / 2 - cy) > span * 0.45 ||
      count < w * h * 0.32 || !gripping.some(hand => gripContact(hand, box))) return;
  return box;
}

const directions = Array.from({ length: 60 }, (_, i) => ({
  x: Math.cos((i * Math.PI) / 60),
  y: Math.sin((i * Math.PI) / 60),
}));
type Lines = Point & { start: number; pitch: number; score: number };

// A single sticker can have stronger borders than the whole face in a
// close-up. Penalise sub-grids in both the line and the final grid rankings.
function gridScale(n: number, length: number, close: boolean) {
  if (close) return { span: length * 0.72, side: length * 0.72, penalty: 0.72 };
  if (n >= 5 || (n === 3 && length < 96)) return { span: length * 0.58, side: length * 0.59, penalty: 0.4 };
  return { span: 0, side: 0, penalty: 0 };
}

// A restricted Hough transform. Only vote near the normal of the strongest
// RGB gradient. Look for n + 1 regularly spaced lines, allowing missing edges
// where adjacent stickers share a colour. This also works on stickerless cubes.
function gridLines({ data, width: w, height: h }: Pixels, box: Box, n: number, span: number, inner?: Lines[]) {
  const length = Math.max(box.w, box.h),
    offset = length * 2;
  const cx = box.x + box.w / 2,
    cy = box.y + box.h / 2;
  const hist = directions.map(() => new Float32Array(offset * 2));
  const pad = Math.ceil(length * 0.1);
  for (let y = Math.max(1, box.y - pad); y < Math.min(h - 1, box.y + box.h + pad); y++) {
    for (let x = Math.max(1, box.x - pad); x < Math.min(w - 1, box.x + box.w + pad); x++) {
      let strength = 0,
        dx = 0,
        dy = 0;
      for (let c = 0; c < 3; c++) {
        const i = 4 * (y * w + x) + c,
          stride = 4 * w;
        const a = data[i + 4 + stride] - data[i - 4 - stride],
          b = data[i + 4 - stride] - data[i - 4 + stride];
        const u = 2 * (data[i + 4] - data[i - 4]) + a + b,
          v = 2 * (data[i + stride] - data[i - stride]) + a - b;
        const s = u * u + v * v;
        if (s > strength) {
          strength = s;
          dx = u;
          dy = v;
        }
      }
      if (strength < 150 * 150) continue;
      const theta = Math.round((Math.atan2(dy, dx) * 60) / Math.PI) + 120;
      for (let k = -5; k <= 5; k++) {
        const j = (theta + k) % 60,
          dir = directions[j];
        hist[j][offset + Math.round((x - cx) * dir.x + (y - cy) * dir.y)] += 1 - Math.abs(k) * 0.09;
      }
    }
  }
  const candidates: Lines[] = [];
  hist.forEach((row, j) => {
    const peaks: number[] = [],
      smooth = new Float32Array(row.length);
    for (let i = 2; i < row.length - 2; i++)
      smooth[i] = row[i] + 0.7 * (row[i - 1] + row[i + 1]) + 0.2 * (row[i - 2] + row[i + 2]);
    for (let i = 2; i < row.length - 2; i++) {
      if (smooth[i] >= length * 0.105 && smooth[i] > smooth[i - 1] && smooth[i] >= smooth[i + 1]) peaks.push(i);
    }
    const options: Lines[] = [],
      innerOptions: Lines[] = [];
    for (const a of peaks)
      for (const b of peaks) {
        if (b - a < Math.max(4 * n, length * 0.29) || b - a > length * 1.1) continue;
        const pitch = (b - a) / n,
          threshold = length * 0.105;
        let score = (smooth[a] + smooth[b]) * 0.83,
          supported = 0;
        for (let k = 1; k < n; k++) {
          const value = smooth[Math.round(a + k * pitch)];
          score += value;
          if (value >= threshold * 0.55) supported++;
        }
        // Interpolated harmonic grids have weak support on their invented inner lines.
        const lineSupport = supported / Math.max(1, n - 1);
        if (inner && b - a >= length * 0.3 && b - a < length * 0.73) {
          const step = (b - a) / (n - 2);
          let weight = smooth[a] + smooth[b];
          for (let k = 1; k < n - 2; k++) weight += smooth[Math.round(a + step * k)];
          const outer = outerWidth * step;
          weight += 0.45 * ((smooth[Math.round(a - outer)] ?? 0) + (smooth[Math.round(b + outer)] ?? 0));
          innerOptions.push({
            ...directions[j],
            start: a - offset + cx * directions[j].x + cy * directions[j].y - outer,
            pitch: (b - a + 2 * outer) / n,
            score: weight,
          });
        }
        const coverage = span ? Math.min(1, (b - a) / span) : 1;
        options.push({
          ...directions[j],
          pitch,
          start: a - offset + cx * directions[j].x + cy * directions[j].y,
          score: score * (0.45 + 0.55 * lineSupport) * coverage,
        });
      }
    candidates.push(...options.sort((a, b) => b.score - a.score).slice(0, 4));
    if (inner) inner.push(...innerOptions.sort((a, b) => b.score - a.score).slice(0, 2));
  });
  return candidates.sort((a, b) => b.score - a.score).slice(0, 44);
}

function intersect(a: Lines, b: Lines, i: number, j: number): Point {
  const det = a.x * b.y - b.x * a.y,
    u = a.start + i * a.pitch,
    v = b.start + j * b.pitch;
  return { x: (u * b.y - v * a.y) / det, y: (v * a.x - u * b.x) / det };
}

function readFace(
  n: number,
  w: number,
  colours: Int8Array,
  corners: Point[],
  minimum = 5,
  close = false,
  rim = 1,
): Face {
  const [a, b, c, d] = corners,
    cells: number[] = [],
    counts = new Uint8Array(6);
  // With at least 40 pixels per sticker on both axes, even the tighter
  // nine-point sample covers 12 pixels and avoids fingers along the seams.
  const radius = close ? 0.15 : n >= 3 && minimum === 8 ? 0.22 : 0.29;
  let quality = 0;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      counts.fill(0);
      for (let row = -1; row <= 1; row++)
        for (let col = -1; col <= 1; col++) {
          const u = cellPosition(n, i, col * radius, rim),
            v = cellPosition(n, j, row * radius, rim);
          const x = Math.round((a.x * (1 - u) + b.x * u) * (1 - v) + (d.x * (1 - u) + c.x * u) * v);
          const y = Math.round((a.y * (1 - u) + b.y * u) * (1 - v) + (d.y * (1 - u) + c.y * u) * v);
          const raw = colours[y * w + x];
          const label = close && raw === tintedWhite ? 1 : raw;
          if (x >= 0 && x < w && label >= 0) counts[label]++;
        }
      let top = 0;
      for (let k = 1; k < 6; k++) if (counts[k] > counts[top]) top = k;
      const reliable = counts[top] >= 5;
      cells.push(counts[top] >= minimum ? top : -1);
      if (reliable) quality += (counts[top] / 9) ** 2;
    }
  return { cells, corners, quality: quality / (n * n), ...(rim === 1 ? {} : { rim }) };
}

// Under weak perspective, the projected orthogonal edge vectors u, v, d
// satisfy uuᵀ + vvᵀ + ddᵀ = s² I. The two signs of d expose opposite edges.
// Fit one common depth to both neighbours using actual sticker samples. Never
// paint in a missing colour from the model or fit geometry to a candidate.
function neighbourhood(
  n: number,
  w: number,
  colours: Int8Array,
  corners: Point[],
  box?: Box,
  close = false,
  rim = 1,
): Face[] {
  const anchor = readFace(n, w, colours, corners, 8, close, rim);
  if (anchor.quality < 0.49) return [anchor];
  const [a, b, c, d] = corners;
  const ux = (b.x - a.x + c.x - d.x) / 2,
    uy = (b.y - a.y + c.y - d.y) / 2;
  const vx = (d.x - a.x + c.x - b.x) / 2,
    vy = (d.y - a.y + c.y - b.y) / 2;
  const delta = ux * ux + vx * vx - uy * uy - vy * vy,
    cross = ux * uy + vx * vy;
  const diff = Math.hypot(delta, 2 * cross);
  const dx = (cross > 0 ? -1 : 1) * Math.sqrt((diff - delta) / 2),
    dy = Math.sqrt((diff + delta) / 2);
  if (diff < (n * 3) ** 2) return [anchor];
  let best = 0,
    sides: Face[] = [];
  const projections: { score: number; sides: Face[] }[] = [];
  for (const sign of [-1, 1])
    for (const scale of [0.8, 0.9, 1, 1.1])
      for (const bias of [-0.13, 0, 0.13]) {
        const x = sign * scale * (dx + bias * dy),
          y = sign * scale * (dy - bias * dx);
        const visible: Face[] = [];
        let score = 0;
        for (const [edge, p] of corners.entries()) {
          const q = corners[(edge + 1) % 4];
          const height = ((q.y - p.y) * x - (q.x - p.x) * y) / Math.hypot(q.x - p.x, q.y - p.y);
          if (height < n * 3) continue;
          const side = readFace(
            n,
            w,
            colours,
            [q, p, { x: p.x + x, y: p.y + y }, { x: q.x + x, y: q.y + y }],
            8,
            false,
            rim,
          );
          const known = side.cells.filter((c) => c >= 0);
          if (known.length < Math.max(2, Math.ceil(n * n * 0.12)) || !known.some((c) => c !== 1)) continue;
          // A uniformly coloured wall or sleeve is insufficient geometric evidence.
          if (new Set(known).size < 2 && known.length < n * n * 0.7) continue;
          score += known.length + side.quality * n * n - n * n * (Math.abs(scale - 1) * 0.24 + Math.abs(bias) * 0.22);
          visible.push({ ...side, edge });
        }
        if (n >= 3 && score > 0) projections.push({ score, sides: visible });
        if (score > best) {
          best = score;
          sides = visible;
        }
      }
  if (n < 3 || !sides.length) return [anchor, ...sides];
  // A small error in the tilt can move the far row of a narrow side by
  // a whole sticker. Compare plausible projections before looking at the
  // scramble. Omit unstable cells, including samples on the background.
  const plausible = projections.filter((p) => p.score >= best * 0.72);
  const stable: Face[] = [];
  for (const side of sides) {
    const peers = plausible.map((p) => p.sides.find((f) => f.edge === side.edge));
    const [a, b, , d] = side.corners;
    const cells = side.cells.map((label, k) => {
      if (label < 0) return -1;
      const u = cellPosition(n, k % n, 0, rim),
        v = cellPosition(n, Math.floor(k / n), 0, rim);
      const x = a.x + (b.x - a.x) * u + (d.x - a.x) * v,
        y = a.y + (b.y - a.y) * u + (d.y - a.y) * v;
      if (box && (x < box.x - 4 || x > box.x + box.w + 4 || y < box.y - 4 || y > box.y + box.h + 4)) return -1;
      let support = 0;
      for (const peer of peers) {
        const colour = peer?.cells[k] ?? -1;
        if (colour >= 0 && colour !== label) return -1;
        if (colour === label) support++;
      }
      return support >= peers.length * 0.5 ? label : -1;
    });
    const known = cells.filter((c) => c >= 0);
    if (known.length >= Math.ceil(n * n * 0.12) && (new Set(known).size >= 2 || known.length >= n * n * 0.7))
      stable.push({ ...side, cells });
  }
  return [anchor, ...stable];
}

export function readCorners(frame: Pixels, n: number, corners: Point[]) {
  const { box, colours } = segment(frame, n >= 4, n >= 5);
  if (n >= 4 && box) correctCast(frame, box, colours);
  if (n >= 6) {
    const contrast = contrastMeter(frame, n);
    if (contrast(corners, outerWidth) > Math.max(65, contrast(corners) + 10))
      return neighbourhood(n, frame.width, colours, corners, undefined, false, outerWidth);
  }
  return neighbourhood(n, frame.width, colours, corners);
}

// The larger singular value of the projected edges estimates the length
// of an unforeshortened cube edge, even when the face tilts toward us.
function extent([a, b, c, d]: Point[]) {
  const ux = b.x - a.x,
    uy = b.y - a.y,
    vx = d.x - a.x,
    vy = d.y - a.y;
  const area = Math.abs(ux * vy - uy * vx),
    norm = ux * ux + uy * uy + vx * vx + vy * vy;
  const size = Math.sqrt((norm + Math.sqrt(Math.max(0, norm * norm - 4 * area * area))) / 2);
  return { size, area, x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 };
}

// When a hand splits a face into smaller patches, use the last measured
// scale to search for the full grid. Re-read every colour in this frame.
function searchWindow(box: Box, time: number, prior?: Observation, scale?: number) {
  const face = prior?.faces[0];
  if (
    !prior ||
    time <= prior.time ||
    time - prior.time > 0.25 ||
    !face ||
    face.quality < 0.56 ||
    face.corners.length !== 4
  )
    return;
  const last = extent(face.corners);
  if (scale) last.size = scale;
  if (
    Math.max(box.w, box.h) >= last.size * (scale ? 2 : 1.18) ||
    Math.hypot(box.x + box.w / 2 - last.x, box.y + box.h / 2 - last.y) >= last.size * 0.92
  )
    return;
  if (scale && Math.max(box.w, box.h) >= last.size * 1.18) return { last, window: box };
  const r = Math.ceil(last.size * 0.79);
  return { last, window: { x: Math.round(last.x - r), y: Math.round(last.y - r), w: 2 * r, h: 2 * r } };
}

function closeSupport(face: Face) {
  const known = face.cells.filter((c) => c >= 0);
  return known.length >= 6 && new Set(known).size >= 3;
}

// Sample only the current frame, at the original corners. Every previously
// observed sticker must survive, including those near the grid boundary.
function readCloseAnchor(face: Face, width: number, colours: Int8Array) {
  const [a, b, , d] = face.corners;
  if (Math.min(Math.hypot(b.x - a.x, b.y - a.y), Math.hypot(d.x - a.x, d.y - a.y)) < 120) return;
  const tight = readFace(3, width, colours, face.corners, 8, true);
  if (closeSupport(tight) && face.cells.every((c, i) => c < 0 || tight.cells[i] === c))
    return { ...tight, gridQuality: face.gridQuality };
}

export function detect(
  frame: Pixels,
  n: number,
  time: number,
  prior?: Observation,
  scale?: number,
  grip?: Grip,
  region = segment(frame, n >= 4, n >= 5, grip),
): Observation {
  const { box } = region;
  if (n >= 4 && box && correctCast(frame, box, region.colours)) {
    const grid = frontalGrid(frame, n, box);
    if (grid && (!scale || extent(grid.corners).size >= 0.85 * scale)) {
      const faces = neighbourhood(n, frame.width, region.colours, grid.corners, box);
      if (faces[0].quality >= 0.8 && new Set(faces[0].cells.filter((c) => c >= 0)).size >= 4) {
        faces[0].gridQuality = grid.gridQuality;
        return { time, box, faces };
      }
    }
  }
  // On a small 3x3 a few pixels of drift can merge two faces into one.
  // Use the hand-localised patch to refit the edges instead of locking on.
  const refit = n === 3 && grip && box && Math.max(box.w, box.h) < 40;
  const sample = detectGrid(frame, n, time, region, refit ? undefined : prior, scale, false, n >= 6);
  if (n !== 3 || !box || Math.max(box.w, box.h) < 180 || Math.min(box.w, box.h) < 144) return sample;
  const face = sample.faces[0];
  const area = box.w * box.h;
  const clipped = Math.min(box.w, box.h) < 180;
  let subgrid = false;
  if (face) {
    const grid = extent(face.corners);
    const visible = face.cells.filter((c) => c >= 0);
    if (grid.area >= area * 0.35 && sample.faces.length === 1 && visible.length >= 4 && visible.length < 6) {
      const tight = readCloseAnchor(face, frame.width, region.colours);
      if (tight) return { ...sample, faces: [tight] };
    }
    const diversity = new Set(visible).size;
    if (grid.area >= area * 0.2 || diversity >= 3) return sample;
    // A cube projects to at most sqrt(3) edge lengths in weak perspective.
    // Allow extra margin for perspective and segmentation. Preserve uniform
    // solved views: a single-colour face alone is not evidence of a bad fit.
    subgrid =
      grid.size * 2.1 < Math.max(box.w, box.h) &&
      diversity === 1 &&
      sample.faces.slice(1).some((side) => new Set(side.cells.filter((c) => c >= 0)).size >= 2);
  }
  if (clipped && !subgrid) return sample;
  // A previous bad scale can lock onto one sticker. Refit from the current
  // image alone, and keep the larger grid only with independent colour support.
  const retry = detectGrid(frame, n, time, region, undefined, undefined, true);
  const anchor = retry.faces[0];
  if (anchor && extent(anchor.corners).area >= area * 0.35 && closeSupport(anchor)) return retry;
  return subgrid ? { time, box, faces: [] } : sample;
}

// Fitting can extend past the colour patch, especially when using a previous
// search window. The projected cube must still be at the same hand.
function checkGrip(sample: Observation, hands: Hand[]): Observation {
  const { box, time, faces } = sample;
  if (!box) return sample;
  const holding = hands.map((hand) => gripContact(hand, box)).filter((tip) => tip !== undefined);
  const closest = holding.sort((a, b) => a.gap - b.gap)[0];
  if (!closest) return { time, faces: [] };
  // The fingertip can cover the last few pixels of a sticker. Include it in
  // the measured bounds only after fitting, never move a grid or sample.
  if (closest.gap > 0) {
    const { point } = closest;
    const x = Math.min(box.x, point.x),
      y = Math.min(box.y, point.y);
    sample.box = { x, y, w: Math.max(box.x + box.w, point.x) - x, h: Math.max(box.y + box.h, point.y) - y };
  }
  if (!faces.length) return sample;
  const margin = Math.max(box.w, box.h) * 0.35;
  const fits = (group: Face[]) => {
    const corners = group.flatMap((face) => face.corners);
    const xs = corners.map((p) => p.x),
      ys = corners.map((p) => p.y);
    const x = Math.min(...xs),
      y = Math.min(...ys),
      right = Math.max(...xs),
      bottom = Math.max(...ys);
    if (
      x < box.x - margin ||
      y < box.y - margin ||
      right > box.x + box.w + margin ||
      bottom > box.y + box.h + margin
    )
      return false;
    return holding.some(({ hand }) => gripContact(hand, { x, y, w: right - x, h: bottom - y }));
  };
  if (!fits(faces)) return { time, box: sample.box, faces: [] };
  if (sample.alternates) sample.alternates = sample.alternates.filter(fits);
  return sample;
}

// A second, parked puzzle should not take over a clearly held multicolour grid.
function lightFace(frame: Pixels, region: ReturnType<typeof segment>, hands?: Hand[]) {
  const anchor = whiteAnchor(frame, region.colours);
  if (!anchor) return;
  const { box, patches } = region;
  if (box && hands?.length && !hands.some(h => gripContact(h, anchor.box)) &&
      patches.some(p => p.box === box && p.seen >= 3) && hands.some(h => gripContact(h, box))) return;
  return anchor;
}

// On the timer the hands are too far away to localise the puzzle. Keep a
// bounded strip of colour masks until first contact, then measure the grid
// backwards. The grip supplies geometry only: never copy its stickers, or
// select a fit using a scramble. A spare puzzle must not become the anchor.
export function parkedGrids(n: number, samples: Observation[]) {
  const pending: { index: number; time: number; colours: Int8Array }[] = [];
  return (frame: Pixels, colours: Int8Array, sample: Observation, hands?: Hand[], cut = false) => {
    const { time, box, faces: [face] } = sample;
    const last = samples.at(-1);
    if (cut || !last || time <= last.time || time - last.time > 0.065 || (last.activity?.upper ?? 0) >= 0.65)
      pending.length = 0;
    if (!box && hands?.length === 2) {
      pending.push({ index: samples.length, time, colours });
      while (pending.length > 24 || pending.length * colours.length > 12e6 ||
             (pending.length && time - pending[0].time > 0.6)) pending.shift();
      return;
    }
    const history = pending.splice(0);
    if (history.length < 3 || !box || !hands?.some(h => gripContact(h, box)) ||
        !face || face.quality < 0.85 || !face.gridQuality || face.gridQuality < 0.65 ||
        new Set(face.cells.filter(c => c >= 0)).size < 4) return;
    const measured: { index: number; face: Face; box: Box; sides: Face[] }[] = [];
    let corners = face.corners;
    for (const { index, colours } of history.reverse()) {
      // A finger beside a parked puzzle may enter the rectangular search
      // box before actually covering any of the measured stickers.
      let best = readFace(n, frame.width, colours, corners, 8, false, face.rim);
      // The camera can drift a few pixels before the hands reach the cube.
      for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) {
        const shifted = corners.map(p => ({ x: p.x + x, y: p.y + y }));
        const fit = readFace(n, frame.width, colours, shifted, 8, false, face.rim);
        if (fit.quality > best.quality) best = fit;
      }
      if (best.quality < 0.8 || best.cells.filter((c, k) => c >= 0 && c === face.cells[k]).length < 0.75 * n * n ||
          best.cells.some((c, k) => c >= 0 && face.cells[k] >= 0 && c !== face.cells[k])) break;
      corners = best.corners;
      const x = box.x + corners[0].x - face.corners[0].x;
      const y = box.y + corners[0].y - face.corners[0].y;
      const shifted = { ...box, x, y };
      const sides = neighbourhood(n, frame.width, colours, corners, shifted, false, face.rim).slice(1);
      measured.push({ index, face: best, box: shifted, sides });
    }
    if (measured.length < 3) return;
    // A narrow neighbour can shift a full sticker between depth fits. Use
    // only cells also seen at pickup. A biased depth on a static shot can
    // give the same bad reading on every frame before contact.
    // Do not transfer a colour to a frame where the cell was unreadable.
    const stable = new Map<number, number[]>();
    for (const side of sample.faces.slice(1)) {
      const peers = measured.map(m => m.sides.find(f => f.edge === side.edge));
      const support = side.cells.map((contact, k) => {
        if (contact < 0) return -1;
        let count = 0;
        for (const peer of peers) {
          const c = peer?.cells[k] ?? -1;
          if (c < 0) continue;
          if (contact !== c) return -1;
          count++;
        }
        return count >= Math.max(3, measured.length / 2) ? contact : -1;
      });
      stable.set(side.edge!, support);
    }
    // Replace entries instead of mutating observations in preview snapshots.
    for (const { index, face, box, sides } of measured) {
      const faces = [face];
      for (const side of sides) {
        const labels = stable.get(side.edge!);
        if (!labels) continue;
        const cells = side.cells.map((c, k) => c === labels[k] ? c : -1);
        if (new Set(cells.filter(c => c >= 0)).size >= 2) faces.push({ ...side, cells });
      }
      samples[index] = { ...samples[index], parked: true, faces, box };
    }
  };
}

// Measure scale over several frames. Otherwise each newly clipped view can
// shrink the next search until a few adjacent stickers look like a cube.
// The scale history holds no pixels or sticker labels. Cuts reset the estimate.
export function gridTracker(n: number, project = false, samples?: Observation[]) {
  const parked = n >= 4 && samples ? parkedGrids(n, samples) : undefined;
  const projectCube = n === 3 && project ? projectionTracker() : undefined;
  const lift = projectCube && liftTracker();
  const close = projectCube && closeTracker();
  const stickers = projectCube && stickerTracker();
  let target: { box: Box; time: number } | undefined;
  let prior: Observation | undefined;
  let held: { time: number; box: Box } | undefined;
  const history: { time: number; size: number }[] = [];
  return (frame: Pixels, time: number, hands?: Hand[], cut = false): Observation => {
    while (history.length && time - history[0].time > 0.55) history.shift();
    const sizes = history.map((s) => s.size).sort((a, b) => a - b);
    const scale = sizes.length >= 3 ? sizes[Math.floor(sizes.length / 2)] : undefined;
    const previous = held && time > held.time && time - held.time <= 0.2 ? held.box : undefined;
    const grip = hands && (hands.length || previous) ? { hands, previous } : undefined;
    const region = segment(frame, n >= 4, n >= 5, grip);
    if (projectCube && frame.width >= 960) {
      const surface = surfaceGrid(frame, region.colours);
      const lifted = lift?.(frame, time, surface?.projection);
      if (surface) return { time, ...surface, surface: true };
      if (lifted) {
        const { box, projection, hypotheses } = lifted;
        target = { time, box };
        const seeds = [projection.camera, ...hypotheses.map(q => q.camera)];
        const layers = stickers?.(frame, time, box, region.colours, seeds, 3*projection.camera[2]);
        for (const q of layers ?? []) if (q.layer) hypotheses.push(q);
        return { time, box, lifted: true, faces: projection.faces, projection, hypotheses };
      }
    }
    const anchor = projectCube && lightFace(frame, region, hands);
    const seeds: Camera[] = [];
    const tracked = close?.(frame, time, region.colours, anchor, hands);
    if (tracked) {
      const { box, side } = tracked;
      target = { time, box };
      held = prior = undefined;
      history.length = 0;
      const projection = anchor || tracked.partial ? undefined : projectCube?.(frame, time, box, region.colours, side, seeds);
      const hypotheses = stickers?.(frame, time, box, region.colours, seeds, side);
      return { time, box, closeSide: side, faces: anchor?.faces ?? projection?.faces ?? [], projection, hypotheses };
    }
    // Keep following the same colourful component when landmarks blink or
    // the hands move back to the timer. Never reuse a previous frame's grid.
    let visualOnly = false, fragment = false;
    if (projectCube && target && time > target.time && time - target.time <= 0.24) {
      const last = target.box, span = Math.max(last.w, last.h);
      // The timer can be in contact with the other hand, especially while
      // the turning hand is blurred. Do not switch to a small distant patch
      // as long as the previous object is still visible at the same scale.
      const distance = (b: Box) => Math.hypot(b.x + (b.w - last.w) / 2 - last.x, b.y + (b.h - last.h) / 2 - last.y);
      const jumped = region.box && distance(region.box) > span && Math.max(region.box.w, region.box.h) < 0.65 * span;
      const patch = (!region.box || jumped) && region.patches.find(({ box, seen }) => {
        const size = Math.max(box.w, box.h);
        return seen >= 2 && size >= 0.6 * span && size <= 1.5 * span &&
          distance(box) <= span * 0.65;
      });
      if (patch) {
        region.box = patch.box;
        visualOnly = true;
      }
      // Only apply the fragmented-mask guard to small, hand-held puzzles.
      // A landmark may blink on one hand while the other maintains contact.
      const box = region.box;
      if (span < 120 && hands?.length && hands.some(hand => hand.span < 80 && gripContact(hand, last)) &&
          (!box || Math.max(box.w, box.h) < span * 0.75 || Math.min(box.w, box.h) < span * 0.48 ||
            Math.max(box.w, box.h) > span * 1.35)) {
        fragment = true;
        const extent = gripExtent(frame, region.colours, last, hands);
        if (extent) {
          region.box = extent;
          fragment = visualOnly = false;
        }
      }
    }
    if (projectCube && region.box && !fragment) target = { time, box: region.box };
    let sample = detect(frame, n, time, prior, scale, grip, region);
    if (hands?.length && sample.box && !visualOnly) {
      if (!fragment) held = { time, box: sample.box };
      sample = checkGrip(sample, hands);
    }
    parked?.(frame, region.colours, sample, hands, cut);
    if (projectCube) sample.projection = projectCube(frame, time, region.box, region.colours, undefined, seeds);
    const face = sample.faces[0];
    // Without recent hands only a clear multicolour grid can establish a
    // parked puzzle. A missing model (undefined) keeps the visual-only path.
    if (hands && !hands.length && !previous && !visualOnly) {
      // Require one readable face. A solved face may be uniform, so use
      // the adjacent faces for colour diversity, never for filling gaps.
      if (!face || face.quality < 0.65 || face.cells.filter((c) => c >= 0).length < n * n * 0.65)
        return { time, faces: [] };
      const colours = new Set(sample.faces.flatMap((f) => f.cells.filter((c) => c >= 0)));
      if (colours.size < 3) return { time, faces: [] };
    }
    if (stickers && region.box) sample.hypotheses = stickers(frame, time, region.box, region.colours, seeds);
    if (face?.quality >= 0.56) {
      const current = extent(face.corners);
      if (prior) {
        const last = extent(prior.faces[0].corners);
        if (time - prior.time > 0.25 || Math.hypot(current.x - last.x, current.y - last.y) > last.size * 1.3)
          history.length = 0;
      }
      if (
        (n >= 4 || (n === 3 && current.size < 64)) &&
        face.quality >= 0.68 &&
        face.cells.filter((c) => c >= 0).length >= n * n * 0.56
      )
        history.push({ time, size: current.size });
      prior = sample;
    }
    return sample;
  };
}

function wideRim(
  frame: Pixels,
  n: number,
  box: Box,
  inner: Lines[],
  colours: Int8Array,
  uniform: Point[] | undefined,
  tracking: ReturnType<typeof searchWindow>,
) {
  const candidates = inner.sort((a, b) => b.score - a.score).slice(0, 36);
  const contrast = contrastMeter(frame, n);
  let corners: Point[] | undefined,
    best = uniform ? Math.max(65, contrast(uniform) + 10) : 65;
  for (let i = 0; i < candidates.length; i++)
    for (let j = i + 1; j < candidates.length; j++) {
      let a = candidates[i],
        b = candidates[j];
      const det = a.x * b.y - a.y * b.x;
      if (Math.abs(det) < 0.77 || Math.min(a.pitch, b.pitch) < Math.max(9, 0.55 * Math.max(a.pitch, b.pitch))) continue;
      if (det < 0) [a, b] = [b, a];
      const center = intersect(a, b, n / 2, n / 2);
      if (center.x < box.x || center.x > box.x + box.w || center.y < box.y || center.y > box.y + box.h) continue;
      const grid = [intersect(a, b, 0, 0), intersect(a, b, n, 0), intersect(a, b, n, n), intersect(a, b, 0, n)];
      if (tracking) {
        const { size, area } = extent(grid);
        if (size < tracking.last.size * 0.85 || size > tracking.last.size * 1.28 || area < size ** 2 * 0.49) continue;
      }
      const score = contrast(grid, outerWidth);
      if (score > best) {
        best = score;
        corners = grid;
      }
    }
  if (!corners || contrast(corners) >= best - 10) return;
  const face = readFace(n, frame.width, colours, corners, 8, false, outerWidth);
  if (face.quality < 0.6 || new Set(face.cells.filter((c) => c >= 0)).size < 4) return;
  const faces = neighbourhood(n, frame.width, colours, corners, box, false, outerWidth);
  faces[0].gridQuality = Math.min(1, best / 150);
  return faces;
}

function detectGrid(
  frame: Pixels,
  n: number,
  time: number,
  { box, colours }: ReturnType<typeof segment>,
  prior?: Observation,
  scale?: number,
  close = false,
  fitRim = false,
): Observation {
  const faces: Face[] = [];
  if (!box || !n) return { time, box, faces };
  const tracking = searchWindow(box, time, prior, scale);
  if (n >= 5 && (!tracking || Math.max(box.w, box.h) >= tracking.last.size * 0.88)) {
    const grid = uprightGrid(frame, n, box);
    if (grid) {
      const face = readFace(n, frame.width, colours, grid.corners, 8);
      if (face.quality >= 0.7 && new Set(face.cells.filter((c) => c >= 0)).size >= 4)
        return { time, box, faces: [{ ...face, gridQuality: grid.gridQuality }] };
    }
  }
  const search = tracking?.window ?? box;
  const { span, side, penalty } = gridScale(n, Math.max(search.w, search.h), close);
  // Only fit a nonuniform rim once the order is known. Otherwise this
  // extra degree of freedom can split three broad stickers into seven.
  const inner = fitRim && Math.min(box.w, box.h) >= n * 12 ? ([] as Lines[]) : undefined;
  const lines = gridLines(frame, search, n, span, inner);
  const grids: { corners: Point[]; score: number; gridQuality: number }[] = [];
  for (let i = 0; i < lines.length; i++)
    for (let j = i + 1; j < lines.length; j++) {
      let a = lines[i],
        b = lines[j];
      if (close && Math.min(a.pitch, b.pitch) < 40) continue;
      const det = a.x * b.y - b.x * a.y;
      if (Math.abs(det) < 0.56 || Math.max(a.pitch / b.pitch, b.pitch / a.pitch) > 2.4) continue;
      if (det < 0) [a, b] = [b, a];
      const center = intersect(a, b, n / 2, n / 2);
      const margin = tracking && scale ? scale * 0.3 : 0;
      if (
        center.x < box.x - margin ||
        center.x > box.x + box.w + margin ||
        center.y < box.y - margin ||
        center.y > box.y + box.h + margin
      )
        continue;
      const corners = [intersect(a, b, 0, 0), intersect(a, b, n, 0), intersect(a, b, n, n), intersect(a, b, 0, n)];
      if (
        corners.some(
          (p) =>
            p.x < search.x - search.w * 0.23 ||
            p.x > search.x + search.w * 1.23 ||
            p.y < search.y - search.h * 0.23 ||
            p.y > search.y + search.h * 1.23,
        )
      )
        continue;
      let drift = 0;
      if (tracking) {
        const current = extent(corners),
          { last } = tracking;
        const sizeRatio = current.size / last.size,
          areaRatio = current.area / last.area;
        if (
          sizeRatio < 0.85 ||
          sizeRatio > 1.28 ||
          (scale ? current.area < current.size ** 2 * 0.49 : areaRatio < 0.81)
        )
          continue;
        drift = 0.38 * Math.abs(Math.log(sizeRatio)) + (scale ? 0.09 : 0.3) * Math.abs(Math.log(areaRatio));
      }
      const face = readFace(n, frame.width, colours, corners, 5, close);
      if (face.quality < 0.39) continue;
      let transitions = 0;
      face.cells.forEach((v, k, arr) => {
        if (v < 0) return;
        if (k % n && arr[k - 1] >= 0 && arr[k - 1] !== v) transitions++;
        if (k >= n && arr[k - n] >= 0 && arr[k - n] !== v) transitions++;
      });
      // Half-pitch harmonics can put two rows of samples on one sticker.
      // A cube always has a relatively front-facing face, so prefer balanced
      // line spacing and break close ties with evidence on both shared edges.
      const aspect = Math.min(a.pitch, b.pitch) / Math.max(a.pitch, b.pitch);
      const coverage = side ? Math.min(1, (Math.sqrt(a.pitch * b.pitch) * n) / side) : 1;
      const gridQuality = Math.min(a.score, b.score) / Math.max(lines[0].score, 1),
        score =
          face.quality * (0.75 + 0.25 * gridQuality) +
          (transitions / (n * n)) * 0.1 -
          0.17 * (1 - aspect) -
          drift -
          penalty * (1 - coverage);
      grids.push({ score, corners, gridQuality });
    }
  grids.sort((a, b) => b.score - a.score);
  if (inner) {
    const wide = wideRim(frame, n, box, inner, colours, grids[0]?.corners, tracking);
    if (wide) return { time, box, faces: wide };
  }
  const proposals: Face[][] = [];
  let best = -Infinity,
    selected: Face[] = [];
  for (const { corners, score, gridQuality } of grids.slice(0, 4)) {
    if (score < grids[0].score - 0.045) break;
    const group = neighbourhood(n, frame.width, colours, corners, box, close);
    const support = group
      .slice(1)
      .reduce((sum, f) => sum + Math.min(0.4, f.cells.filter((c) => c >= 0).length / (n * n)), 0);
    // A grid fitted inside a single solid layer can hallucinate two extra
    // faces of that same colour. Adjacent fixed centres on a 3x3 must be
    // different and non-opposite, even without knowing the scramble.
    const axes = n === 3 ? group.filter((f) => f.cells[4] >= 0).map((f) => f.cells[4] % 3) : [];
    const combined = score + 0.13 * support - (new Set(axes).size < axes.length ? 0.16 : 0);
    proposals.push(group);
    if (combined > best) {
      selected = group;
      selected[0] = { ...selected[0], gridQuality };
      best = combined;
    }
  }
  // Keep distinct, high-coverage runner-up grids for untimed reference
  // comparison. Never choose them using a scramble or a future position.
  const alternates: Face[][] = [];
  if (n >= 3 && selected.length) {
    const keys = new Set([selected[0].cells.join()]);
    for (const group of proposals) {
      const primary = group[0];
      if (group === selected || primary.quality < 0.67 || keys.has(primary.cells.join())) continue;
      const seen = group.flatMap((f) => f.cells.filter((v) => v >= 0));
      if (seen.length < Math.max(10, n * n) || new Set(seen).size < 4) continue;
      keys.add(primary.cells.join());
      alternates.push(group);
      if (alternates.length === 2) break;
    }
  }
  return alternates.length ? { time, box, faces: selected, alternates } : { time, box, faces: selected };
}

function harmonicity(cells: number[], n: number) {
  let best = 0;
  for (let factor = 2; factor <= n / 2; factor++) {
    if (n % factor) continue;
    let total = 0,
      uniform = 0;
    for (let y = 0; y < n; y += factor)
      for (let x = 0; x < n; x += factor) {
        const first = cells[y * n + x];
        if (first < 0) continue;
        let same = true;
        for (let row = 0; row < factor && same; row++)
          for (let col = 0; col < factor; col++) if (cells[(y + row) * n + x + col] !== first) same = false;
        total++;
        if (same) uniform++;
      }
    if (total) best = Math.max(best, uniform / total);
  }
  return best;
}

// Compare all orders on exactly the same region. Local patches on big cubes
// can resemble 2×2 grids and multiples can sample a single sticker repeatedly.
export function estimateFrameSize(frame: Pixels & { hands?: Hand[] }) {
  // Sparse probes have no continuous track, but should still compare all
  // orders at the fingers rather than on the largest patch in the room.
  const { hands } = frame;
  const region = segment(frame, false, false, hands?.length ? { hands } : undefined);
  if (frame.width >= 960 && surfaceGrid(frame, region.colours)) return 3;
  if (lightFace(frame, region, hands)) return 3;
  const { box } = region;
  if (!box) return 0;
  const candidates = [];
  for (let n = 2; n <= 7; n++) {
    const { faces } = detectGrid(frame, n, 0, region);
    const face = faces[0];
    if (!face || face.quality < 0.56 || harmonicity(face.cells, n) >= 0.9) continue;
    const known = face.cells.filter((c) => c >= 0);
    const coverage = known.length / (n * n);
    const area = extent(face.corners).area / (box.w * box.h);
    const value = face.quality ** 2 * Math.min(1, Math.sqrt(area)) * coverage;
    // With three well observed faces the anchor may take up much less
    // than half of the puzzle's bounding rectangle.
    const threeFaces = faces.length === 3 && faces.every((f) => f.cells.filter((c) => c >= 0).length >= n * n * 0.8);
    const reliable =
      face.quality >= 0.72 &&
      coverage >= 0.8 &&
      new Set(known).size >= Math.min(3, n) &&
      (face.gridQuality ?? 0) >= 0.28 &&
      area >= (n === 2 ? 0.62 : threeFaces ? 0.25 : 0.35);
    candidates.push({ n, value, reliable });
  }
  const [best, next] = candidates.sort((a, b) => b.value - a.value);
  if (!best?.reliable || best.value - (next?.value ?? 0) < (best.n <= 3 ? 0.1 : 0.055)) return 0;
  return best.n;
}

export function consensusSize(votes: number[]) {
  const counts = Array<number>(8).fill(0);
  for (const n of votes) if (n) counts[n]++;
  const size = counts.indexOf(Math.max(...counts));
  const runnerUp = Math.max(...counts.filter((_, n) => n !== size));
  return runnerUp < 2 && counts[size] >= runnerUp + 2 ? size : 0;
}
