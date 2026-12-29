import type { Theme } from "./themes";

// Original eight-bar loops. The preview and encoder both use the same stereo
// buffer, including when seeking past the first loop. Nothing plays on selection.
export const themeTracks = {
  plain: "sprint", cyber: "neon", pixel: "voyage", arcade: "pocket", minimal: "space", glitch: "split", doodle: "sketch", ink: "river",
} as const satisfies Record<Theme, string>;

const scores = {
  neon: { bpm: 120, voice: "sawtooth", bass: [38, 41, 36, 43, 38, 46, 41, 36], lead: [69, 72, 77, 74, 65, 70, 72, 79], rhythm: [0, 3, 5, 7, 10, 12, 14], beat: 4 },
  voyage: { bpm: 132, voice: "triangle", bass: [43, 40, 48, 45, 47, 48, 45, 38], lead: [71, 74, 79, 78, 81, 76, 74, 67], rhythm: [0, 2, 3, 6, 8, 11, 14], beat: 8 },
  pocket: { bpm: 144, voice: "square", bass: [41, 45, 38, 43, 46, 41, 43, 48], lead: [69, 74, 72, 77, 79, 81, 76, 72], rhythm: [0, 2, 4, 7, 8, 10, 12, 13], beat: 8 },
  space: { bpm: 72, voice: "sine", bass: [41, 40, 38, 36, 41, 45, 43, 40], lead: [72, 79, 76, 69, 74, 77, 83, 81], rhythm: [0, 7, 10], beat: 0 },
  split: { bpm: 128, voice: "sawtooth", bass: [36, 36, 39, 41, 34, 34, 41, 39], lead: [63, 70, 72, 65, 75, 67, 62, 70], rhythm: [0, 1, 3, 6, 9, 11, 12, 15], beat: 6 },
  sketch: { bpm: 96, voice: "triangle", bass: [41, 45, 43, 48, 41, 40, 38, 43], lead: [69, 72, 79, 76, 74, 65, 67, 72], rhythm: [0, 3, 6, 8, 11, 14], beat: 8 },
  river: { bpm: 80, voice: "sine", bass: [38, 45, 43, 40, 47, 45, 40, 38], lead: [74, 81, 83, 78, 76, 69, 74, 71], rhythm: [0, 4, 7, 12], beat: 0 },
} as const;
export type Original = keyof typeof scores;
export const originals = Object.keys(scores) as Original[];
export const isOriginal = (id: string): id is Original => Object.hasOwn(scores, id);

export async function renderOriginal(id: Original, sampleRate: number) {
  const { bpm, voice, bass, lead, rhythm, beat } = scores[id];
  const step = 15 / bpm, length = step * bass.length * 16;
  const ctx = new OfflineAudioContext(2, Math.round(length * sampleRate), sampleRate);
  const tone = (note: number, at: number, duration: number, volume: number, type: OscillatorType, pan = 0, kick = false) => {
    const osc = ctx.createOscillator(), amp = ctx.createGain(), stereo = ctx.createStereoPanner();
    const start = at * step, end = Math.min(length, start + duration * step);
    osc.type = type; stereo.pan.value = pan;
    osc.frequency.setValueAtTime(440 * 2 ** ((note - 69) / 12), start);
    if (kick) osc.frequency.exponentialRampToValueAtTime(45, start + 0.085);
    amp.gain.setValueAtTime(0, start);
    amp.gain.linearRampToValueAtTime(volume, start + (id === "space" ? 0.035 : 0.006));
    amp.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(amp).connect(stereo).connect(ctx.destination);
    osc.start(start); osc.stop(end);
  };
  bass.forEach((root, bar) => {
    const start = bar * 16;
    tone(root, start, beat ? 12 : 22, 0.24, "sine");
    tone(root + 7, start + (beat ? 8 : 5), 10, 0.11, "triangle", -0.18);
    rhythm.forEach((pos, i) => {
      const note = lead[(i + bar * 3 + (bar > 3 ? 1 : 0)) % lead.length];
      const duration = !beat ? 12 : id === "split" ? 1.3 : id === "pocket" ? 2 : 4.5;
      const pan = (i % 2 ? 1 : -1) * 0.26;
      tone(note, start + pos, duration, voice === "square" || voice === "sawtooth" ? 0.08 : 0.17, voice, pan);
      if (id === "river" || id === "sketch") tone(note + 12, start + pos, 1.8, 0.055, "sine", pan);
      if (!beat && pos < 11) tone(note, start + pos + 4.5, 7, 0.045, voice, -pan);
    });
    if (beat) {
      for (let i = 0; i < 16; i += beat) tone(49, start + i, 2, 0.3, "sine", 0, true);
      for (let i = 2; i < 16; i += 4) tone(97, start + i, 0.55, 0.022, "square", 0.15);
    }
  });
  return ctx.startRendering();
}
