import assert from "node:assert/strict";
import { test } from "node:test";
import references from "./cspTraceReference.json";
import { alignCspAlgorithm, cspParity, playCspMoves, traceCsp } from "./csp";

test("matches all 179 SpeedCubeDB CSP traces after entering a scramble (counters reset)", () => {
  for (const [name, expected] of Object.entries(references)) {
    const state = playCspMoves(expected.setup);
    assert.ok(state, `${name}: invalid setup`);
    const result = traceCsp(state);
    assert.equal(Object.values(result.steps).map(step => step.bit).join(""), expected.bits, name);
    assert.equal(result.count % 2, expected.total, `${name}: trace total`);
    const parity = cspParity(state);
    assert.ok(parity && name.endsWith(`(${parity})`), `${name}: case parity`);
    assert.equal(result.parity, parity, `${name}: corrected trace`);
  }
});

test("matches the six color sequences and totals in the linked Trace example (0/7)", () => {
  const solved = playCspMoves("");
  assert.ok(solved);
  const trace = traceCsp(solved, { top: 0, bottom: 7 });
  assert.equal(trace.bottom.start, 7);
  const steps = Object.values(trace.steps);
  assert.deepEqual(steps.map(step => step.colors.join("")), ["UUDD", "UUDD", "BLFR", "BRFL", "LFRB", "RFLB"]);
  assert.deepEqual(steps.map(step => step.value), [2, 2, 2, 3, 3, 4]);
  assert.deepEqual(steps.map(step => step.bit), [0, 0, 0, 1, 1, 0]);
  assert.equal(trace.count, 2);
  assert.equal(trace.parity, "Even");
});

test("skips a counting line through a corner and distinguishes the trace sum from the answer", () => {
  const barrel = playCspMoves("/(3,3)/(3,0)");
  assert.ok(barrel);
  const initial = traceCsp(barrel);
  assert.deepEqual(initial.steps.bottomCorners.pieces, [15, 11, 9, 13]);
  assert.deepEqual(initial.steps.bottomCorners.colors, ["L", "R", "F", "B"]);
  assert.deepEqual([initial.count, initial.adjustment, initial.parity], [1, 0, "Odd"]);
  const moved = traceCsp(barrel, { top: 0, bottom: 7 });
  assert.equal(moved.bottom.start, 8);
  assert.deepEqual(moved.steps.bottomCorners.numbers, [1, 3, 2, 4]);
  assert.deepEqual(moved.steps.bottomCorners.terms, [0, 1, 0]);
  assert.deepEqual(moved.steps.topCorners.terms, [3, 1, 0]);
  assert.deepEqual(moved.offsets.corners, { numbers: [2, 3, 4, 1, 7, 8, 5, 6], inversions: 7 });
  assert.equal(moved.offsets.edges.inversions, 0);
  assert.deepEqual([moved.baseline, moved.shift], [0, 1]);
  assert.deepEqual([moved.count, moved.adjustment, moved.parity], [2, 1, "Odd"]);
});

test("all legal counting lines preserve the practice parity and visit each piece once", () => {
  let combinations = 0;
  for (const [name, { setup }] of Object.entries(references)) {
    const state = playCspMoves(setup);
    assert.ok(state);
    const base = traceCsp(state);
    const expected = cspParity(state);
    for (const top of base.top.positions) {
      for (const bottom of base.bottom.positions) {
        combinations++;
        const trace = traceCsp(state, { top, bottom });
        assert.equal(trace.top.start, top);
        assert.equal(trace.bottom.start, bottom);
        assert.equal(trace.parity, expected, `${name}: ${top}/${bottom}`);
        for (const [i, { slot, pieces }] of [trace.top, trace.bottom].entries()) {
          const slots = state.pieces.slice(i * 12, i * 12 + 12);
          assert.equal(slots[slot], pieces[0]);
          assert.notEqual(slots[slot], slots[(slot + 11) % 12]);
          assert.notEqual(slots[(slot + 6) % 12], slots[(slot + 5) % 12]);
        }
        const sides = Object.values(trace.steps).filter(step => step.kind === "side");
        assert.equal(new Set(sides.flatMap(step => step.pieces)).size, 16);
        for (const step of sides) assert.equal(new Set(step.numbers).size, 4);
      }
    }
  }
  assert.equal(combinations, 5496);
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
  const fists = playCspMoves(references["Right Fist / Right Fist (Even)"].setup);
  assert.ok(fists);
  assert.equal(alignCspAlgorithm(fists, "(2,6) / 2,-3 / -2,0 / 2,0 / -1,0 / -3,0 /"), null);
  assert.equal(alignCspAlgorithm(paired, "not an sq1 algorithm"), null);
});
