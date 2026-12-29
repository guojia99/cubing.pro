import type { Story } from "./charts";
import { barMark, blocky, box, dot, palette, setTheme, text, wash, type Context } from "./draw";
import { drawIllustration, panel, wordmark } from "./illustration";
import { drawQR } from "./qr";
import { storyTitle } from "./story";

// Each tile must still read on its own after a social app crops the edges.
export function gridStats({ p, label, locale }: Story) {
  const entries = [
    ["competitions", p.competitions], ["events", p.event_count], ["pbs", p.pbs],
    ["rounds", p.rounds], null, ["solved", p.solved],
    ["cities", p.city_count], ["rate", p.attempts ? `${p.success_rate.toFixed(1)}%` : "—"], ["peers", p.peer_count ?? p.peers?.length ?? 0],
  ] as const;
  return entries.map(entry => entry && ({ name: label(entry[0]), value: entry[1].toLocaleString(locale) }));
}

function miniature(c: Context, s: Story, i: number) {
  const t = palette(c), { p, art } = s;
  if (s.theme === "doodle" && art?.stickers && i % 2 === 0) {
    const j = i === 0 ? 0 : i === 2 ? 1 : i === 6 ? 2 : 3;
    c.save(); c.globalCompositeOperation = "multiply";
    c.drawImage(art.stickers, 189 * (j % 2), 189 * (j >> 1), 189, 189, 157, 258, 116, 116); c.restore();
  } else if (art?.hero && (i === 0 || i === 8)) {
    drawIllustration(c, s, 74, 264, 284, 100);
  } else if (i === 7) {
    const n = Math.round(p.success_rate / 5);
    for (let a = 0; a < 20; a++) {
      c.save(); c.translate(216, 345); c.rotate((a - 9.5) * 0.144);
      box(c, -3, -67, 6, 21, 2, a < n ? t.primary : `${t.muted}44`); c.restore();
    }
  } else if (i === 6 || i === 8) {
    const count = Math.min(7, i === 6 ? p.city_count : p.peer_count ?? 0);
    for (let j = 0; j < count; j++) {
      const x = 216 + (j - (count - 1) / 2) * 36, y = 316 + Math.sin(j * 1.92) * 21;
      if (j) {
        c.beginPath(); c.moveTo(x - 36, 316 + Math.sin((j - 1) * 1.92) * 21); c.lineTo(x, y);
        c.setLineDash([5, 3]); c.strokeStyle = t.muted; c.lineWidth = 2; c.stroke();
      }
      dot(c, x, y, 10, j % 2 ? t.second : t.primary); dot(c, x, y, 4, t.card);
    }
  } else if (i === 1 || i === 3) {
    const rows = p.events.slice(0, 5).map(e => (i === 1 ? e.solved : e.rounds) ?? 0);
    const peak = Math.max(...rows, 1);
    rows.forEach((value, j) => {
      const x = 216 + (j - (rows.length - 1) / 2) * 49;
      const h = 65 * value / peak;
      barMark(c, x - 17, 344 - h, 34, h, j % 2 ? t.second : t.primary, true);
    });
  } else {
    const values = p.trend.map(v => (i === 0 ? v.competitions : i === 2 ? v.pbs : v.solved) ?? 0);
    const peak = Math.max(...values, 1), step = 232 / Math.max(1, values.length - 1);
    c.beginPath(); c.strokeStyle = t.primary; c.lineWidth = 4; c.lineJoin = "round";
    values.forEach((n, j) => {
      const x = 100 + step * j, y = 346 - n * 62 / peak;
      if (j && blocky(c)) c.lineTo(x - step, y);
      c.lineTo(x, y);
    });
    c.stroke();
    values.forEach((n, j) => { if (n === peak) dot(c, 100 + step * j, 284, 7, t.second); });
  }
}

export function gridTile(s: Story, index: number, canvas: HTMLCanvasElement) {
  canvas.width = canvas.height = 1080;
  const c = canvas.getContext("2d", { alpha: false })!;
  c.scale(2.5, 2.5); setTheme(c, s.theme);
  const t = palette(c), stat = gridStats(s)[index];
  wash(c, 432, 432); panel(c, 16, 16, 400, 400);
  if (stat) {
    wordmark(c, 37, 38);
    text(c, `${s.range}   /   0${index + 1}`, 392, 49, 15, t.muted, 600, "right", 178);
    text(c, stat.value, 216, 155, 112, index % 2 ? t.primary : t.ink, 700, "center", 324);
    text(c, stat.name, 216, 234, 37, t.ink, 650, "center", 316);
    miniature(c, s, index);
    text(c, `${s.name}   ·   ${s.report.wca_id}`, 216, 382, 16, t.muted, 550, "center", 336);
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
