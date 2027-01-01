import {
  validRegion,
  gridTracker,
  consensusSize,
  estimateFrameSize,
  type Box,
  type Observation,
  type Pixels,
} from "./vision";
import { pictureBand, stableBand } from "./contentBand";
import { activity } from "./solveMotion";
import { createConverter } from "./opencv";
import { handMotion, markOcclusion } from "./motion";
import { handDetector, handsAtCube } from "./hands";
import { flowTracker } from "./flow";
import { paint, type Scene, type Renderer } from "./overlay";
import { finishFrames } from "./finish";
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

// Both decoders and the overlay use the same source-relative edges.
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

// An MP4 edit list can leave decode-only preroll at negative PTS. It is
// needed for inter-frame decoding, but is not part of the player's timeline.
// Use the same origin for packet navigation, dense scans and sparse probes.
export function presentationTimes(packets: Iterable<number>) {
  const sorted = [...new Set(packets)].filter(Number.isFinite).sort((a, b) => a - b);
  const origin = Math.max(0, sorted[0] ?? 0);
  return sorted.filter(time => time >= origin).map(time => time - origin);
}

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
    const times: number[] = [];
    for await (const packet of sink.packets(undefined, undefined, { metadataOnly: true })) {
      signal.throwIfAborted();
      times.push(packet.timestamp);
    }
    return presentationTimes(times);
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
  const { Input, BlobSource, ALL_FORMATS, CanvasSink, VideoSampleSink } = await import("mediabunny");
  const input = new Input({ source: new BlobSource(source.file), formats: ALL_FORMATS });
  let count = 0;
  try {
    const track = await input.getPrimaryVideoTrack();
    if (track && (await track.canDecode())) {
      const first = Math.max(0, await track.getFirstTimestamp());
      const rect = { left: crop.x, top: crop.y, width: crop.w, height: crop.h };
      // At native scale the GPU's chroma smoothing moves sticker edges by
      // a pixel compared with CPU readback. Keep the unscaled analysis on
      // a single readback surface; never seek or resample the source PTS.
      if (((width === crop.w && height === crop.h) || width >= 960) && typeof OffscreenCanvas !== "undefined") {
        try {
          const ctx = new OffscreenCanvas(width, height).getContext("2d", { alpha: false, willReadFrequently: true });
          if (!ctx) throw Error("No CPU readback context");
          const native = new VideoSampleSink(track, { hardwareAcceleration: "prefer-software" });
          const decoded = times
            ? native.samplesAtTimestamps(times.map(t => first + t))
            : native.samples(first + from, first + to);
          let last = -Infinity;
          for await (const frame of decoded) {
            if (!frame) continue;
            try {
              signal.throwIfAborted();
              const time = frame.timestamp - first;
              if (!Number.isFinite(time) || time < from || time >= to || time <= last) continue;
              last = time;
              frame.drawWithFit(ctx, { fit: "fill", crop: rect });
              count++;
              yield { time, pixels: ctx.getImageData(0, 0, width, height), native: true };
            } finally {
              frame.close();
            }
          }
          if (count) return;
        } catch (error) {
          // Some platforms only provide a hardware decoder for this codec.
          if (count || signal.aborted) throw error;
        }
      }
      const sink = new CanvasSink(track, {
        width,
        height,
        fit: "fill",
        poolSize: 2,
        crop: rect,
      });
      // Sequential decode preserves fast turns, including in long compilations.
      // Sparse requests are used for order detection and diagnostic stills.
      const decoded = times
        ? sink.canvasesAtTimestamps(times.map((t) => first + t))
        : sink.canvases(first + from, first + to);
      let last = -Infinity;
      for await (const frame of decoded) {
        signal.throwIfAborted();
        if (!frame) continue;
        const time = frame.timestamp - first;
        if (!Number.isFinite(time) || time < from || time >= to || time <= last) continue;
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

// An independent decoder keeps the player paused on the user's chosen frame.
// Match by original PTS, not yield order: a skipped frame must never shift a
// red warning onto its neighbour. Seek-only scans use the same fallback again.
export async function captureStills(
  source: Source, scan: Scan, samples: Observation[], crop: Box, signal: AbortSignal,
) {
  const scale = 320 / Math.max(crop.w, crop.h);
  const window = {
    crop, width: Math.max(1, Math.round(crop.w * scale)), height: Math.max(1, Math.round(crop.h * scale)),
    from: 0, to: source.duration,
  };
  const times = samples.map(s => s.time);
  const native = scan.frameTimes?.length === scan.samples.length;
  // Request just inside each frame so timestamp rounding cannot select its predecessor.
  const probes = times.map((time, i) => time + Math.min(0.0001, ((times[i + 1] ?? source.duration) - time) / 2));
  const stream = native ? frames(source, probes, window, signal) : seekFrames(source, times, window, signal);
  const stills = new Map<number, ImageData>();
  for await (const frame of stream) {
    if (native && !frame.native) throw Error("Cannot verify captured frame timestamps");
    stills.set(frame.time, frame.pixels);
  }
  return times.map(time => {
    const pixels = stills.get(time);
    if (!pixels) throw Error("Missing captured frame");
    return pixels;
  });
}

export async function scan(
  source: Source,
  size: number | null,
  signal: AbortSignal,
  progress: Progress,
  { region, from = 0, to = source.duration, handModel, onPreview }: ScanOptions = {},
): Promise<Scan> {
  if (!(from >= 0 && to > from && to <= source.duration + 0.001)) throw Error("Invalid scan interval");
  if (size !== 0 && !region && source.height > source.width) {
    const height = Math.min(source.height, 1440);
    const times = Array.from({ length: 5 }, (_, i) => from + ((i + 0.5) * (to - from)) / 5);
    const bands = [];
    const full = { from, to, width: 128, height, crop: sourceBox(source) };
    for await (const { pixels } of frames(source, times, full, signal)) bands.push(pictureBand(pixels));
    region = stableBand(bands, height);
  }
  const crop = sourceBox(source, region);
  // A distant cube in a wide UHD view can lose the entire end row of
  // the foreshortened top face at 640px. Retain a quarter of the source.
  const maxEdge = crop.w >= 3000 && crop.w > crop.h ? 960 : source.height > source.width && crop.w > crop.h ? 720 : 640;
  const scale = Math.min(1, maxEdge / Math.max(crop.w, crop.h));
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
      const first = Math.min(duration, 15);
      const votes: number[] = [];
      detector = handDetector(width, height, signal, handModel, 3);
      // Keep the short-clip fast path. If it sees only a title, a covered
      // puzzle or a solved warm-up cube, sample the remaining timeline too.
      // Limit work for long compilations; never count the same picture twice.
      let previousProbe = -Infinity;
      for (const [offset, span, count, base, weight] of [
        [0, first, Math.ceil(first * 5), 0, 5],
        [first, duration - first, Math.min(180, Math.ceil((duration - first) * 2)), 5, 5],
      ]) {
        if (!count || consensusSize(votes)) break;
        const times = Array.from({ length: count }, (_, i) => from + offset + i * span / count);
        let seen = 0;
        for await (const { pixels, time } of frames(source, times, window, signal)) {
          if (time <= previousProbe) continue;
          previousProbe = time;
          const pendingHands = detector.detect(pixels, time);
          const hsv = converter?.hsv(pixels);
          votes.push(estimateFrameSize({ width, height, data: pixels.data, hsv, hands: await pendingHands }));
          await report(base + weight * ++seen / count);
        }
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
    const trackGrid = gridTracker(n, true, samples);
    const trackFlow = flowTracker(width, height, n);
    detector = handDetector(width, height, signal, handModel, n === 3 ? 3 : 2);
    for await (const { pixels, time, native } of frames(source, null, window, signal)) {
      if (native) frameTimes.push(time);
      const pendingHands = detector.detect(pixels, time);
      const hsv = converter?.hsv(pixels);
      const movement = previous ? activity(previous, pixels) : undefined;
      const hands = await pendingHands;
      const sample = trackGrid({ width, height, data: pixels.data, hsv }, time, hands, (movement?.upper ?? 0) >= 0.65);
      const before = samples.at(-1); // first contact can refine the preceding grid
      if (hands) {
        sample.hands = handsAtCube(hands, sample.box);
        markOcclusion(pixels, sample, n);
      }
      const motion = trackFlow(pixels, sample, previous, before);
      if (previous && before) {
        if (motion?.flow) before.flow = motion.flow;
        if (motion?.stroke) before.stroke = motion.stroke;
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
    EncodedPacketSink,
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
    let trim, lastTimestamp: number | undefined;
    if (intro || scene.finish) {
      const video = await input.getPrimaryVideoTrack();
      if (!video) throw Error("No video track");
      // Match the converter's normal origin, including files whose first
      // timestamp is positive. Shift all tracks together for the title.
      const start = Math.max(0, await input.getFirstTimestamp(audio ? [video, audio] : [video]));
      if (intro) trim = { start: start - intro };
      if (scene.finish) {
        // Find the last presentation timestamp, not the last decode-order
        // packet or the audio track's end. WebCodecs rounds to microseconds.
        const last = await new EncodedPacketSink(video).getPacket(Infinity, { metadataOnly: true });
        if (last) lastTimestamp = last.timestamp - start;
      }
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
          const time = sample.timestamp - intro;
          const draw = (x: number, y: number, w: number, h: number) => sample.draw(c, x, y, w, h);
          const last = lastTimestamp !== undefined && Math.abs(time - lastTimestamp) < 2e-6;
          const frames = scene.finish && finishFrames(scene.finish, time, sample.duration, last);
          if (frames) {
            const samples = titles ?? [];
            for (const { timestamp, duration, renderTime } of frames) {
              paint(c, scene, renderTime, renderer, draw);
              samples.push(new VideoSample(canvas, { timestamp: intro + timestamp, duration }));
            }
            return samples;
          }
          paint(c, scene, time, renderer, draw);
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
