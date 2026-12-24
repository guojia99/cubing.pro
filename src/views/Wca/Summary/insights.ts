import { CubesCn } from "@/components/CubeIcon/cube";
import { formatRankingResult } from "../CustomRanking/ranking";
import { count, yearTicks, type Story } from "./charts";
import { blue, box, clamp, dot, ease, ink, lineTip, muted, text, type Context } from "./draw";
import { gainBaseline, gainPercent, gainRows, gapLabel, resultKind, scores, type GainsKey, type HistoryKey } from "./results";

export function drawCalendar(c: Context, { p }: Story, progress: number) {
  // For long careers, use the wider dimension for years and keep each
  // month visible. Heat alone encodes cells too small for a number.
  const annual = p.years === 1, wide = p.years > 12;
  const cols = annual ? 4 : 12, rows = annual ? 3 : wide ? 12 : p.years;
  const xStep = annual ? 118 : wide ? 424 / p.years : 35, yStep = Math.min(83, 230 / rows);
  const top = (annual ? 134 : 146) - rows * yStep / 2;
  const max = Math.max(...p.calendar, 1);
  if (wide) {
    for (const i of yearTicks(p.years)) text(c, p.start_year + i, 34 + (i + 0.5) * xStep, top - 14, 13, muted, 600, "center", 34);
    for (let m = 0; m < 12; m++) text(c, m + 1, 14, top + (m + 0.5) * yStep, 13, muted, 600, "center");
  } else if (!annual) for (let m = 0; m < 12; m++) text(c, m + 1, 76 + m * xStep, top - 14, 13, muted, 600, "center");
  p.calendar.forEach((n, i) => {
    const row = wide ? i % 12 : Math.floor(i / cols), col = wide ? Math.floor(i / 12) : i % cols;
    const x = (annual ? 63 : wide ? 34 + xStep / 2 : 76) + col * xStep, y = top + (row + 0.5) * yStep;
    if (!annual && !wide && !col) text(c, p.start_year + row, 3, y, 14, muted, 600);
    const k = ease((progress - i * 0.62 / p.calendar.length) * 2.6);
    c.save(); c.translate(x, y); c.globalAlpha *= k; c.scale(0.85 + k * 0.15, 0.85 + k * 0.15);
    const w = xStep - (annual ? 8 : wide ? 2 : 4), h = Math.min(yStep - 4, annual ? 72 : 42);
    const paint = !n ? "#f1f1ef" : ["#e3ebe1", "#c5dacd", "#94b59f", "#547c68"][Math.ceil(4 * n / max) - 1];
    box(c, -w / 2, -h / 2, w, h, annual ? 9 : 4, paint);
    if (annual) text(c, String(i + 1).padStart(2, "0"), -w / 2 + 10, -h / 2 + 14, 13, n / max > 0.75 ? "#ecf5ee" : muted);
    if (!wide || (w >= 14 && n)) text(c, n || "–", 0, annual ? 7 : 1, annual ? 26 : wide ? 12 : 14, n / max > 0.75 ? "white" : n ? ink : "#abb1ae", 650, "center", w - 1);
    c.restore();
  });
}

export function drawGains(c: Context, story: Story, progress: number, key: GainsKey) {
  const gains = gainRows(story, key), rows = gains.slice(0, 8), kind = resultKind(key);
  const average = kind === "average", mixed = gainBaseline(gains) === "mixedFirst";
  const step = Math.min(51, 264 / rows.length), offset = step < 40 ? 11 : 16, height = step < 40 ? 3 : 5;
  rows.forEach(({ event_id: id, before, best, percent, from_first }, i) => {
    const k = ease((progress - 0.35 * i / rows.length) * 1.55), y = 127 + (i - (rows.length - 1) / 2) * step;
    const score = (value: number) => formatRankingResult(value, id, kind);
    text(c, `${CubesCn(id, story.locale)}${mixed && from_first ? " *" : ""}`, 6, y, 16, ink, 650, "left", 131);
    text(c, `${score(before)}   →   ${score(best)}`, 148, y, 16, muted, 550, "left", 185);
    text(c, gainPercent(percent, k), 474, y, 18, average ? "#996136" : "#497b5d", 700, "right");
    box(c, 6, y + offset, 468, height, 3, "#f0f0ec");
    box(c, 6, y + offset, Math.max(4, percent / (rows[0].percent || 1) * 468) * k, height, 3, average ? "#d4a16d" : "#8cb49b");
  });
}

export function drawNearPBs(c: Context, story: Story, progress: number) {
  const { locale, label, p } = story, rows = p.near_pbs.slice(0, 5);
  text(c, label("events"), 6, 16, 14, muted, 550, "left", 151);
  text(c, label("before"), 175, 16, 14, muted, 550, "left", 192);
  text(c, label("pbGap"), 473, 16, 14, muted, 550, "right", 89);
  rows.forEach((row, i) => {
    const { event_id: id, kind, before, best } = row;
    const k = ease((progress - i * 0.08) * 1.5), y = 147 + (i - (rows.length - 1) / 2) * 47;
    const score = (v: number) => formatRankingResult(v, id, kind);
    c.save(); c.globalAlpha *= k; c.translate(0, (1 - k) * 12);
    if (i) box(c, 6, y - 24, 467, 1, 0, "#ebece6");
    text(c, CubesCn(id, locale), 6, y - 10, 16, ink, 650, "left", 150);
    text(c, label(kind), 6, y + 10, 13, kind === "single" ? "#497b5d" : "#996136", 550, "left", 150);
    text(c, `${score(before)}   →   ${score(best)}`, 175, y, 16, muted, 550, "left", 188);
    box(c, 378, y - 15, 95, 30, 9, row.gap ? "#f8f2e8" : "#e7f1e9");
    text(c, gapLabel(story, row), 425, y, 17, row.gap ? "#905927" : "#416e58", 650, "center", 85);
    c.restore();
  });
}

