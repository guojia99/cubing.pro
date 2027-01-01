import { isRotation } from "./project";
import { cubeSize, type Range, type TimedMove } from "./recognition";
import type { Marker } from "./stages";

export type TimingAnchor = "auto" | "start" | "end";

// A stopwatch reading, not an absolute timestamp in the source video.
export function parseSolveTime(text: string): number | undefined {
  const match = /^(?:(\d+):([0-5]\d)|(\d+))(?:[.,](\d{1,3}))?$/.exec(text.trim().replace("：", ":"));
  if (!match) return;
  const seconds = Number(match[1] ?? 0) * 60 + Number(match[2] ?? match[3]);
  const ms = seconds * 1000 + Number((match[4] ?? "").padEnd(3, "0"));
  if (Number.isSafeInteger(ms) && ms > 0) return ms / 1000;
}

// Keep turns and annotations on their source frames. Auto prefers the current
// start, shifting the whole interval only as far as the evidence requires.
export function calibrateTiming(
  event: string,
  range: Range,
  duration: number,
  seconds: number,
  anchor: TimingAnchor,
  moves: TimedMove[],
  manualMarkers: Marker[],
): Range | undefined {
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds > duration) return;
  const { inspection, execution } = range;
  const cube = cubeSize(event);
  let first = duration, last = inspection;
  for (const { move, time } of moves) {
    // Whole-cube regrips may precede the timer, but never the inspection.
    if (time < inspection) return;
    if (!cube || !isRotation(move)) first = Math.min(first, time);
    last = Math.max(last, time);
  }
  for (const { time } of manualMarkers) {
    first = Math.min(first, time);
    last = Math.max(last, time);
  }
  if (execution != null) {
    // Blind solves include memorisation. Never turn the execution boundary
    // into either clock trigger or discard it to fit a shorter time.
    first = Math.min(first, execution - 0.001);
    last = Math.max(last, execution + 0.001);
  }
  const earliest = Math.max(inspection, last - seconds);
  const latest = Math.min(first, duration - seconds);
  const preferred = anchor === "end" ? range.end - seconds : range.start;
  const start = anchor === "auto" ? Math.min(latest, Math.max(earliest, preferred)) : preferred;
  const end = anchor === "end" ? range.end : start + seconds;
  // Decimal subtraction can land a few ulps outside an inclusive source
  // boundary. Snap back to it so a saved project also passes strict checks.
  const epsilon = 1e-9;
  if (start < earliest - epsilon || start > latest + epsilon) return;
  const next = {
    ...range,
    start: Math.max(inspection, Math.min(start, first)),
    end: Math.min(duration, Math.max(end, last)),
  };
  if (next.start > first || next.end < last || next.start >= next.end) return;
  return next;
}
