import { CubesAttributesMap } from "@/components/CubeIcon/cube_map";

export type Context = CanvasRenderingContext2D;
export const ink = "#2b302f", blue = "#486477", aqua = "#709880", muted = "#676e6b";
export const fontFamily = '"Avenir Next", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
export const clamp = (n: number) => Math.max(0, Math.min(1, n));
export const ease = (n: number) => 1 - (1 - clamp(n)) ** 3;
export function text(c: Context, value: string | number, x: number, y: number, size: number, color = ink,
  weight = 600, align: CanvasTextAlign = "left", width = Infinity) {
  c.fillStyle = color;
  weight = Math.min(weight, 700);
  c.font = `${weight} ${size}px ${fontFamily}`;
  c.textAlign = align;
  c.textBaseline = "middle";
  const s = String(value);
  if (Number.isFinite(width) && c.measureText(s).width > width) {
    c.font = `${weight} ${size * width / c.measureText(s).width}px ${fontFamily}`;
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

export function eventText(c: Context, id: string, name: string, x: number, y: number, width: number, size = 16, center = false) {
  const glyph = eventGlyphs.get(id);
  const gap = 5, iconWidth = glyph ? size + gap : 0, limit = width - iconWidth;
  c.save();
  if (center) {
    c.font = `650 ${size}px ${fontFamily}`;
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
  c.beginPath(); c.roundRect(x, y, w, h, r); c.fill();
}
export function dot(c: Context, x: number, y: number, r: number, color: string) {
  c.fillStyle = color;
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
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
  const y = a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x);
  movingDot(c, x, y, color, Math.min(x - points[0].x, points[points.length - 1].x - x) / 14);
}

export function wash(c: Context, w: number, h: number) {
  box(c, 0, 0, w, h, 0, "#f5f4ef");
}
