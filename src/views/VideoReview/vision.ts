// Coordinates are in analysis pixels. Facelets use the same RUFLDB palette as
// the site's 3D model. -1 means occluded/unreadable, never a seventh colour.
export type Pixels = Pick<ImageData, "width" | "height" | "data">;
export type Point = { x: number; y: number };
export type Box = Point & { w: number; h: number };
export type Face = { cells: number[]; corners: Point[]; quality: number };
export type Observation = { time: number; box?: Box; faces: Face[] };

function colour(r: number, g: number, b: number) {
  const hi = Math.max(r, g, b),
    lo = Math.min(r, g, b),
    delta = hi - lo;
  if (hi > 156 && delta < hi * 0.27 && b >= r * 0.9) return 1;
  if (hi < 103 || delta < hi * 0.48) return -1;
  if (hi === b && g < b * 0.82 && r < b * 0.66) return 5;
  if (hi === g && b < 0.78 * g && r < 0.73 * g) return 2;
  if (b < hi * 0.57 && g > 0.76 * hi && r > 0.75 * hi) return 4;
  if (hi === r && g < 0.42 * r && b < 0.65 * r) return 0;
  if (hi === r && g < 0.76 * r && b < 0.67 * g && g - b > 32) return 3;
  return -1;
}

function segment({ width: w, height: h, data }: Pixels) {
  // Join saturated patches across sticker seams. White is a valid reading,
  // but including it here would connect the puzzle to a light table or wall.
  const step = Math.max(3, Math.round(Math.min(w, h) / 75));
  const cols = Math.ceil(w / step),
    rows = Math.ceil(h / step);
  const mask = new Uint8Array(cols * rows),
    colours = new Int8Array(w * h);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      const c = colour(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
      colours[i] = c;
      const r = data[i * 4],
        g = data[i * 4 + 1],
        b = data[i * 4 + 2];
      if (c >= 0 && c !== 1 && Math.min(r, g, b) < Math.max(r, g, b) * 0.36 && (c !== 3 || r > 215))
        mask[Math.floor(y / step) * cols + Math.floor(x / step)]++;
    }
  const threshold = step * step * 0.28;
  let best = 0,
    box: Box | undefined;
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
    const seen = new Set<number>();
    for (let y = top * step; y < Math.min(h, (bottom + 1) * step); y += 3) {
      for (let x = left * step; x < Math.min(w, (right + 1) * step); x += 3) {
        const c = colours[y * w + x];
        if (c >= 0 && c !== 1) seen.add(c);
      }
    }
    const score = count * Math.min(1, seen.size ** 2 / 16);
    if (score > best && seen.size >= 2) {
      best = score;
      box = { x: left * step, y: top * step, w: bw, h: bh };
    }
  }
  return { colours, box };
}

const directions = Array.from({ length: 60 }, (_, i) => ({
  x: Math.cos((i * Math.PI) / 60),
  y: Math.sin((i * Math.PI) / 60),
}));
type Lines = Point & { start: number; pitch: number; score: number };

// A restricted Hough transform. Only vote near the normal of the strongest
// RGB gradient. Look for n + 1 regularly spaced lines, allowing missing edges
// where adjacent stickers share a colour. This also works on stickerless cubes.
function gridLines({ data, width: w, height: h }: Pixels, box: Box, n: number) {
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
    const options: Lines[] = [];
    for (const a of peaks)
      for (const b of peaks) {
        if (b - a < Math.max(4 * n, length * 0.29) || b - a > length * 1.1) continue;
        const pitch = (b - a) / n;
        let score = (smooth[a] + smooth[b]) * 0.83;
        for (let k = 1; k < n; k++) score += smooth[Math.round(a + k * pitch)];
        options.push({
          ...directions[j],
          pitch,
          start: a - offset + cx * directions[j].x + cy * directions[j].y,
          score,
        });
      }
    candidates.push(...options.sort((a, b) => b.score - a.score).slice(0, 4));
  });
  return candidates.sort((a, b) => b.score - a.score).slice(0, 44);
}

function intersect(a: Lines, b: Lines, i: number, j: number): Point {
  const det = a.x * b.y - b.x * a.y,
    u = a.start + i * a.pitch,
    v = b.start + j * b.pitch;
  return { x: (u * b.y - v * a.y) / det, y: (v * a.x - u * b.x) / det };
}

