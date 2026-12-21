import assert from "node:assert/strict";
import { test } from "node:test";
import references from "./cspTraceReference.json";
import { alignCspAlgorithm, cspParity, playCspMoves, traceCsp } from "./csp";

test("matches all 179 SpeedCubeDB CSP traces at top=0 and bot=7", () => {
  for (const [name, expected] of Object.entries(references)) {
    const state = playCspMoves(expected.setup);
    assert.ok(state, `${name}: invalid setup`);
    const result = traceCsp(state);
    assert.equal(Object.values(result.steps).map(step => step.bit).join(""), expected.bits, name);
    assert.equal(result.count % 2, expected.total, `${name}: trace total`);
    const parity = cspParity(state);
    assert.ok(parity && name.endsWith(`(${parity})`), `${name}: case parity`);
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
  assert.equal(alignCspAlgorithm(paired, "not an sq1 algorithm"), null);
});
