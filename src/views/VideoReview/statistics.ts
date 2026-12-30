import { isRotation } from "./project";
import type { Range, TimedMove } from "./recognition";
import { stageLabel, type Marker, type Translate } from "./stages";

// Timestamps are in video seconds. Allow for subtraction of decimal frame times.
const epsilon = 1e-8;
type Gap = { start: number; duration: number; after: number };
export type Split = {
  start: number;
  end: number;
  duration: number;
  first: number;
  entries: TimedMove[];
  turns: TimedMove[];
  rotations: number | null;
  tps: number | null;
  peak?: { start: number; count: number };
  gaps: Gap[];
  longest?: Gap;
  meanGap?: number;
};
export type Analysis = {
  total: Split;
  phases: (Split & { marker: Marker })[];
  complete: boolean;
  auto: boolean;
};

function measure(
  entries: TimedMove[],
  start: number,
  end: number,
  auto: boolean,
  first = 1,
  previous?: TimedMove,
): Split {
  const turns = entries.filter((entry) => !isRotation(entry.move));
  const duration = end - start;
  const gaps: Gap[] = [];
  let longest: Gap | undefined, peak: Split["peak"];
  let left = 0;
  for (let i = 0; i < turns.length; i++) {
    const { time } = turns[i];
    // The gap leading into a phase belongs to its first turn. Neither the
    // pickup nor putting the puzzle down is a gap between two turns.
    const prev = i ? turns[i - 1] : previous;
    if (prev) {
      const gap = { start: prev.time, duration: time - prev.time, after: first + i - 1 };
      gaps.push(gap);
      if (!longest || gap.duration > longest.duration + epsilon) longest = gap;
    }
    if (duration + epsilon < 1) continue;
    // Sliding one-second window. Turns exactly one second apart cannot both count.
    while (time - turns[left].time >= 1 - epsilon) left++;
    const count = i - left + 1;
    if (!peak || count > peak.count) peak = { start: Math.max(start, time - 1), count };
  }
  return {
    start,
    end,
    duration,
    first,
    entries,
    turns,
    gaps,
    longest,
    meanGap: gaps.length ? gaps.reduce((sum, gap) => sum + gap.duration, 0) / gaps.length : undefined,
    peak,
    rotations: auto && entries.length === turns.length ? null : entries.length - turns.length,
    tps: duration > epsilon && turns.length ? turns.length / duration : null,
  };
}

export function analyzeSolve(
  moves: TimedMove[],
  markers: Marker[],
  range: Range,
  complete: boolean,
  auto: boolean,
): Analysis | undefined {
  const timed = moves.filter((m) => m.time >= range.start && m.time <= range.end);
  const last = timed.findLast((m) => !isRotation(m.move));
  if (!last) return;
  const end = complete ? range.end : last.time;
  const entries = timed.filter((m) => m.time <= end);
  const total = measure(entries, range.start, end, auto);
  // A finish marker identifies the solved frame. The final split still runs
  // until the timer stops, so the split durations add up to the solve time.
  const starts = markers.filter(
    (m) =>
      m.stage !== "finish" &&
      m.stage !== "inspection" &&
      m.time >= range.start &&
      (m.time < end || m.time === range.start),
  );
  if (starts[0]?.time !== range.start) starts.unshift({ stage: "solve", time: range.start });
  let cursor = 0,
    count = 0;
  const phases = starts.map((marker, i) => {
    const next = starts[i + 1];
    const stop = next?.time ?? end;
    const from = cursor;
    // modelMarkers emits the next phase AFTER applying the boundary turn.
    // Consume it exactly once, including a turn on the timer's first frame.
    while (cursor < entries.length && entries[cursor].time <= stop) cursor++;
    const split = measure(entries.slice(from, cursor), marker.time, stop, auto, count + 1, total.turns[count - 1]);
    count += split.turns.length;
    return {
      ...split,
      marker: { ...marker, estimated: !!((auto && !complete) || marker.estimated || next?.estimated) },
    };
  });
  return { total, phases, complete, auto };
}

