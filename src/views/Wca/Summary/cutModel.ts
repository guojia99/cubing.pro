import { Group, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from "three";
import { convexPiece, type Plane } from "./convexPiece";
import { dot, turnAt, type Vec } from "./puzzle3d";
import { minxAxes, minxDepth, opposite, pyramidAxes, sliceAxis, type CutPuzzle } from "./specialPuzzles";

const red = 0xe62337, orange = 0xff7c1c, yellow = 0xffdb1a, white = 0xf7f7f5, blue = 0x216fe9, green = 0x29c461;
const plane = (normal: Vec, distance: number, color?: number): Plane => ({ normal, distance, color });

function megaminx() {
  const axes = [...minxAxes, ...minxAxes.map(opposite)];
  const colors = [white, 0x08a75e, 0x8a41cb, yellow, 0x2855d8, red, 0x989da9, 0xa6e631, 0xfa78ab, 0xffd698, 0x4fc9ff, orange];
  // A piece touches either one face, two neighbouring faces or three faces
  // at a vertex. Opposite faces share the same cut depth.
  const parts: Plane[][] = [];
  function add(faces: number[]) {
    parts.push(axes.flatMap((n, i) => faces.includes(i) ?
      [plane(n, 1, colors[i]), plane(opposite(n), -minxDepth)] : [plane(n, minxDepth)]));
    if (faces.length === 3) return;
    for (let i = faces[faces.length - 1] + 1; i < axes.length; i++) {
      if (faces.every((j) => dot(axes[i], axes[j]) > 0)) add([...faces, i]);
    }
  }
  axes.forEach((_, i) => add([i]));
  return parts.map((part) => convexPiece(part, 0.029, 0.006));
}

function pyraminx() {
  const axes = Object.values(pyramidAxes);
  const colors = [yellow, blue, red, green];
  const surface = axes.map((n, i) => plane(opposite(n), 1 / 3, colors[i]));
  const parts: Plane[][] = [];
  axes.forEach((n, i) => {
    parts.push([...surface, plane(opposite(n), -5 / 9)]);
    parts.push([...surface, plane(opposite(n), -1 / 9), ...axes.map((v, j) => plane(v, j === i ? 5 / 9 : 1 / 9))]);
    for (let j = 0; j < i; j++) parts.push([...surface, plane(opposite(n), -1 / 9), plane(opposite(axes[j]), -1 / 9)]);
  });
  return parts.map((part) => convexPiece(part, 0.019, 0.0045));
}

function square1() {
  const walls = [plane([0, 0, 1], 1, red), plane([1, 0, 0], 1, green), plane([0, 0, -1], 1, orange), plane([-1, 0, 0], 1, blue)];
  const middle = [plane([0, 1, 0], 0.25), plane([0, -1, 0], 0.25)];
  const parts: Plane[][] = [sliceAxis, opposite(sliceAxis)].map((axis) => [...walls, ...middle, plane(axis, 0)]);
  // Alternating 30° edges and 60° corners in the solved grip. The two
  // equatorial halves have different widths on each side of the 15° seam.
  const boundary = (degrees: number): Vec => [Math.cos(degrees * Math.PI / 180), 0, -Math.sin(degrees * Math.PI / 180)];
  for (const y of [1, -1]) {
    const layer = [...walls, plane([0, y, 0], 1, y > 0 ? yellow : white), plane([0, -y, 0], -0.25)];
    for (let a = 0; a < 360; a += 90) {
      parts.push([...layer, plane(opposite(boundary(a - 15)), 0), plane(boundary(a + 15), 0)]);
      parts.push([...layer, plane(opposite(boundary(a + 15)), 0), plane(boundary(a + 75), 0)]);
    }
  }
  return parts.map((part) => convexPiece(part, 0.032, 0.009));
}

export function cutModel(puzzle: CutPuzzle) {
  const group = new Group(), body = new Group();
  group.add(body);
  const parts = puzzle.kind === "pyram" ? pyraminx() : puzzle.kind === "minx" ? megaminx() : square1();
  body.scale.setScalar(puzzle.kind === "pyram" ? 1.88 : puzzle.kind === "minx" ? 1.24 : 0.96);
  const plastic = new MeshStandardMaterial({ vertexColors: true, roughness: 0.29 });
  const meshes = parts.map(({ geometry }) => new Mesh(geometry, plastic));
  body.add(...meshes);
  // Track rigid parts, including the Square-1 pieces that change layers.
  // Store the exact prefix orientation so seeking never depends on frame rate.
  const states = [parts.map(() => new Quaternion())];
  const motion = puzzle.turns.map((turn, i) => {
    const cuts = turn.map(({ axis, distance, angle }) => ({ axis: new Vector3(...axis), distance, angle }));
    const moving = parts.map(({ center }, j) => {
      const point = center.clone().applyQuaternion(states[i][j]);
      return cuts.find((cut) => cut.axis.dot(point) > cut.distance);
    });
    states.push(states[i].map((q, j) => {
      const cut = moving[j];
      return cut ? new Quaternion().setFromAxisAngle(cut.axis, cut.angle).multiply(q).normalize() : q;
    }));
    return moving;
  });
  let previous = -1;
  function sample(progress: number) {
    if (previous === progress) return;
    previous = progress;
    const { index, fraction } = turnAt(progress, motion.length);
    meshes.forEach((mesh, j) => {
      const cut = motion[index]?.[j];
      if (cut) mesh.quaternion.setFromAxisAngle(cut.axis, cut.angle * fraction).multiply(states[index][j]);
      else mesh.quaternion.copy(states[index][j]);
    });
  }
  function dispose() {
    for (const mesh of meshes) mesh.geometry.dispose();
    plastic.dispose();
  }
  return { group, sample, dispose };
}