function readFace(n: number, w: number, colours: Int8Array, corners: Point[]): Face {
  const [a, b, c, d] = corners,
    cells: number[] = [],
    counts = new Uint8Array(6);
  let quality = 0;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      counts.fill(0);
      for (let row = -1; row <= 1; row++)
        for (let col = -1; col <= 1; col++) {
          const u = (i + 0.5 + col * 0.29) / n,
            v = (j + 0.5 + row * 0.29) / n;
          const x = Math.round((a.x * (1 - u) + b.x * u) * (1 - v) + (d.x * (1 - u) + c.x * u) * v);
          const y = Math.round((a.y * (1 - u) + b.y * u) * (1 - v) + (d.y * (1 - u) + c.y * u) * v);
          const label = colours[y * w + x];
          if (x >= 0 && x < w && label >= 0) counts[label]++;
        }
      let top = 0;
      for (let k = 1; k < 6; k++) if (counts[k] > counts[top]) top = k;
      const reliable = counts[top] >= 5;
      cells.push(reliable ? top : -1);
      if (reliable) quality += (counts[top] / 9) ** 2;
    }
  return { cells, corners, quality: quality / (n * n) };
}

export function readCorners(frame: Pixels, n: number, corners: Point[]) {
  return readFace(n, frame.width, segment(frame).colours, corners);
}

export function detect(frame: Pixels, n: number, time: number): Observation {
  const { box, colours } = segment(frame);
  const faces: Face[] = [];
  if (!box || !n) return { time, box, faces };
  const lines = gridLines(frame, box, n);
  const hypotheses: { face: Face; score: number; center: Point }[] = [];
  for (let i = 0; i < lines.length; i++)
    for (let j = i + 1; j < lines.length; j++) {
      let a = lines[i],
        b = lines[j];
      const det = a.x * b.y - b.x * a.y;
      if (Math.abs(det) < 0.56 || Math.max(a.pitch / b.pitch, b.pitch / a.pitch) > 2.4) continue;
      if (det < 0) [a, b] = [b, a];
      const center = intersect(a, b, n / 2, n / 2);
      if (center.x < box.x || center.x > box.x + box.w || center.y < box.y || center.y > box.y + box.h) continue;
      const corners = [intersect(a, b, 0, 0), intersect(a, b, n, 0), intersect(a, b, n, n), intersect(a, b, 0, n)];
      if (
        corners.some(
          (p) =>
            p.x < box.x - box.w * 0.23 ||
            p.x > box.x + box.w * 1.23 ||
            p.y < box.y - box.h * 0.23 ||
            p.y > box.y + box.h * 1.23,
        )
      )
        continue;
      const face = readFace(n, frame.width, colours, corners);
      if (face.quality < 0.39) continue;
      let transitions = 0;
      face.cells.forEach((v, k, arr) => {
        if (v < 0) return;
        if (k % n && arr[k - 1] >= 0 && arr[k - 1] !== v) transitions++;
        if (k >= n && arr[k - n] >= 0 && arr[k - n] !== v) transitions++;
      });
      const score =
        face.quality * (0.75 + (0.25 * Math.min(a.score, b.score)) / lines[0].score) + (transitions / (n * n)) * 0.1;
      hypotheses.push({ face, score, center });
    }
  // A single tile or a sub-grid inside a face is often as saturated as a
  // second face. Counting it twice can make a valid turn look impossible.
  const inside = (p: Point, face: Face) =>
    face.corners.every((a, i, corners) => {
      const b = corners[(i + 1) % 4];
      return (b.x - a.x) * (p.y - a.y) >= (b.y - a.y) * (p.x - a.x);
    });
  const centers: Point[] = [];
  for (const h of hypotheses.sort((a, b) => b.score - a.score)) {
    if (
      centers.some(
        (p, i) =>
          inside(p, h.face) ||
          inside(h.center, faces[i]) ||
          Math.hypot(p.x - h.center.x, p.y - h.center.y) < Math.max(box.w, box.h) * 0.37,
      )
    )
      continue;
    centers.push(h.center);
    faces.push(h.face);
    if (faces.length === 3) break;
  }
  return { time, box, faces };
}

// A small high-contrast subset of a large face can look like a 2×2.
// Prefer grids that explain more of the detected puzzle, across several views.
export function estimateSize(frames: Pixels[]) {
  const scores = [2, 3, 4, 5, 6, 7]
    .map((n) => {
      const values = frames
        .map((frame) => {
          const { box, faces } = detect(frame, n, 0),
            face = faces[0];
          if (!box || !face || face.quality < 0.56) return 0;
          const colours = new Set(face.cells.filter((c) => c >= 0)).size;
          if (colours < Math.min(3, n)) return 0;
          const area =
            Math.abs(face.corners.reduce((sum, p, i, a) => sum + p.x * a[(i + 1) % 4].y - p.y * a[(i + 1) % 4].x, 0)) /
            2;
          return (
            face.quality ** 2 *
            Math.min(1, Math.sqrt(area / (box.w * box.h))) *
            Math.min(1, colours / Math.min(5, n * n))
          );
        })
        .sort((a, b) => b - a);
      return { n, score: values.slice(0, 4).reduce((a, b) => a + b, 0) };
    })
    .sort((a, b) => b.score - a.score);
  return scores[0].score > 0.65 ? scores[0].n : 0;
}
