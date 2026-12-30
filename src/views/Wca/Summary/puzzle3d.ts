import { clamp, type Context } from "./draw";

export type Vec = [number, number, number];
export type ViewAxes = [right: Vec, up: Vec, eye: Vec];
export type Panel = { corners: Vec[]; depth: number; near: number; home: number; light: number; rounding?: number[] };
export const faces = "RUFLDB";
const colors = ["#e53c35", "#fffdf8", "#09b668", "#ff811a", "#ffd524", "#2875ee"];

export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Sample the inverse scramble directly so playback, seeking and export agree.
export function turnAt(progress: number, count: number) {
  const step = (1 - clamp(progress)) * count, index = Math.floor(step);
  return { index, fraction: (1 - Math.cos(Math.PI * (step - index))) / 2 };
}

export function camera(size: number, time: number, side: "left" | "right" = "left", axes?: ViewAxes) {
  const direction = side === "left" ? 1 : -1;
  const yaw = direction * (0.64 + Math.sin(time * 0.88) * 0.14), pitch = 0.48 + Math.sin(time * 0.64) * 0.045;
  const sin = Math.sin(yaw), cos = Math.cos(yaw), up = Math.sin(pitch), forward = Math.cos(pitch);
  const [right, vertical, eye]: ViewAxes = axes ?? [
    [cos, 0, sin], [sin * up, forward, -cos * up], [-sin * forward, up, cos * forward],
  ];
  const project = (p: Vec): Vec => {
    const depth = dot(p, eye);
    const k = 77 / (size - depth * 0.082);
    return [dot(p, right) * k, -dot(p, vertical) * k, depth];
  };
  const visible = (n: Vec) => dot(n, eye) >= 0.082;
  const light = (n: Vec) => axes
    ? dot(n, vertical) * 0.8 - dot(n, right) * 0.34 + dot(n, eye) * 0.53
    : n[1] * 0.8 - direction * n[0] * 0.34 + n[2] * 0.53;
  return { eye, project, visible, light };
}

// Triangular corner stickers need a larger inset to keep the same seam width.
function path(c: Context, points: Vec[], radii?: number[]) {
  const n = points.length;
  let corners = points;
  if (radii) {
    const inset = n === 3 ? 0.066 : 0.028;
    const x = n === 3 ? (points[0][0] + points[1][0] + points[2][0]) / 3 : (points[0][0] + points[2][0]) / 2;
    const y = n === 3 ? (points[0][1] + points[1][1] + points[2][1]) / 3 : (points[0][1] + points[2][1]) / 2;
    corners = points.map(([u, v, d]) => [u + (x - u) * inset, v + (y - v) * inset, d]);
  }
  c.beginPath();
  c.moveTo((corners[0][0] + corners[n - 1][0]) / 2, (corners[0][1] + corners[n - 1][1]) / 2);
  corners.forEach(([a, b], i) => {
    const prev = corners[(i + n - 1) % n], next = corners[(i + 1) % n], r = radii?.[i] ?? 0;
    c.lineTo(a + (prev[0] - a) * r, b + (prev[1] - b) * r);
    if (r) c.quadraticCurveTo(a, b, a + (next[0] - a) * r, b + (next[1] - b) * r);
  });
  c.closePath();
}

export function drawShadow(c: Context) {
  c.save(); c.translate(0, 139); c.scale(1, 0.14);
  const shadow = c.createRadialGradient(0, 0, 0, 0, 0, 112);
  shadow.addColorStop(0, "#251e1938"); shadow.addColorStop(1, "#251e1900");
  c.fillStyle = shadow; c.fillRect(-112, -112, 224, 224); c.restore();
}

export function drawPanels(c: Context, panels: Panel[], x: number, y: number, scale: number, strokeWidth: number) {
  c.save(); c.translate(x, y - 6); c.scale(scale, scale);
  drawShadow(c);
  c.lineJoin = "round";
  for (const { corners, home, light, rounding } of panels.sort((a, b) => a.near - b.near || a.depth - b.depth)) {
    path(c, corners); c.fillStyle = "#242326"; c.strokeStyle = "#242326"; c.lineWidth = 0.45; c.stroke(); c.fill();
    if (home === -1) continue;
    path(c, corners, rounding);
    c.fillStyle = colors[home]; c.fill();
    const ys = corners.map((v) => v[1]);
    const gloss = c.createLinearGradient(0, Math.min(...ys), 0, Math.max(...ys));
    gloss.addColorStop(0, `rgba(255,255,255,${clamp(light) * 0.25})`);
    gloss.addColorStop(0.065, `rgba(255,255,255,${clamp(light - 0.52) * 0.35})`);
    gloss.addColorStop(0.91, `rgba(31,24,32,${clamp(0.78 - light) * 0.27})`);
    gloss.addColorStop(1, "#25192447"); c.fillStyle = gloss; c.fill();
    c.strokeStyle = "#fff9ee66"; c.lineWidth = strokeWidth; c.stroke();
  }
  c.restore();
}
