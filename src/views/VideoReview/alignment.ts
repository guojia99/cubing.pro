import type { Observation } from "./vision";

// Bind both evidence formats to the exact source, not just the file name.
export const maxAlignmentVideo = 256 * 1024 * 1024;

export async function readEvidence(input: File, video: File, samples: Observation[]) {
  if (input.size > 16 * 1024 * 1024 || video.size > maxAlignmentVideo || !samples.length) throw Error("Size");
  const data = JSON.parse(await input.text());
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", await video.arrayBuffer()));
  if (Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("") !== data.sha256) throw Error("Wrong video");
  return data;
}

export async function readAlignment(input: File, video: File, samples: Observation[]) {
  const { schema, frames } = await readEvidence(input, video, samples);
  if (schema !== "cube-alignment/1" || !Array.isArray(frames) || frames.length !== samples.length)
    throw Error("Frames");
  const probabilities = frames.map((pair: unknown, i: number) => {
    if (!Array.isArray(pair) || pair.length !== 2) throw Error("Format");
    const [time, value] = pair;
    if (
      !Number.isFinite(time) ||
      Math.abs(time - samples[i].time) > 0.001 ||
      !Number.isFinite(value) ||
      value < 0 ||
      value > 1
    )
      throw Error("Bad sample");
    return value as number;
  });
  return probabilities;
}

// A classifier trough bracketed by aligned frames is a possible interval of
// motion, not a move. Reject isolated flicker, cuts and prolonged occlusion.
export function alignmentWindows(samples: Observation[], probabilities: number[]) {
  const windows: { left: number; right: number }[] = [];
  if (probabilities.length !== samples.length) return windows;
  let stable = -1,
    start = -1,
    low = 1,
    count = 0;
  for (const [i, p] of probabilities.entries()) {
    const gap = i && samples[i].time - samples[i - 1].time;
    if (i && (gap <= 0 || gap > 0.05)) stable = start = -1;
    if (p >= 0.65) {
      if (start >= 0 && count >= 2 && low < 0.15 && samples[i].time - samples[start].time <= 0.26)
        windows.push({ left: start, right: i });
      stable = i;
      start = -1;
    } else if (stable >= 0 && p < 0.5) {
      if (start < 0) {
        if (samples[i].time - samples[stable].time > 0.06) continue;
        start = i;
        count = 0;
        low = 1;
      }
      count++;
      low = Math.min(low, p);
    }
  }
  return windows;
}
