import { getIntlLocale } from "@/i18n/locales";
import { formatWcaPersonName } from "../utils/personName";
import { drawPodium, type Story } from "./charts";
import { barMark, blocky, box, centeredMark, dot, drawingTheme, eventIcon, palette, setTheme, text, wash, type Context } from "./draw";
import { drawIllustration, panel, wordmark } from "./illustration";
import { cityName, drawMap } from "./map";
import { drawQR } from "./qr";
import { drawBestRanks, rankDescription } from "./ranks";
import { storyTitle } from "./story";

export type Achievement = "podiums" | "bestRanks" | "rate";

export function achievementOptions({ p, settings }: Story) {
  const options: Achievement[] = [];
  if (p.podiums > 0) options.push("podiums");
  if (p.best_ranks?.length && !settings?.hidden.includes("bestRanks")) options.push("bestRanks");
  if (p.attempts || !options.length) options.push("rate");
  return options;
}

// Each tile must still read on its own after a social app crops the edges.
export function gridStats(story: Story, choice?: Achievement) {
  const { p, label, locale } = story, options = achievementOptions(story);
  const key = choice && options.includes(choice) ? choice : options[0];
  const achievement = key === "podiums" ? [key, p.podiums] as const
    : key === "bestRanks" ? [key, rankDescription(story)] as const
    : ["rate", p.attempts ? `${p.success_rate.toFixed(1)}%` : "—"] as const;
  const entries = [
    ["competitions", p.competitions], ["events", p.event_count], ["pbs", p.pbs],
    ["rounds", p.rounds], null, ["solved", p.solved],
    ["cities", p.city_count], achievement, ["peers", p.peer_count ?? p.peers?.length ?? 0],
  ] as const;
  return entries.map(entry => entry && ({ key: entry[0], name: label(entry[0]), value: entry[1].toLocaleString(locale) }));
}

type Metric = NonNullable<ReturnType<typeof gridStats>[number]>["key"];

function trend(c: Context, { p, locale }: Story, metric: "competitions" | "solved") {
  const t = palette(c), theme = drawingTheme(c), pixels = blocky(c);
  const n = p.trend.length;
  if (!n) return;
  const peak = Math.max(1, ...p.trend.map(v => v[metric] ?? 0));
  const points = p.trend.map((v, i) => ({ x: n === 1 ? 216 : 64 + 304 * i / (n - 1),
    y: 325 - (v[metric] ?? 0) * 81 / peak, value: v[metric] ?? 0, label: v.label }));
  const path = new Path2D();
  path.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < n; i++) {
    const a = points[i - 1], b = points[i], mid = (a.x + b.x) / 2;
    if (pixels) {
      path.lineTo(mid, a.y); path.lineTo(mid, b.y); path.lineTo(b.x, b.y);
    } else if (theme === "cyber" || theme === "glitch") path.lineTo(b.x, b.y);
    // Horizontal tangents keep the curve within the actual bucket values.
    else path.bezierCurveTo(mid, a.y, mid, b.y, b.x, b.y);
  }
  c.save();
  for (let i = 0; i < 3; i++) box(c, 59, 325 - i * 40.5, 314, 1, 0, `${t.muted}32`);
  if (theme !== "minimal") {
    const fill = new Path2D(path), tint = c.createLinearGradient(0, 242, 0, 328);
    fill.lineTo(points[n - 1].x, 325); fill.lineTo(points[0].x, 325);
    tint.addColorStop(0, `${t.primary}55`); tint.addColorStop(1, `${t.primary}05`);
    c.fillStyle = tint; c.fill(fill);
  }
  c.lineWidth = theme === "minimal" ? 2 : 4; c.strokeStyle = t.primary;
  c.lineJoin = pixels ? "miter" : "round";
  if (theme === "glitch" || theme === "ink" || theme === "doodle") {
    c.save(); c.translate(2, 4); c.lineWidth = theme === "glitch" ? 3 : 1.5;
    c.strokeStyle = theme === "glitch" ? t.second : `${t.primary}80`; c.stroke(path); c.restore();
  }
  c.stroke(path);
  const month = new Intl.DateTimeFormat(getIntlLocale(locale), { month: "short" });
  const ticks = n > 6 ? Array.from({ length: 6 }, (_, i) => Math.round(i * (n - 1) / 5)) : null;
  let lastPeak = -Infinity;
  points.forEach(({ x, y, value, label }, i) => {
    if (value === peak || n <= 12) {
      dot(c, x, y, value === peak ? 7 : 4, t.card);
      dot(c, x, y, value === peak ? 5.5 : 3, value === peak ? t.second : t.primary);
    }
    if (value === peak && x - lastPeak >= 40) {
      text(c, value, x, y - 19, 18, t.second, 700, "center", 40); lastPeak = x;
    }
    if (ticks && !ticks.includes(i)) return;
    const tick = p.years === 1 && +label >= 1 && +label <= 12 ? month.format(new Date(p.start_year, +label - 1, 1)) : label;
    text(c, tick, x, 348, 15, t.muted, 550, "center", 44);
  });
  c.restore();
}

