import type { CrossCheck } from "./turnEvidence";
import { frameIndex, type RateCheck } from "./frameRate";
import { gripContact } from "./hands";
import { nearest, type Recognition, type Range } from "./recognition";
import type { CameraFrame } from "./cameraEvidence";
import type { CameraResult } from "./cameraSearch";
import type { Scan, Source } from "./media";
import type { Observation } from "./vision";
import type { Holding } from "./holding";

// Native PTS identifies the displayed frame, not the closest future frame.
// A partial scan must not lend its last pair of hands to unprocessed footage.
export function previewSample(scan: Scan | undefined, times: number[], time: number) {
  if (!scan?.samples.length) return;
  const native = scan.frameTimes;
  if (!native?.length || native.length !== scan.samples.length) return nearest(scan.samples, time);
  const pts = times[frameIndex(times, time)] ?? time;
  const i = frameIndex(native, pts);
  if (Math.abs(native[i] - pts) <= (times.length ? 0.00001 : 0.05)) return scan.samples[i];
}

// The overlay, sticker counter and occlusion warnings must use one fit.
// A weak or moving grid only locates individual stickers, not a rigid rim.
export function previewGrids(sample?: Observation) {
  const rigid = sample?.projection;
  const tracked = sample?.hypotheses?.[0];
  const best = tracked && tracked.score >= 3.5 && (!rigid || rigid.score < 5.5 || tracked.score >= rigid.score)
    ? tracked : rigid && rigid.score >= 5.5 ? rigid : undefined;
  if (!best) return { faces: sample?.faces ?? [], partial: false };
  const faces = best.faces.filter((f) => f.cells.some((c) => c >= 0) || f.occluded?.length);
  return { faces, partial: !!best.layer || best.score < 5.5 };
}

// Only markOcclusion's fingertip + foreground checks count. An unreadable
// sticker, a missing grid or a second fit of the same face is not evidence.
export function occludedCells(sample?: Observation) {
  return previewGrids(sample).faces.reduce((count, face) => count + (face.occluded?.length ?? 0), 0);
}

type Occlusion = { start: number; end: number; frames: number; peakTime: number; peakCells: number };

// A fingertip on a sticker is ordinary grip, not in itself a warning.
// Keep the raw mask for vision, and alert only on loss of usable evidence.
export function occlusionEvidence(sample: Observation) {
  const { faces } = previewGrids(sample);
  const primary = faces[0], blocked = primary?.occluded?.length ?? 0;
  if (!blocked) return;
  const area = primary.cells.length;
  const visible = faces.map((f) => f.cells.filter((c, i) => c >= 0 && !f.occluded?.includes(i)).length);
  const total = visible.reduce((a, b) => a + b, 0);
  const evidence = { blocked, area, readable: total };
  if (blocked >= area * 0.6 && total < area * 0.5) return { ...evidence, level: 2 };
  if (blocked < area * 0.2 || total >= area || visible[0] > area * 0.65) return { ...evidence, level: 0 };
  const { flow, hands, box } = sample;
  const supported = box && flow && flow.support >= 3 && flow.strength >= 0.03 &&
    flow.residual <= flow.strength * 0.75 && hands?.some((hand) => gripContact(hand, box));
  return { ...evidence, level: supported && total >= area * 0.5 ? 0 : 1 };
}

// Group only positive PTS. Short, partial hits do not survive debouncing;
// a near-total loss is flagged immediately, including on a single frame.
export function occlusionAlerts(samples: Observation[]) {
  const windows: Occlusion[] = [], times = new Set<number>();
  let group: Occlusion | undefined, hits: number[] = [], severe = false;
  function flush() {
    if (group && (severe || (group.frames >= 3 && group.end - group.start >= 0.14 - 1e-6))) {
      windows.push(group);
      for (const time of hits) times.add(time);
    }
    group = undefined;
    hits = [];
    severe = false;
  }
  for (const sample of samples) {
    const level = occlusionEvidence(sample)?.level;
    if (!level) continue;
    const { time } = sample, cells = occludedCells(sample);
    if (group && time - group.end > 0.12 + 1e-6) flush();
    group ??= { start: time, end: time, frames: 0, peakTime: time, peakCells: cells };
    group.end = time;
    group.frames++;
    if (cells > group.peakCells) {
      group.peakTime = time;
      group.peakCells = cells;
    }
    severe ||= level === 2;
    hits.push(time);
  }
  flush();
  return { windows, times };
}

export function occlusionWindows(samples: Observation[]) {
  return occlusionAlerts(samples).windows;
}

export function handStats(samples: Observation[], width: number, height: number) {
  let measured = 0,
    detected = 0,
    both = 0,
    bestScore = 0;
  let bestTime: number | undefined;
  for (const [i, { hands, time, box, faces }] of samples.entries()) {
    if (!hands) continue;
    measured++;
    if (!hands.length) continue;
    detected++;
    if (hands.length === 2) both++;
    // Prefer hands at the same puzzle over a widely separated bystander's hand.
    let score = Math.min(...hands.map((h) => h.span)) / Math.hypot(width, height);
    if (box) {
      const holding = hands.filter((h) => gripContact(h, box)).length;
      if (holding) score += 16 * holding + (faces[0]?.quality >= 0.56 ? 8 : 0);
    }
    for (const { id, points } of hands) {
      for (const { x, y } of points) if (x >= 0 && x < width && y >= 0 && y < height) score++;
      if (samples[i - 1]?.hands?.some((h) => h.id === id) && samples[i + 1]?.hands?.some((h) => h.id === id))
        score += 2;
    }
    if (hands.length === 2) {
      const [a, b] = hands.map((h) => h.points[9]);
      const separation = Math.hypot(a.x - b.x, a.y - b.y) / Math.max(hands[0].span, hands[1].span);
      score += 6 * Math.min(2, separation);
    }
    if (score > bestScore) {
      bestScore = score;
      bestTime = time;
    }
  }
  return { measured, detected, both, bestTime };
}

