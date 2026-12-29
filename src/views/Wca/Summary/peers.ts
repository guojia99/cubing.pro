import type { SummaryPeriod } from "@/services/cubing-pro/wca/summary";
import { formatWcaPersonName } from "../utils/personName";
import type { Story } from "./charts";
import { blocky, box, clamp, dot, drawingTheme, ease, palette, setTheme, text, type Context } from "./draw";
import { drawPeerBackground, type BackgroundFade } from "./peerBackground";

type Peers = SummaryPeriod["peers"];
const colors = ["#e1ebe3", "#f5e8d9", "#e5ebf0", "#efece0", "#e9e7ef", "#dce9e5"];
const tau = 2 * Math.PI;
const cx = 240, cy = 134, rx = 196, ry = 89, slope = 0.12;

export function peerStats({ p, label, locale }: Story) {
  return p.returning_peers ? [
    `${label("newPeers")}\u00a0${p.new_peers.toLocaleString(locale)}`,
    `${label("returningPeers")}\u00a0${p.returning_peers.toLocaleString(locale)}`,
  ] : [`${label("together")} · TOP ${p.peers.length}`];
}

// Sample the length of the tilted ellipse once. Equal distances along the
// curve leave room for the labels even when several pass a narrow end.
const steps = 360;
const arc = [0];
for (let i = 1; i <= steps; i++) {
  const angle = (i - 0.5) * tau / steps, dx = rx * Math.cos(angle);
  arc.push(arc[i - 1] + Math.hypot(dx, ry * Math.sin(angle) + slope * dx));
}
function angleAt(turn: number) {
  const distance = (turn - Math.floor(turn)) * arc[steps];
  let lo = 0, hi = steps;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (arc[mid] < distance) lo = mid;
    else hi = mid;
  }
  return (lo + (distance - arc[lo]) / (arc[hi] - arc[lo])) * tau / steps;
}

// Pick the shorter arc, including when another selection interrupts a turn.
export function orbitTurn(from: number, to: number, progress: number) {
  const delta = to - from, k = clamp(progress);
  return from + (delta - Math.round(delta)) * k * k * (3 - 2 * k);
}

export function peerLayout(peers: Peers, turn = 0, progress = 1, time = 0) {
  const enter = ease(progress), scale = 1 - 0.08 * (1 - enter);
  return peers.map(({ wca_id, competitions }, i) => {
    const angle = angleAt(i / peers.length - turn - 0.125 * (1 - enter));
    const z = Math.cos(angle), dx = rx * Math.sin(angle), dy = ry * z - slope * dx;
    // Keep small counts legible and ties equally sized all the way around.
    const r = 25 + 7 * competitions / Math.max(1, peers[0].competitions);
    const arrival = clamp((progress - i * 0.033) / 0.6), k = ease(arrival);
    const seed = Number.parseInt(wca_id, 36) || 0;
    const color = colors[Math.floor(seed / 32) % colors.length];
    // Each person drifts at a slightly different rate. At the narrow ends
    // of the ellipse the neighbours are closer, so limit vertical travel.
    const phase = (seed % 137) * 2.4 + time * (1.25 + (seed % 53) * 0.011);
    const x = cx + dx * scale + enter * (2.4 - 1.2 * z * z) * Math.sin(phase);
    const y = cy + dy * scale + enter * (0.1 + 4.1 * z * z) * Math.cos(phase);
    // Settle just past the final radius, without continually resizing counts.
    const size = r * (1 + (arrival - 1) ** 2 * (1.75 * arrival - 1));
    return { x, y, z, r, size, color, opacity: k };
  });
}

function shortName(name: string) {
  const letters = Array.from(name), words = name.split(/\s+/);
  if (letters.length <= 8) return name;
  if (words.length > 1 && words[0].length <= 6) return `${words[0]} ${Array.from(words.at(-1)!)[0]}.`;
  return letters.slice(0, 5).join("") + "…";
}

function centre(c: Context, name: string, custom: boolean) {
  c.save(); c.translate(cx, cy - 12);
  c.strokeStyle = custom ? palette(c).primary : "#829d92"; c.lineWidth = 1.45; c.lineJoin = "round";
  c.beginPath(); c.moveTo(0, -9); c.lineTo(8, -4.5); c.lineTo(8, 4.5);
  c.lineTo(0, 9); c.lineTo(-8, 4.5); c.lineTo(-8, -4.5); c.closePath();
  c.moveTo(-8, -4.5); c.lineTo(0, 0); c.lineTo(8, -4.5); c.moveTo(0, 0); c.lineTo(0, 9);
  c.stroke(); c.restore();
  text(c, shortName(name), cx, cy + 12, 18, custom ? palette(c).ink : "#36564b", 600, "center", 72);
}

