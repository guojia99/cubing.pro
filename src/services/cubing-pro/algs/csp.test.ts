import assert from "node:assert/strict";
import { test } from "node:test";
import cases from "../../../../scripts/fixtures/squango.json";
import { invertSq1Alg } from "@/vendor/puzzle-drawing/shared/src/sq1_notation";
import { alignCspAlgorithm, cspAnswer, cspLayouts, playCspMoves, solvesCsp, traceCsp } from "./csp";

test("Matt's automatic starts, six steps and seventh sign on Barrel / Barrel", () => {
  const state = playCspMoves("/(3,3)/(3,0)");
  assert.ok(state);
  const trace = traceCsp(state);
  assert.deepEqual([trace.caseNumber, trace.top.slot, trace.bottom.slot, trace.bottomFirst], [88, 8, 2, false]);
  const steps = Object.values(trace.steps);
  assert.deepEqual(steps.map(step => step.colors.join("")), ["LRBF", "LRFB", "RLFB", "FBRL", "UUUU", "DDDD"]);
  assert.deepEqual(steps.map(step => step.bit), [1, 0, 1, 1, 0, 0]);
  assert.deepEqual([trace.count, trace.adjustment, trace.parity], [3, 1, "Even"]);
  assert.deepEqual([traceCsp(playCspMoves("")!).adjustment, traceCsp(playCspMoves("")!).parity], [0, "Even"]);
});

test("each grip starts at a piece boundary and the four side groups cover all sixteen pieces", () => {
  let total = 0, lowerFirst = 0;
  for (const c of cases) {
    const reference = playCspMoves(invertSq1Alg(c.Even.find(a => !a.startsWith("z2 "))!))!;
    for (const pieces of cspLayouts(reference)) {
      const trace = traceCsp({ pieces, sliceSolved: true });
      assert.equal(trace.caseNumber, c.id);
      assert.ok(trace.parity);
      for (const [i, layer] of [trace.top, trace.bottom].entries()) {
        assert.equal(pieces[i * 12 + layer.slot], layer.pieces[0]);
        assert.notEqual(pieces[i * 12 + (layer.slot + 11) % 12], layer.pieces[0]);
      }
      const sides = Object.values(trace.steps).filter(step => step.kind === "side");
      assert.equal(new Set(sides.flatMap(step => step.pieces)).size, 16);
      for (const step of sides) assert.equal(new Set(step.numbers).size, 4);
      if (trace.bottomFirst) lowerFirst++;
      total++;
    }
  }
  assert.equal(total, 3678);
  assert.ok(lowerFirst > 0 && lowerFirst < total);
});

test("6-2 / Star needs an extra first turn even after z2", () => {
  const c = cases[3];
  for (const parity of ["Odd", "Even"] as const) {
    const reference = playCspMoves(invertSq1Alg(c[parity].find(a => !a.startsWith("z2 "))!))!;
    const moves = c[parity].find(a => a.startsWith("z2 "))!;
    assert.ok(!solvesCsp(reference, moves));
    const answer = cspAnswer(reference, moves.slice(3), true);
    assert.ok(answer?.startsWith("z2 ") && solvesCsp(reference, answer));
  }
});

test("repairs the paired-edge and Star grip offsets, and rejects a non-solving formula", () => {
  const paired = playCspMoves("(1,-1)/(0,3)/(2,1)/(-3,2)/(0,5)/(0,2)");
  assert.ok(paired);
  const pairedAlg = "3,0 / 0,-4 / 0,-2 / 4,-1 / -3,0 / -1,1";
  assert.equal(alignCspAlgorithm(paired, pairedAlg), "(3, -2) / (0, -4) / (0, -2) / (4, -1) / (-3, 0) / (-1, 1)");
  const star = playCspMoves("/(0,-3)/(-2,-1)/(-3,2)/(-1,0)/(-4,0)/(-1,-2)");
  assert.ok(star);
  assert.equal(alignCspAlgorithm(star, "-4,2 / 2,-2 / -3,-2 / -2,3 / -1,-2 / -3,0 /"),
    "(-4, 4) / (2, -2) / (-3, -2) / (-2, 3) / (-1, -2) / (-3, 0) /");
  const fists = playCspMoves("/(3,0)/(1,0)/(-2,0)/(2,0)/(-2,0)/(-2,-6)");
  assert.ok(fists);
  assert.equal(alignCspAlgorithm(fists, "(2,6) / 2,-3 / -2,0 / 2,0 / -1,0 / -3,0 /"), null);
  assert.equal(alignCspAlgorithm(paired, "not an sq1 algorithm"), null);
});
