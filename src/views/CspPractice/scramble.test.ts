import assert from "node:assert/strict";
import { test } from "node:test";
import cstimer from "cstimer_module";

import { cspParity, playCspMoves, randomCspSquare, solvesCsp, traceCsp } from "@/services/cubing-pro/algs/csp";
import references from "@/services/cubing-pro/algs/cspTraceReference.json";
import { canonicalSq1Alg, invertSq1Alg, type Sq1State } from "@/vendor/puzzle-drawing/shared/src/sq1_notation";
import { generateCspScramble, type CspScrambleRequest } from "./scramble";
import { scrambleSq1State } from "./sq1Search";

function seeded(seed: number) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

// Independent of both the CSP origin table and the generator's swap count.
// Read the physical slots of a standard square and count permutation cycles.
function checkSquare({ pieces }: Sq1State) {
  const corners = [], edges = [];
  for (let i = 0; i < 24; i += 3) {
    const corner = pieces[i + 1];
    assert.equal(pieces[i < 12 ? i : i + 2], corner);
    corners.push(corner);
    edges.push(pieces[i < 12 ? i + 2 : i]);
  }
  function sign(group: number[], ids: number[]) {
    assert.deepEqual([...group].sort((a, b) => a - b), ids);
    const seen = new Set<number>();
    let cycles = 0;
    for (const start of ids) {
      if (seen.has(start)) continue;
      cycles++;
      for (let id = start; !seen.has(id); id = group[ids.indexOf(id)]) seen.add(id);
    }
    return (group.length - cycles) % 2;
  }
  assert.equal(sign(corners, [0, 2, 4, 6, 9, 11, 13, 15]), sign(edges, [1, 3, 5, 7, 8, 10, 12, 14]));
}

test("round-trips exact csTimer targets across all 90 shapes, including the middle layer", () => {
  cstimer.setSeed("test-scramble");
  for (let index = 0; index < 90; index++) {
    const reference = cstimer.getScramble("sqrcsp", 0, index);
    const target = playCspMoves(reference);
    assert.ok(target);
    const scramble = scrambleSq1State(target);
    assert.ok(scramble, `sqrcsp ${index}`);
    assert.deepEqual(playCspMoves(scramble), target, `sqrcsp ${index}`);
    assert.equal(scramble, canonicalSq1Alg(reference), `csTimer search order for sqrcsp ${index}`);
  }
});

test("draws both middle orientations and never carries PLL parity into the CSP setup", () => {
  const random = seeded(9);
  const orientations = new Set<boolean>();
  for (let i = 0; i < 100; i++) {
    const square = randomCspSquare(random);
    checkSquare(square);
    orientations.add(square.sliceSolved);
    assert.ok(solvesCsp(square, ""));
    // Introduce PLL parity without changing a single seam.
    [square.pieces[2], square.pieces[5]] = [square.pieces[5], square.pieces[2]];
    assert.ok(!solvesCsp(square, ""));
  }
  assert.equal(orientations.size, 2);
});

test("generates all 179 variants in the formula's grip, including 200 paired-edge draws", () => {
  const random = seeded(0xc5a);
  let paired = 0;
  for (const [name, { setup: reference }] of Object.entries(references)) {
    const parity = name.endsWith("(Odd)") ? "Odd" : "Even";
    const algs = [invertSq1Alg(reference)];
    if (name === "3-1-2 / Paired Edges (Odd)") algs.push("3,-2 / 0,-4 / 0,-2 / 4,-1 / -3,0 / -1,1");
    const reported = /^(3-1-2|3-3|4-1-1|6|Left 4-2) \/ Paired Edges /.test(name);
    const opposite = name.replace(/\((Odd|Even)\)$/, parity === "Odd" ? "(Even)" : "(Odd)");
    const positions = new Set<string>();
    let previous = reference;
    for (let i = 0; i < (reported ? 20 : 1); i++) {
      const scramble = generateCspScramble({ reference, algs, parity, previous }, random);
      assert.ok(scramble, name);
      assert.ok(scramble.split("/").length - 1 >= 9, name);
      const state = playCspMoves(scramble);
      assert.ok(state, name);
      assert.equal(cspParity(state), parity, name);
      assert.equal(traceCsp(state, { top: 0, bottom: 7 }).parity, parity, name);
      for (const alg of algs) {
        const square = playCspMoves(alg, state);
        assert.ok(square, `${name}: cannot apply ${alg} directly`);
        checkSquare(square);
      }
      positions.add(state.pieces.join(","));
      previous = scramble;
      if (reported) {
        // An opposite-parity solution may still reach square, but leaves PLL parity.
        assert.ok(!solvesCsp(state, invertSq1Alg(references[opposite as keyof typeof references].setup)), name);
        paired++;
      }
    }
    assert.equal(positions.size, reported ? 20 : 1, name);
  }
  assert.equal(paired, 200);
});

const barrel: CspScrambleRequest = {
  reference: "/(3,3)/(3,0)", parity: "Odd", algs: ["-3,0 / -3,-3 /"],
};

test("does not repair mismatched labels, invalid cuts, swapped layers or wrong-grip answers", () => {
  assert.equal(generateCspScramble({ ...barrel, parity: "Even" }), null);
  assert.equal(generateCspScramble({ ...barrel, reference: "(2,0)/" }), null);
  // Both barrels can be offset by a quarter turn and still accept the formula.
  assert.equal(generateCspScramble({ ...barrel, reference: `${barrel.reference}(3,3)` }), null);
  assert.equal(generateCspScramble({ ...barrel, algs: [] }), null);
  assert.equal(generateCspScramble({ ...barrel, algs: ["??? -3,0 / -3,-3 /"] }), null);
  const reference = references["3-1-2 / Paired Edges (Odd)"].setup;
  const algs = [invertSq1Alg(reference), "3,0 / 0,-4 / 0,-2 / 4,-1 / -3,0 / -1,1"];
  assert.equal(generateCspScramble({ reference, algs, parity: "Odd" }), null);
  const swapped = "(0,2)/(1,1)/(5,2)/(6,-3)/(-3,-2)/(-3,-3)/(6,-1)/(-4,0)/(-2,-4)/(6,0)";
  assert.equal(generateCspScramble({ reference: swapped, algs: ["0,-2 / -2,0 / -1,-2 / -3,-3 /"], parity: "Odd" }), null);
});

test("resamples eight slices and duplicate positions, accepts nine, and bounds retries", () => {
  // Seeds 4 and 5 draw an eight-slice and a nine-slice target respectively.
  function firstDraw(seed: number) {
    const random = seeded(seed);
    random(); // Pick the formula once, before sampling squares.
    const target = playCspMoves(barrel.reference, randomCspSquare(random));
    assert.ok(target);
    const scramble = scrambleSq1State(target);
    assert.ok(scramble);
    return scramble;
  }
  const eight = firstDraw(4), nine = firstDraw(5);
  assert.equal(eight.split("/").length - 1, 8);
  assert.equal(nine.split("/").length - 1, 9);
  const replacement = generateCspScramble(barrel, seeded(4));
  assert.ok(replacement && replacement !== eight && replacement.split("/").length - 1 >= 9);
  assert.equal(generateCspScramble(barrel, seeded(5)), nine);
  const next = generateCspScramble({ ...barrel, previous: nine }, seeded(5));
  assert.ok(next && next !== nine);
  // Force the solved square on every attempt. Never return a short setup.
  let calls = 0;
  assert.equal(generateCspScramble(barrel, () => calls++ % 15 === 0 ? 0 : 0.99), null);
  assert.ok(calls > 16 && calls < 1000);
});
