import { mono, pageSeconds, text } from "./replay";
import { stageLabel, type Translate } from "./stages";
import type { Analysis } from "./statistics";
import type { Box } from "./vision";

type Phase = Analysis["phases"][number];
type Row = { phase: Phase; lines: string[]; continued: boolean; height: number };
type Page = { rows: Row[]; height: number };
const header = 48, leading = 25, padding = 12, inset = 22, font = 21;
const labelColumn = 176, tpsColumn = 116;

// Keep a move (including its layer prefix, wide turn and suffix) indivisible.
// Layout uses a fixed character advance, independent of the preview device.
function wrap(phase: Phase, columns: number) {
  const lines: string[] = [];
  for (const { move } of phase.entries) {
    const line = lines.at(-1);
    if (line && line.length + 1 + move.length <= columns) lines[lines.length - 1] += ` ${move}`;
    else lines.push(move);
  }
  return lines.length ? lines : ["—"];
}

export function layoutFinish({ phases, total }: Analysis, area: Box) {
  const stacked = area.w < 760;
  const notation = area.w - inset * 2 - (stacked ? 0 : labelColumn + tpsColumn);
  const columns = Math.floor(notation / (font * 0.62));
  const capacity = (room: number) => Math.floor((room - padding) / leading) - Number(stacked);
  const rowHeight = (lines: number) => Math.max(2, lines + Number(stacked)) * leading + padding;
  if (area.h < header + rowHeight(1) || columns < 1) throw RangeError("No room for a split");
  const pages: Page[] = [];
  let page: Page = { rows: [], height: header };
  for (const phase of phases) {
    const lines = wrap(phase, columns);
    for (let i = 0; i < lines.length;) {
      const room = area.h - page.height;
      // Keep a split together if it fits on a fresh page. Only a split longer
      // than a whole page needs continuation rows with the same statistics.
      if (page.rows.length && (room < rowHeight(1) ||
        (rowHeight(lines.length - i) > room && lines.length - i <= capacity(area.h - header)))) {
        pages.push(page);
        page = { rows: [], height: header };
      }
      const count = Math.min(lines.length - i, capacity(area.h - page.height));
      const height = rowHeight(count);
      page.rows.push({ phase, lines: lines.slice(i, i + count), continued: i > 0, height });
      page.height += height;
      i += count;
    }
  }
  pages.push(page);
  return { area, stacked, notation, pages, total, start: total.end, end: total.end + pages.length * pageSeconds };
}
export type Finish = ReturnType<typeof layoutFinish>;

// The clock is always in source seconds, never including the optional intro.
export function finishPageAt(finish: Finish, time: number) {
  if (time < finish.start) return -1;
  return Math.min(finish.pages.length - 1, Math.floor((time - finish.start + 1e-8) / pageSeconds));
}

// Split a VFR sample if a page starts inside it. Only the final source frame
// may be held beyond the original footage, once per remaining page.
export function finishFrames(finish: Finish, time: number, duration: number, last: boolean) {
  const end = last ? Math.max(time + duration, finish.end) : time + duration;
  if (end <= finish.start || time >= finish.end) return;
  const starts = [time];
  let firstRender = time;
  for (let i = finishPageAt(finish, time) + 1; i < finish.pages.length; i++) {
    const boundary = finish.start + i * pageSeconds;
    if (boundary >= end - 1e-6) break;
    // WebCodecs rounds to microseconds. Snap the drawing clock (including
    // the timer card), not the original PTS, rather than emit a zero-length frame.
    if (boundary <= time + 1e-6) firstRender = boundary;
    else starts.push(boundary);
  }
  if (firstRender === time && starts.length === 1 && end === time + duration) return;
  return starts.map((timestamp, i) => ({
    timestamp,
    duration: (starts[i + 1] ?? end) - timestamp,
    renderTime: i ? timestamp : firstRender,
  }));
}

export function paintFinish(c: CanvasRenderingContext2D, finish: Finish, time: number, tr: Translate) {
  const index = finishPageAt(finish, time);
  if (index < 0) return;
  const { area, total, pages, stacked, notation } = finish;
  const { rows, height } = pages[index];
  const right = area.w - inset;
  const mint = "#69ebed", muted = "#b6cde1";
  const stats = (split: Analysis["total"]) =>
    `${split.turns.length} ${tr("步", "moves")}  ·  ${split.duration.toFixed(2)} s`;
  const tps = (split: Analysis["total"]) => `${split.tps?.toFixed(2) ?? "—"} TPS`;
  c.save();
  c.translate(area.x, area.y + area.h - height);
  c.fillStyle = "rgba(7,19,37,.91)";
  c.beginPath();
  c.roundRect(0, 0, area.w, height, 18);
  c.fill();
  const titleWidth = Math.min(160, (area.w - 2 * inset) * 0.29);
  const pageLabel = pages.length > 1 ? `${index + 1} / ${pages.length}` : "";
  text(c, tr("分段解法", "Solve splits"), inset, 25, 23, titleWidth, mint, "left", 750);
  if (pageLabel) text(c, pageLabel, inset + titleWidth + 6, 25, 18, 80, muted, "left", 600, mono);
  const statsWidth = right - tpsColumn - inset - titleWidth - (pageLabel ? 94 : 12);
  if (statsWidth >= 125) text(c, stats(total), right - tpsColumn, 25, 19, statsWidth, muted, "right");
  text(c, tps(total), right, 25, 21, tpsColumn - 8, mint, "right", 750);
  let top = header;
  for (const { phase, lines, continued, height } of rows) {
    c.fillStyle = "rgba(160,202,230,.24)";
    c.fillRect(inset, top, area.w - 2 * inset, 1);
    const { marker } = phase;
    const name = (marker.estimated ? "≈ " : "") + stageLabel(marker.stage, tr) + (continued ? tr("（续）", " (cont.)") : "");
    const middle = top + height / 2;
    const y = stacked ? top + (padding + leading) / 2 : middle;
    const statsWidth = Math.min(154, area.w * 0.31);
    const labelWidth = stacked ? Math.max(1, right - inset - tpsColumn - statsWidth - 12) : labelColumn - 14;
    text(c, name, inset, stacked ? y : y - 12, 21, labelWidth, "#fff", "left", 750);
    if (stacked) text(c, stats(phase), right - tpsColumn, y, 17, statsWidth, muted, "right", 500);
    else text(c, stats(phase), inset, y + 13, 17, labelWidth, muted, "left", 500);
    text(c, tps(phase), right, y, 20, tpsColumn - 10, mint, "right", 700);
    const first = stacked ? y + leading : middle - ((lines.length - 1) * leading) / 2;
    lines.forEach((line, i) => {
      text(c, line, stacked ? inset : inset + labelColumn, first + i * leading, font, notation, "#eff6ff", "left", 550, mono);
    });
    top += height;
  }
  c.restore();
}
