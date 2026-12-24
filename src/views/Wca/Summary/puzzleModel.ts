import {
  BufferGeometry, Color, Float32BufferAttribute, Group, InstancedMesh, Matrix4, MeshStandardMaterial, Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { clockModel } from "./clockModel";
import { cutModel } from "./cutModel";
import type { ClockPuzzle, CutPuzzle } from "./specialPuzzles";
import { rotates, type Cube } from "./cube";
import { plasticCap, type Cap } from "./plastic";
import { dot, turnAt, type Vec } from "./puzzle3d";
import { skewbPalette, skewbTiles, type Skewb } from "./skewb";

export type Puzzle = Cube | Skewb | CutPuzzle | ClockPuzzle;
const colors = [0xe20022, 0xf3f3f2, 0x46c957, 0xff781b, 0xffdc17, 0x1474ee].map((hex) => new Color(hex));
const axis = (i: number, sign = 1) => new Vector3().setComponent(i, sign);

type Slot = { anchor: Vec; rest: Matrix4; face?: number };
type Shape = Cap | "body" | "diamondBase" | "triangleBase";

// A Skewb face is divided into pyramids whose common apex is the pivot. Their
// side walls form the hexagonal cut, so both halves stay solid during turns.
function pyramid(diamond: boolean) {
  const points = diamond ? [[0, -1], [1, 0], [0, 1], [-1, 0]] : [[0, 1], [1, 0], [1, 1]];
  const vertices: number[] = [];
  points.forEach(([x, y], i) => {
    const [u, v] = points[(i + 1) % points.length];
    vertices.push(x, y, 0, 0, 0, -1, u, v, 0);
    if (i && i < points.length - 1) vertices.push(...points[0], 0, x, y, 0, u, v, 0);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();
  return geometry.scale(0.966, 0.966, 0.966).translate(0, 0, -0.034);
}

// Orient each molded piece with its outside edges at local +Y and (for a
// corner) +X. This also works for the three different faces of the same part.
function placement(center: Vec, normal: Vector3, outside: Vector3[]) {
  let up = outside[0] ?? axis((normal.toArray().findIndex(Boolean) + 1) % 3);
  const right = new Vector3().crossVectors(up, normal);
  if (outside[1] && right.dot(outside[1]) < 0) {
    up = outside[1]; right.crossVectors(up, normal);
  }
  return new Matrix4().makeBasis(right, up, normal).setPosition(...center);
}

export function puzzleModel(puzzle: Puzzle) {
  if (puzzle.kind === "clock") return clockModel(puzzle);
  if (puzzle.kind !== "cube" && puzzle.kind !== "skewb") return cutModel(puzzle);
  return cubeModel(puzzle);
}

function cubeModel(puzzle: Cube | Skewb) {
  const size = puzzle.kind === "cube" ? puzzle.size : 1;
  const group = new Group();
  group.scale.setScalar(1 / size);
  const slots = new Map<Shape, Slot[]>();
  const add = (key: Shape, slot: Slot) => {
    if (!slots.has(key)) slots.set(key, []);
    slots.get(key)!.push(slot);
  };
  const faceByCenter = new Map<string, number>();
  if (puzzle.kind === "cube") {
    const bodies = new Set<string>();
    puzzle.states[0].forEach(({ center }, face) => {
      faceByCenter.set(center.join(), face);
      const i = center.findIndex((v) => Math.abs(v) === size);
      const n = axis(i, Math.sign(center[i]));
      const anchor: Vec = [...center]; anchor[i] -= Math.sign(center[i]);
      const outer = center.flatMap((v, j) => Math.abs(v) === size - 1 ? [axis(j, Math.sign(v))] : []);
      const kind = outer.length === 2 ? "corner" : outer.length === 1 ? "edge" : "center";
      add(kind, { anchor, rest: placement(center, n, outer), face });
      if (!bodies.has(anchor.join())) {
        bodies.add(anchor.join());
        add("body", { anchor, rest: new Matrix4().makeTranslation(...anchor) });
      }
    });
  } else {
    skewbTiles.forEach(({ normal, anchor, corners }, face) => {
      const outer = anchor.flatMap((v, i) => v && !normal[i] ? [axis(i, v)] : []);
      const rest = placement(normal, new Vector3(...normal), outer);
      const kind = corners.length === 3 ? "triangle" : "diamond";
      add(kind, { anchor, rest, face });
      add(`${kind}Base`, { anchor, rest });
    });
  }

  const plastic = new MeshStandardMaterial({ roughness: 0.24, vertexColors: true });
  const inside = new MeshStandardMaterial({ color: 0x090a0d, roughness: 0.88, metalness: 0.34 });
  const batches = Array.from(slots, ([shape, parts]) => {
    const geometry = shape === "body" ? new RoundedBoxGeometry(1.91, 1.91, 1.91, 2, 0.18) :
      shape === "diamondBase" || shape === "triangleBase" ? pyramid(shape === "diamondBase") : plasticCap(shape, size);
    const mesh = new InstancedMesh(geometry, parts[0].face === undefined ? inside : plastic, parts.length);
    mesh.frustumCulled = false;
    group.add(mesh);
    return { parts, mesh };
  });

  // Look up the starting permutation for the requested turn. No accumulated
  // rotations or replay from frame zero, even when scrubbing backwards.
  const palette: number[] = [];
  const rotation = new Matrix4(), matrix = new Matrix4();
  let lastIndex = -1, lastProgress = -1;
  function sample(progress: number) {
    // The cover keeps orbiting with the turn frozen while idle or paused.
    if (progress === lastProgress) return;
    lastProgress = progress;
    const { index, fraction } = turnAt(progress, puzzle.turns.length);
    const changed = index !== lastIndex;
    if (changed) {
      if (puzzle.kind === "cube") {
        for (const tile of puzzle.states[index]) palette[faceByCenter.get(tile.center.join())!] = tile.home;
      } else puzzle.states[index].forEach((color, i) => { palette[i] = skewbPalette[color]; });
      lastIndex = index;
    }
    const move = puzzle.turns[index];
    const cubeTurn = move && "quarter" in move;
    if (move) {
      const direction = cubeTurn ? axis(move.axis) : new Vector3(...move.axis).normalize();
      const angle = cubeTurn ? move.quarter * Math.PI / 2 : move.angle;
      rotation.makeRotationAxis(direction, angle * fraction);
    }
    for (const { parts, mesh } of batches) {
      parts.forEach(({ anchor, rest, face }, i) => {
        const moving = move && (cubeTurn ? rotates(anchor, move, size) : dot(anchor, move.axis) > 0);
        if (moving || changed) mesh.setMatrixAt(i, moving ? matrix.multiplyMatrices(rotation, rest) : rest);
        if (changed && face !== undefined) mesh.setColorAt(i, colors[palette[face]]);
      });
      if (changed && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      if (changed || move) mesh.instanceMatrix.needsUpdate = true;
    }
  }
  function dispose() {
    for (const { mesh } of batches) { mesh.geometry.dispose(); mesh.dispose(); }
    plastic.dispose(); inside.dispose();
  }
  return { group, sample, dispose };
}
