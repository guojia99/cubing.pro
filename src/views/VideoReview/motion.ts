import { rotates, type Cube } from "../Wca/Summary/cube";
import { dot, type Vec } from "../Wca/Summary/puzzle3d";
import type { Pose } from "./pose";
import type { Observation, Pixels, Point } from "./vision";

// Motion lives on the earlier frame. A contact is indexed in its visible
// grid so it can only provide evidence for a layer actually under the finger.
export type Contact = Point & { grid: number; cell: number; dx: number; dy: number };
function skin({ data, width, height }: Pixels, x: number, y: number) {
  if (x < 0 || y < 0 || x >= width || y >= height) return false;
  const i = 4 * (width * y + x),
    r = data[i],
    g = data[i + 1],
    b = data[i + 2];
  return r > 45 && r > g * 1.06 && r > b * 1.03 && g > r * 0.48 && b > r * 0.38 && b < g * 1.32;
}

// Sparse patch flow, with a uniqueness check and a reverse trip. Reject
// untextured regions, skin-coloured stickers and motion out of the search area.
function match(a: Pixels, b: Pixels, x: number, y: number, u: number, v: number, radius: number) {
  const { width: w, height: h } = a;
  if (Math.min(x, y, w - x - 1, h - y - 1) < 2) return;
  let low = 255,
    high = 0,
    count = 0;
  for (let j = -2; j <= 2; j++)
    for (let i = -2; i <= 2; i++) {
      const g = a.data[4 * ((y + j) * w + x + i) + 1];
      low = Math.min(low, g);
      high = Math.max(high, g);
      if (skin(a, x + i, y + j)) count++;
    }
  if (high - low < 18 || count < 16) return;
  const errors: number[] = [];
  let best = Infinity,
    bx = 0,
    by = 0;
  for (let q = v - radius; q <= v + radius; q++)
    for (let p = u - radius; p <= u + radius; p++) {
      let error = Infinity;
      if (p >= 2 && q >= 2 && p < w - 2 && q < h - 2 && skin(b, p, q)) {
        error = 0;
        for (let j = -2; j <= 2; j++)
          for (let i = -2; i <= 2; i++) {
            const from = 4 * ((y + j) * w + x + i),
              to = 4 * ((q + j) * w + p + i);
            error +=
              Math.abs(a.data[from] - b.data[to]) +
              Math.abs(a.data[from + 1] - b.data[to + 1]) +
              Math.abs(a.data[from + 2] - b.data[to + 2]);
          }
      }
      errors.push(error);
      if (error < best) {
        best = error;
        bx = p;
        by = q;
      }
    }
  if (best > 75 * 14 || Math.abs(bx - u) === radius || Math.abs(by - v) === radius) return;
  const stride = 2 * radius + 1;
  for (let i = 0; i < errors.length; i++) {
    if (
      errors[i] < best * 1.15 + 30 &&
      Math.hypot(u - radius + (i % stride) - bx, v - radius + Math.floor(i / stride) - by) > 2
    )
      return;
  }
  return { x: bx, y: by };
}

export function gridPoint(corners: Point[], n: number, cell: number, du = 0, dv = 0) {
  const [a, b, c, d] = corners,
    u = ((cell % n) + 0.5 + du) / n,
    v = (Math.floor(cell / n) + 0.5 + dv) / n;
  return {
    x: (a.x * (1 - u) + b.x * u) * (1 - v) + (d.x * (1 - u) + c.x * u) * v,
    y: (a.y * (1 - u) + b.y * u) * (1 - v) + (d.y * (1 - u) + c.y * u) * v,
  };
}

// Fingers can cover only part of a sticker. Test its interior before its
// edges and count at most one forward/backward match per obscured cell.
const probes = [
  [0, 0],
  [-0.23, 0],
  [0.23, 0],
  [0, -0.23],
  [0, 0.23],
] as const;

