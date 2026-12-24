import { BufferGeometry, Float32BufferAttribute, Vector2 } from "three";

export type Cap = "corner" | "edge" | "center" | "triangle" | "diamond";
type Corner = [number, number, number]; // x, y, fillet radius in half-piece units

// The square corner pieces reach the silhouette. Only the inward tips of the
// edges and the floating center need the large, interlocking speedcube cuts.
function profile(kind: Cap, size: number): Corner[] {
  if (kind === "diamond") return [[0, -0.987, 0.09], [0.987, 0, 0.09], [0, 0.987, 0.09], [-0.987, 0, 0.09]];
  if (kind === "triangle") return [[0.023, 1, 0.057], [1, 0.023, 0.057], [1, 1, 0.035]];
  const gap = 0.974, right = kind === "corner" ? 1 : gap, top = kind === "center" ? gap : 1;
  const radius = kind === "corner" ? 0.09 : size === 3 ? (kind === "center" ? 0.64 : 0.59) : 0.24;
  const outer = kind === "center" ? radius : 0.07;
  return [[-gap, -gap, radius], [right, -gap, kind === "corner" ? outer : radius],
    [right, top, outer], [-gap, top, outer]];
}

// A convex contour swept around a quarter-circle lip. Analytic normals keep
// the narrow reflection continuous across the seam between a flat and a fillet.
export function plasticCap(kind: Cap, size: number) {
  const path = profile(kind, size);
  const bevel = size === 1 ? 0.022 : 0.06;
  const positions: number[] = [], normals: number[] = [], colors: number[] = [], indices: number[] = [];
  const contour: { center: Vector2; radial: Vector2; radius: number }[] = [];
  const points = path.map(([x, y]) => new Vector2(x, y));
  points.forEach((p, i) => {
    const prev = points[(i + points.length - 1) % points.length].clone().sub(p).normalize();
    const next = points[(i + 1) % points.length].clone().sub(p).normalize();
    const half = prev.angleTo(next) / 2, radius = path[i][2];
    const center = prev.clone().add(next).setLength(radius / Math.sin(half)).add(p);
    const start = Math.atan2(prev.x, -prev.y), arc = Math.PI - 2 * half;
    const segments = radius > 0.3 ? 10 : 5;
    for (let j = 0; j <= segments; j++) {
      const a = start + arc * j / segments;
      contour.push({ center, radius, radial: new Vector2(Math.cos(a), Math.sin(a)) });
    }
  });
  const count = contour.length;
  const ring = (angle: number, depth: number, tint: number) => {
    const start = positions.length / 3;
    const sin = Math.sin(angle), cos = Math.cos(angle);
    contour.forEach(({ center, radial, radius }, i) => {
      const offset = radius - bevel * (1 - sin);
      let x = center.x + radial.x * offset, y = center.y + radial.y * offset;
      // Two colors meet along a mitre at an outside edge. Interior walls stay
      // vertical and darken with depth, including when a slice is in motion.
      if (size === 1) { x *= 1 - depth; y *= 1 - depth; }
      if (kind === "corner") x = Math.min(x, 1 - depth);
      if (kind === "edge" || kind === "corner") y = Math.min(y, 1 - depth);
      positions.push(x, y, -depth);
      normals.push(radial.x * sin, radial.y * sin, cos);
      colors.push(tint, tint, tint);
      const a = start + i, b = start + (i + 1) % count;
      if (start) indices.push(a - count, a, b, a - count, b, b - count);
      else if (i && i < count - 1) indices.push(0, a, b);
    });
  };
  for (let i = 0; i <= 5; i++) {
    const angle = i * Math.PI / 10;
    ring(angle, bevel * (1 - Math.cos(angle)), 1 - 0.88 * (i / 5) ** 4);
  }
  ring(Math.PI / 2, bevel * 2.1, 0.035);
  ring(Math.PI / 2, bevel * 5, 0.012);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return geometry;
}