function events(c: Context, { p, theme }: Story) {
  const t = palette(c), n = p.events.length;
  const tilt = theme === "doodle" ? 0.34 : theme === "ink" ? 0.18 : theme === "plain" ? 0.12 : 0;
  const size = n <= 4 ? Math.min(108, 288 / n) : Math.min(56, 620 / n);
  // A few events fit below the headline. Larger sets wrap around it, with
  // deterministic variations so the same PNG can be regenerated on demand.
  p.events.forEach(({ event_id }, i) => {
    const a = (i + 0.28) * 2 * Math.PI / n, wave = Math.sin(4.3 * i + 1);
    // Push diagonal icons out a little to clear wide two-digit numbers.
    const radius = 1 + 0.12 * Math.sin(2 * a) ** 2;
    const x = n <= 4 ? 216 + (i - (n - 1) / 2) * Math.min(115, 336 / n) : 216 + (146 + 8 * wave) * radius * Math.sin(a);
    const y = n <= 4 ? 284 + (n === 1 ? 0 : 11 * wave) : 215 - (131 - size / 3 + 5 * wave) * radius * Math.cos(a);
    c.save(); c.translate(x, y); c.rotate(tilt * wave);
    const color = [t.primary, t.second, t.ink, t.third][i % 4];
    const side = size * (0.9 + wave * 0.1);
    if (theme === "glitch" || theme === "pixel") eventIcon(c, event_id, 2, 3, side, `${t.muted}55`);
    eventIcon(c, event_id, 0, 0, side, color);
    c.restore();
  });
}

function rankedRows(c: Context, s: Story, rows: { name: string; count: number }[]) {
  const t = palette(c);
  if (!rows.length) return drawIllustration(c, s, 48, 220, 336, 133);
  rows.forEach(({ name, count }, i) => {
    const y = 286 + (i - (rows.length - 1) / 2) * 46;
    const color = [t.primary, t.second, t.third][i];
    text(c, name, 55, y, 22, t.ink, 600, "left", 143);
    box(c, 211, y - 6, 100, 12, 6, `${t.muted}22`);
    barMark(c, 211, y - 6, 100 * count / Math.max(1, rows[0].count), 12, color);
    text(c, `×${count}`, 379, y, 21, color, 700, "right", 61);
  });
}

