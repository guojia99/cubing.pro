import {
  validRegion,
  gridTracker,
  consensusSize,
  estimateFrameSize,
  type Box,
  type Observation,
  type Pixels,
} from "./vision";
import { activity } from "./solveMotion";
import { createConverter } from "./opencv";
import { detectClock, readableClock, repeatedClock } from "./clockVision";
import { handMotion } from "./motion";
import { paint, type Scene, type Renderer } from "./overlay";

export type Scan = {
  width: number;
  height: number;
  samples: Observation[];
  size: number;
  clock?: boolean;
  region?: Box;
  // Kept separate from editable observations. An empty list means that
  // native presentation timestamps could not be verified.
  frameTimes?: number[];
};
export type Source = { file: File; url: string; duration: number; width: number; height: number };
type Progress = (value: number) => void;
export type ScanOptions = { region?: Box; from?: number; to?: number };

// The user marks corners relative to the displayed source, independent of
// preview zoom or output framing. Both decoders use the same pixel edges.
export function sourceBox(source: Pick<Source, "width" | "height">, region?: Box): Box {
  const { width, height } = source;
  if (region === undefined) return { x: 0, y: 0, w: width, h: height };
  if (!validRegion(region)) throw Error("Invalid detection region");
  const x = Math.min(width - 1, Math.round(region.x * width)),
    y = Math.min(height - 1, Math.round(region.y * height));
  return {
    x,
    y,
    w: Math.max(1, Math.round((region.x + region.w) * width) - x),
    h: Math.max(1, Math.round((region.y + region.h) * height) - y),
  };
}

type DecodeWindow = { from: number; to: number; width: number; height: number; crop: Box };

// Read only packet headers for playback controls and the early source-rate
// display. B-frames may be stored out of presentation order. Automatic review
// separately checks the timestamps actually delivered by the decoder.
export async function sourceFrameTimes(file: File, signal: AbortSignal) {
  const { Input, BlobSource, ALL_FORMATS, EncodedPacketSink } = await import("mediabunny");
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) return [];
    const sink = new EncodedPacketSink(track);
    const times = new Set<number>();
    for await (const packet of sink.packets(undefined, undefined, { metadataOnly: true })) {
      signal.throwIfAborted();
      if (Number.isFinite(packet.timestamp)) times.add(packet.timestamp);
    }
    const sorted = Array.from(times).sort((a, b) => a - b);
    return sorted.map((time) => time - sorted[0]);
  } finally {
    input.dispose();
  }
}

// Fallback for browsers that can play the source in a video element but lack
// WebCodecs support for its container or codec. Never upload the file.
async function* seekFrames(
  source: Source,
  times: number[],
  { width, height, crop }: DecodeWindow,
  signal: AbortSignal,
) {
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.preload = "auto";
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const wait = (name: string) =>
    new Promise<void>((resolve, reject) => {
      signal.throwIfAborted();
      const success = () => {
        cleanup();
        resolve();
      };
      const fail = () => {
        cleanup();
        reject(Error("Cannot seek"));
      };
      const timer = setTimeout(fail, 12000);
      function cleanup() {
        clearTimeout(timer);
        v.removeEventListener(name, success);
        v.removeEventListener("error", fail);
        signal.removeEventListener("abort", fail);
      }
      v.addEventListener(name, success);
      v.addEventListener("error", fail);
      signal.addEventListener("abort", fail);
    });
  try {
    const ready = wait("loadeddata");
    v.src = source.url;
    await ready;
    for (const time of times) {
      signal.throwIfAborted();
      if (time) {
        const seek = wait("seeked");
        v.currentTime = time;
        await seek;
      }
      ctx.drawImage(v, crop.x, crop.y, crop.w, crop.h, 0, 0, width, height);
      yield { time, pixels: ctx.getImageData(0, 0, width, height), native: false };
    }
  } finally {
    v.removeAttribute("src");
    v.load();
  }
}

