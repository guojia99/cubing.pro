import { CubesCn } from "@/components/CubeIcon/cube";
import type { Locale } from "@/i18n/locales";
import type { SummaryEvent } from "@/services/cubing-pro/wca/summary";
import { formatRankingResult } from "../CustomRanking/ranking";
import type { Story } from "./charts";
import { palettes, type Theme } from "./themes";
import { clamp, dot, ease, eventText, drawingTheme, chartFont, setTheme, palette, muted, text, type Context } from "./draw";
import { isMulti } from "./opening";
import { scores, type ResultKind } from "./results";

// The API orders events by solve count and supplies each metric per meet.
// Times and move counts are lower-is-better. Multi-blind codes aren't ratios.
export function radarAxes(events: SummaryEvent[], locale: Locale, kind: ResultKind = "single") {
  const axes = events.map((event) => {
    const { points: history, best } = scores(event, kind);
    const date = kind === "single" ? event.source?.date : history.find((v) => v.meet_id === event.average_meet_id)?.date;
    return { event_id: event.event_id, best, history, date: date ?? history.find((v) => v.best === best)?.date };
  }).filter(({ event_id, best, history }) =>
    !isMulti(event_id) && best > 0 && history.length >= 2 && history[0].best > 0 && history.at(-1)!.best > 0,
  );
  // The backend supplies one result per competition. Keep separate meets on
  // the same day and never backfill an event before its first valid score.
  const timeline = [...new Map(axes.flatMap(({ history }) => history.map((p) => [p.meet_id, p.date] as const)))]
    .map(([id, date]) => ({ id, date }))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  // Bound motion in a long career. Preserve the best meet on every axis,
  // and leave every other meet available on the interactive timeline.
  const stops = new Set<number>();
  for (const { history, best } of axes) {
    const id = history.find((p) => p.best === best)?.meet_id;
    const index = timeline.findIndex((meet) => meet.id === id);
    if (index >= 0) stops.add(index);
  }
  const intervals = timeline.length <= 10 ? timeline.length - 1 : 3;
  for (let i = 0; i <= intervals; i++) stops.add(Math.round(i * (timeline.length - 1) / Math.max(intervals, 1)));
  const playback = [...stops].sort((a, b) => a - b);
  return axes.map(({ event_id: id, history, best, date }) => {
    const score = (value: number) => formatRankingResult(value, id, kind);
    const point = (p: SummaryEvent["history"][number]) => ({
      date: p.date, value: score(p.best), radius: clamp(best / p.best),
    });
    const byMeet = new Map(history.map((p) => [p.meet_id, point(p)]));
    let latest: ReturnType<typeof point> | undefined;
    const frames = timeline.map((meet) => {
      latest = byMeet.get(meet.id) ?? latest;
      return latest;
    });
    return { id, name: CubesCn(id, locale), timeline, frames, playback, first: point(history[0]), last: point(history.at(-1)!),
      best: { value: score(best), date } };
  });
}

export const hasRadar = (axes: ReturnType<typeof radarAxes>) => axes.length >= 5;
export function radarColors(theme: Theme = "plain") {
  const t = palettes[theme];
  return { first: t.second, last: theme === "plain" ? "#386e56" : t.primary, best: t.third };
}
export type RadarSeries = keyof ReturnType<typeof radarColors>;
export const radarHeight = 412;

function marker(c: Context, x: number, y: number, color: string) {
  const { first: start, last: finish, best: bestColor } = radarColors(drawingTheme(c));
  if (color === bestColor) {
    // The corners stay visible when a first or last result ties the best.
    c.save(); c.translate(x, y); c.rotate(Math.PI / 4);
    c.fillStyle = bestColor; c.fillRect(-5.5, -5.5, 11, 11);
    c.restore();
  } else if (color === start) {
    dot(c, x, y, 5, start); dot(c, x, y, 3.4, palette(c).card);
  } else {
    dot(c, x, y, 3.8, palette(c).card); dot(c, x, y, 3, finish);
  }
}

const shortNames: Record<string, string> = {
  "333oh": "OH", "333fm": "FMC", "333bf": "3BLD", "444bf": "4BLD", "555bf": "5BLD", "333ft": "Feet",
};

