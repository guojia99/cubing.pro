import type { Story } from "./charts";
import { box, drawingTheme, palette, text, type Context } from "./draw";

// The pass and the suitcase are part of the artwork. Overprint their little
// labels with the end year, so a change of period is reflected there too.
export function drawIllustration(c: Context, { art, theme, report }: Story, x: number, y: number, w: number, h: number) {
  const img = art?.hero;
  if (!img) return;
  const scale = Math.min(w / img.naturalWidth, h / img.naturalHeight);
  c.save(); c.translate(x + (w - img.naturalWidth * scale) / 2, y + (h - img.naturalHeight * scale) / 2);
  c.scale(scale, scale);
  if (theme === "cyber") c.globalCompositeOperation = "screen";
  if (theme === "doodle" || theme === "plain") c.globalCompositeOperation = "multiply";
  c.drawImage(img, 0, 0);
  if (theme === "doodle" || theme === "plain") {
    const pass = theme === "doodle";
    c.globalCompositeOperation = "source-over";
    c.translate(pass ? 83 : 195, pass ? 222 : 274); c.rotate(pass ? -0.4 : -0.25);
    const width = pass ? 84 : 43;
    c.fillStyle = pass ? "#fffcf2" : "#e3f1f9";
    c.fillRect(-width / 2, pass ? -18 : -10, width, pass ? 36 : 20);
    c.font = pass ? 'bold 34px RecapPencil, sans-serif' : 'bold 14px sans-serif';
    c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = pass ? "#16213f" : "#1b5294";
    c.fillText(String(report.year), 0, 1, width - 4);
  }
  c.restore();
}

export function panel(c: Context, x: number, y: number, w: number, h: number) {
  const t = palette(c), key = drawingTheme(c);
  c.save();
  if (key === "pixel" || key === "glitch") box(c, x + 4, y + 4, w, h, 0, key === "pixel" ? t.ink : t.second);
  box(c, x, y, w, h, 20, t.card);
  if (key !== "plain") {
    c.lineWidth = key === "arcade" || key === "pixel" ? 3 : key === "doodle" ? 2 : 1;
    c.strokeStyle = key === "cyber" || key === "glitch" ? t.primary : t.ink;
    if (key === "ink" || key === "minimal") { c.strokeStyle = t.second; c.lineWidth = 0.65; }
    c.stroke();
    if (key === "arcade") c.strokeRect(x + 5, y + 5, w - 10, h - 10);
    if (key === "cyber") box(c, x + w - 75, y - 2, 75, 5, 1, t.primary);
    if (key === "ink") box(c, x - 1, y + 16, 5, 29, 1, t.second);
    if (key === "doodle") {
      c.translate(x + w * 0.48, y); c.rotate(-0.05); box(c, -31, -5, 62, 12, 1, "#f6d46dcc");
    }
  }
  c.restore();
}

export function wordmark(c: Context, x: number, y: number) {
  const t = palette(c), key = drawingTheme(c);
  const colors = key === "plain" ? ["#507083", "#9eb2be", "#cf995a", "#567667"] : [t.primary, t.second, t.third, t.ink];
  for (let i = 0; i < 4; i++) box(c, x + i % 2 * 11, y + Math.floor(i / 2) * 11, 9, 9, 2, colors[i]);
  text(c, "Cubing Pro", x + 29, y + 11, 18, t.ink, 700, "left", 132);
}
