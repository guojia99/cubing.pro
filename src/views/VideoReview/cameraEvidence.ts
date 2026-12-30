import type { Box, Face, Observation, Point } from "./vision";
import { checkFrameRate } from "./frameRate";
import type { Failure } from "./recognition";
import { sourceBox, type Scan, type Source } from "./media";
import { readEvidence } from "./alignment";

export type CameraFrame = Observation & {
  aligned: number;
  visible: boolean;
  clear: boolean;
  interference: boolean;
};

type Quad = Face & { area: number; sharpness: number };
type RawFace = [score: number, edgeContrast: number, cells: number[], xy: number[]];
export type CameraEvidence = {
  schema: "cube-camera/1";
  sha256: string;
  width: number;
  height: number;
  region: number[] | null;
  frames: [number, number, RawFace[]][];
};

const valid = (v: number, max: number) => Number.isInteger(v) && v >= 0 && v <= max;

function readQuad(raw: RawFace, width: number, height: number): Quad {
  const [quality, sharpness, cells, xy] = raw;
  if (
    raw.length !== 4 ||
    !Number.isFinite(quality) ||
    quality < 0 ||
    quality > 1 ||
    !valid(sharpness, 255) ||
    !Array.isArray(cells) ||
    cells.length !== 9 ||
    !cells.every((v) => v === -1 || valid(v, 5)) ||
    !Array.isArray(xy) ||
    xy.length !== 8 ||
    !xy.every((v, i) => valid(v, i % 2 ? height : width))
  )
    throw Error("Bad face measurement");
  const corners = [0, 2, 4, 6].map((i) => ({ x: xy[i], y: xy[i + 1] }));
  let area = 0;
  for (const [i, a] of corners.entries()) {
    const b = corners[(i + 1) % 4],
      c = corners[(i + 2) % 4];
    if ((b.x - a.x) * (c.y - b.y) < (b.y - a.y) * (c.x - b.x)) area = -Infinity;
    area += a.x * b.y - a.y * b.x;
  }
  return { quality, sharpness, cells, corners, area: area / 2 };
}

const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;

// The model snaps shared endpoints. The renderer's side faces have their
// first row running backwards along that edge, independent of camera roll.
function neighbour(front: Face, other: Face) {
  for (const [edge, a] of front.corners.entries()) {
    const b = front.corners[(edge + 1) % 4];
    const offset = other.corners.findIndex((p) => same(b, p));
    if (offset < 0 || !same(a, other.corners[(offset + 1) % 4])) continue;
    let cells = other.cells;
    for (let r = 0; r < offset; r++) cells = [2, 5, 8, 1, 4, 7, 0, 3, 6].map((k) => cells[k]);
    return { ...other, edge, cells, corners: other.corners.map((_, i, pts) => pts[(i + offset) % 4]) };
  }
}

