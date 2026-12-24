import {
  BoxGeometry, BufferGeometry, CylinderGeometry, ExtrudeGeometry, Group, InstancedMesh, Matrix4,
  Mesh, MeshStandardMaterial, Shape, TorusGeometry,
} from "three";
import { turnAt } from "./puzzle3d";
import type { ClockPuzzle } from "./specialPuzzles";

const step = Math.PI / 6;
const dialX = (i: number) => (i % 3 - 1) * 0.755;
const dialY = (i: number) => (1 - Math.floor(i / 3)) * 0.755;
const disk = (radius: number, depth: number, segments = 48) =>
  new CylinderGeometry(radius, radius, depth, segments).rotateX(Math.PI / 2);
function extrude(shape: Shape, depth: number, bevel: number) {
  return new ExtrudeGeometry(shape, { depth, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 10 })
    .translate(0, 0, -depth / 2);
}
function caseShape() {
  const shape = new Shape(), width = 1.13, radius = 0.39, inner = width - radius;
  shape.moveTo(-inner, -width);
  shape.absarc(inner, -inner, radius, -Math.PI / 2, 0, false);
  shape.absarc(inner, inner, radius, 0, Math.PI / 2, false);
  shape.absarc(-inner, inner, radius, Math.PI / 2, Math.PI, false);
  shape.absarc(-inner, -inner, radius, Math.PI, 1.5 * Math.PI, false);
  return shape;
}
function wheelShape() {
  const shape = new Shape();
  for (let i = 0; i < 144; i++) {
    const a = i * Math.PI / 72, r = i % 4 < 2 ? 0.474 : 0.444;
    const x = r * Math.cos(a), y = r * Math.sin(a);
    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}
function handShape() {
  const shape = new Shape();
  shape.moveTo(-0.034, -0.04); shape.lineTo(-0.023, 0.17);
  shape.lineTo(0, 0.223); shape.lineTo(0.023, 0.17); shape.lineTo(0.034, -0.04);
  shape.quadraticCurveTo(0, -0.07, -0.034, -0.04);
  return shape;
}

export function clockModel(puzzle: ClockPuzzle) {
  const group = new Group(), body = new Group();
  group.add(body);
  body.scale.setScalar(1.09);
  const materials = new Map<number, MeshStandardMaterial>(), geometries = new Set<BufferGeometry>();
  const instances: InstancedMesh[] = [];
  function material(color: number) {
    if (!materials.has(color)) materials.set(color, new MeshStandardMaterial({ color, roughness: 0.33 }));
    return materials.get(color)!;
  }
  function part(parent: Group, shape: BufferGeometry, color: number, x: number, y: number, z: number) {
    geometries.add(shape);
    const mesh = new Mesh(shape, material(color));
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  function repeat(parent: Group, shape: BufferGeometry, color: number, transforms: Matrix4[]) {
    geometries.add(shape);
    const mesh = new InstancedMesh(shape, material(color), transforms.length);
    transforms.forEach((m, i) => mesh.setMatrixAt(i, m));
    instances.push(mesh); parent.add(mesh);
  }
  const shell = caseShape(), charcoal = 0x272c36, gold = 0xffb535, pearl = 0xf7f5ee;
  part(body, extrude(shell, 0.15, 0.014), 0x666a73, 0, 0, 0);
  const wheel = extrude(wheelShape(), 0.102, 0.007), button = disk(0.096, 0.49);
  const corners = [0, 2, 6, 8];
  const wheels = corners.map((i) => part(body, wheel, charcoal, dialX(i), dialY(i), 0));
  const buttons = corners.map((i) => part(body, button, gold, dialX(i) / 2, dialY(i) / 2, 0));
  const hands: Mesh[] = [];
  const pointer = extrude(handShape(), 0.011, 0.006);
  for (const back of [false, true]) {
    const face = new Group();
    face.rotation.y = back ? Math.PI : 0;
    body.add(face);
    const ink = back ? pearl : 0x202933;
    part(face, extrude(shell, 0.064, 0.035), back ? 0x1c212a : 0xe3e5e7, 0, 0, 0.142);
    const dials = (z: number) => Array.from({ length: 9 }, (_, i) => new Matrix4().makeTranslation(dialX(i), dialY(i), z));
    repeat(face, disk(0.343, 0.016), back ? 0x343f50 : pearl, dials(0.216));
    repeat(face, new TorusGeometry(0.34, 0.013, 8, 56), back ? 0x657286 : 0xa6acb5, dials(0.228));
    const marks: Matrix4[] = [], noon: Matrix4[] = [];
    for (let i = 0; i < 9; i++) {
      for (let hour = 0; hour < 12; hour++) {
        const a = step * hour;
        const m = new Matrix4().makeRotationZ(-a).setPosition(dialX(i) + 0.279 * Math.sin(a), dialY(i) + 0.279 * Math.cos(a), 0.23);
        (hour ? marks : noon).push(m);
      }
      hands.push(part(face, pointer, ink, dialX(i), dialY(i), 0.246));
    }
    repeat(face, disk(0.015, 0.01, 10), ink, marks);
    repeat(face, new BoxGeometry(0.043, 0.069, 0.012), back ? gold : 0xe54b36, noon);
    repeat(face, disk(0.051, 0.019, 24), ink, dials(0.254));
    repeat(face, disk(0.024, 0.013, 24), gold, dials(0.268));
    const sockets = corners.map((i) => new Matrix4().makeTranslation(dialX(i) / 2, dialY(i) / 2, 0.219));
    repeat(face, disk(0.109, 0.012), 0x464652, sockets);
    repeat(face, new TorusGeometry(0.114, 0.019, 8, 36), back ? 0x818795 : charcoal, sockets);
  }

  function sample(progress: number) {
    const { index, fraction } = turnAt(progress, puzzle.turns.length);
    const start = puzzle.states[index], end = puzzle.states[index + 1] ?? start;
    body.rotation.y = Math.PI * (Number(start.flipped) * (1 - fraction) + Number(end.flipped) * fraction);
    const t = Math.min(1, Math.max(0, (fraction - 0.1) / 0.8));
    hands.forEach((hand, i) => {
      hand.rotation.z = -step * (start.hours[i] + (end.hours[i] - start.hours[i]) * t);
    });
    buttons.forEach((button, i) => {
      const bit = (pins: number) => (pins >> i) & 1;
      const active = bit(puzzle.turns[index] ?? start.pins);
      const height = active + (bit(start.pins) - active) * Math.max(0, 1 - fraction * 10)
        + (bit(end.pins) - active) * Math.max(0, fraction * 10 - 9);
      button.position.z = (height - 0.5) * 0.085;
      wheels[i].rotation.z = hands[corners[i]].rotation.z;
    });
  }
  function dispose() {
    instances.forEach((mesh) => mesh.dispose());
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((mat) => mat.dispose());
  }
  return { group, sample, dispose };
}
