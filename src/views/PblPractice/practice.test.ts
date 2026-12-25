import assert from "node:assert/strict";
import { test } from "node:test";
import { playCspMoves } from "@/services/cubing-pro/algs/csp";
import { applySq1Move, invertSq1Alg, isSq1Solved } from "@/vendor/puzzle-drawing/shared/src/sq1_notation";
import { defaultSettings, drawQuestion, LAYERS, parseSettings, pblArrows, pblCatalog, pblLayerState, pblName, type PblItem } from "./practice";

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

test("PBL arrows combine reciprocal swaps, show cycle direction and follow layer turns", () => {
  for (const layer of ["top", "bottom"] as const) {
    assert.deepEqual(pblArrows(pblLayerState("-"), layer), []);
    assert.deepEqual(pblArrows(pblLayerState("Adj"), layer), [{ from: 5, to: 7, swap: true }]);
    assert.deepEqual(pblArrows(pblLayerState("H"), layer), [{ from: 1, to: 5, swap: true }, { from: 3, to: 7, swap: true }]);
    const aa = [{ from: 2, to: 4, swap: false }, { from: 4, to: 6, swap: false }, { from: 6, to: 2, swap: false }];
    assert.deepEqual(pblArrows(pblLayerState("Aa"), layer), aa);
    const turned = applySq1Move(pblLayerState("Aa"), { kind: "turn", top: 3, bot: 3 });
    assert.deepEqual(pblArrows(turned, layer), aa.map(({ from, to, swap }) => ({ from: (from + 2) % 8, to: (to + 2) % 8, swap })));
  }
});

test("following arrows solves all 44 layers up to alignment in every grip", () => {
  for (const name of [...LAYERS.nP, ...LAYERS.P]) for (const top of [0, 3, 6, 9]) {
    const state = applySq1Move(pblLayerState(name), { kind: "turn", top, bot: -top });
    for (const layer of ["top", "bottom"] as const) {
      const slots = layer === "top" ? [0, 2, 3, 5, 6, 8, 9, 11] : [13, 15, 16, 18, 19, 21, 22, 12];
      const pieces = slots.map(i => state.pieces[i]);
      const result = [...pieces];
      for (const { from, to, swap } of pblArrows(state, layer)) {
        assert.notEqual(from, to);
        assert.equal(from % 2, to % 2);
        result[to] = pieces[from];
        if (swap) result[from] = pieces[to];
      }
      assert.ok(result.every((piece, i) => piece % 8 === (result[0] + i) % 8), `${name} ${layer} ${top}`);
    }
  }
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
  assert.equal(settings.showArrows, false);
  assert.deepEqual(parseSettings({ ...settings, showArrows: undefined }, items), settings);
  const selected = { ...settings, showArrows: true, by: "bottom", layer: "M", view: "3d", selectedIds: ["Aa/Jb", "M/Db"] };
  assert.deepEqual(parseSettings({ ...selected, selectedIds: [...selected.selectedIds, "Aa/Jb"] }, items), selected);
  assert.deepEqual(parseSettings({ ...settings, selectedIds: [] }, items).selectedIds, []);
  for (const invalid of [{ selectedIds: ["-/-"] }, { layer: "unknown" }, { holdMs: 10 }, { inspection: "true" }, { view: "3D" }, { showArrows: 1 }]) {
    assert.throws(() => parseSettings({ ...settings, ...invalid }, items));
  }
});

test("PBL restores preview settings and keeps the selection when upgrading older preferences", () => {
  const settings = { ...defaultSettings(items), selectedIds: ["Aa/Jb"] };
  const legacy = { ...settings, showScramblePreview: undefined, scramblePreviewScale: undefined };
  assert.deepEqual(parseSettings(legacy, items), { ...settings, showScramblePreview: true, scramblePreviewScale: 100 });
  for (const scramblePreviewScale of [50, 210, 400]) {
    const hidden = { ...settings, showScramblePreview: false, scramblePreviewScale };
    assert.deepEqual(parseSettings(hidden, items), hidden);
  }
  for (const invalid of [{ showScramblePreview: 1 }, ...[null, "200", 40, 105, 410].map(scramblePreviewScale => ({ scramblePreviewScale }))]) {
    const data = { ...settings, ...invalid };
    assert.deepEqual(parseSettings(data, items, "local"), settings);
    assert.throws(() => parseSettings(data, items), { messageKey: "shared.error.backupFormat" });
  }
});
