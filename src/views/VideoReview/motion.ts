import { rotates, type Cube } from "../Wca/Summary/cube";
import { dot, type Vec } from "../Wca/Summary/puzzle3d";
import type { Pose } from "./pose";
import type { Face, Observation, Pixels, Point } from "./vision";
import { cellPosition } from "./highOrderGrid";
import { fingerDistance, fingertips, type Hand } from "./hands";

// Motion lives on the earlier frame. A contact is indexed in its visible
// grid so it can only provide evidence for a layer actually under the finger.
export type Contact = Point & { grid: number; cell: number; dx: number; dy: number; hand?: number; tip?: number };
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

export function gridPoint(corners: Point[], n: number, cell: number, du = 0, dv = 0, rim = 1) {
  const [a, b, c, d] = corners,
    u = cellPosition(n, cell % n, du, rim),
    v = cellPosition(n, Math.floor(cell / n), dv, rim);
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

function fingerAt(hands: Hand[], x: number, y: number) {
  let closest = 0.14,
    second = Infinity,
    finger: { hand: Hand; tip: number } | undefined;
  for (const hand of hands)
    for (const tip of fingertips) {
      const d = fingerDistance(hand, tip, x, y);
      if (d < closest) {
        if (finger) second = closest;
        closest = d;
        finger = { hand, tip };
      } else second = Math.min(second, d);
    }
  return second - closest > 0.025 ? finger : undefined;
}

export function stickerPoint(face: Face, n: number, cell: number, du = 0, dv = 0) {
  const p = gridPoint(face.corners, n, cell, du, dv, face.rim);
  const site = face.sites?.[cell];
  if (!site) return p;
  if (!du && !dv) return site;
  const center = gridPoint(face.corners, n, cell, 0, 0, face.rim);
  return { x: site.x + p.x - center.x, y: site.y + p.y - center.y };
}

// A finger behind the cube can project onto its front face. Require local
// foreground pixels as well, and never erase a saturated sticker reading.
export function markOcclusion(frame: Pixels, sample: Observation, n: number) {
  const hands = sample.hands;
  if (!hands?.length) return;
  const groups = [sample.faces, ...(sample.alternates ?? []), sample.projection?.faces ?? [],
    ...(sample.hypotheses ?? []).map((p) => p.faces)];
  for (const face of new Set(groups.flat())) {
    for (const [cell, colour] of face.cells.entries()) {
      if (colour >= 0 && colour !== 1) continue;
      const center = stickerPoint(face, n, cell);
      if (!fingerAt(hands, center.x, center.y)) continue;
      let support = 0;
      for (const [du, dv] of probes) {
        const { x, y } = stickerPoint(face, n, cell, du, dv);
        if (skin(frame, Math.round(x), Math.round(y))) support++;
      }
      if (support < (colour === 1 ? 5 : 3)) continue;
      (face.occluded ??= []).push(cell);
      if (colour === 1) {
        face.cells[cell] = -1;
        face.quality = Math.max(0, face.quality - 1 / (n * n));
      }
    }
  }
}

export function handMotion(a: Pixels, before: Observation, b: Pixels, after: Observation, n: number): Contact[] {
  const p = before.faces[0]?.corners,
    q = after.faces[0]?.corners;
  const contacts: Contact[] = [];
  const measured = before.hands !== undefined || after.hands !== undefined;
  if (measured && (!before.hands?.length || !after.hands?.length)) return contacts;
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
      const center = stickerPoint(face, n, cell);
      for (const [du, dv] of probes) {
        const point = du || dv ? gridPoint(face.corners, n, cell, du, dv, face.rim) : center;
        if (point !== center && Math.hypot(point.x - center.x, point.y - center.y) < 2) continue;
        const x = Math.round(point.x),
          y = Math.round(point.y);
        if (!skin(a, x, y) || contacts.some((c) => Math.hypot(c.x - x, c.y - y) < 5)) continue;
        const finger = before.hands && fingerAt(before.hands, x, y);
        if (measured && !finger) continue;
        const predicted = gridPoint(projected, n, cell, du, dv, face.rim);
        const next = match(a, b, x, y, Math.round(predicted.x), Math.round(predicted.y), radius);
        if (!next) continue;
        const dx = next.x - x - (predicted.x - point.x),
          dy = next.y - y - (predicted.y - point.y);
        if (Math.hypot(dx, dy) < Math.max(2, length * 0.033)) continue;
        const back = match(b, a, next.x, next.y, x, y, radius);
        if (!back || Math.hypot(back.x - x, back.y - y) > 1.5) continue;
        const contact: Contact = { x, y, dx, dy, grid: (i ?? -1) + 1, cell };
        if (finger) {
          const other = fingerAt(after.hands!, next.x, next.y);
          if (other?.hand.id !== finger.hand.id || other.tip !== finger.tip) continue;
          const start = finger.hand.points[finger.tip],
            end = other.hand.points[other.tip];
          const u = end.x - start.x - (predicted.x - point.x),
            v = end.y - start.y - (predicted.y - point.y);
          if (u * dx + v * dy < 0.5 * Math.hypot(u, v) * Math.hypot(dx, dy) || Math.hypot(u, v) < 1) continue;
          contact.hand = finger.hand.id;
          contact.tip = finger.tip;
        }
        contacts.push(contact);
        break;
      }
    }
  }
  return contacts;
}

