import type { Locale } from "@/i18n/locales";
import type { SummaryCity } from "@/services/cubing-pro/wca/summary";
import { resolveWcaCityToChinese } from "../PlayerComponents/region/china_citys";
import type { Theme } from "./themes";
import { box, clamp, dot, ease, chartFont, palette, setTheme, drawingTheme, ink, movingDot, text, type Context } from "./draw";

type Position = [number, number];
type Geometry = { type: "Polygon"; coordinates: Position[][] } | { type: "MultiPolygon"; coordinates: Position[][][] };
type Boundaries = { features: { geometry: Geometry }[] };
export type Footprint = ReturnType<typeof makeMap>;
const width = 480, height = 268;

export function cityName(place: SummaryCity, locale: Locale) {
  const [name, province] = place.city.split(/,\s*/);
  if (place.country === "China" && (locale === "zh-CN" || locale === "yue-Hant-HK")) {
    return resolveWcaCityToChinese(name, province?.replace(/ Province$/, "")) ?? name;
  }
  return name;
}

let layers: Promise<Boundaries[]> | undefined;
export function loadBoundaries() {
  layers ??= Promise.all(["world", "100000_full"].map(async (file) => {
    const request = new AbortController();
    const timeout = setTimeout(() => request.abort(), 5000);
    try {
      const res = await fetch(`/geo/bound/${file}.json`, { signal: request.signal });
      if (!res.ok) return { features: [] };
      const data: Boundaries = await res.json();
      return Array.isArray(data?.features) ? data : { features: [] };
    } catch {
      return { features: [] };
    } finally {
      clearTimeout(timeout);
    }
  })).then((data) => {
    if (data.some(layer => !layer.features.length)) layers = undefined;
    return data;
  });
  return layers;
}

// Bake the geographic layer once per period. Only the route and markers move.
export function makeMap(cities: SummaryCity[], locale: Locale, data: Boundaries[], theme: Theme = "plain") {
  const base = document.createElement("canvas");
  base.width = width * 3; base.height = height * 3;
  const c = base.getContext("2d")!;
  setTheme(c, theme);
  const t = palette(c), classic = theme === "plain";
  c.scale(3, 3);
  const located = cities.filter((p) => p.located);
  const latitudes = located.map((p) => p.lat), longitudes = located.map((p) => p.lng);
  const bounds = (a: number[], fallback: number) => a.length ? [Math.min(...a), Math.max(...a)] : [fallback, fallback];
  const [left, right] = bounds(longitudes, 104), [bottom, top] = bounds(latitudes, 35);
  const midLat = (bottom + top) / 2, midLng = (left + right) / 2;
  const aspect = Math.max(0.35, Math.cos(midLat * Math.PI / 180));
  const scale = Math.min((width - 118) / Math.max(12, (right - left) * aspect), (height - 64) / Math.max(10, top - bottom));
  const project = (lng: number, lat: number): Position => [width / 2 + (lng - midLng) * scale * aspect, height / 2 - (lat - midLat) * scale];
  const water = c.createLinearGradient(0, 0, width, height);
  water.addColorStop(0, classic ? "#f7f7f4" : t.card); water.addColorStop(1, classic ? "#edeeea" : t.bg);
  box(c, 0, 0, width, height, 0, water);
  for (const [index, layer] of data.entries()) {
    for (const { geometry } of layer.features) {
      if (geometry?.type !== "MultiPolygon" && geometry?.type !== "Polygon") continue;
      const polygons = geometry.type === "MultiPolygon" ? geometry.coordinates : [geometry.coordinates];
      for (const polygon of polygons) {
        c.beginPath();
        for (const ring of polygon) {
          for (const [i, [lng, lat]] of ring.entries()) {
            const [x, y] = project(lng, lat);
            if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
          }
          c.closePath();
        }
        c.fillStyle = classic ? (index ? "#d4dfd3" : "#dfe4d9") : `${t.primary}${index ? "22" : "18"}`; c.fill("evenodd");
        c.lineWidth = 0.95; c.strokeStyle = classic ? "#fffffa" : t.card; c.stroke();
      }
    }
  }
  for (let x = 8; x < width; x += 12) for (let y = 8; y < height; y += 12) dot(c, x, y, 0.65, "#666c5a18");
  const points = located.map((p) => {
    const [x, y] = project(p.lng, p.lat);
    return { x, y, name: cityName(p, locale), date: p.first_date, visits: p.competitions };
  });
  // Place labels in visit order of importance, keeping dense clusters readable.
  const labels: { x: number; y: number; w: number; index: number }[] = [];
  c.font = `600 13px ${chartFont(c, 13)}`;
  for (const { p, index } of points.map((p, index) => ({p, index})).sort((a, b) => b.p.visits - a.p.visits)) {
    if (labels.length === 8) break;
    const w = Math.min(c.measureText(p.name).width + 18, 107);
    for (const [dx, dy] of [[12, 0], [-w - 12, 0], [-w / 2, -25], [-w / 2, 25]]) {
      const x = p.x + dx, y = p.y + dy;
      if (x < 4 || x + w > width - 4 || y < 16 || y > height - 16) continue;
      if (labels.some((l) => Math.abs(l.y - y) < 25 && l.x < x + w + 4 && l.x + l.w + 4 > x)) continue;
      if (points.some((q) => q.x > x - 8 && q.x < x + w + 8 && Math.abs(q.y - y) < 18)) continue;
      labels.push({ x, y, w, index }); break;
    }
  }
  return { base, points, labels };
}

