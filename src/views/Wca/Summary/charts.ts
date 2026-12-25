import { CubesCn } from "@/components/CubeIcon/cube";
import type { Locale } from "@/i18n/locales";
import type { summaryLabels } from "@/i18n/messages/wca-summary";
import type { PlayerSummary, SummaryEvent, SummaryPeriod } from "@/services/cubing-pro/wca/summary";
import { eventText } from "./eventName";
import type { Settings } from "./settings";
import type { Opening } from "./opening";
import { aqua, blue, box, dot, ease, ink, movingDot, muted, text, type Context } from "./draw";
import type { Footprint } from "./map";
import type { PeerBackground } from "./peerBackground";
import type { radarAxes } from "./radar";

export type Story = {
  settings?: Settings;
  opening?: Opening;
  peerBackground?: PeerBackground;
  drawOrbs?: ReturnType<typeof import("./peerOrbs").createPeerOrbs>["draw"];
  report: PlayerSummary;
  p: SummaryPeriod;
  radar: ReturnType<typeof radarAxes>;
  averageRadar: ReturnType<typeof radarAxes>;
  history?: SummaryEvent;
  averageHistory?: SummaryEvent;
  map: Footprint;
  locale: Locale;
  label: ReturnType<typeof summaryLabels>;
  name: string;
  range: string;
};
export const stats = ["competitions", "solved", "pbs", "cities"] as const;
export const medals = ["gold", "silver", "bronze"] as const;
export const medalPaint = ["#edaa42", "#8eaec5", "#cd8963"];
export const count = (n: number, progress: number) => Math.round(n * ease(progress)).toLocaleString("en-US");

// Keep the first and last year legible, even for multi-decade careers.
export function yearTicks(years: number) {
  const intervals = Math.floor((years - 1) / Math.ceil(years / 10));
  return Array.from({ length: intervals + 1 }, (_, i) => Math.round(i * (years - 1) / Math.max(1, intervals)));
}

// Web charts and portrait frames use the same logical 480 px drawing area.
export function drawPBs(c: Context, { p }: Story, progress: number, chapter: "singlePB" | "averagePB") {
  const metric = chapter === "singlePB" ? "single_pbs" : "average_pbs";
  const values = p.trend.map((v) => v[metric]);
  const dense = p.years > 12, inset = dense ? 21 : 8;
  const peak = Math.max(...values, 1), stride = (480 - 2 * inset) / values.length;
  const ticks = dense ? yearTicks(p.years) : null;
  const bar = Math.min(51, stride * 0.58);
  const height = 170, color = chapter === "singlePB" ? "#608873" : "#c38956";
  const points = values.map((v, i) => ({ x: inset + stride * (i + 0.5), y: 217 - height * v / peak, v }));
  const marked: number[] = [];
  if (dense) {
    for (const i of values.map((_, i) => i).sort((a, b) => values[b] - values[a])) {
      if (values[i] && marked.every((j) => Math.abs(i - j) * stride >= 39)) marked.push(i);
    }
  }
  c.save(); c.setLineDash([4, 5]); c.strokeStyle = "#94989148"; c.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    c.beginPath(); c.moveTo(5, 217 - i * height / 4); c.lineTo(475, 217 - i * height / 4); c.stroke();
  }
  c.setLineDash([]);
  points.forEach(({ x, y, v }, i) => {
    const k = ease((progress - 0.45 * i / points.length) * 1.9), top = 217 - (217 - y) * k;
    box(c, x - bar / 2, top - (v ? 0 : 3), bar, Math.max(3, 217 - top), 4, v ? color : "#e2e1dc");
    if (v && (!dense || marked.includes(i))) {
      text(c, Math.round(v * k), x, top - 16, 16, ink, 700, "center", dense ? 36 : stride - 2);
    }
    if (!ticks || ticks.includes(i)) text(c, p.trend[i].label, x, 244, 14, muted, 550, "center", dense ? 36 : stride - 2);
  });
  c.restore();
}

export function drawEvents(c: Context, { p, locale }: Story, progress: number) {
  const rows = p.events.slice(0, 5);
  const step = Math.min(65, 250 / rows.length);
  rows.forEach((e, i) => {
    const y = 134 + (i - (rows.length - 1) / 2) * step;
    const k = ease((progress - i * 0.075) * 1.5);
    eventText(c, e.event_id, CubesCn(e.event_id, locale), 5, y, 130);
    box(c, 149, y - 7, 261, 14, 7, "#f1f0ed");
    const g = ["#759486", "#c68b65", "#a99dbc", "#8a9eb0", "#cfb274"][i];
    if (e.solved) box(c, 149, y - 7, 261 * e.solved / rows[0].solved * k, 14, 7, g);
    text(c, Math.round(k * e.solved), 474, y, 18, ink, 700, "right", 57);
  });
}

export function drawRate(c: Context, { p, label }: Story, progress: number) {
  const k = ease(progress);
  for (const [fraction, color] of [[1, "#eeeee9"], [p.success_rate * k / 100, aqua]] as const) {
    c.beginPath(); c.arc(107, 133, 83, -Math.PI / 2, Math.PI * (2 * fraction - 0.5));
    c.lineWidth = 14; c.strokeStyle = color; c.lineCap = "round"; c.stroke();
  }
  if (p.success_rate && progress < 1) {
    const angle = Math.PI * 2 * p.success_rate * k / 100;
    movingDot(c, 107 + 83 * Math.sin(angle), 133 - 83 * Math.cos(angle), aqua, Math.sin(Math.PI * progress) * 1.8);
  }
  text(c, p.attempts ? `${(p.success_rate * k).toFixed(1)}%` : "—", 107, 124, 33, ink, 750, "center");
  text(c, label("rate"), 107, 157, 14, muted, 550, "center", 135);
  const rows = [[label("attempts"), p.attempts], [label("solved"), p.solved], ["DNF", p.dnf], ["DNS", p.dns]] as const;
  rows.forEach(([name, n], i) => {
    text(c, name, 240, 54 + i * 53, 16, muted, 550, "left", 142);
    text(c, count(n, progress), 465, 54 + i * 53, 23, i === 1 ? blue : ink, 700, "right", 79);
  });
}

export function drawPodium(c: Context, { p, label }: Story, progress: number) {
  [1, 0, 2].forEach((m, i) => {
    const k = ease((progress - i * 0.08) * 1.3);
    const x = 86 + i * 154, h = [129, 91, 65][m] * k;
    box(c, x - 74, 217 - h, 148, h, 10, `${medalPaint[m]}28`);
    dot(c, x, 188 - h, 20, medalPaint[m]);
    text(c, m + 1, x, 189 - h, 20, "#fff", 750, "center");
    text(c, Math.round(p.medals[m] * k), x, 217 - h / 2, 32, ink, 700, "center");
    text(c, label(medals[m]), x, 241, 15, muted, 550, "center", 130);
  });
}
