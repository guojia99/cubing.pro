import { palettes, type Theme } from "./themes";
import { CubesAttributesMap } from "@/components/CubeIcon/cube_map";

export type Context = CanvasRenderingContext2D;
export const ink = "#2b302f", blue = "#486477", aqua = "#709880", muted = "#676e6b";
// Different canvases can be painting the preview, an export and charts at once.
const themes = new WeakMap<Context, Theme>();
export function setTheme(c: Context, key: Theme = "plain") { themes.set(c, key); }
export const drawingTheme = (c: Context) => themes.get(c) ?? "plain";
export const palette = (c: Context) => palettes[drawingTheme(c)];
export const blocky = (c: Context) => ["arcade", "pixel"].includes(drawingTheme(c));
export const chartFont = (c: Context, size: number) => {
  const t = palette(c);
  return size >= 20 && !(drawingTheme(c) === "arcade" && size < 28) ? t.display : t.font;
};
export const clamp = (n: number) => Math.max(0, Math.min(1, n));
export const ease = (n: number) => 1 - (1 - clamp(n)) ** 3;
export function text(c: Context, value: string | number, x: number, y: number, size: number, color = ink,
  weight = 600, align: CanvasTextAlign = "left", width = Infinity) {
  const t = palette(c);
  c.fillStyle = color === ink ? t.ink : color === muted ? t.muted : color === blue ? t.primary : color === aqua && drawingTheme(c) !== "plain" ? t.primary : color;
  const family = chartFont(c, size);
  if (drawingTheme(c) !== "plain") weight = Math.min(weight, 700);
  c.font = `${weight} ${size}px ${family}`;
  c.textAlign = align;
  c.textBaseline = "middle";
  const s = String(value);
  if (Number.isFinite(width) && c.measureText(s).width > width) {
    c.font = `${weight} ${size * width / c.measureText(s).width}px ${family}`;
  }
  c.fillText(s, x, y);
}

const iconFont = '"cubing-icons"';
const eventGlyphs = new Map<string, string>();

// A static canvas won't repaint when the font finishes loading.
export async function loadEventIcons() {
  if (eventGlyphs.size) return;
  const faces = await document.fonts.load(`16px ${iconFont}`).catch(() => []);
  if (!faces.length) return;
  for (const [id, { Icon }] of CubesAttributesMap) {
    if (Icon) eventGlyphs.set(id, String.fromCodePoint(parseInt(Icon, 16)));
  }
  // Retired WCA events without scramble settings in CubesAttributesMap.
  eventGlyphs.set("333mbo", "\uea0f");
  eventGlyphs.set("magic", "\uea18");
  eventGlyphs.set("mmagic", "\uea1a");
}

// Display numerals and puzzle glyphs have very different ascenders across themes.
export function centeredMark(c: Context, value: string, x: number, y: number, size: number, color: string,
  width: number, font = `700 ${size}px ${chartFont(c, size)}`) {
  c.save();
  c.font = font;
  c.fillStyle = color; c.textAlign = "center"; c.textBaseline = "alphabetic";
  const bounds = c.measureText(value);
  const scale = Math.min(1, width / bounds.width, size / (bounds.actualBoundingBoxAscent + bounds.actualBoundingBoxDescent));
  c.translate(x, y); c.scale(scale, scale);
  c.fillText(value, 0, (bounds.actualBoundingBoxAscent - bounds.actualBoundingBoxDescent) / 2);
  c.restore();
}

export function eventIcon(c: Context, id: string, x: number, y: number, size: number, color: string) {
  const glyph = eventGlyphs.get(id);
  if (glyph) centeredMark(c, glyph, x, y, size, color, size, `${size}px ${iconFont}`);
  else text(c, id, x, y, size * 0.55, color, 650, "center", size);
}

const shortNames: Record<string, string> = {
  "333oh": "OH", "333fm": "FMC", "333bf": "3BLD", "444bf": "4BLD", "555bf": "5BLD", "333ft": "Feet",
  "333mbf": "MBLD", "333mbo": "MBLD (old)",
};

// Keep the localized event name unless it would shrink the label below 16px.
export function compactEventLabel(c: Context, id: string, name: string, width: number, suffix = "") {
  c.font = `650 16px ${chartFont(c, 16)}`;
  if (c.measureText(name + suffix).width <= width) return name + suffix;
  const short = /^([2-7])\1\1$/.test(id) ? `${id[0]}×${id[0]}` : shortNames[id] ?? name;
  return short + suffix;
}

export function eventText(c: Context, id: string, name: string, x: number, y: number, width: number, size = 16, center = false) {
  const glyph = eventGlyphs.get(id);
  const gap = 5, iconWidth = glyph ? size + gap : 0, limit = width - iconWidth;
  c.save();
  if (center) {
    c.font = `650 ${size}px ${chartFont(c, size)}`;
    x -= (Math.min(limit, c.measureText(name).width) + iconWidth) / 2;
  }
  text(c, name, x, y, size, ink, 650, "left", limit);
  if (glyph) {
    const label = c.measureText(name);
    const middle = y + (label.actualBoundingBoxDescent - label.actualBoundingBoxAscent) / 2;
    c.font = `${size}px ${iconFont}`;
    c.fillText(glyph, x + label.width + gap, middle);
  }
  c.restore();
}

