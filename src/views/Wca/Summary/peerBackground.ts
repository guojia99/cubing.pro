import { box, dot, drawingTheme, ease, palette, type Context } from "./draw";

export type PeerBackground = "cubes" | "stars" | "plain";
export type BackgroundFade = { from: PeerBackground; opacity: number };

// Project the three visible sticker grids. The slow sway keeps all three
// faces in view and the same time sample works in stills and video frames.
function cube(c: Context, x: number, y: number, edge: number, t: number, colors: readonly string[]) {
  const yaw = Math.PI / 4 + 0.27 * Math.sin(t), pitch = 0.53 + 0.08 * Math.cos(t * 0.8);
  const lx = -Math.cos(yaw), rx = Math.sin(yaw), down = Math.cos(pitch);
  const ly = -rx * Math.sin(pitch), ry = lx * Math.sin(pitch);
  c.save(); c.translate(x, y + edge * 0.08 * Math.sin(t)); c.rotate(0.22 * Math.cos(t * 0.7));
  c.scale(edge, edge); c.translate(-(lx + rx) / 2, -(ly + ry + down) / 2);
  const face = (a: number, b: number, u: number, v: number, color: string) => {
    c.save(); c.transform(a, b, u, v, 0, 0); c.scale(1 / 3, 1 / 3);
    c.fillStyle = color; c.beginPath();
    for (let i = 0; i < 9; i++) c.roundRect(i % 3 + 0.05, Math.floor(i / 3) + 0.05, 0.9, 0.9, 0.16);
    c.fill(); c.restore();
  };
  face(lx, ly, rx, ry, colors[0]);
  face(lx, ly, 0, down, colors[1]);
  face(rx, ry, 0, down, colors[2]);
  c.restore();
}

const apricot = ["#f5ddab", "#eebba9", "#a1c9b8"];
const mint = ["#bcd9cb", "#a7bed2", "#f1c68e"];

export function drawPeerBackground(c: Context, background: PeerBackground, progress: number, time: number) {
  const custom = drawingTheme(c) !== "plain", theme = palette(c);
  if (background === "plain") return box(c, 0, 0, 480, 268, 14, theme.card);
  const night = background === "stars";
  c.save();
  const sky = c.createRadialGradient(233, 128, 16, 240, 134, 275);
  sky.addColorStop(0, night ? "#445065" : custom ? theme.card : "#fffefa");
  sky.addColorStop(1, night ? "#191f31" : custom ? theme.bg : "#f6f4ee");
  box(c, 0, 0, 480, 268, 14, sky);
  c.globalAlpha *= ease(progress * 2);
  const alpha = c.globalAlpha;
  // Fixed positions avoid flicker when seeking or exporting a frame twice.
  for (let i = 1; i <= (night ? 156 : 30); i++) {
    const x = 12 + (i * 137.51) % 456, y = 12 + (i * i * 37.91) % 244;
    const color = night ? (i % 3 ? "#f8faff" : "#ffdd9e")
      : custom ? (i % 3 ? theme.primary : theme.second) : (i % 3 ? "#99b7ac" : "#d89f56");
    c.globalAlpha = alpha * (0.56 + 0.29 * Math.sin(i * 2.3 + time * 1.45));
    if (i % (night ? 13 : 5)) dot(c, x, y, (night ? 0.4 : 0.8) + (i % 4) * 0.21, color);
    else {
      c.save(); c.translate(x, y); c.fillStyle = color;
      c.beginPath(); c.moveTo(0, -4);
      for (let j = 0; j < 4; j++) { c.quadraticCurveTo(0.6, -0.6, 4, 0); c.rotate(Math.PI / 2); }
      c.fill(); c.restore();
    }
  }
  if (!night) {
    const faces = custom ? [theme.primary, theme.second, theme.third] : apricot;
    const reverse = custom ? [...faces].reverse() : mint;
    c.globalAlpha = alpha * (custom ? 0.35 : 0.68);
    cube(c, 142, 144, 39, time * 0.48, faces);
    cube(c, 339, 122, 31, 3.4 + time * 0.4, reverse);
    c.globalAlpha = alpha * 0.46;
    cube(c, 72, 36, 19, 4 + time * 0.35, reverse);
    cube(c, 414, 229, 23, 1 - time * 0.38, faces);
  }
  c.restore();
}
