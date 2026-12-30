import { CubesCn } from "@/components/CubeIcon/cube";
import { formatRankingResult } from "../CustomRanking/ranking";
import type { Story } from "./charts";
import { blocky, box, centeredMark, compactEventLabel, drawingTheme, ease, eventIcon, palette, text, type Context } from "./draw";

function rankRows({ p, label, locale }: Story) {
  return (p.best_ranks ?? []).map(({ scope, rank, event_id, kind, best, month }) => ({
    scope, number: `#${rank.toLocaleString(locale)}`, month, id: event_id, event: CubesCn(event_id, locale),
    kind: label(kind === "single" ? "rankSingle" : "rankAverage"), score: formatRankingResult(best, event_id, kind),
  }));
}

export function rankDescription(story: Story) {
  return rankRows(story).map(r => `${r.scope} ${r.number} · ${r.event} ${r.kind} ${r.score} · ${r.month}`).join(", ");
}

// Mirror a single laurel branch. The leaves follow the tangent of its stem.
function wreath(c: Context, scope: string, color: string) {
  const pixels = blocky(c);
  c.save(); c.translate(0, 6); c.scale(0.92, 0.92);
  c.fillStyle = c.strokeStyle = color;
  c.lineWidth = 1.5;
  for (const side of [-1, 1]) {
    c.save(); c.scale(side, 1); c.translate(0, 23);
    c.beginPath(); c.arc(0, 0, 49, -0.17, 1.44); c.stroke();
    for (let i = 0; i < 6; i++) {
      const angle = 0.2 + i * 0.31;
      c.save(); c.rotate(-angle); c.translate(0, 49);
      for (const direction of [-1, 1]) {
        c.save(); c.scale(1, direction); c.beginPath();
        c.moveTo(0, 0);
        if (pixels) {
          c.lineTo(9, 0); c.lineTo(15, 9); c.lineTo(6, 9);
        } else {
          c.quadraticCurveTo(4, 9, 16, 10); c.quadraticCurveTo(12, 0, 0, 0);
        }
        c.fill(); c.restore();
      }
      c.restore();
    }
    c.restore();
  }
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5, r = i % 2 ? 4.5 : 10;
    c.lineTo(r * Math.sin(a), 12 - r * Math.cos(a));
  }
  c.fill();
  centeredMark(c, scope, 0, 38, 30, color, 60);
  c.restore();
}

// Keep places fixed as each award rises into view, including during video playback.
export function drawBestRanks(c: Context, story: Story, progress: number) {
  const t = palette(c), rows = rankRows(story);
  const colors = drawingTheme(c) === "plain" ? ["#366792", "#277866", "#ae6b21"] : [t.primary, t.second, t.third];
  const step = Math.min(210, 480 / rows.length);
  rows.forEach(({ scope, number, month, id, event, kind, score }, i) => {
    const color = colors[scope === "NR" ? 0 : scope === "WR" ? 2 : 1];
    const x = 240 + (i - (rows.length - 1) / 2) * step, k = ease((progress - i * 0.14) / 0.72);
    c.save(); c.globalAlpha *= k; c.translate(x, 16 * (1 - k));
    wreath(c, scope, color);
    centeredMark(c, number, 0, 109, 50, t.ink, step - 12);
    for (const left of [-55, 23]) box(c, left, 157, 32, 1.5, 0, `${color}55`);
    eventIcon(c, id, 0, 158, 26, color);
    const caption = compactEventLabel(c, id, event, step - 14, ` · ${kind}`);
    text(c, caption, 0, 193, 19, t.ink, 600, "center", step - 14);
    centeredMark(c, score, 0, 221, 24, t.ink, step - 16);
    text(c, month, 0, 251, 17, t.muted, 500, "center", step - 16);
    c.restore();
  });
}