export function box(c: Context, x: number, y: number, w: number, h: number, r: number, color: string | CanvasGradient) {
  c.fillStyle = color;
  const key = drawingTheme(c);
  c.beginPath();
  if (r && key === "cyber") {
    const d = Math.min(w / 4, h / 3, 13);
    c.moveTo(x + d, y); c.lineTo(x + w, y); c.lineTo(x + w, y + h - d);
    c.lineTo(x + w - d, y + h); c.lineTo(x, y + h); c.lineTo(x, y + d); c.closePath();
  } else if (r && key === "doodle") {
    c.roundRect(x, y, w, h, [r * 1.3, r / 2, r, r * 0.75]);
  } else c.roundRect(x, y, w, h, key === "plain" ? r : key === "ink" ? r / 4 : 0);
  c.fill();
}
export function dot(c: Context, x: number, y: number, r: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  if (blocky(c) && r <= 10) c.rect(x - r, y - r, 2 * r, 2 * r);
  else if (drawingTheme(c) === "cyber" && r <= 10) {
    c.moveTo(x - r, y); c.lineTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.closePath();
  } else c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}

// Draw only on the moving edge so the final chart remains uncluttered.
export function movingDot(c: Context, x: number, y: number, color: string, opacity = 1) {
  c.save(); c.globalAlpha *= clamp(opacity);
  const halo = c.createRadialGradient(x, y, 3, x, y, 17);
  halo.addColorStop(0, `${color}9c`); halo.addColorStop(1, `${color}00`);
  c.fillStyle = halo; c.fillRect(x - 17, y - 17, 34, 34);
  dot(c, x, y, 5.5, color); dot(c, x, y, 3, "#fffef8");
  c.restore();
}

export function lineTip(c: Context, points: { x: number; y: number }[], x: number, color: string) {
  const i = points.findIndex((p) => p.x >= x);
  if (i < 1) return;
  const a = points[i - 1], b = points[i];
  const y = blocky(c) ? a.y : a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x);
  movingDot(c, x, y, color, Math.min(x - points[0].x, points[points.length - 1].x - x) / 14);
}

export function wash(c: Context, w: number, h: number) {
  const t = palette(c), key = drawingTheme(c);
  box(c, 0, 0, w, h, 0, t.bg);
  c.save(); c.fillStyle = t.primary; c.globalAlpha *= 0.09;
  if (key === "cyber" || key === "doodle" || key === "arcade") {
    for (let y = 0; y < h; y += key === "arcade" ? 4 : 26) c.fillRect(0, y, w, 1);
    if (key === "cyber") for (let x = 0; x < w; x += 26) c.fillRect(x, 0, 1, h);
    if (key === "doodle") { c.fillStyle = t.second; c.fillRect(18, 0, 2, h); }
  } else if (key === "glitch" || key === "pixel") {
    for (let y = 0; y < h; y += 12) for (let x = 0; x < w; x += 12) c.fillRect(x, y, 2, 2);
  }
  c.restore();
}

// Preserve the scale of each bar. Vary its construction without rounding the data.
export function barMark(c: Context, x: number, y: number, w: number, h: number, color: string, vertical = false) {
  if (w <= 0 || h <= 0) return;
  const key = drawingTheme(c), t = palette(c);
  if (key === "minimal") {
    const cx = x + w / 2, cy = y + h / 2;
    if (vertical) box(c, cx - 0.75, y, 1.5, h, 0, color);
    else box(c, x, cy - 0.75, w, 1.5, 0, color);
    dot(c, vertical ? cx : x + w, vertical ? y : cy, Math.min(4, w / 2, h / 2), color);
    return;
  }
  c.save();
  box(c, x, y, w, h, vertical ? 4 : Math.min(7, h / 2), color);
  if (blocky(c) || key === "cyber" || key === "glitch") {
    c.clip(); c.fillStyle = t.card;
    const pitch = key === "glitch" ? 21 : key === "arcade" ? 7 : 12;
    c.translate(x, y + h);
    if (key === "cyber" || key === "glitch") c.transform(1, vertical ? -0.24 : 0, vertical ? 0 : -0.4, 1, 0, 0);
    for (let d = pitch; d < (vertical ? h : w); d += pitch) {
      if (vertical) c.fillRect(0, -d, w, 2);
      else c.fillRect(d, -h, 2, h);
    }
  } else if (key === "ink" || key === "doodle") {
    c.clip(); c.strokeStyle = t.card; c.globalAlpha *= 0.48; c.lineWidth = 1;
    for (let i = 2; i < (vertical ? w : h); i += 4) {
      c.beginPath();
      if (vertical) { c.moveTo(x + i, y); c.lineTo(x + i + 2, y + h * (0.45 + 0.42 * Math.sin(i))); }
      else { c.moveTo(x + w, y + i); c.lineTo(x + w * (0.4 + 0.3 * Math.sin(i)), y + i + 1); }
      c.stroke();
    }
  }
  c.restore();
}
