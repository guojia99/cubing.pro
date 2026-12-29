import { CubesCn } from "@/components/CubeIcon/cube";
import { formatRankingResult } from "../CustomRanking/ranking";
import { count, yearTicks, type Story } from "./charts";
import { barMark, blocky, palette, drawingTheme, blue, box, clamp, dot, ease, eventText, ink, lineTip, muted, text, type Context } from "./draw";
import { gainBaseline, gainPercent, gainRows, gapLabel, nearRows, recordFor, resultKind, scores, type GainsKey, type HistoryKey, type NearKey, type RecordKey } from "./results";

export function calendarMonths(p: Story["p"]) {
  if (p.calendar?.length) return p.calendar;
  // A single competition can be returned without a calendar.
  const [year, month] = p.first.date.split("-").map(Number);
  const active = (year - p.start_year) * 12 + month - 1;
  return Array.from({ length: p.years * 12 }, (_, i) => Number(i === active));
}

export function drawCalendar(c: Context, { p }: Story, progress: number) {
  // For long careers, use the wider dimension for years and keep each
  // month visible. Heat alone encodes cells too small for a number.
  const t = palette(c), classic = drawingTheme(c) === "plain";
  const annual = p.years === 1, wide = p.years > 12;
  const cols = annual ? 4 : 12, rows = annual ? 3 : wide ? 12 : p.years;
  const xStep = annual ? 118 : wide ? 424 / p.years : 35, yStep = Math.min(83, 230 / rows);
  const top = (annual ? 134 : 146) - rows * yStep / 2;
  const months = calendarMonths(p), max = Math.max(...months, 1);
  if (wide) {
    for (const i of yearTicks(p.years)) text(c, p.start_year + i, 34 + (i + 0.5) * xStep, top - 14, 13, muted, 600, "center", 34);
    for (let m = 0; m < 12; m++) text(c, m + 1, 14, top + (m + 0.5) * yStep, 13, muted, 600, "center");
  } else if (!annual) for (let m = 0; m < 12; m++) text(c, m + 1, 76 + m * xStep, top - 14, 13, muted, 600, "center");
  months.forEach((n, i) => {
    const row = wide ? i % 12 : Math.floor(i / cols), col = wide ? Math.floor(i / 12) : i % cols;
    const x = (annual ? 63 : wide ? 34 + xStep / 2 : 76) + col * xStep, y = top + (row + 0.5) * yStep;
    if (!annual && !wide && !col) text(c, p.start_year + row, 3, y, 14, muted, 600);
    const k = clamp((progress - i * 0.72 / months.length) / 0.28);
    const w = xStep - (annual ? 8 : wide ? 2 : 4), h = Math.min(yStep - 4, annual ? 72 : 42);
    c.save(); c.translate(x, y);
    if (k < 1) {
      // Flip the new page down around its binding, leaving the backing card in place.
      box(c, -w / 2, -h / 2, w, h, annual ? 9 : 4, `${t.muted}22`);
      const flip = Math.sin(k * Math.PI / 2);
      c.translate(0, -h * (1 - flip) / 2); c.scale(1, flip);
      c.globalAlpha *= flip;
    }
    const classicPaint = !n ? "#f1f1ef" : ["#e3ebe1", "#c5dacd", "#94b59f", "#547c68"][Math.ceil(4 * n / max) - 1];
    const paint = classic ? classicPaint : !n ? `${t.muted}14` : `${t.primary}${["26", "47", "66", "ff"][Math.ceil(4 * n / max) - 1]}`;
    box(c, -w / 2, -h / 2, w, h, annual ? 9 : 4, paint);
    const contrast = classic ? "#f4fbf7" : t.card;
    if (annual) text(c, String(i + 1).padStart(2, "0"), -w / 2 + 10, -h / 2 + 14, 13, n / max > 0.75 ? contrast : muted);
    if (!wide || (w >= 14 && n)) text(c, n || "–", 0, annual ? 7 : 1, annual ? 26 : wide ? 12 : 14, n / max > 0.75 ? contrast : n ? ink : muted, 650, "center", w - 1);
    c.restore();
  });
}