export function drawHistory(c: Context, s: Story, progress: number, key: HistoryKey) {
  const event = s[key]!, id = event.event_id, kind = resultKind(key);
  const { points: history, best } = scores(event, kind);
  const color = kind === "average" ? "#b27946" : "#557f68";
  const worst = Math.max(...history.map((point) => point.best));
  const points = history.map(({ best: v }, i) => ({ x: 33 + 414 * i / (history.length - 1),
    y: 60 + 123 * (v - best) / Math.max(1, worst - best), v }));
  for (const y of [60, 101, 142, 183]) box(c, 12, y, 456, 1, 0, "#e9e8e2");
  const k = ease(progress);
  c.save(); c.beginPath(); c.rect(0, 0, 480 * k, 221); c.clip();
  c.beginPath(); c.strokeStyle = color; c.lineWidth = 2.7; c.lineJoin = "round";
  for (const { x, y } of points) c.lineTo(x, y);
  c.stroke();
  const marked: number[] = [];
  const peak = points.findIndex((p) => p.v === best);
  for (const i of [peak, ...points.map((_, j) => j).filter((j) => j !== peak)]) {
    const { x, y, v } = points[i];
    if (i !== peak && history.length > 40) continue;
    dot(c, x, y, i === peak ? 7 : 4, i === peak ? ink : color);
    dot(c, x, y, i === peak ? 3 : 2, "white");
    if (marked.some((j) => Math.abs(points[j].x - x) < 80)) continue;
    marked.push(i);
    const value = formatRankingResult(v, id, kind);
    const width = Math.min(72, value.length * 10 + 8);
    box(c, x - width / 2, y - 32, width, 20, 6, "#fffffff5");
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
    if (i) box(c, 8, y - 42, 464, 1, 0, "#e9e8e2");
    text(c, count(meet[metric], k), 43, y, 36, [blue, "#b06942", "#508066"][i], 700, "center", 78);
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
    text(c, CubesCn(id, locale), 6, y, 16, ink, 650, "left", 117);
    text(c, `${hits} / ${rounds}`, 211, y - 7, 15, ink, 600, "center", 148);
    const n = rounds <= 22 ? rounds : 1;
    for (let j = 0; j < n; j++) {
      const w = 149 / n - 2, x = 138 + j * 149 / n;
      box(c, x, y + 6, w, 8, 3, "#eeeee9");
      const fraction = n === 1 ? percent / 100 : j < hits ? 1 : 0;
      if (fraction) box(c, x, y + 6, w * clamp(k * n - j) * fraction, 8, 3, "#82a78f");
    }
    text(c, formatRankingResult(median, id, "average"), 373, y, 16, muted, 550, "right", 78);
    text(c, `${(percent * k).toFixed(1)}%`, 473, y, 18, "#416e58", 700, "right", 87);
  });
}

export function drawPlacements(c: Context, { p, report, locale }: Story, progress: number) {
  const rows = p.placements.slice(0, 5);
  rows.forEach(({ event_id: id, place, meet_id }, i) => {
    const meet = report.meets[meet_id], y = 134 + (i - (rows.length - 1) / 2) * 52;
    const k = ease((progress - i * 0.08) * 1.5);
    c.save(); c.globalAlpha *= k; c.translate((1 - k) * 23, 0);
    box(c, 5, y - 18, 62, 36, 10, place <= 3 ? "#faf0dc" : "#edf2ed");
    text(c, `#${place}`, 36, y, 18, place <= 3 ? "#975f2e" : "#456952", 700, "center", 58);
    text(c, CubesCn(id, locale), 83, y - 10, 17, ink, 650, "left", 235);
    text(c, meet.date, 474, y - 10, 14, muted, 500, "right");
    text(c, meet.name, 83, y + 11, 15, muted, 550, "left", 390);
    c.restore();
  });
}

export function drawRecords(c: Context, { p, label, locale }: Story, progress: number) {
  const rows = [[p.longest_single, "single", "singlePB"], [p.longest_average, "average", "averagePB"]] as const;
  const two = !!p.longest_single && !!p.longest_average;
  text(c, label("longestHeld"), 7, 15, 15, muted, 600, "left", 462);
  rows.forEach(([record, kind, key], i) => {
    if (!record) return;
    const { event_id: id, before, best, days, start, end } = record;
    const y = two ? 62 + i * 116 : 114, k = ease((progress - 0.16 * i) / 0.84);
    const score = (v: number) => formatRankingResult(v, id, kind);
    const color = i ? "#af7140" : "#49785f";
    text(c, `${CubesCn(id, locale)} · ${label(key)}`, 7, y, 18, ink, 650, "left", 257);
    text(c, `${score(before)}  →  ${score(best)}`, 473, y, 17, color, 650, "right", 194);
    box(c, 11, y + 29, 458, 2, 1, "#ecece7");
    box(c, 11, y + 29, 458 * k, 2, 1, color);
    dot(c, 11, y + 30, 4, color); dot(c, 11 + 458 * k, y + 30, 5, color);
    text(c, start, 7, y + 55, 15, muted, 550);
    text(c, label("elapsed", count(days, k)), 240, y + 55, 16, color, 700, "center", 184);
    text(c, end, 473, y + 55, 15, muted, 550, "right");
  });
}