export function drawMap(c: Context, map: Footprint, progress: number, time: number) {
  const { base, points, labels } = map;
  const t = palette(c), classic = drawingTheme(c) === "plain";
  c.save(); c.beginPath(); c.roundRect(0, 0, width, height, 14); c.clip();
  c.drawImage(base, 0, 0, width, height);
  const n = points.length, current = progress * n;
  c.setLineDash([4, 3]); c.lineWidth = 1.6; c.strokeStyle = classic ? "#986746ab" : t.second;
  for (let i = 1; i < n && i < current + 1; i++) {
    const a = points[i - 1], b = points[i], t = clamp(current - i + 1);
    const mx = (a.x + b.x) / 2 + (a.y - b.y) * 0.23, my = (a.y + b.y) / 2 + (b.x - a.x) * 0.23;
    const x = a.x + t * (mx - a.x), y = a.y + t * (my - a.y);
    const endX = x * (1 - t) + t * (mx * (1 - t) + b.x * t);
    const endY = y * (1 - t) + t * (my * (1 - t) + b.y * t);
    c.beginPath(); c.moveTo(a.x, a.y);
    c.quadraticCurveTo(x, y, endX, endY); c.stroke();
    if (t < 1) movingDot(c, endX, endY, classic ? "#d6793e" : palette(c).second);
  }
  c.setLineDash([]);
  points.forEach(({ x, y, visits }, i) => {
    const k = ease(current - i);
    if (!k) return;
    const r = (4.5 + Math.min(3, visits / 2)) * k;
    const active = current < n && Math.floor(current) === i;
    dot(c, x, y, r + 5 + (active ? 4 * (1 + Math.sin(time * 4)) : 0), `${active ? t.second : t.primary}44`);
    dot(c, x, y, r + 1.8, "white"); dot(c, x, y, r, classic ? (active ? "#e0864a" : "#b3683c") : active ? t.second : t.primary);
  });
  const opacity = c.globalAlpha;
  for (const { x, y, w, index } of labels) {
    c.globalAlpha = opacity * ease(current - index);
    box(c, x, y - 11, w, 22, 7, t.card);
    text(c, points[index].name, x + w / 2, y + 1, 13, ink, 600, "center", w - 10);
  }
  c.globalAlpha = opacity;
  if (current < n) {
    const point = points[Math.floor(current)];
    const x = point.x > width / 2 ? 12 : width - 134;
    box(c, x, 12, 122, 56, 10, "#303831ef");
    text(c, point.name, x + 61, 31, 17, "white", 650, "center", 106);
    text(c, point.date, x + 61, 53, 13, "#e8e2d9", 550, "center");
  }
  c.restore();
}
