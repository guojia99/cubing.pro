import assert from "node:assert/strict";
import { test } from "node:test";
import cstimer from "cstimer_module";

import { applySq1Scramble, canonicalSq1Alg } from "@/vendor/puzzle-drawing/shared/src/sq1_notation";
import { generateCspScramble } from "./scramble";

test("round-trips all 90 csTimer shape indices and generates new random states", (t) => {
  cstimer.setSeed("csp-shape-coverage");
  const sampler = t.mock.method(cstimer, "getScramble");
  for (let index = 0; index < 90; index++) {
    const reference = cstimer.getScramble("sqrcsp", 0, index);
    const scramble = generateCspScramble({ reference, previous: reference });
    assert.ok(scramble, `no scramble for sqrcsp ${index}`);
    assert.deepEqual(sampler.mock.calls.at(-1)?.arguments, ["sqrcsp", 0, index]);
    assert.ok(scramble.split("/").length - 1 >= 9);
    assert.notDeepEqual(applySq1Scramble(scramble).pieces, applySq1Scramble(reference).pieces);
  }
});

test("rejects swapped layers, opposite CSP parity and the previous position for Left 4-2 / Paired Edges", (t) => {
  const odd = "/(3,3)/(1,2)/(2,0)/(0,2)";
  const even = "/(-3,-3)/(0,1)/(-2,2)/(2,4)";
  const swapped = "(0,2)/(1,1)/(5,2)/(6,-3)/(-3,-2)/(-3,-3)/(6,-1)/(-4,0)/(-2,-4)/(6,0)";
  const opposite = "(1,-3)/(0,3)/(0,-3)/(0,-3)/(-4,-1)/(-3,0)/(4,-3)/(-3,-3)/(1,0)/(6,-4)/(2,-4)/";
  const previous = "(-2,0)/(3,0)/(-1,-4)/(6,-3)/(1,-5)/(3,0)/(-1,0)/(-3,-3)/(0,-5)/(6,-2)/(4,0)/(4,-2)";
  const next = "(4,-3)/(-4,2)/(0,-3)/(0,-3)/(4,-2)/(3,-1)/(-3,-3)/(5,-2)/(6,-4)/(-2,-2)";
  const samples = [swapped, opposite, previous, next, opposite];
  t.mock.method(cstimer, "getScramble", () => samples.shift());
  assert.equal(generateCspScramble({ reference: odd, previous }), canonicalSq1Alg(next));
  assert.equal(generateCspScramble({ reference: even }), canonicalSq1Alg(opposite));
});

test("rejects eight slices and accepts nine without padding the Barrel / Barrel scramble", (t) => {
  const reference = "/(3,3)/(3,0)";
  const eight = "(4,0)/(5,-4)/(4,-2)/(2,-1)/(4,-5)/(-3,-4)/(-3,-3)/(-3,0)/(6,-2)";
  const nine = "(0,-1)/(-3,0)/(1,-2)/(-1,-1)/(-2,-2)/(5,0)/(-3,-3)/(-3,0)/(-1,-1)/(-4,0)";
  const samples = [eight, nine];
  t.mock.method(cstimer, "getScramble", () => samples.shift());
  assert.equal(generateCspScramble({ reference }), canonicalSq1Alg(nine));
});

test("stops retrying instead of reverting to a short catalog setup", (t) => {
  const reference = "/(0,-6)";
  const sampler = t.mock.method(cstimer, "getScramble", () => reference);
  assert.equal(generateCspScramble({ reference }), null);
  assert.ok(sampler.mock.callCount() > 1);
});
