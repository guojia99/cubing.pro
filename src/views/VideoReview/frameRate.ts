// Capture requirements apply only to automatic turn tracking. Inspection and
// manual editing remain available at any rate, including an unknown rate.
export function minimumFps(event: string) {
  switch (event) {
    case "222":
      return 60;
    case "333bf":
    case "333":
    case "333oh":
    case "444":
    case "555":
    case "666":
    case "777":
    case "444bf":
    case "555bf":
      return 30;
    default:
      return 0;
  }
}

export function averageFps(times: number[]) {
  if (times.length < 2) return null;
  const span = times[times.length - 1] - times[0];
  return Number.isFinite(span) && span > 0 ? (times.length - 1) / span : null;
}

// Index of the frame displayed at `time`. Tolerate microsecond rounding when
// the player and the demuxer use different time bases.
export function frameIndex(times: number[], time: number) {
  let lo = 0,
    hi = times.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (times[mid] <= time + 0.000001) lo = mid + 1;
    else hi = mid;
  }
  return Math.max(0, lo - 1);
}

export function adjacentFrame(times: number[], time: number, direction: -1 | 1) {
  const index = frameIndex(times, time);
  return times[Math.min(times.length - 1, Math.max(0, index + direction))] ?? time;
}

export type RateCheck = {
  minimum: number;
  fps: number | null;
  dropped?: boolean;
  failure?: "low-fps" | "unknown-fps";
  time?: number;
};

// Measure every run of 30 or 60 consecutive frame intervals in the solve,
// or all available intervals for a short solve. These timestamps include
// unreadable frames, never synthetic seeks or interpolated timestamps.
export function checkFrameRate(event: string, times: number[], range: { start: number; end: number }): RateCheck {
  const minimum = minimumFps(event);
  if (!minimum) return { minimum, fps: null };
  const unknown: RateCheck = { minimum, fps: null, failure: "unknown-fps" };
  if (times.length < 2 || !(range.end > range.start)) return unknown;
  const first = frameIndex(times, range.start);
  const last = frameIndex(times, range.end);
  // Fewer than four intervals cannot reliably distinguish 59 from 59.94
  // when timestamps are quantized to whole milliseconds.
  if (last - first < 4 || !Number.isFinite(times[first])) return unknown;
  const steps = Math.min(last - first, minimum);
  // A selection can end partway through a dropped-frame gap. Use just
  // the observed part of that interval, never trailing audio at EOF.
  const limit = last + 1 < times.length && range.end > times[last] + 1e-6 ? last + 1 : last;
  // A single dropped picture in otherwise regular 30 Hz footage does not
  // make the entire recording a 29 Hz source. Keep the actual PTS (and
  // the measured worst-window fps) for tracking and gap checks. No frame
  // is inserted. Require a full second of regular neighbours on both sides.
  let missing = -1;
  if ((event === "333" || event === "333oh" || event === "333bf") && last - first > 2 * minimum) {
    const tick = 1 / minimum;
    for (let i = first + 1; i <= limit; i++) {
      const dt = times[i] - times[i - 1];
      if (Math.abs(dt - tick) <= 0.0011) continue;
      if (missing !== -1 || Math.abs(dt - 2 * tick) > 0.0011 || i - first <= minimum || last - i < minimum) {
        missing = -1;
        break;
      }
      missing = i;
    }
  }
  let slowest = 0,
    slowestRegular = 0,
    time = times[first];
  for (let i = first + 1; i <= limit; i++) {
    if (!(times[i] > times[i - 1]) || !Number.isFinite(times[i])) return unknown;
    if (i - first < steps) continue;
    // Keep the full first frame interval even if the user starts mid-frame.
    const start = times[i - steps];
    const span = Math.min(range.end, times[i]) - start;
    const dropped = missing > i - steps && missing <= i;
    slowestRegular = Math.max(slowestRegular, span - (dropped ? 1 / minimum : 0));
    if (span > slowest + 1e-9) {
      slowest = span;
      time = Math.max(start, range.start);
    }
  }
  // Accept 60000/1001 and 30000/1001, plus up to 1 ms of timestamp
  // quantization (e.g. WebM). Do not round a 59 or 29 fps clip up.
  if (slowest <= 0) return unknown;
  const fps = steps / slowest;
  if (slowestRegular > (steps * 1.001) / minimum + 0.001001) return { minimum, fps, failure: "low-fps", time };
  return missing >= 0 ? { minimum, fps, dropped: true } : { minimum, fps };
}