async function* frames(source: Source, times: number[] | null, window: DecodeWindow, signal: AbortSignal) {
  const { width, height, from, to, crop } = window;
  const { Input, BlobSource, ALL_FORMATS, CanvasSink } = await import("mediabunny");
  const input = new Input({ source: new BlobSource(source.file), formats: ALL_FORMATS });
  let count = 0;
  try {
    const track = await input.getPrimaryVideoTrack();
    if (track && (await track.canDecode())) {
      const sink = new CanvasSink(track, {
        width,
        height,
        fit: "fill",
        poolSize: 2,
        crop: { left: crop.x, top: crop.y, width: crop.w, height: crop.h },
      });
      const first = await track.getFirstTimestamp();
      // Sequential decode preserves fast turns, including in long compilations.
      // Sparse requests are used only for puzzle detection and Clock readings.
      const decoded = times
        ? sink.canvasesAtTimestamps(times.map((t) => first + t))
        : sink.canvases(first + from, first + to);
      let last = -Infinity;
      for await (const frame of decoded) {
        signal.throwIfAborted();
        if (!frame) continue;
        const time = Math.max(0, frame.timestamp - first);
        if (!Number.isFinite(time) || time <= last) continue;
        last = time;
        count++;
        yield { time, pixels: frame.canvas.getContext("2d")!.getImageData(0, 0, width, height), native: true };
      }
      if (count) return;
    }
  } catch (error) {
    if (count || signal.aborted) throw error;
  } finally {
    input.dispose();
  }
  // Seeking cannot prove the requested timestamps were distinct decoded
  // frames. Keep this path for scramble matching and manual review only.
  if (!times) {
    const count = Math.min(3600, Math.ceil((to - from) * 30));
    times = Array.from({ length: count }, (_, i) => from + (i * (to - from)) / count);
  }
  yield* seekFrames(source, times, window, signal);
}

export async function scan(
  source: Source,
  size: number | "clock" | null,
  signal: AbortSignal,
  progress: Progress,
  { region, from = 0, to = source.duration }: ScanOptions = {},
): Promise<Scan> {
  if (!(from >= 0 && to > from && to <= source.duration + 0.001)) throw Error("Invalid scan interval");
  const crop = sourceBox(source, region);
  const scale = Math.min(1, 640 / Math.max(crop.w, crop.h));
  const width = Math.max(1, Math.round(crop.w * scale)),
    height = Math.max(1, Math.round(crop.h * scale));
  const window = { width, height, crop, from, to };
  const duration = to - from;
  const samples: Observation[] = [];
  if (size === 0) return { size, width, height, samples, region };
  const converter = await createConverter(width, height).catch(() => undefined);
  try {
    signal.throwIfAborted();
    const probing = size === null;
    let last = 0;
    async function report(percent: number) {
      if (performance.now() - last <= 70) return;
      progress(Math.round(percent));
      await new Promise((r) => setTimeout(r, 0));
      last = performance.now();
    }
    if (size === null) {
      // Keep only votes, then decode from the beginning with the chosen order.
      // A title or empty mat must not discard early inspection evidence.
      const times = Array.from({ length: Math.ceil(Math.min(duration, 15) * 5) }, (_, i) => from + i / 5);
      const votes: number[] = [],
        readings: number[][] = [];
      for await (const { pixels, time } of frames(source, times, window, signal)) {
        const hsv = converter?.hsv(pixels);
        votes.push(estimateFrameSize({ width, height, data: pixels.data, hsv }));
        if (hsv) {
          const { dials } = detectClock(hsv, width, height, time);
          if (readableClock(dials)) readings.push(dials);
        }
        await report((10 * votes.length) / times.length);
      }
      if (!votes.length) throw Error("No readable frames");
      const order = consensusSize(votes);
      const isClock = repeatedClock(readings);
      size = isClock ? (order ? 0 : "clock") : order;
      if (!size) return { width, height, samples, size, region };
    }
    const n = size === "clock" ? 0 : size;
    if (!n && !converter) throw new ClockVisionUnavailable();
    const count = Math.min(3600, Math.ceil(duration * 10));
    const times = n ? null : Array.from({ length: count }, (_, i) => from + (i * duration) / count);
    const frameTimes: number[] = [];
    let previous: Pixels | undefined;
    const trackGrid = gridTracker(n);
    for await (const { pixels, time, native } of frames(source, times, window, signal)) {
      if (n && native) frameTimes.push(time);
      const hsv = converter?.hsv(pixels);
      const sample = n
        ? trackGrid({ width, height, data: pixels.data, hsv }, time)
        : detectClock(hsv!, width, height, time);
      const before = samples.at(-1);
      if (previous && before && n) {
        sample.activity = activity(previous, pixels);
        before.contacts = handMotion(previous, before, pixels, sample, n);
        before.contactTime = time;
      }
      previous = pixels;
      samples.push(sample);
      await report((probing ? 10 : 0) + Math.min(1, (time - from) / duration) * (probing ? 90 : 100));
    }
    if (!samples.length) throw Error("No readable frames");
    return { width, height, samples, frameTimes, size: n, clock: size === "clock", region };
  } finally {
    converter?.dispose();
  }
}