export function handMotion(a: Pixels, before: Observation, b: Pixels, after: Observation, n: number): Contact[] {
  const p = before.faces[0]?.corners,
    q = after.faces[0]?.corners;
  const contacts: Contact[] = [];
  if (
    p?.length !== 4 ||
    q?.length !== 4 ||
    after.time <= before.time ||
    after.time - before.time > 0.09 ||
    a.width !== b.width ||
    a.height !== b.height
  )
    return contacts;
  const length = Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y);
  const same = q
    .map((_, k) => q.map((_, i) => q[(i + k) % 4]))
    .find((corners) => corners.every((c, i) => Math.hypot(c.x - p[i].x, c.y - p[i].y) < 0.24 * length));
  if (!same) return contacts;
  const radius = Math.min(12, Math.max(5, Math.round(length * 0.14)));
  for (const face of before.faces) {
    const i = face.edge,
      j = i == null ? 0 : (i + 1) % 4;
    // Predict the position of each probe after the cube's common motion.
    const projected =
      i == null
        ? same
        : [
            same[j],
            same[i],
            { x: same[i].x + face.corners[2].x - p[i].x, y: same[i].y + face.corners[2].y - p[i].y },
            { x: same[j].x + face.corners[3].x - p[j].x, y: same[j].y + face.corners[3].y - p[j].y },
          ];
    for (let cell = 0; cell < n * n; cell++) {
      if (face.cells[cell] >= 0) continue;
      const center = gridPoint(face.corners, n, cell);
      for (const [du, dv] of probes) {
        const point = du || dv ? gridPoint(face.corners, n, cell, du, dv) : center;
        if (point !== center && Math.hypot(point.x - center.x, point.y - center.y) < 2) continue;
        const x = Math.round(point.x),
          y = Math.round(point.y);
        if (!skin(a, x, y) || contacts.some((c) => Math.hypot(c.x - x, c.y - y) < 5)) continue;
        const predicted = gridPoint(projected, n, cell, du, dv);
        const next = match(a, b, x, y, Math.round(predicted.x), Math.round(predicted.y), radius);
        if (!next) continue;
        const dx = next.x - x - (predicted.x - point.x),
          dy = next.y - y - (predicted.y - point.y);
        if (Math.hypot(dx, dy) < Math.max(2, length * 0.033)) continue;
        const back = match(b, a, next.x, next.y, x, y, radius);
        if (!back || Math.hypot(back.x - x, back.y - y) > 1.5) continue;
        contacts.push({ x, y, dx, dy, grid: (i ?? -1) + 1, cell });
        break;
      }
    }
  }
  return contacts;
}

// Project the instantaneous 3D velocity ω × p into this frame. A regrip,
// a half-turn (either winding) or mixed directions must abstain.
export function handDirection(sample: Observation, pose: Pose, cube: Cube, turn: Cube["turns"][number]) {
  const p = sample.faces[0].corners;
  if (!sample.contacts?.length || p.length !== 4 || Math.abs(turn.quarter) === 2) return 0;
  const side = sample.faces.find((f) => f.edge != null)?.corners;
  const u = (turn.axis + 1) % 3,
    v = (turn.axis + 2) % 3;
  let yes = 0,
    no = 0;
  for (const contact of sample.contacts) {
    const center = cube.states[0][pose.grids[contact.grid][contact.cell]].center;
    if (!rotates(center, turn, cube.size)) continue;
    const velocity: Vec = [0, 0, 0];
    velocity[u] = -center[v] * turn.quarter;
    velocity[v] = center[u] * turn.quarter;
    const depth = dot(velocity, pose.normal);
    if (depth && !side) continue;
    const project = (k: "x" | "y") =>
      dot(velocity, pose.right) * (p[1][k] - p[0][k]) +
      dot(velocity, pose.down) * (p[3][k] - p[0][k]) -
      (side ? depth * (side[3][k] - side[0][k]) : 0);
    const dx = project("x"),
      dy = project("y");
    const cosine = (dx * contact.dx + dy * contact.dy) / (Math.hypot(dx, dy) * Math.hypot(contact.dx, contact.dy));
    if (cosine > 0.75) yes++;
    if (cosine < -0.75) no++;
  }
  return yes >= 2 && !no ? 1 : no >= 2 && !yes ? -1 : 0;
}