// Step numbers are one-based, both included. Use the previous completion as
// the start, so adjacent selections neither overlap nor drop an interval.
export function selectSteps({ total, auto }: Analysis, first: number, last: number) {
  if (!Number.isInteger(first) || !Number.isInteger(last) || first < 1 || first > last || last > total.turns.length)
    return;
  const previous = total.turns[first - 2];
  const end = total.turns[last - 1].time;
  const selected = total.entries.filter((m) => (!previous || m.time > previous.time) && m.time <= end);
  return measure(selected, previous?.time ?? total.start, end, auto, first, previous);
}

export function longGaps(split: Split, threshold: number) {
  const gaps = split.gaps.filter((gap) => gap.duration + epsilon >= threshold);
  return { gaps, seconds: gaps.reduce((sum, gap) => sum + gap.duration, 0) };
}

export function phaseAt(analysis: Analysis | undefined, time: number) {
  return analysis?.phases.find((phase) => time >= phase.start && time < phase.end);
}

export function share(split: Split, total: Split) {
  return total.duration > epsilon ? (100 * split.duration) / total.duration : null;
}

export function statisticsCsv({ total, phases, complete, auto }: Analysis, threshold: number, tr: Translate) {
  const header = [
    tr("统计范围", "Coverage"),
    tr("阶段", "Phase"),
    tr("估算", "Estimated"),
    tr("开始 (s)", "Start (s)"),
    tr("结束 (s)", "End (s)"),
    tr("耗时 (s)", "Duration (s)"),
    tr("用时占比 (%)", "Time share (%)"),
    tr("起始步号", "First turn"),
    tr("末步号", "Last turn"),
    tr("步数", "Turns"),
    "TPS",
    tr("1 秒峰值", "Peak 1s TPS"),
    tr("记录转体", "Recorded rotations"),
    tr("长间隔阈值 (s)", "Gap threshold (s)"),
    tr("长间隔次数", "Long gaps"),
    tr("长间隔合计 (s)", "Long gaps (s)"),
    tr("最长步间隔 (s)", "Longest gap (s)"),
    tr("平均步间隔 (s)", "Mean gap (s)"),
    tr("峰值区间起点 (s)", "Peak start (s)"),
    tr("最长步间隔起点 (s)", "Longest gap start (s)"),
    tr("起表至首步 (s)", "Start to first turn (s)"),
    tr("末步至停表 (s)", "Last turn to stop (s)"),
  ];
  const row = (label: string, split: Split, estimated: boolean) => {
    const { gaps, seconds } = longGaps(split, threshold);
    const count = split.turns.length;
    return [
      complete ? tr("全程", "Full solve") : tr("已记录片段", "Recorded part"),
      label,
      estimated ? tr("是", "Yes") : tr("否", "No"),
      split.start.toFixed(4),
      split.end.toFixed(4),
      split.duration.toFixed(4),
      share(split, total)?.toFixed(2),
      count ? split.first : "",
      count ? split.first + count - 1 : "",
      count,
      split.tps?.toFixed(2),
      split.peak?.count,
      split.rotations,
      threshold,
      gaps.length,
      seconds.toFixed(4),
      split.longest?.duration.toFixed(4),
      split.meanGap?.toFixed(4),
      split.peak?.start.toFixed(4),
      split.longest?.start.toFixed(4),
      split === total ? (total.turns[0].time - total.start).toFixed(4) : "",
      split === total && complete ? (total.end - total.turns.at(-1)!.time).toFixed(4) : "",
    ];
  };
  return (
    "\uFEFF" +
    [
      header,
      row(tr("合计", "Total"), total, auto && !complete),
      ...phases.map((s) => row(stageLabel(s.marker.stage, tr), s, !!s.marker.estimated)),
    ]
      .map((cells) => cells.join(","))
      .join("\r\n")
  );
}