function miniature(c: Context, s: Story, key: Metric) {
  const t = palette(c), { p, locale } = s;
  switch (key) {
    case "competitions": case "solved": return trend(c, s, key);
    case "events": return events(c, s);
    case "cities":
      if (!s.map.points.length) {
        return rankedRows(c, s, [...p.cities].sort((a, b) => b.competitions - a.competitions).slice(0, 3)
          .map(city => ({ name: cityName(city, locale), count: city.competitions })));
      }
      c.save(); c.translate(48, 178); c.scale(0.7, 0.7); drawMap(c, s.map, 1, 0); c.restore();
      break;
    case "peers":
      // The service ranks by shared competitions and filters restricted IDs.
      return rankedRows(c, s, (p.peers ?? []).slice(0, 3).map(peer => ({
        name: formatWcaPersonName(peer.name || peer.wca_id), count: peer.competitions,
      })));
    case "podiums":
      c.save(); c.translate(48, 181); c.scale(0.7, 0.7); drawPodium(c, s, 1); c.restore();
      break;
    case "rate": {
      const n = p.attempts ? Math.round(p.success_rate / 2.5) : 0;
      for (let i = 0; i < 40; i++) {
        c.save(); c.translate(216, 343); c.rotate((i - 19.5) * Math.PI / 40);
        box(c, -3, -110, 6, i % 5 ? 21 : 29, 2, i < n ? t.primary : `${t.muted}44`); c.restore();
      }
      if (p.attempts) text(c, `${p.solved} / ${p.attempts}`, 216, 322, 22, t.ink, 600, "center", 148);
      break;
    }
    case "pbs": {
      const step = 306 / Math.max(1, p.trend.length), width = Math.min(39, step * 0.68);
      const peak = Math.max(1, ...p.trend.map(v => v.pbs ?? 0));
      p.trend.forEach((v, i) => {
        const x = 63 + (i + 0.5) * step - width / 2;
        const single = 93 * (v.single_pbs ?? 0) / peak, average = 93 * (v.average_pbs ?? 0) / peak;
        barMark(c, x, 320 - single, width, single, t.primary, true);
        barMark(c, x, 320 - single - average, width, average, t.second, true);
        if (!v.pbs) box(c, x, 317, width, 3, 1, `${t.muted}44`);
      });
      text(c, `${s.label("singlePB")} ${p.single_pbs}`, 135, 346, 17, t.primary, 650, "center", 150);
      text(c, `${s.label("averagePB")} ${p.average_pbs}`, 297, 346, 17, t.second, 650, "center", 150);
      break;
    }
    case "rounds": {
      const rows = p.events.filter(e => e.rounds > 0).sort((a, b) => b.rounds - a.rounds).slice(0, 5);
      if (!rows.length) return drawIllustration(c, s, 48, 220, 336, 133);
      rows.forEach(({ rounds, event_id }, i) => {
        const x = 216 + (i - (rows.length - 1) / 2) * 62, color = i % 2 ? t.second : t.primary;
        const h = 72 * rounds / rows[0].rounds;
        barMark(c, x - 19, 308 - h, 38, h, color, true);
        text(c, rounds, x, 293 - h, 18, t.ink, 650, "center", 48);
        eventIcon(c, event_id, x, 337, 33, color);
      });
    }
  }
}

export function gridTile(s: Story, index: number, canvas: HTMLCanvasElement, choice?: Achievement) {
  canvas.width = canvas.height = 1080;
  const c = canvas.getContext("2d", { alpha: false })!;
  c.scale(2.5, 2.5); setTheme(c, s.theme);
  const t = palette(c), stat = gridStats(s, choice)[index];
  wash(c, 432, 432); panel(c, 16, 16, 400, 400);
  if (stat) {
    wordmark(c, 37, 38);
    text(c, `${s.range}   /   0${index + 1}`, 392, 49, 15, t.muted, 600, "right", 178);
    text(c, `${s.name}   ·   ${s.report.wca_id}`, 216, 382, 16, t.muted, 550, "center", 336);
    if (stat.key === "bestRanks") {
      text(c, stat.name, 216, 97, 35, t.ink, 650, "center", 326);
      c.save(); c.translate(30, 137); c.scale(0.775, 0.775); drawBestRanks(c, s, 1); c.restore();
      return;
    }
    const ring = stat.key === "events" && s.p.events.length > 4;
    const map = stat.key === "cities" && s.map.points.length > 0;
    const sticker = s.theme === "doodle" && index % 2 === 0 && s.art?.stickers;
    if (sticker) {
      const j = index === 0 ? 0 : index === 2 ? 1 : index === 6 ? 2 : 3;
      c.save(); c.globalCompositeOperation = "multiply";
      c.drawImage(sticker, 189 * (j % 2), 189 * (j >> 1), 189, 189, 321, 78, 70, 70); c.restore();
    }
    centeredMark(c, stat.value, 216, ring ? 184 : map ? 101 : 114, ring ? 82 : map ? 74 : 94,
      index % 2 ? t.primary : t.ink, ring ? 136 : sticker ? 204 : 324);
    text(c, stat.name, 216, ring ? 246 : map ? 155 : 182, map ? 31 : 35, t.ink, 650, "center", ring ? 169 : 316);
    miniature(c, s, stat.key);
  } else {
    text(c, `${s.range}   ${storyTitle(s)}`, 216, 59, 27, t.primary, 700, "center", 341);
    text(c, s.name, 216, 115, 50, t.ink, 700, "center", 329);
    text(c, s.report.wca_id, 216, 158, 18, t.muted, 600, "center", 268);
    if (s.qr) {
      drawQR(c, s, 118, 176, 196);
      text(c, s.label("scan"), 216, 385, 17, t.primary, 550, "center", 340);
    } else drawIllustration(c, s, 37, 181, 358, 211);
  }
}
