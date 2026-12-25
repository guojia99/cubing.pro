import assert from "node:assert/strict";
import { test } from "node:test";
import { playCspMoves } from "@/services/cubing-pro/algs/csp";
import { invertSq1Alg, isSq1Solved } from "@/vendor/puzzle-drawing/shared/src/sq1_notation";
import { defaultSettings, drawQuestion, LAYERS, parseSettings, pblCatalog, pblLayerState, pblName, type PblItem } from "./practice";

const examples = [
  ["-/Aa", "(1,-3)/(-4,5)/(4,-2)/(0,-3)/(3,0)/(2,5)/(1,-2)/(5,0)"],
  ["-/Ua", "(4,-3)/(-1,2)/(1,-5)/(0,3)/(0,-3)/(5,2)/(-2,1)/(2,6)"],
  ["Aa/Jb", "(4,0)/(5,-1)/(3,6)/(4,-5)/(3,6)/(3,0)/(-1,0)"],
  ["M/Db", "(1,0)/(-4,2)/(3,3)/(0,-3)/(1,-2)/(-3,0)/(3,0)/(-1,0)"],
];
const items: PblItem[] = examples.map(([id, setup], algIdx) => {
  const [top, bottom] = id.split("/");
  return { id, top, bottom, setName: "PBL", groupName: top, algIdx,
    alg: { name: id, algs: [invertSq1Alg(setup)], scrambles: [setup] } };
});

test("PBL partitions the 44 layers into two parity families and rejects incomplete libraries", () => {
  assert.equal(LAYERS.nP.length, 22);
  assert.equal(LAYERS.P.length, 22);
  assert.equal(new Set([...LAYERS.P, ...LAYERS.nP]).size, 44);
  assert.throws(() => pblCatalog({ name: "PBL", sets: [] }), /Missing SQ1 PBL setup/);
  assert.equal(pblName(playCspMoves("(0,0)/")!), null);
  assert.equal(pblName(playCspMoves(invertSq1Alg(examples[3][1]))!), "M/Ba");
});

test("all 44 filter previews show the named permutation from either layer", () => {
  for (const name of [...LAYERS.nP, ...LAYERS.P]) {
    assert.equal(pblName(pblLayerState(name)), `${name}/${name}`);
  }
  assert.ok(isSq1Solved(pblLayerState("-")));
});

test("random grips retain both layer names and the displayed answer solves the exact scramble", () => {
  assert.equal(drawQuestion([]), null);
  for (const item of items) {
    const first = drawQuestion([item])!;
    const next = drawQuestion([item], first)!;
    assert.notEqual(next.scramble, first.scramble);
    assert.notEqual(drawQuestion(items, first)!.item.id, item.id);
    for (const { scramble, answer } of [first, next]) {
      const state = playCspMoves(scramble)!;
      assert.equal(pblName(state), item.id);
      assert.ok(isSq1Solved(playCspMoves(answer, state)!));
    }
  }
});

test("PBL restores empty and cross-group selections, and rejects invalid backup settings", () => {
  const settings = defaultSettings(items);
  assert.deepEqual(settings.selectedIds, ["-/Aa", "-/Ua"]);
  const selected = { ...settings, by: "bottom", layer: "M", view: "3d", selectedIds: ["Aa/Jb", "M/Db"] };
  assert.deepEqual(parseSettings({ ...selected, selectedIds: [...selected.selectedIds, "Aa/Jb"] }, items), selected);
  assert.deepEqual(parseSettings({ ...settings, selectedIds: [] }, items).selectedIds, []);
  for (const invalid of [{ selectedIds: ["-/-"] }, { layer: "unknown" }, { holdMs: 10 }, { inspection: "true" }, { view: "3D" }]) {
    assert.throws(() => parseSettings({ ...settings, ...invalid }, items));
  }
});