function tracks(c: Context, progress: number, time: number, night: boolean) {
  c.save(); c.translate(cx, cy); c.transform(1, -slope, 0, 1, 0, 0);
  const k = ease(progress * 1.55), custom = drawingTheme(c) !== "plain", t = palette(c);
  c.beginPath(); c.ellipse(0, 0, rx, ry, 0, 0, tau * k);
  c.strokeStyle = night ? "#9fabbd" : custom ? `${t.primary}99` : "#c7d5ce"; c.lineWidth = 1.5; c.stroke();
  c.beginPath(); c.ellipse(0, 0, 146, 60, 0, 0, tau * k);
  c.strokeStyle = night ? "#8995a8" : custom ? `${t.second}99` : "#e2e6df"; c.lineWidth = 1; c.setLineDash([2, 5]); c.stroke();
  for (const [angle, color, size] of [[0.5, "#d9b781", 3.5], [2.7, "#aac7b7", 4], [5.72, "#c8d6cc", 2.5]] as const) {
    const a = angle + time * 0.09;
    dot(c, 146 * Math.cos(a), 60 * Math.sin(a), size * k, custom ? t.second : color);
  }
  c.restore();
}

// Keep the same orbit and hit targets as the shaded spheres in the classic view.
function badge(c: Context, x: number, y: number, r: number, active = false) {
  const key = drawingTheme(c), t = palette(c);
  const fill = active ? t.primary : t.card;
  c.save();
  if (blocky(c) || key === "cyber" || key === "glitch") {
    const d = r * 0.86;
    if (key === "glitch" || key === "pixel") box(c, x - d + 3, y - d + 3, d * 2, d * 2, 0, t.second);
    box(c, x - d, y - d, d * 2, d * 2, 9, fill);
  } else {
    dot(c, x, y, r, fill);
    if (key === "doodle" || key === "ink") c.ellipse(x + 1, y - 1, r, r * 1.04, 0.36, 0, tau);
  }
  c.strokeStyle = active ? t.second : t.primary;
  c.lineWidth = active ? 2.5 : key === "minimal" ? 0.7 : 1.3;
  c.stroke(); c.restore();
}

export function drawPeers(c: Context, { p, name, theme, drawOrbs, peerBackground: background = "cubes" }: Story, progress: number, time = progress * 2,
  selected = 0, pulse = 1, turn = -Math.max(0, time - 2.5) / 96, fade?: BackgroundFade) {
  setTheme(c, theme);
  const layout = peerLayout(p.peers, turn, progress, time);
  if (!layout.length) return layout;
  c.save(); c.beginPath(); c.rect(0, 0, 480, 268); c.clip();
  const opacity = c.globalAlpha;
  drawPeerBackground(c, background, progress, time);
  if (fade) {
    c.globalAlpha = opacity * fade.opacity;
    drawPeerBackground(c, fade.from, progress, time);
    c.globalAlpha = opacity;
  }
  tracks(c, progress, time, (fade && fade.opacity > 0.5 ? fade.from : background) === "stars");
  const custom = !drawOrbs && drawingTheme(c) !== "plain", t = palette(c);
  drawOrbs?.(c, layout, progress, time, selected, pulse);
  c.globalAlpha = opacity * ease(progress * 3);
  if (custom) badge(c, cx, cy, 43);
  else if (!drawOrbs) {
    dot(c, cx, cy, 43, "#e4efe9");
    c.strokeStyle = "#b7cec2"; c.lineWidth = 1; c.stroke();
  }
  centre(c, name, custom);
  layout.forEach(({ x, y, size, color, opacity: k }, i) => {
    if (!size) return;
    const active = i === selected, peer = p.peers[i];
    c.globalAlpha = opacity * k;
    const press = active ? 1 - 0.07 * Math.sin(tau * pulse) * (1 - pulse) : 1;
    if (custom) badge(c, x, y, size * press, active);
    else if (!drawOrbs) {
      dot(c, x, y, size * press, active ? "#f2d6a8" : color);
      if (active) { c.strokeStyle = "#c99852"; c.lineWidth = 1.25; c.stroke(); }
      c.beginPath(); c.arc(x, y, size * 0.85 * press, 3.67, 4.2);
      c.lineCap = "round"; c.strokeStyle = "#ffffffa6"; c.lineWidth = 1.8 * k; c.stroke();
    }
    c.globalAlpha *= ease((k - 0.55) / 0.45);
    const label = shortName(formatWcaPersonName(peer.name || peer.wca_id));
    const foreground = custom ? (active ? t.card : t.ink) : undefined;
    text(c, peer.competitions, x, y - 7 * k, 20 * k * press, foreground ?? (active ? "#684618" : "#263332"), 700, "center", size * 1.54);
    text(c, label, x, y + 11 * k, 15 * k * press, foreground ?? (active ? "#684618" : "#49534f"), 550, "center", size * 1.64);
  });
  c.restore();
  return layout;
}