export function cameraFrames(
  data: CameraEvidence,
  samples: Observation[],
  region?: Box,
  scan?: Pick<Scan, "width" | "height">,
): CameraFrame[] {
  const { width, height, frames } = data;
  const crop = region ? [region.x, region.y, region.w, region.h] : [0, 0, 1, 1];
  const roi = data.region ?? [0, 0, 1, 1];
  if (
    data.schema !== "cube-camera/1" ||
    !valid(width, 16384) ||
    !valid(height, 16384) ||
    Math.min(width, height) < 24 ||
    !Array.isArray(frames) ||
    !frames.length ||
    frames.length !== samples.length ||
    !Array.isArray(roi) ||
    roi.length !== 4 ||
    !roi.every((n, k) => Number.isFinite(n) && Math.abs(n - crop[k]) < 1e-6)
  )
    throw Error("Wrong frame sequence or region");
  let last: Point | undefined;
  return frames.map((row, i) => {
    if (!Array.isArray(row) || row.length !== 3) throw Error("Bad camera row");
    const [pts, aligned, raw] = row;
    const time = samples[i].time;
    if (
      !Number.isFinite(time) ||
      !Number.isFinite(pts) ||
      Math.abs(pts - time) > 0.001 ||
      (i && pts <= frames[i - 1][0]) ||
      !Number.isFinite(aligned) ||
      aligned < 0 ||
      aligned > 1 ||
      !Array.isArray(raw) ||
      raw.length > 16
    )
      throw Error("Bad camera frame");
    const quads = raw
      .map((f) => readQuad(f, width, height))
      .filter((q) => q.quality >= 0.75 && q.area >= 144)
      .sort((a, b) => b.area - a.area);
    const faces: Face[] = [];
    const front = quads[0];
    const hands = samples[i].hands;
    if (!front) return { time, aligned, hands, faces, visible: false, clear: false, interference: false };
    faces.push(front);
    const span = Math.sqrt(front.area);
    let interference = false;
    for (const other of quads.slice(1)) {
      const side = neighbour(front, other);
      if (side && !faces.some((f) => f.edge != null && f.edge % 2 === side.edge % 2)) faces.push(side);
      // A partially turned layer can lose the common edge. Only a separate
      // cluster is evidence of a second object, never use it as a side face.
      else if (
        other.area > front.area * 0.2 &&
        other.corners.every((a) => front.corners.every((b) => Math.hypot(a.x - b.x, a.y - b.y) > 0.45 * span))
      )
        interference = true;
    }
    const pts2d = quads.flatMap((f) => f.corners);
    const xs = pts2d.map((p) => p.x),
      ys = pts2d.map((p) => p.y);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2,
      cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    if (last && Math.hypot(cx - last.x, cy - last.y) > span * 0.85) interference = true;
    last = { x: cx, y: cy };
    const visible = !interference && pts2d.every(({ x, y }) => x > 1 && y > 1 && x < width - 1 && y < height - 1);
    const count = faces.reduce((n, f) => n + f.cells.filter((c) => c >= 0).length, 0);
    const clear = visible && span >= 72 && front.sharpness >= 45 && count >= 5;
    // Hands and the preview use scan pixels, not native source pixels.
    if (scan)
      for (const f of faces)
        f.corners = f.corners.map(({ x, y }) => ({ x: (x * scan.width) / width, y: (y * scan.height) / height }));
    return { time, aligned, faces, hands, visible, clear, interference };
  });
}

export async function readCamera(input: File, source: Pick<Source, "file" | "width" | "height">, scan: Scan) {
  const { samples, frameTimes, region } = scan;
  const data = await readEvidence(input, source.file, samples);
  const crop = sourceBox(source, region);
  if (
    scan.size !== 3 ||
    data.width !== crop.w ||
    data.height !== crop.h ||
    frameTimes?.length !== samples.length ||
    frameTimes.some((t, i) => t !== samples[i].time)
  )
    throw Error("Expected full native 3x3 scan");
  return cameraFrames(data, samples, region, scan);
}

export function cameraQuality(event: string, frames: CameraFrame[], range: { start: number; end: number }) {
  const rate = checkFrameRate(
    event,
    frames.map((f) => f.time),
    range,
  );
  let total = 0,
    visible = 0,
    clear = 0,
    interference = 0,
    run = 0,
    longest = 0;
  let visibleTime = 0;
  const duration = range.end - range.start;
  for (const [i, f] of frames.entries()) {
    // A selection may start partway through an occluded frame. Charge only
    // its overlap, but count that frame once in the frame-based check too.
    const next = frames[i + 1]?.time ?? f.time + 1 / (rate.fps || 60);
    const elapsed = Math.min(range.end, next) - Math.max(range.start, f.time);
    if (elapsed <= 0) continue;
    total++;
    if (f.visible) {
      visible++;
      visibleTime += elapsed;
    }
    if (f.clear) clear++;
    if (f.interference) interference++;
    run = f.interference ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  const coverage = total && duration > 0 ? Math.min(visible / total, visibleTime / duration) : 0;
  const failure: Failure | undefined =
    rate.failure ??
    (longest >= 3 || interference > total * 0.01
      ? "interference"
      : coverage + 1e-8 < 0.98
        ? "visibility"
        : clear < total * 0.7
          ? "clarity"
          : undefined);
  return { rate, visible, total, clear, interference, coverage, failure };
}