// Project the instantaneous 3D velocity ω × p into this frame. A regrip,
// a half-turn (either winding) or mixed directions must abstain.
export function handDirection(sample: Observation, pose: Pose, cube: Cube, turn: Cube["turns"][number]) {
  return projectedDirection(sample, pose, cube, turn, 2);
}

// Express a tracked fingertip in the first palm's axes and pixel scale.
export function palmFrame(hand: Hand) {
  const wrist = hand.points[0],
    palm = hand.points[9];
  const u = palm.x - wrist.x,
    v = palm.y - wrist.y;
  if (Math.hypot(u, v) < hand.span * 0.45) return;
  return function relative(h: Hand, tip: number) {
    const p = h.points[tip],
      root = h.points[9];
    const x = p.x - root.x,
      y = p.y - root.y;
    const r = root.x - h.points[0].x,
      s = root.y - h.points[0].y,
      norm = r * r + s * s;
    if (norm < (0.45 * h.span) ** 2) return;
    const along = (r * x + s * y) / norm,
      across = (r * y - s * x) / norm;
    return { x: u * along - v * across, y: v * along + u * across };
  };
}

// One uninterrupted finger can also provide a weak vote when both halves
// of a stroke agree after removing palm translation, rotation and zoom.
export function fingerStrokes(a: Observation, mid: Observation, b: Observation, n = 3): Contact[] {
  if (!Number.isInteger(n) || n < 2 || n > 7) return [];
  if (!a.hands?.length || !(a.time < mid.time && mid.time < b.time) || b.time - a.time > 0.16) return [];
  const contacts: Contact[] = [];
  for (const hand of a.hands) {
    const m = mid.hands?.find((h) => h.id === hand.id),
      end = b.hands?.find((h) => h.id === hand.id);
    if (!m || !end) continue;
    const relative = palmFrame(hand);
    if (!relative) continue;
    for (const tip of fingertips) {
      const p = relative(hand, tip),
        q = relative(m, tip),
        r = relative(end, tip);
      if (!p || !q || !r) continue;
      const dx = r.x - p.x,
        dy = r.y - p.y,
        distance = Math.hypot(dx, dy) / hand.span;
      if (distance < 0.09 || distance > 0.85 || (q.x - p.x) * (r.x - q.x) + (q.y - p.y) * (r.y - q.y) <= 0) continue;
      let closest = 0.2,
        contact: Contact | undefined;
      for (const face of a.faces) {
        if (face.corners.length !== 4 || face.cells.length !== n * n) continue;
        for (let cell = 0; cell < n * n; cell++) {
          const { x, y } = gridPoint(face.corners, n, cell, 0, 0, face.rim);
          const d = fingerDistance(hand, tip, x, y);
          if (d >= closest) continue;
          closest = d;
          contact = { x, y, cell, grid: (face.edge ?? -1) + 1, dx, dy, hand: hand.id, tip };
        }
      }
      if (contact) contacts.push(contact);
    }
  }
  return contacts;
}

export function strokeDirection(sample: Observation, pose: Pose, cube: Cube, turn: Cube["turns"][number]) {
  return projectedDirection(sample, pose, cube, turn, 1);
}

function projectedDirection(sample: Observation, pose: Pose, cube: Cube, turn: Cube["turns"][number], minimum: number) {
  const p = sample.faces[0]?.corners;
  if (!sample.contacts?.length || p?.length !== 4 || Math.abs(turn.quarter) === 2) return 0;
  const side = sample.faces.find((f) => f.edge != null && f.corners.length === 4)?.corners;
  const u = (turn.axis + 1) % 3,
    v = (turn.axis + 2) % 3;
  const yes = new Set<string>(),
    no = new Set<string>();
  for (const contact of sample.contacts) {
    const index = pose.grids[contact.grid]?.[contact.cell];
    if (index == null) continue;
    const center = cube.states[0][index].center;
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
    const vote =
      contact.hand == null ? `cell:${contact.grid}:${contact.cell}` : `finger:${contact.hand}:${contact.tip}`;
    if (cosine > 0.75) yes.add(vote);
    if (cosine < -0.75) no.add(vote);
  }
  return yes.size >= minimum && !no.size ? 1 : no.size >= minimum && !yes.size ? -1 : 0;
}
