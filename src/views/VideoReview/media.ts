import { detect, estimateSize, type Observation, type Pixels } from "./vision";
import { handMotion } from "./motion";
import { paint, type Scene, type Renderer } from "./overlay";

export type Scan = { width: number; height: number; samples: Observation[]; size: number };
export type Source = { file: File; url: string; duration: number; width: number; height: number };
type Progress = (value: number) => void;

// Fallback for browsers that can play the source in a video element but lack
// WebCodecs support for its container or codec. Never upload the file.
async function* seekFrames(source: Source, times: number[], width: number, height: number, signal: AbortSignal) {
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
      ctx.drawImage(v, 0, 0, width, height);
      yield { time, pixels: ctx.getImageData(0, 0, width, height) };
    }
  } finally {
    v.removeAttribute("src");
    v.load();
  }
}

async function* frames(source: Source, times: number[], width: number, height: number, signal: AbortSignal) {
  const { Input, BlobSource, ALL_FORMATS, CanvasSink } = await import("mediabunny");
  const input = new Input({ source: new BlobSource(source.file), formats: ALL_FORMATS });
  let count = 0;
  try {
    const track = await input.getPrimaryVideoTrack();
    if (track && (await track.canDecode())) {
      const sink = new CanvasSink(track, { width, height, fit: "fill", poolSize: 2 });
      const first = await track.getFirstTimestamp();
      for await (const frame of sink.canvasesAtTimestamps(times.map((t) => first + t))) {
        signal.throwIfAborted();
        const time = times[count++];
        if (frame) yield { time, pixels: frame.canvas.getContext("2d")!.getImageData(0, 0, width, height) };
      }
      if (count) return;
    }
  } catch (error) {
    if (count || signal.aborted) throw error;
  } finally {
    input.dispose();
  }
  yield* seekFrames(source, times, width, height, signal);
}

export async function scan(
  source: Source,
  size: number | null,
  signal: AbortSignal,
  progress: Progress,
): Promise<Scan> {
  const scale = Math.min(1, 640 / Math.max(source.width, source.height));
  const width = Math.max(1, Math.round(source.width * scale)),
    height = Math.max(1, Math.round(source.height * scale));
  const samples: Observation[] = [];
  if (size === 0) return { size, width, height, samples };
  const count = Math.min(3600, Math.ceil(source.duration * 30));
  const times = Array.from({ length: count }, (_, i) => (i * source.duration) / count);
  const initial: { time: number; pixels: Pixels }[] = [];
  let previous: Pixels | undefined, prior: Observation | undefined;
  function record({ pixels, time }: { time: number; pixels: Pixels }, n: number) {
    const sample = detect(pixels, n, time, prior),
      before = samples.at(-1);
    if (previous && before && n) {
      before.contacts = handMotion(previous, before, pixels, sample, n);
      before.contactTime = time;
    }
    if (sample.faces[0]?.quality >= 0.56) prior = sample;
    previous = pixels;
    samples.push(sample);
  }
  let last = 0;
  for await (const frame of frames(source, times, width, height, signal)) {
    if (size === null) {
      initial.push(frame);
      if (initial.length < Math.min(60, count)) continue;
      size = estimateSize(initial.filter((_, i) => i % 7 === 0).map((f) => f.pixels));
      for (const f of initial) record(f, size);
      initial.length = 0;
      // Retry if the first window only showed a title or an empty mat.
      if (!size) size = null;
    } else record(frame, size);
    if (performance.now() - last > 70) {
      progress(Math.round((samples.length / count) * 100));
      await new Promise((r) => setTimeout(r, 0));
      last = performance.now();
    }
  }
  for (const f of initial) record(f, size ?? 0);
  if (!samples.length) throw Error("No readable frames");
  return { width, height, samples, size: size ?? 0 };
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