export function drawGains(c: Context, story: Story, progress: number, key: GainsKey) {
  const gains = gainRows(story, key), rows = gains.slice(0, 8), kind = resultKind(key);
  const mixed = gainBaseline(gains) === "mixedFirst";
  const step = Math.min(51, 264 / rows.length), offset = step < 40 ? 11 : 16, height = step < 40 ? 3 : 5;
  rows.forEach(({ event_id: id, before, best, percent, from_first }, i) => {
    const k = ease((progress - 0.35 * i / rows.length) * 1.55), y = 127 + (i - (rows.length - 1) / 2) * step;
    const score = (value: number) => formatRankingResult(value, id, kind);
    eventText(c, id, `${CubesCn(id, story.locale)}${mixed && from_first ? " *" : ""}`, 6, y, 131);
    text(c, `${score(before)}   →   ${score(best)}`, 148, y, 16, muted, 550, "left", 185);
    text(c, gainPercent(percent, k), 474, y, 18, drawingTheme(c) === "plain" ? "#c53238" : palette(c).second, 700, "right");
    box(c, 6, y + offset, 468, height, 3, `${palette(c).muted}24`);
    barMark(c, 6, y + offset, Math.max(4, percent / (rows[0].percent || 1) * 468) * k, height, drawingTheme(c) === "plain" ? "#e77b78" : palette(c).second);
  });
}

export function drawNearPBs(c: Context, story: Story, progress: number, chapter: NearKey) {
  const { locale, label, p } = story, rows = nearRows(p, chapter).slice(0, 5);
  text(c, label("events"), 6, 16, 14, muted, 550, "left", 151);
  text(c, label("before"), 175, 16, 14, muted, 550, "left", 192);
  text(c, label("pbGap"), 473, 16, 14, muted, 550, "right", 89);
  rows.forEach((row, i) => {
    const { event_id: id, kind, before, best } = row;
    const k = ease((progress - i * 0.08) * 1.5), y = 147 + (i - (rows.length - 1) / 2) * 47;
    const score = (v: number) => formatRankingResult(v, id, kind);
    c.save(); c.globalAlpha *= k; c.translate(0, (1 - k) * 12);
    if (i) box(c, 6, y - 24, 467, 1, 0, `${palette(c).muted}33`);
    eventText(c, id, CubesCn(id, locale), 6, y, 150);
    text(c, `${score(before)}   →   ${score(best)}`, 175, y, 16, muted, 550, "left", 188);
    box(c, 378, y - 15, 95, 30, 9, `${row.gap ? palette(c).second : palette(c).primary}17`);
    text(c, gapLabel(story, row), 425, y, 17, row.gap ? palette(c).second : palette(c).primary, 650, "center", 85);
    c.restore();
  });
}

export function drawHistory(c: Context, s: Story, progress: number, key: HistoryKey) {
  const event = s[key]!, id = event.event_id, kind = resultKind(key);
  const { points: history, best } = scores(event, kind);
  const color = kind === "average" ? palette(c).second : palette(c).primary;
  const worst = Math.max(...history.map((point) => point.best));
  const points = history.map(({ best: v }, i) => ({ x: 33 + 414 * i / (history.length - 1),
    y: 60 + 123 * (v - best) / Math.max(1, worst - best), v }));
  for (const y of [60, 101, 142, 183]) box(c, 12, y, 456, 1, 0, `${palette(c).muted}33`);
  const k = ease(progress);
  c.save(); c.beginPath(); c.rect(0, 0, 480 * k, 221); c.clip();
  c.beginPath(); c.strokeStyle = color; c.lineWidth = 2.7; c.lineJoin = "round";
  points.forEach(({ x, y }, i) => {
    if (i && blocky(c)) c.lineTo(x, points[i - 1].y);
    c.lineTo(x, y);
  });
  c.stroke();
  const marked: number[] = [];
  const peak = points.findIndex((p) => p.v === best);
  for (const i of [peak, ...points.map((_, j) => j).filter((j) => j !== peak)]) {
    const { x, y, v } = points[i];
    if (i !== peak && history.length > 40) continue;
    dot(c, x, y, i === peak ? 7 : 4, i === peak ? palette(c).ink : color);
    dot(c, x, y, i === peak ? 3 : 2, palette(c).card);
    if (marked.some((j) => Math.abs(points[j].x - x) < 80)) continue;
    marked.push(i);
    const value = formatRankingResult(v, id, kind);
    const width = Math.min(72, value.length * 10 + 8);
    box(c, x - width / 2, y - 32, width, 20, 6, palette(c).card);
    text(c, value, x, y - 22, 16, i === peak ? color : ink, 650, "center", 66);
  }
  c.restore();
  lineTip(c, points, 480 * k, color);
  text(c, history[0].date, 8, 239, 15, muted, 550);
  text(c, history[history.length - 1].date, 472, 239, 15, muted, 550, "right");
}

