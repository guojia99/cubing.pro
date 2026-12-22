import assert from "node:assert/strict";
import { test } from "node:test";
import cstimer from "cstimer_module";

import { cspAnswer, cspCaseState, cspLayouts, playCspMoves, randomCspSquare, randomCspTarget, solvesCsp, traceCsp } from "@/services/cubing-pro/algs/csp";
import cases from "../../../scripts/fixtures/squango.json";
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

test("draws every branch with random holds, including 200 paired-edge draws, and solves every displayed answer", () => {
  const random = seeded(0xc5a);
  let paired = 0, swapped = 0, z2 = 0;
  for (const c of cases) for (const parity of ["Odd", "Even"] as const) {
    const algs = c[parity].map(m => m.replace(/^z2 /, ""));
    const solutionZ2 = c[parity].map(m => m.startsWith("z2 "));
    const reference = invertSq1Alg(algs[solutionZ2.indexOf(false)]);
    const base = cspCaseState(playCspMoves(reference)!);
    const reported = /^(3-1-2|3-3|4-1-1|6|Left 4-2) \/ Paired Edges$/.test(c.name);
    const positions = new Set<string>();
    let previous = reference;
    for (let i = 0; i < (reported ? 20 : 1); i++) {
      const scramble = generateCspScramble({ reference, algs, solutionZ2, caseNumber: c.id, parity, previous }, random);
      assert.ok(scramble, c.name);
      assert.ok(scramble.split("/").length - 1 >= 9, c.name);
      const state = playCspMoves(scramble);
      assert.ok(state);
      const trace = traceCsp(state);
      assert.deepEqual([trace.caseNumber, trace.parity], [c.id, parity]);
      if (cspCaseState(state).top !== base.top) swapped++;
      for (const [j, alg] of algs.entries()) {
        const answer = cspAnswer(state, alg, solutionZ2[j]);
        assert.ok(answer && solvesCsp(state, answer));
        if (answer.startsWith("z2 ")) z2++;
      }
      positions.add(cspCaseState(state).order.join(","));
      previous = scramble;
      if (reported) paired++;
    }
    assert.equal(positions.size, reported ? 20 : 1);
  }
  assert.equal(paired, 200);
  assert.ok(swapped > 0 && z2 > 0);
});

const barrel: CspScrambleRequest = {
  reference: "/(3,3)/(3,0)", parity: "Even", algs: ["(-3,0)/(-3,-3)/"],
};

test("rejects incorrect labels, other shapes, invalid cuts and opposite-branch solutions", () => {
  assert.equal(generateCspScramble({ ...barrel, parity: "Odd" }), null);
  assert.equal(generateCspScramble({ ...barrel, caseNumber: 89 }), null);
  assert.equal(generateCspScramble({ ...barrel, reference: "(2,0)/" }), null);
  assert.equal(generateCspScramble({ ...barrel, algs: [] }), null);
  assert.equal(generateCspScramble({ ...barrel, algs: ["??? -3,0 / -3,-3 /"] }), null);
  assert.equal(generateCspScramble({ ...barrel, algs: [...barrel.algs, ...cases[87].Odd] }), null);
  assert.equal(generateCspScramble({ ...barrel, algs: cases[88].Even }), null);
});

test("resamples eight slices and duplicate positions, accepts nine, and bounds retries", () => {
  function firstDraw(seed: number) {
    const random = seeded(seed);
    const layouts = cspLayouts(playCspMoves(barrel.reference)!);
    return scrambleSq1State(randomCspTarget(layouts[Math.floor(random() * layouts.length)], barrel.parity, random))!;
  }
  const eight = firstDraw(4), nine = firstDraw(1);
  assert.equal(eight.split("/").length - 1, 8);
  assert.equal(nine.split("/").length - 1, 9);
  const replacement = generateCspScramble(barrel, seeded(4));
  assert.ok(replacement && replacement !== eight && replacement.split("/").length - 1 >= 9);
  assert.equal(generateCspScramble(barrel, seeded(1)), nine);
  const next = generateCspScramble({ ...barrel, previous: nine }, seeded(1));
  assert.ok(next && next !== nine);
  let calls = 0;
  const draws = Array.from({ length: 16 }, seeded(1));
  assert.equal(generateCspScramble({ ...barrel, previous: nine }, () => draws[calls++ % draws.length]), null);
  assert.equal(calls, 16 * 64);
});
