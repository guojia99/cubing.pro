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
import { handMotion, markOcclusion } from "./motion";
import { handDetector } from "./hands";
import { flowTracker } from "./flow";
import { paint, type Scene, type Renderer } from "./overlay";
import { pageSeconds, paintTitle } from "./replay";

export type Scan = {
  width: number;
  height: number;
  samples: Observation[];
  size: number;
  region?: Box;
  // Kept separate from editable observations. An empty list means that
  // native presentation timestamps could not be verified.
  frameTimes?: number[];
};
export type Source = { file: File; url: string; duration: number; width: number; height: number };
type Progress = (value: number) => void;
export type ScanOptions = {
  region?: Box;
  from?: number;
  to?: number;
  handModel?: Uint8Array;
  onPreview?: (snapshot: Scan, progress: number) => void;
};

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
      // Sparse requests are used only for order detection.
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
  size: number | null,
  signal: AbortSignal,
  progress: Progress,
  { region, from = 0, to = source.duration, handModel, onPreview }: ScanOptions = {},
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
  if (size !== null && (!Number.isInteger(size) || size < 2 || size > 7)) throw Error("Unsupported cube size");
  const converter = await createConverter(width, height).catch(() => undefined);
  let detector: ReturnType<typeof handDetector> | undefined;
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
      const votes: number[] = [];
      detector = handDetector(width, height, signal, handModel);
      for await (const { pixels, time } of frames(source, times, window, signal)) {
        const pendingHands = detector.detect(pixels, time);
        const hsv = converter?.hsv(pixels);
        votes.push(estimateFrameSize({ width, height, data: pixels.data, hsv, hands: await pendingHands }));
        await report((10 * votes.length) / times.length);
      }
      // The video model requires monotonic timestamps. The dense scan
      // restarts at the beginning and must not inherit the probe's tracks.
      detector.dispose();
      detector = undefined;
      if (!votes.length) throw Error("No readable frames");
      size = consensusSize(votes);
      if (!size) return { width, height, samples, size, region };
    }
    const n = size;
    const frameTimes: number[] = [];
    let lastPreview = -1;
    let previous: Pixels | undefined;
    const trackGrid = gridTracker(n);
    const trackFlow = flowTracker(width, height, n);
    detector = handDetector(width, height, signal, handModel);
    for await (const { pixels, time, native } of frames(source, null, window, signal)) {
      if (native) frameTimes.push(time);
      const pendingHands = detector.detect(pixels, time);
      const before = samples.at(-1);
      const flow = trackFlow(pixels, time, before);
      if (before && flow) before.flow = flow;
      const hsv = converter?.hsv(pixels);
      const movement = previous ? activity(previous, pixels) : undefined;
      const hands = await pendingHands;
      const sample = trackGrid({ width, height, data: pixels.data, hsv }, time, hands);
      if (hands) {
        sample.hands = hands;
        markOcclusion(pixels, sample, n);
      }
      if (previous && before) {
        sample.activity = movement;
        before.contacts = handMotion(previous, before, pixels, sample, n);
        before.contactTime = time;
      }
      previous = pixels;
      samples.push(sample);
      const percent = (probing ? 10 : 0) + Math.min(1, (time - from) / duration) * (probing ? 90 : 100);
      if (onPreview && (Math.floor(percent) > lastPreview || (before?.hands && !sample.hands))) {
        // Only the last observation will still receive motion from the next frame.
        // Limit snapshots to one per percent, never feed partial scans into recognition.
        lastPreview = Math.floor(percent);
        const snapshot = samples.slice();
        snapshot[snapshot.length - 1] = { ...sample };
        onPreview({ width, height, samples: snapshot, frameTimes: frameTimes.slice(), size: n, region }, lastPreview);
      }
      await report(percent);
    }
    if (!samples.length) throw Error("No readable frames");
    return { width, height, samples, frameTimes, size: n, region };
  } finally {
    detector?.dispose();
    converter?.dispose();
  }
}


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
    VideoSample,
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
  const intro = scene.replay?.duration ?? 0;
  let firstFrame = true;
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
    const audio = keepAudio ? await input.getPrimaryAudioTrack() : null;
    let trim;
    if (intro) {
      const video = await input.getPrimaryVideoTrack();
      if (!video) throw Error("No video track");
      // Match the converter's normal origin, including files whose first
      // timestamp is positive. Shift all tracks together for the title.
      const start = Math.max(0, await input.getFirstTimestamp(audio ? [video, audio] : [video]));
      trim = { start: start - intro };
    }
    const conversion = await Conversion.init({
      input,
      output,
      tracks: "primary",
      trim,
      audio: { discard: !keepAudio },
      video: {
        codec,
        bitrate,
        forceTranscode: true,
        allowTransformationMetadata: false,
        processedWidth: width,
        processedHeight: height,
        process(sample) {
          if (intro && sample.timestamp < intro) {
            const duration = sample.timestamp + sample.duration - intro;
            if (duration <= 0) return null;
            sample.setTimestamp(intro);
            sample.setDuration(duration);
          }
          const titles = firstFrame && scene.replay
            ? scene.replay.pages.map((_, i) => {
                paintTitle(c, scene, renderer, i);
                return new VideoSample(canvas, { timestamp: i * pageSeconds, duration: pageSeconds });
              })
            : undefined;
          firstFrame = false;
          paint(c, scene, sample.timestamp - intro, renderer, (x, y, w, h) => sample.draw(c, x, y, w, h));
          if (titles) return [...titles, canvas];
          return canvas;
        },
      },
    });
    if (!conversion.isValid || !conversion.utilizedTracks.some((t) => t.isVideoTrack())) throw Error("Cannot convert");
    if (audio && !conversion.utilizedTracks.some((t) => t.isAudioTrack())) throw Error("audio");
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
      source.file.name.replace(/\.[^.]*$/, "") + `-${scene.replay ? "replay-3d" : "review"}.${mp4 ? "mp4" : "webm"}`,
    );
  } finally {
    input.dispose();
  }
}
