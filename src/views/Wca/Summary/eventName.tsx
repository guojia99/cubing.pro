import { CubesCn } from "@/components/CubeIcon/cube";
import { eventIcon, PixelIcon } from "@/components/PixelIcon";
import { colors, paths } from "@/components/PixelIcon/pixel-data";
import type { Locale } from "@/i18n/locales";
import { fontFamily, ink, text, type Context } from "./draw";

export function EventName({ id, locale }: { id: string; locale: Locale }) {
  return <span className="recap-event-name">{CubesCn(id, locale)}<PixelIcon name={eventIcon(id)} size={16} /></span>;
}

// Use the same vector paths in the page, poster and video without waiting for an icon font.
const icons = new Map<string, { path: Path2D; color: string }[]>();
export function eventText(c: Context, id: string, name: string, x: number, y: number, width: number, size = 16, center = false) {
  const icon = eventIcon(id);
  let layers = icons.get(icon);
  if (!layers) {
    layers = Object.entries(paths[icon]).map(([key, d]) => ({ path: new Path2D(d), color: colors.light[key] }));
    icons.set(icon, layers);
  }
  const gap = 5, limit = width - size - gap;
  c.save();
  if (center) {
    c.font = `650 ${size}px ${fontFamily}`;
    x -= (Math.min(limit, c.measureText(name).width) + size + gap) / 2;
  }
  text(c, name, x, y, size, ink, 650, "left", limit);
  c.translate(x + c.measureText(name).width + gap, y - size / 2);
  c.scale(size / 24, size / 24);
  for (const { path, color } of layers) { c.fillStyle = color; c.fill(path); }
  c.restore();
}