export class ClockVisionUnavailable extends Error {}

export function download(blob: Blob, filename: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

export async function exportVideo(
  source: Source,
  scene: Scene,
  renderer: Renderer,
  signal: AbortSignal,
  progress: Progress,
  keepAudio: boolean,
) {
  const {
    Conversion,
    Input,
    BlobSource,
    ALL_FORMATS,
    BufferTarget,
    Output,
    Mp4OutputFormat,
    WebMOutputFormat,
    getFirstEncodableVideoCodec,
  } = await import("mediabunny");
  const { width, height } = scene;
  const bitrate = 5_000_000;
  const codec = await getFirstEncodableVideoCodec(["avc", "vp9", "vp8"], { width, height, bitrate });
  if (!codec) throw Error("No encoder");
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext("2d", { alpha: false })!;
  const target = new BufferTarget(),
    mp4 = codec === "avc";
  const input = new Input({ source: new BlobSource(source.file), formats: ALL_FORMATS });
  try {
    const output = new Output({ format: mp4 ? new Mp4OutputFormat() : new WebMOutputFormat(), target });
    const conversion = await Conversion.init({
      input,
      output,
      tracks: "primary",
      audio: { discard: !keepAudio },
      video: {
        codec,
        bitrate,
        forceTranscode: true,
        allowTransformationMetadata: false,
        processedWidth: width,
        processedHeight: height,
        process(sample) {
          paint(c, scene, sample.timestamp, renderer, (x, y, w, h) => sample.draw(c, x, y, w, h));
          return canvas;
        },
      },
    });
    if (!conversion.isValid || !conversion.utilizedTracks.some((t) => t.isVideoTrack())) throw Error("Cannot convert");
    if (keepAudio && !conversion.utilizedTracks.some((t) => t.isAudioTrack()) && (await input.getPrimaryAudioTrack()))
      throw Error("audio");
    conversion.onProgress = (p) => progress(Math.round(p * 100));
    const cancel = () => {
      void conversion.cancel().catch(() => {});
    };
    signal.throwIfAborted();
    signal.addEventListener("abort", cancel, { once: true });
    try {
      await conversion.execute();
    } finally {
      signal.removeEventListener("abort", cancel);
    }
    signal.throwIfAborted();
    download(
      new Blob([target.buffer!], { type: mp4 ? "video/mp4" : "video/webm" }),
      source.file.name.replace(/\.[^.]*$/, "") + `-review.${mp4 ? "mp4" : "webm"}`,
    );
  } finally {
    input.dispose();
  }
}
