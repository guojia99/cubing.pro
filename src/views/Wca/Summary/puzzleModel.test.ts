import assert from "node:assert/strict";
import { test } from "node:test";
import { Color, InstancedMesh, Matrix4, Vector3 } from "three";
import { prepareCube } from "./cube";
import { puzzleModel, type Puzzle } from "./puzzleModel";
import { prepareSkewb } from "./skewb";

// Read back the actual instances rather than comparing the input state arrays.
// The cap bounds distinguish the four triangles sharing each Skewb face.
function snapshot(model: ReturnType<typeof puzzleModel>, progress: number) {
  model.sample(progress);
  const result: string[] = [];
  const color = new Color(), matrix = new Matrix4();
  for (const mesh of model.group.children) {
    assert.ok(mesh instanceof InstancedMesh);
    if (!mesh.instanceColor) continue;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const center = mesh.geometry.boundingBox.getCenter(new Vector3());
    for (let i = 0; i < mesh.count; i++) {
      mesh.getColorAt(i, color); mesh.getMatrixAt(i, matrix);
      const p = center.clone().applyMatrix4(matrix).toArray().map((v: number) => Math.round(v * 10000));
      result.push(`${p.join()}/${color.getHexString()}`);
    }
  }
  return result.sort();
}

function checkTurns(puzzle: Puzzle) {
  const model = puzzleModel(puzzle);
  try {
    const scrambled = snapshot(model, 0), solved = snapshot(model, 1);
    assert.equal(scrambled.length, puzzle.kind === "cube" ? 6 * puzzle.size ** 2 : 30);
    assert.equal(new Set(solved.map((s) => s.split("/")[0])).size, scrambled.length);
    assert.notDeepEqual(scrambled, solved);
    const middle = snapshot(model, 0.37);
    for (let i = 0; i <= puzzle.turns.length; i++) {
      const t = i / puzzle.turns.length;
      assert.deepEqual(snapshot(model, t - 1e-7), snapshot(model, t + 1e-7), `facelets jumped at turn ${i}`);
    }
    assert.deepEqual(snapshot(model, 0.37), middle);
    assert.deepEqual(snapshot(model, 0), scrambled);
  } finally { model.dispose(); }
}

test("Three.js cube caps meet the next permutation on layer, wide and whole-cube turns", () => {
  for (let n = 2; n <= 7; n++) checkTurns(prepareCube(n, `F R2 U' ${n >= 6 ? "3Rw" : "Rw"} L' D B2 x y' z`));
});

test("Three.js Skewb triangles and diamonds land on their next slots without recoloring", () => {
  checkTurns(prepareSkewb("R U R' U' L R L B' R' L R'"));
});