export type RunCode =
  | "start"
  | "probe"
  | "native"
  | "fallback"
  | "hand-ready"
  | "hand-unavailable"
  | "hand-lost"
  | "progress"
  | "complete"
  | "cancelled"
  | "scan-error";
export type RunEvent = { code: RunCode; elapsedMs: number; progress?: number; samples?: number; time?: number };
export type RecordEvent = (code: RunCode, data?: Partial<Omit<RunEvent, "code" | "elapsedMs">>) => void;

export type DiagnosticInput = {
  source: Source;
  event: string;
  fps: number | null;
  from: number;
  to: number;
  range: Range;
  firstTurn?: number;
  occlusions?: Occlusion[];
  rate: RateCheck;
  scan?: Scan;
  camera?: CameraFrame[];
  cameraReport?: CameraResult;
  corroborations?: CrossCheck[];
  recognition?: Recognition;
  holding?: Holding;
  manual: boolean;
  readable: number;
  events: RunEvent[];
  scanning: boolean;
};

function statusFor({ scanning, scan, events, manual, recognition, event, cameraReport }: DiagnosticInput) {
  if (scanning) return "scanning";
  if (!scan) return events.at(-1)?.code === "cancelled" ? "cancelled" : "failed";
  if (manual) return "manual";
  if (recognition) return recognition.failure ? "failed" : "verified";
  if (!scan.size) return event ? "manual-only" : "unknown-event";
  return cameraReport?.quality.failure ? "failed" : "waiting-for-scramble";
}

// Whitelist the downloadable values. A Scan can contain many MB of raw
// landmarks; a Source contains the private file, name and object URL.
export function analysisLog(input: DiagnosticInput) {
  const {
    source,
    event,
    fps,
    from,
    to,
    range,
    rate,
    scan,
    camera,
    cameraReport,
    recognition,
    readable,
    events,
    scanning,
  } = input;
  const hands = scan?.size ? handStats(camera ?? scan.samples, scan.width, scan.height) : undefined;
  const quality = cameraReport?.quality;
  const inRange = (f: CameraFrame, i: number, frames: CameraFrame[]) =>
    f.time < range.end && (frames[i + 1]?.time ?? f.time + 1 / (rate.fps || 60)) > range.start;
  const firstInterference = camera?.find((f, i, frames) => f.interference && inRange(f, i, frames))?.time;
  const firstMissing = camera?.find((f, i, frames) => !f.visible && !f.interference && inRange(f, i, frames))?.time;
  const status = statusFor(input);
  const steps = status === "verified" ? recognition!.moves : [];
  const byTime = new Map(cameraReport?.steps.map((s) => [s.time, s]));
  const holding = input.holding;
  const first = holding?.holds[0];
  return {
    schema: "cube-analysis-log/1",
    source: { width: source.width, height: source.height, duration: source.duration, fps },
    event,
    from,
    to,
    events,
    status,
    scan: scan && {
      width: scan.width,
      height: scan.height,
      region: scan.region,
      samples: scan.samples.length,
      nativeFrames: scan.frameTimes?.length ?? 0,
      hands,
      firstLayerTurn: input.firstTurn,
      occlusions: input.occlusions ?? occlusionWindows(scan.samples),
      // Diagnostic camera-relative hypotheses only. Do not serialize the
      // underlying observations, landmark coordinates or private source.
      gestureCandidates: input.corroborations?.map(({ before, after, move, frames, occluded, stickers, tip, inFlight }) => ({
        start: before.time, end: after.time, move, frames, occluded, tip,
        ...(inFlight && { inFlight }),
        stickers: stickers && { explained: stickers.explained, fixed: stickers.fixed, shared: stickers.shared },
      })),
      readable: scanning ? undefined : readable,
    },
    review:
      scan && !scanning
        ? {
            range,
            rate,
            quality,
            firstInterference,
            firstMissing,
            failure: recognition?.failure ?? quality?.failure,
            time: recognition?.time,
            visual: recognition?.visual,
            anchor: recognition && cameraReport?.anchor,
            windows: recognition && cameraReport?.windows,
            holding: first && {
              applied: !!holding?.replay,
              setup: holding?.replay?.setup,
              first: first.first,
              up: (first.visible ?? first.grip.colours)[1],
              front: (first.visible ?? first.grip.colours)[2],
              rotations: holding?.rotations,
            },
            steps: steps.map(({ time, move }) => ({
              time,
              move,
              inferred: byTime.get(time)?.inferred,
              gesture: byTime.get(time)?.gesture,
            })),
          }
        : undefined,
  };
}

export type AnalysisLog = ReturnType<typeof analysisLog>;