export function drawHighlights(c: Context, { p, label }: Story, progress: number) {
  const rows = [[p.most_solved, "meetSolved", "solved"], [p.most_pbs, "meetPBs", "pbs"], [p.most_events, "meetEvents", "events"]] as const;
  rows.forEach(([meet, key, metric], i) => {
    const y = 50 + 84 * i, k = clamp(progress * 1.55 - i * 0.23);
    c.save(); c.globalAlpha *= ease(k); c.translate(0, (1 - ease(k)) * 16);
    if (i) box(c, 8, y - 42, 464, 1, 0, `${palette(c).muted}33`);
    text(c, count(meet[metric], k), 43, y, 36, [blue, palette(c).second, palette(c).third][i], 700, "center", 78);
    text(c, label(key), 102, y - 14, 15, muted, 550, "left", 245);
    text(c, meet.date, 472, y - 14, 14, muted, 500, "right");
    text(c, meet.name, 102, y + 13, 19, ink, 650, "left", 370);
    c.restore();
  });
}

// The blocks represent the share of valid round averages within 5% of the
// event's best. Sparse samples get one block per round, large ones a bar.
export function drawConsistency(c: Context, { p, locale, label }: Story, progress: number) {
  const rows = p.consistency.slice(0, 5);
  text(c, label("events"), 6, 18, 14, muted, 550, "left", 121);
  text(c, label("nearBest"), 212, 18, 14, muted, 550, "center", 160);
  text(c, label("median"), 373, 18, 14, muted, 550, "right", 79);
  text(c, label("share"), 473, 18, 14, muted, 550, "right", 89);
  rows.forEach(({ event_id: id, rounds, near_best: hits, median, percent }, i) => {
    const k = ease((progress - i * 0.08) * 1.5), y = 145 + (i - (rows.length - 1) / 2) * 46;
    eventText(c, id, CubesCn(id, locale), 6, y, 117);
    text(c, `${hits} / ${rounds}`, 211, y - 7, 15, ink, 600, "center", 148);
    const n = rounds <= 22 ? rounds : 1;
    for (let j = 0; j < n; j++) {
      const w = 149 / n - 2, x = 138 + j * 149 / n;
      box(c, x, y + 6, w, 8, 3, `${palette(c).muted}33`);
      const fraction = n === 1 ? percent / 100 : j < hits ? 1 : 0;
      if (fraction) box(c, x, y + 6, w * clamp(k * n - j) * fraction, 8, 3, palette(c).primary);
    }
    text(c, formatRankingResult(median, id, "average"), 373, y, 16, muted, 550, "right", 78);
    text(c, `${(percent * k).toFixed(1)}%`, 473, y, 18, palette(c).primary, 700, "right", 87);
  });
}

export function drawPlacements(c: Context, { p, report, locale }: Story, progress: number) {
  const rows = p.placements.slice(0, 5);
  rows.forEach(({ event_id: id, place, meet_id }, i) => {
    const meet = report.meets[meet_id], y = 134 + (i - (rows.length - 1) / 2) * 52;
    const k = ease((progress - i * 0.08) * 1.5);
    c.save(); c.globalAlpha *= k; c.translate((1 - k) * 23, 0);
    box(c, 5, y - 18, 62, 36, 10, `${place <= 3 ? palette(c).second : palette(c).primary}19`);
    text(c, `#${place}`, 36, y, 18, place <= 3 ? palette(c).second : palette(c).primary, 700, "center", 58);
    eventText(c, id, CubesCn(id, locale), 83, y - 10, 235, 17);
    text(c, meet.date, 474, y - 10, 14, muted, 500, "right");
    text(c, meet.name, 83, y + 11, 15, muted, 550, "left", 390);
    c.restore();
  });
}

export function drawRecords(c: Context, { p, label, locale }: Story, progress: number, chapter: RecordKey) {
  const { event_id: id, before, best, days, start, end } = recordFor(p, chapter);
  const kind = resultKind(chapter), k = ease(progress);
  const score = (v: number) => formatRankingResult(v, id, kind);
  const color = kind === "average" ? palette(c).second : palette(c).primary;
  eventText(c, id, CubesCn(id, locale), 240, 47, 440, 24, true);
  text(c, `${score(before)}  →  ${score(best)}`, 240, 99, 30, color, 650, "center", 440);
  box(c, 11, 149, 458, 2, 1, `${palette(c).muted}33`);
  box(c, 11, 149, 458 * k, 2, 1, color);
  dot(c, 11, 150, 4, color); dot(c, 11 + 458 * k, 150, 5, color);
  text(c, start, 7, 186, 15, muted, 550);
  text(c, label("elapsed", count(days, k)), 240, 186, 16, color, 700, "center", 184);
  text(c, end, 473, 186, 15, muted, 550, "right");
}