function axisName(c: Context, { id, name }: ReturnType<typeof radarAxes>[number], width: number) {
  c.font = `650 16px ${chartFont(c, 16)}`;
  if (c.measureText(name).width <= width) return name;
  return /^([2-7])\1\1$/.test(id) ? `${id[0]}×${id[0]}` : shortNames[id] ?? name;
}

export function drawRadar(c: Context, story: Story, progress: number, showScores = false, kind: ResultKind = "single", seek = -1, selected?: RadarSeries) {
  const { label } = story, radar = kind === "single" ? story.radar : story.averageRadar;
  setTheme(c, story.theme);
  const colors = radarColors(story.theme), t = palette(c);
  const { first: start, last: finish, best: bestColor } = colors;
  const n = radar.length;
  if (!hasRadar(radar)) return;
  const cx = 240, cy = showScores ? 148 : radarHeight / 2, radius = showScores ? 96 : 142;
  // In the shorter export canvas, split labels into two columns. Rotate
  // slightly so that no vertex has to share the vertical axis with the legend.
  const offset = showScores ? (n % 2 ? 0.25 : 0.5) : 0;
  const vertices = radar.map((axis, i) => {
    const angle = 2 * Math.PI * (i + offset) / n;
    const x = radius * Math.sin(angle), y = -radius * Math.cos(angle);
    return { ...axis, x, y, side: Math.abs(x) < 1 ? 0 : Math.sign(x), tx: cx, ty: cy + Math.sign(y) * 174 };
  });
  c.save();
  c.lineJoin = "round";
  for (const side of [-1, 1]) {
    const rows = vertices.filter((v) => v.side === side).sort((a, b) => a.y - b.y);
    const gap = Math.min(46, 340 / (rows.length - 1));
    rows.forEach((v, i) => {
      if (showScores) {
        v.ty = cy + (i - (rows.length - 1) / 2) * Math.min(54, 234 / rows.length);
        c.beginPath(); c.moveTo(cx + v.x, cy + v.y); c.lineTo(cx + side * 104, v.ty);
        c.strokeStyle = `${t.muted}55`; c.lineWidth = 1; c.stroke();
      } else {
        // Keep both lines of each label clear of the chart and the preceding
        // label. Reserve room below for all remaining labels on the same side.
        const top = i ? rows[i - 1].ty + gap : cy - 170;
        const bottom = cy + 170 - (rows.length - 1 - i) * gap;
        v.ty = Math.max(top, Math.min(bottom, cy + v.y * 1.16));
        const nearY = Math.max(0, Math.abs(v.ty - cy) - 20);
        const edge = Math.sqrt(Math.max(0, radius ** 2 - nearY ** 2));
        v.tx = cx + side * Math.min(195, Math.max(Math.abs(v.x), edge) + 54);
      }
    });
  }
  const polygon = (radii: number[], stroke: string, width: number, fill?: string) => {
    c.beginPath();
    vertices.forEach(({ x, y }, i) => c.lineTo(cx + x * radii[i], cy + y * radii[i]));
    c.closePath();
    if (fill) { c.fillStyle = fill; c.fill(); }
    c.strokeStyle = stroke; c.lineWidth = width; c.stroke();
  };
  if (story.theme === "cyber" || story.theme === "arcade") c.setLineDash([3, 4]);
  for (const k of [1, 0.75, 0.5, 0.25]) {
    if (story.theme === "minimal" || story.theme === "ink") {
      c.beginPath(); c.arc(cx, cy, radius * k, 0, Math.PI * 2);
      c.strokeStyle = `${t.muted}55`; c.lineWidth = 0.8; c.stroke();
    } else polygon(Array(n).fill(k), `${t.muted}44`, 1, k === 1 ? `${finish}08` : undefined);
  }
  c.setLineDash([]);
  c.beginPath();
  for (const { x, y } of vertices) { c.moveTo(cx, cy); c.lineTo(cx + x, cy + y); }
  c.stroke();

  // Keep the first and period-best lines fixed. Only the latest line follows the timeline.
  const { timeline, playback } = radar[0], end = timeline.length - 1;
  const position = clamp((progress - 0.12) / 0.76) * (playback.length - 1), index = Math.floor(position);
  const step = seek >= 0 ? Math.min(seek, end) : playback[index];
  const next = seek >= 0 ? step : playback[index + 1] ?? step, k = ease(position - index);
  const shown = k >= 0.5 ? next : step;
  const first = vertices.map((a) => a.first.radius);
  const current = vertices.map(({ frames }) => {
    const from = frames[step], to = frames[next];
    return from && to ? from.radius + (to.radius - from.radius) * k : frames[shown]?.radius;
  });
  const alpha = c.globalAlpha * ease(progress / 0.22);
  const opacity = (series: RadarSeries) => selected && selected !== series ? alpha * 0.16 : alpha;
  c.save();
  // All scores are normalized to their own event's best, so its radius is always one.
  c.globalAlpha = opacity("best");
  polygon(Array(n).fill(1), bestColor, 4);
  vertices.forEach(({ x, y }) => marker(c, cx + x, cy + y, bestColor));
  c.globalAlpha = opacity("first");
  c.setLineDash([5, 4]);
  polygon(first, start, 2, `${start}12`);
  c.setLineDash([]);
  vertices.forEach(({ x, y }, i) => marker(c, cx + x * first[i], cy + y * first[i], start));
  c.globalAlpha = opacity("last") * ease((progress - 0.12) / 0.3);
  if (current.every((r) => r !== undefined)) polygon(current, finish, 2.6, `${finish}33`);
  else {
    // Before all axes have results, draw only observed adjacent segments.
    c.beginPath();
    vertices.forEach(({ x, y }, i) => {
      const j = (i + 1) % n, a = current[i], b = current[j];
      if (a === undefined || b === undefined) return;
      c.moveTo(cx + x * a, cy + y * a);
      c.lineTo(cx + vertices[j].x * b, cy + vertices[j].y * b);
    });
    c.strokeStyle = finish; c.lineWidth = 2.6; c.stroke();
  }
  vertices.forEach(({ x, y }, i) => {
    const r = current[i];
    if (r === undefined) return;
    marker(c, cx + x * r, cy + y * r, finish);
  });
  c.restore();

  for (const v of vertices) {
    const { side, tx, ty, best, first, frames } = v;
    if (showScores) {
      const left = side < 0 ? 4 : 350, dense = n > 16;
      const size = dense ? 12 : n > 12 ? 14 : 16;
      eventText(c, v.id, axisName(c, v, 42), left, ty - (dense ? 6 : 7), 59, size);
      text(c, best.value, left + 126, ty - (dense ? 6 : 7), size, bestColor, 700, "right", 64);
      text(c, `${first.value} → ${frames[shown]?.value ?? "—"}`, left, ty + (dense ? 6 : 8), size - (dense ? 2 : 3), muted, 550, "left", 126);
    } else {
      const result = selected === "first" ? first : selected === "last" ? frames[shown] : best;
      eventText(c, v.id, axisName(c, v, 63), tx, ty - 9, 86, 18, true);
      text(c, result?.value ?? "—", tx, ty + 11, 17, colors[selected ?? "best"], 650, "center", 86);
    }
  }
  if (showScores) drawLegend(c, [label("radarFirst"), shown === end ? label("radarLast") : timeline[shown].date, label(kind)]);
  c.restore();
  return shown;
}

function drawLegend(c: Context, legends: string[]) {
  Object.values(radarColors(drawingTheme(c))).forEach((color, i) => {
    const size = 15;
    c.font = `600 ${size}px ${chartFont(c, size)}`;
    const x = 80 + 160 * i - (36 + Math.min(116, c.measureText(legends[i]).width)) / 2;
    c.setLineDash(i === 0 ? [5, 4] : []);
    c.strokeStyle = color; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(x, 16); c.lineTo(x + 26, 16); c.stroke();
    marker(c, x + 13, 16, color);
    text(c, legends[i], x + 36, 16, size, color, 600, "left", 116);
  });
}
