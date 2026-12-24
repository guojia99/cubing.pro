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
export type MusicChoice = Track | "noMusic";
export const musicUrl = (track: Track) => `/audio/summary/${track}.mp3`;
const fadeSeconds = 2;
export const musicGain = (remaining: number) => Math.max(0, Math.min(1, remaining / fadeSeconds));
export const audioSettings = { sampleRate: 48_000, numberOfChannels: 2, bitrate: 128_000 };
export class MusicError extends Error {}

// Decode off the playback device so exporting a video never plays sound.
export async function loadMusic(track: Track, seconds: number, signal: AbortSignal) {
  const { numberOfChannels, sampleRate } = audioSettings;
  try {
    const response = await fetch(musicUrl(track), { signal });
    if (!response.ok) throw Error(`Music HTTP ${response.status}`);
    const context = new OfflineAudioContext(numberOfChannels, 1, sampleRate);
    const audio = await context.decodeAudioData(await response.arrayBuffer());
    if (audio.duration < seconds || audio.numberOfChannels !== numberOfChannels) throw Error("Invalid music excerpt");
    return audio;
  } catch (cause) {
    signal.throwIfAborted();
    throw new MusicError("Cannot load music", { cause });
  }
}

// Keep at most one extra second of PCM in memory and interleave it with video frames.
export function musicChunk(audio: AudioBuffer, start: number, total: number) {
  const { sampleRate, numberOfChannels } = audio;
  const length = Math.round(Math.min(1, total - start) * sampleRate);
  const chunk = new AudioBuffer({ length, sampleRate, numberOfChannels });
  for (let channel = 0; channel < numberOfChannels; channel++) {
    const samples = chunk.getChannelData(channel);
    audio.copyFromChannel(samples, channel, start * sampleRate);
    if (total - start - chunk.duration < fadeSeconds) {
      for (let i = 0; i < length; i++) samples[i] *= musicGain(total - start - i / sampleRate);
    }
  }
  return chunk;
}
