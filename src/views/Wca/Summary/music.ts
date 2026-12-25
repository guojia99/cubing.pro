import { maxDuration } from "./settings";

// The two Ode to Joy cuts use the same CC0 recording. The sprint edit starts
// at the drum entrance (30.03 s) and fits ten beats to each four-second chapter.
const odeToJoy = {
  work: "L. van Beethoven · Op. 125", artist: "Ondrosik",
  source: "https://freemusicarchive.org/music/Ondrosik/back-to-the-roots/l-v-beethoven-symphony-no-9-ode-to-joy-electronic-cover/",
} as const;

export const tracks = [
  { id: "sprint", ...odeToJoy, work: `${odeToJoy.work} · 150 BPM` },
  { id: "waltz", work: "F. Chopin · Op. 69 No. 2", artist: "Ondrosik",
    source: "https://freemusicarchive.org/music/Ondrosik/back-to-the-roots/f-chopin-waltz-no-10-b-minor-op-69-no-2-electronic-cover/" },
  { id: "joy", ...odeToJoy },
] as const;

type Track = (typeof tracks)[number]["id"];
export type LocalMusic = { name: string; audio: AudioBuffer };
export type MusicChoice = Track | "noMusic" | LocalMusic;
export const musicUrl = (track: Track) => `/audio/summary/${track}.mp3`;
const fadeSeconds = 2;
export const musicGain = (remaining: number) => Math.max(0, Math.min(1, remaining / fadeSeconds));
export const audioSettings = { sampleRate: 48_000, numberOfChannels: 2, bitrate: 128_000 };
export class MusicError extends Error {}

export const maxMusicMB = 50, maxMusicMinutes = 10;
export class MusicSizeError extends MusicError {}

// Check the duration before expanding a compressed file into PCM. The object URL
// is only used to read metadata, never saved in the report or sent to the API.
async function checkLocalFile(file: File, signal: AbortSignal) {
  if (!file.size) throw new MusicError();
  if (file.size > maxMusicMB * 1024 * 1024) throw new MusicSizeError();
  const element = new Audio(), url = URL.createObjectURL(file);
  let abort: (() => void) | undefined;
  const timeout = setTimeout(() => abort?.(), 15_000);
  try {
    element.preload = "metadata";
    await new Promise<void>((resolve, reject) => {
      element.onloadedmetadata = () => resolve();
      element.onerror = () => reject(new MusicError());
      abort = () => reject(signal.reason ?? new MusicError());
      signal.addEventListener("abort", abort, { once: true });
      element.src = url;
    });
    if (!Number.isFinite(element.duration) || element.duration <= 0) throw new MusicError();
    if (element.duration > maxMusicMinutes * 60) throw new MusicSizeError();
  } finally {
    clearTimeout(timeout);
    if (abort) signal.removeEventListener("abort", abort);
    element.onloadedmetadata = element.onerror = null;
    element.removeAttribute("src");
    element.load();
    URL.revokeObjectURL(url);
  }
}

export async function readLocalMusic(file: File, signal: AbortSignal): Promise<LocalMusic> {
  signal.throwIfAborted();
  await checkLocalFile(file, signal);
  signal.throwIfAborted();
  const { numberOfChannels, sampleRate } = audioSettings;
  const bytes = await file.arrayBuffer();
  signal.throwIfAborted();
  const decoded = await new OfflineAudioContext(numberOfChannels, 1, sampleRate).decodeAudioData(bytes);
  signal.throwIfAborted();
  if (!decoded.length) throw new MusicError();
  // Retain at most one full recap, including the slowest playback setting.
  const length = Math.min(decoded.length, maxDuration * sampleRate);
  if (decoded.length === length && decoded.numberOfChannels === numberOfChannels) return { name: file.name, audio: decoded };
  const context = new OfflineAudioContext(numberOfChannels, length, sampleRate);
  const source = context.createBufferSource();
  source.buffer = decoded;
  source.connect(context.destination);
  source.start();
  const audio = await context.startRendering();
  signal.throwIfAborted();
  return { name: file.name, audio };
}

// The context clock continues across loop boundaries, including for very short clips.
export function playLocalMusic(audio: AudioBuffer, position: number, total: number, onError: () => void) {
  const context = new AudioContext();
  let source: AudioBufferSourceNode | undefined, start = 0;
  const seek = (seconds: number) => {
    source?.stop();
    const now = context.currentTime, remaining = total - seconds;
    start = now - seconds;
    if (remaining <= 0) return;
    const gain = context.createGain();
    gain.gain.setValueAtTime(musicGain(remaining), now);
    if (remaining > fadeSeconds) gain.gain.setValueAtTime(1, now + remaining - fadeSeconds);
    gain.gain.linearRampToValueAtTime(0, now + remaining);
    source = context.createBufferSource();
    source.buffer = audio;
    source.loop = true;
    source.connect(gain).connect(context.destination);
    source.start(now, seconds % audio.duration, remaining);
  };
  try { seek(position); }
  catch (error) { void context.close(); throw error; }
  void context.resume().catch(onError);
  return { seek, time: () => Math.min(total, context.currentTime - start), close: () => context.close() };
}

// Decode off the playback device so exporting a video never plays sound.
export async function loadMusic(track: Track | LocalMusic, signal: AbortSignal) {
  if (typeof track === "object") return track.audio;
  const { numberOfChannels, sampleRate } = audioSettings;
  try {
    const response = await fetch(musicUrl(track), { signal });
    if (!response.ok) throw Error(`Music HTTP ${response.status}`);
    const context = new OfflineAudioContext(numberOfChannels, 1, sampleRate);
    const audio = await context.decodeAudioData(await response.arrayBuffer());
    if (!audio.length || audio.numberOfChannels !== numberOfChannels) throw Error("Invalid music excerpt");
    return audio;
  } catch (cause) {
    signal.throwIfAborted();
    throw new MusicError("Cannot load music", { cause });
  }
}

export function fillMusicChannel(samples: Float32Array, source: Float32Array, sampleRate: number, start: number, total: number) {
  if (!source.length) throw new MusicError();
  let offset = Math.round(start * sampleRate) % source.length;
  for (let i = 0; i < samples.length;) {
    const count = Math.min(samples.length - i, source.length - offset);
    samples.set(source.subarray(offset, offset + count), i);
    i += count;
    offset = 0;
  }
  if (total - start - samples.length / sampleRate < fadeSeconds) {
    for (let i = 0; i < samples.length; i++) samples[i] *= musicGain(total - start - i / sampleRate);
  }
}

// Keep at most one extra second of PCM in memory and interleave it with video frames.
export function musicChunk(audio: AudioBuffer, start: number, total: number) {
  const { sampleRate, numberOfChannels } = audio;
  const length = Math.round(Math.min(1, total - start) * sampleRate);
  const chunk = new AudioBuffer({ length, sampleRate, numberOfChannels });
  for (let channel = 0; channel < numberOfChannels; channel++) {
    fillMusicChannel(chunk.getChannelData(channel), audio.getChannelData(channel), sampleRate, start, total);
  }
  return chunk;
}
