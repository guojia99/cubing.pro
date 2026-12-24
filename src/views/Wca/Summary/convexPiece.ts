import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from "three";
import type { Vec } from "./puzzle3d";

// A solid is the intersection of n · p <= distance for all its planes.
// Only the original exterior faces are coloured. Cut surfaces stay dark.
export type Plane = { normal: Vec; distance: number; color?: number };
type Vertex = { point: Vector3; faces: number[]; normal: Vector3 };
const eps = 1e-7;
const mean = (points: Vector3[]) => points.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(points.length);

export function convexPiece(planes: Plane[], radius: number, gap: number) {
  const normals = planes.map(({ normal }) => new Vector3(...normal));
  const distances = planes.map(({ distance, color }) => distance - radius - (color === undefined ? gap : 0));
  const vertices: Vertex[] = [];
  // Shrink first. Sweeping a ball of the given radius around this smaller
  // polyhedron gives matching rounded edges even on oblique cuts.
  for (let i = 0; i < planes.length; i++) for (let j = 0; j < i; j++) for (let k = 0; k < j; k++) {
    const a = normals[i], b = normals[j], c = normals[k];
    const bc = new Vector3().crossVectors(b, c), det = a.dot(bc);
    if (Math.abs(det) < eps) continue;
    const point = bc.multiplyScalar(distances[i])
      .addScaledVector(new Vector3().crossVectors(c, a), distances[j])
      .addScaledVector(new Vector3().crossVectors(a, b), distances[k]).divideScalar(det);
    if (normals.some((n, f) => n.dot(point) > distances[f] + eps) || vertices.some((v) => v.point.distanceTo(point) < eps)) continue;
    const faces = normals.flatMap((n, f) => Math.abs(n.dot(point) - distances[f]) < eps ? [f] : []);
    vertices.push({ point, faces, normal: mean(faces.map((f) => normals[f])).normalize() });
  }
  const center = mean(vertices.map((v) => v.point));
  const positions: number[] = [], directions: number[] = [], colors: number[] = [], indices: number[] = [];
  planes.forEach(({ color }, f) => {
    const face = vertices.filter((v) => v.faces.includes(f));
    if (face.length < 3) return;
    const tint = new Color(color ?? 0x1e2025), normal = normals[f];
    const mid = mean(face.map((v) => v.point));
    const u = face[0].point.clone().sub(mid), v = new Vector3().crossVectors(normal, u);
    const angle = ({ point }: Vertex) => {
      const delta = point.clone().sub(mid);
      return Math.atan2(v.dot(delta), u.dot(delta));
    };
    face.sort((a, b) => angle(a) - angle(b));
    const add = (point: Vector3, n: Vector3) => {
      positions.push(point.x + n.x * radius, point.y + n.y * radius, point.z + n.z * radius);
      directions.push(n.x, n.y, n.z); colors.push(tint.r, tint.g, tint.b);
      return positions.length / 3 - 1;
    };
    const flat = face.map((p) => add(p.point, normal));
    const tips = face.map((p) => add(p.point, p.normal));
    face.forEach((a, i) => {
      const j = (i + 1) % face.length, b = face[j];
      if (i > 0 && j !== 0) indices.push(flat[0], flat[i], flat[j]);
      const adjacent = a.faces.find((h) => h !== f && b.faces.includes(h))!;
      let start = flat[i], end = flat[j];
      for (let step = 1; step <= 3; step++) {
        const n = normal.clone().lerp(normals[adjacent], step / 6).normalize();
        const next = add(a.point, n), last = add(b.point, n);
        indices.push(start, next, last, start, last, end, start, tips[i], next, end, last, tips[j]);
        start = next; end = last;
      }
    });
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(directions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return { center, geometry };
}
