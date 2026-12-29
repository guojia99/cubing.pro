import type { Story } from "./charts";
import { audioSettings, loadMusic, musicChunk, MusicError, type MusicChoice } from "./music";
import { duration, frame, poster, videoSizes, type VideoFormat } from "./story";

export function save(blob: Blob, filename: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

export async function downloadStory(s: Story, kind: "image" | VideoFormat, signal: AbortSignal, progress: (value: number) => void,
  music: MusicChoice = "noMusic") {
  await document.fonts.ready;
  signal.throwIfAborted();
  const suffix = [s.opening?.event.event_id, s.opening?.group].filter(Boolean).join("-");
  const name = `CubingPro-${s.report.wca_id}-${s.p.career ? "career-" : ""}${s.range.replace("–", "-")}${suffix ? `-${suffix}` : ""}`;
  if (kind === "image") {
    const blob = await new Promise<Blob | null>((resolve) => poster(s).toBlob(resolve, "image/png"));
    if (!blob) throw Error("PNG encoding failed");
    signal.throwIfAborted();
    save(blob, `${name}.png`);
    return;
  }
  const { Output, BufferTarget, CanvasSource, AudioBufferSource, Mp4OutputFormat, WebMOutputFormat,
    getFirstEncodableVideoCodec, canEncodeAudio } = await import("mediabunny");
  const canvas = document.createElement("canvas");
  const { width, height } = videoSizes[kind], fps = 24;
  canvas.width = width; canvas.height = height;
  const c = canvas.getContext("2d", { alpha: false })!;
  // Prefer H.264 + AAC. Some browsers can encode H.264 but only offer Opus for audio.
  const sound = music !== "noMusic";
  const allowMp4 = !sound || await canEncodeAudio("aac", audioSettings);
  const codec = await getFirstEncodableVideoCodec(allowMp4 ? ["avc", "vp9", "vp8"] : ["vp9", "vp8"],
    { width, height, bitrate: 5_000_000 });
  if (sound && (!codec || (codec !== "avc" && !await canEncodeAudio("opus", audioSettings)))) throw new MusicError();
  if (!codec) throw Error("No video encoder");
  const mp4 = codec === "avc";
  const frames = Math.round(duration(s) * fps), seconds = frames / fps;
  const samples = sound ? await loadMusic(music, signal) : null;
  signal.throwIfAborted();
  const target = new BufferTarget();
  const output = new Output({ format: mp4 ? new Mp4OutputFormat() : new WebMOutputFormat(), target });
  const source = new CanvasSource(canvas, { codec, bitrate: 5_000_000 });
  output.addVideoTrack(source, { frameRate: fps });
  const audio = samples && new AudioBufferSource({ codec: mp4 ? "aac" : "opus", bitrate: audioSettings.bitrate });
  if (audio) output.addAudioTrack(audio);
  try {
    await output.start();
    for (let i = 0; i < frames; i++) {
      signal.throwIfAborted();
      if (audio && samples && i % fps === 0) await audio.add(musicChunk(samples, i / fps, seconds));
      frame(c, s, i / fps);
      await source.add(i / fps, 1 / fps);
      if (i % 6 === 0) {
        progress(Math.floor(i * 100 / frames));
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
    source.close();
    audio?.close();
    await output.finalize();
  } catch (err) {
    await output.cancel().catch(() => {});
    throw err;
  }
  signal.throwIfAborted();
  save(new Blob([target.buffer!], { type: mp4 ? "video/mp4" : "video/webm" }), `${name}-${kind}.${mp4 ? "mp4" : "webm"}`);
}
