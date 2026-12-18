import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import cstimer from "cstimer_module";
import { Alg } from "cubing/alg";
import { puzzles } from "cubing/puzzles";
import { build } from "esbuild";

const bundle = await build({
  stdin: {
    contents: ["cube", "cross", "catalog", "search", "scramble", "candidates"]
      .map((name) => `export * from './${name}';`).join("\n"),
    resolveDir: fileURLToPath(new URL(".", import.meta.url)),
  },
  bundle: true, platform: "node", format: "esm", write: false,
});
const engine = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString("base64")}`);
const manifest = JSON.parse(await readFile(new URL("../../../../public/f2l-solver/data/manifest.json", import.meta.url), "utf8"));
const originalFetch = global.fetch;
const files = new Map();
global.fetch = async (url) => {
  const text = await readFile(`public${url}`, "utf8");
  files.set(JSON.parse(text).key, JSON.parse(text));
  return new Response(text);
};
const catalog = await engine.loadFormulaCatalog().finally(() => { global.fetch = originalFetch; });
const solved = (await puzzles["3x3x3"].kpuzzle()).defaultPattern();
const settings = { categories: engine.CATEGORY_IDS, limit: 20, timeoutMs: 8000 };
const examples = ["R U' R' L' U L R' U R L U' L'", "R U' R' L' U L R' U R", "R U' R' L' U L", "R U' R'"];

// Cubing.js uses ULFRBD for center identities. Each candidate bottom/front
// pair selects the matching rotated solved pattern as its independent goal;
// this avoids relying on the solver's internal cubie-coordinate arrays.
const centerFaces = "ULFRBD";
const viewRotations = new Map();
for (const base of ["", "x", "x2", "x'", "z", "z'"]) for (const grip of ["", "y", "y2", "y'"]) {
  const rotation = new Alg(`${base} ${grip}`.trim());
  const centers = solved.applyAlg(rotation).patternData.CENTERS.pieces;
  viewRotations.set(`${centerFaces[centers[5]]}${centerFaces[centers[2]]}`, rotation);
}
assert.equal(viewRotations.size, 24, "all bottom/front orientations are independently represented");

// KPuzzle's native piece coordinates: D cross edges are 4..7; the four
// F2L corner positions are 4..7 and pair with middle edges 8,9,11,10.
const KP_SLOTS = [[4, 8], [5, 9], [6, 11], [7, 10]];
function apply(pattern, text) { return text ? pattern.applyAlg(new Alg(text)) : pattern; }
// A last-layer piece may be oriented but permuted. After a change of bottom,
// KPuzzle's solved orientation can differ between pieces in the same layer.
function allOriented(current, goal) {
  return current.pieces.every((piece, position) => current.orientation[position] === goal.orientation[goal.pieces.indexOf(piece)]);
}
function inspectIndependent(pattern, route) {
  const rotation = viewRotations.get(`${route.bottom}${route.front}`);
  assert.ok(rotation, `orientation ${route.bottom}/${route.front}`);
  const goal = solved.applyAlg(rotation).patternData;
  const { EDGES, CORNERS, CENTERS } = pattern.patternData;
  assert.deepEqual(CENTERS.pieces, goal.CENTERS.pieces, "route is in the selected bottom/front view");
  const cross = [4, 5, 6, 7].every((i) => EDGES.pieces[i] === goal.EDGES.pieces[i]
    && EDGES.orientation[i] === goal.EDGES.orientation[i]);
  const slots = KP_SLOTS.flatMap(([corner, edge], index) =>
    CORNERS.pieces[corner] === goal.CORNERS.pieces[corner]
      && CORNERS.orientation[corner] === goal.CORNERS.orientation[corner]
      && EDGES.pieces[edge] === goal.EDGES.pieces[edge]
      && EDGES.orientation[edge] === goal.EDGES.orientation[edge] ? [index] : []);
  return { EDGES, CORNERS, goal, cross, slots };
}

function verifyRoute(scramble, route) {
  // Apply the original input (including any whole-cube rotations), then the
  // route's lead-in and each shown step. Never compare private cubie arrays.
  let pattern = apply(solved, [scramble, route.leadIn].filter(Boolean).join(" "));
  let previous = [];
  let moves = 0;
  assert.equal(route.stages.length, route.steps.length + 1);
  for (let i = 0; i < route.stages.length; i++) {
    const step = route.steps[i - 1];
    if (step) {
      pattern = apply(pattern, step.execution);
      assert.equal(step.moveCount, engine.parseAlgorithm(step.execution).filter(({ family }) => !["x", "y", "z"].includes(family)).length);
      assert.ok(step.gripScore >= 1 && step.gripScore <= 100);
      moves += step.moveCount;
    }
    const state = inspectIndependent(pattern, route);
    assert.ok(state.cross, "D cross remains solved throughout the route");
    assert.ok(previous.every((slot) => state.slots.includes(slot)), "completed F2L pairs remain solved");
    if (i === 0) assert.equal(state.slots.length, route.initialSolvedSlots);
    else {
      const added = state.slots.filter((slot) => !previous.includes(slot));
      // The site's slot labels are relative to the selected front; KPuzzle's
      // fixed piece ordering is a different coordinate frame after regrips.
      assert.equal(step.slots.length, added.length, `${route.bottom}/${route.front} ${step.record.category}: ${step.execution}`);
      if (["zbls", "wv", "sv"].includes(step.record.category)) {
        assert.ok(previous.length >= 3, `${step.record.category} only applies to the last slot`);
        assert.equal(state.slots.length, 4);
        assert.ok(allOriented(state.EDGES, state.goal.EDGES), `${step.record.category} orients all edges`);
        if (step.record.category !== "zbls") {
          assert.ok(allOriented(state.CORNERS, state.goal.CORNERS));
        }
      }
    }
    previous = state.slots;
  }
  assert.equal(moves, route.moves);
  assert.ok(route.gripScore >= 1 && route.gripScore <= 100);
  assert.equal(previous.length, 4, "route finishes with all F2L pairs solved");
}

function search(scramble, options = {}) {
  const cube = engine.parseScramble(scramble);
  assert.ok(!cube.error, cube.error);
  const result = engine.searchF2LSolutions(cube, catalog.records, { ...settings, ...options });
  assert.equal(result.timedOut, false);
  assert.ok(result.solutions.length <= (options.limit ?? settings.limit));
  assert.equal(new Set(result.solutions.map((route) => route.id)).size, result.solutions.length);
  for (const solution of result.solutions) verifyRoute(scramble, solution);
  return result;
}

test("all six catalogs are loaded and indexed", () => {
  assert.equal(catalog.skipped, 0);
  assert.equal(catalog.records.length, catalog.total);
  const indexes = engine.prepareIndexes(catalog.records, settings.categories);
  for (const [category, expected] of Object.entries(manifest.categories)) {
    const file = files.get(category);
    assert.ok(file, `${category} JSON loaded`);
    assert.equal(file.records.length, expected.cases);
    assert.equal(file.records.reduce((sum, record) => sum + record.algs.length, 0), expected.algorithms);
    const records = catalog.records.filter((record) => record.category === category);
    assert.equal(records.length, expected.algorithms);
    const index = indexes.find((entry) => entry.category === category).index;
    assert.equal(new Set([...index.values()].flat().map((entry) => entry.record)).size, records.length);
    for (const record of records) {
      const normalized = engine.analyzeAlgorithm(record.rawAlg);
      assert.deepEqual(normalized.transform, record.transform, record.rawAlg);
      assert.equal(record.classId, expected.classId);
    }
  }
});

test("each source carries the full case and exact library variant for the dialog", () => {
  for (const [category, file] of files) {
    const records = catalog.records.filter((record) => record.category === category);
    let offset = 0;
    for (const { set, group, name, algs } of file.records) {
      const item = records[offset].item;
      assert.deepEqual([item.setName, item.groupName, item.alg.name, item.alg.algs], [set, group, name, algs]);
      for (const rawAlg of algs) {
        const record = records[offset++];
        assert.equal(record.item, item);
        assert.equal(record.rawAlg, rawAlg);
        assert.equal(item.alg.algs[record.libraryIndex], rawAlg);
      }
    }
  }
});

test("legal stickers round trip, including rotations, slices, wide moves and grouped notation", () => {
  for (const text of ["", "[R, U] [F: L2]", "Rw U r' S E M' x y", "(R U)3 z2"]) {
    const parsed = engine.parseScramble(text);
    assert.deepEqual(engine.parseFaceletInput(parsed.inputFacelets.toLowerCase()), parsed);
    assert.equal(engine.cubeToFacelets(parsed.state), parsed.facelets);
  }
  for (const invalid of ["R ?", "R Q", "(R U)126", "R ".repeat(1001)]) assert.ok(engine.parseScramble(invalid).error);
  for (const indices of [[7, 19], [8, 9, 20], [10, 19], [4, 13]]) {
    const stickers = [...engine.SOLVED_FACELETS];
    indices.forEach((i, j) => { stickers[i] = engine.SOLVED_FACELETS[indices[(j + 1) % indices.length]]; });
    assert.ok(engine.parseFaceletInput(stickers.join("")).error, `illegal cycle ${indices}`);
  }
  assert.ok(engine.parseFaceletInput("U".repeat(54)).error);
  assert.ok(engine.parseFaceletInput("URFDLB").error);
});

test("a regular csTimer 333 scramble, cross and F2L route execute in sequence", () => {
  cstimer.setSeed("f2l-full-scramble");
  const reference = cstimer.getScramble("333", 0).trim().replace(/\s+/g, " ");
  cstimer.setSeed("f2l-full-scramble");
  const scramble = engine.generateF2LScramble({ solvedSlots: null }, cstimer.getScramble);
  assert.equal(scramble, reference);
  const start = engine.parseScramble(scramble);
  const [{ algorithm, bottom }] = engine.searchCrossCandidates(start, engine.FACES);
  assert.match(algorithm, /^[URFDLB][2']?( [URFDLB][2']?)*$/);
  const after = engine.parseScramble(algorithm, start.inputFacelets);
  const result = engine.searchF2LSolutions(after, catalog.records, { ...settings, bottoms: [bottom], limit: 8 });
  assert.equal(result.initialDirections, 4);
  assert.ok(result.solutions.length);
  for (const route of result.solutions) verifyRoute(`${scramble} ${algorithm}`, route);
});

function verifyCross(pattern, cube, item) {
  const { bottom, algorithm, next, slots } = item;
  assert.match(algorithm, /^(?:[URFDLB][2']?(?: [URFDLB][2']?)*)?$/);
  assert.equal(item.moves, algorithm ? algorithm.split(" ").length : 0);
  assert.ok(item.gripScore >= 1 && item.gripScore <= 100);
  const view = engine.bottomView(cube.inputFacelets, bottom);
  const inspect = (state) => {
    const result = inspectIndependent(apply(state, view.rotation), { bottom, front: view.facelets[22] });
    assert.ok(result.cross);
    return result.slots.map((i) => ["FR", "FL", "BL", "BR"][i]);
  };
  const after = apply(pattern, algorithm);
  assert.deepEqual(inspect(after), slots);
  if (next) {
    assert.match(next.algorithm, /^[URFDLB][2']?( [URFDLB][2']?){2,3}$/);
    assert.equal(next.moves, next.algorithm.split(" ").length);
    assert.ok(!slots.includes(next.slot));
    assert.deepEqual(inspect(apply(after, next.algorithm)).sort(), [...slots, next.slot].sort());
  }
}

test("crosses and short insertions replay in the original grip for 24 rotations and six bottoms", () => {
  let reference;
  for (const rotation of viewRotations.values()) {
    const scramble = `Rw F' L2 D B R U' M E2 S' ${rotation}`.trim();
    const cube = engine.parseScramble(scramble);
    const pattern = apply(solved, scramble);
    const candidates = engine.searchCrossCandidates(cube, engine.FACES);
    for (const item of candidates) verifyCross(pattern, cube, item);
    const lengths = engine.FACES.map((bottom) => candidates.find((item) => item.bottom === bottom).moves);
    assert.ok(lengths.every((n) => n > 0 && n <= 8));
    reference ??= lengths;
    assert.deepEqual(lengths, reference, "regrips do not change the shortest lengths");
    assert.equal(candidates[0].moves, Math.min(...lengths));
  }
});

test("single and dual bottom choices retain distinct short continuations and all extended cross stages", () => {
  const scramble = "D2 F' R2 U' R U F L2 B D2 R2 B' U D2 L2 F2 U2 F2 L'";
  const cube = engine.parseScramble(scramble);
  const candidates = engine.searchCrossCandidates(cube, ["D", "U"]);
  assert.deepEqual(new Set(candidates.map((item) => item.bottom)), new Set(["D", "U"]));
  assert.deepEqual(new Set(candidates.map((item) => item.slots.length)), new Set([0, 1, 2, 3]));
  assert.deepEqual(new Set(candidates.flatMap((item) => item.next ? [item.next.moves] : [])), new Set([3, 4]));
  const seen = new Set();
  const pattern = apply(solved, scramble);
  for (const item of candidates) {
    verifyCross(pattern, cube, item);
    const state = apply(pattern, item.algorithm).patternData;
    const key = [item.bottom];
    for (const [kind, ids] of [["CORNERS", [4, 5, 6, 7]], ["EDGES", [8, 9, 10, 11]]]) {
      const { pieces, orientation } = state[kind];
      for (const id of ids) {
        const index = pieces.indexOf(kind === "CORNERS" && item.bottom === "U" ? id - 4 : id);
        key.push(index, orientation[index]);
      }
    }
    assert.ok(!seen.has(key.join()), "same remaining pairs should appear only once");
    seen.add(key.join());
  }
  const single = engine.searchCrossCandidates(engine.parseFaceletInput(cube.inputFacelets), ["U"]);
  assert.deepEqual(single, candidates.filter((item) => item.bottom === "U"));
  for (const pairs of [1, 2, 3]) {
    const item = candidates.find((candidate) => candidate.slots.length === pairs);
    const result = search(`${scramble} ${item.algorithm}`, { bottoms: [item.bottom], limit: 4 });
    assert.ok(result.solutions.length);
    assert.ok(result.solutions.every((route) => route.bottom === item.bottom && route.initialSolvedSlots === pairs));
  }
});

test("cross counts half turns as one move and leaves completed crosses and pairs intact", () => {
  for (const [count, scramble] of [...examples, ""].entries()) {
    const cube = engine.parseScramble(scramble);
    const candidates = engine.searchCrossCandidates(cube, ["D"]);
    assert.equal(candidates[0].algorithm, "");
    assert.equal(candidates[0].slots.length, count);
    for (const item of candidates) {
      assert.ok(candidates[0].slots.every((slot) => item.slots.includes(slot)));
      verifyCross(apply(solved, scramble), cube, item);
    }
  }
  // Each side half turn puts one more D edge in the U layer. Each needs
  // its own side turn to leave that layer again.
  for (const [i, scramble] of ["R2", "R2 F2", "R2 F2 B2", "R2 F2 B2 L2"].entries()) {
    const [best] = engine.searchCrossCandidates(engine.parseScramble(scramble), ["D"]);
    assert.equal(best.moves, i + 1);
  }
});

test("csTimer scrambles cover every bottom and slot combination through XXX-Cross", (t) => {
  cstimer.setSeed("f2l-random-states");
  // Exercise all choices without replacement, including diagonal XX-Crosses.
  const draws = [];
  t.mock.method(Math, "random", () => draws.shift());
  for (const bottom of engine.FACES) {
    const [direction, rotation] = [...viewRotations].find(([key]) => key.startsWith(bottom));
    const combinations = Array.from({ length: 4 }, () => new Set());
    function check(...choices) {
      draws.push(...choices.map((index, i) => (index + 0.5) / (4 - i)));
      const solvedSlots = choices.length;
      const scramble = engine.generateF2LScramble({ bottom, solvedSlots }, cstimer.getScramble);
      assert.match(scramble, /^[URFDLB][2']?( [URFDLB][2']?)+$/);
      const pattern = apply(solved, scramble).applyAlg(rotation);
      const state = inspectIndependent(pattern, { bottom, front: direction[1] });
      assert.ok(state.cross, scramble);
      assert.equal(state.slots.length, solvedSlots, scramble);
      combinations[solvedSlots].add(state.slots.join(","));
    }
    check();
    for (let i = 0; i < 4; i++) {
      check(i);
      for (let j = i; j < 3; j++) {
        check(i, j);
        for (let k = j; k < 2; k++) check(i, j, k);
      }
    }
    assert.deepEqual(combinations.map((slots) => slots.size), [1, 4, 6, 4], bottom);
  }
});

test("automatic Cross uses the native csTimer F2L generator and supports verified routes", () => {
  cstimer.setSeed("f2l-test-13");
  const reference = cstimer.getScramble("f2l", 0).trim();
  cstimer.setSeed("f2l-test-13");
  const scramble = engine.generateF2LScramble({ solvedSlots: 0 }, cstimer.getScramble);
  assert.equal(scramble, reference);
  assert.ok(search(scramble, { bottoms: ["D"], limit: 8 }).solutions.length);
});

test("resample extra pairs, missing crosses, rotations and repeated states with bounded retries", () => {
  const previousFacelets = engine.parseScramble(examples[0]).facelets;
  const next = `${examples[0]} U`;
  const samples = [examples[1], "R", `x x' ${next}`, `${examples[0]} U U'`, ` ${next}  `];
  const request = { solvedSlots: 0, previousFacelets };
  assert.equal(engine.generateF2LScramble(request, () => samples.shift()), next);
  assert.equal(samples.length, 0);
  let calls = 0;
  assert.equal(engine.generateF2LScramble(request, () => { calls++; return examples[0]; }), null);
  assert.ok(calls > 1 && calls < 20);
});

test("Cross through last slot: preserve each pair and return multiple front choices", () => {
  for (const [count, scramble] of examples.entries()) {
    const { solutions } = search(scramble);
    assert.ok(solutions.length > 0);
    assert.deepEqual(new Set(solutions.filter((s) => s.bottom === "D").map((s) => s.front)), new Set(["R", "F", "L", "B"]));
    assert.ok(solutions.every((s) => s.initialSolvedSlots === count && s.bottom === "D"));
  }
});

test("all six bottom colors, rotated starts and sticker input", () => {
  const bottoms = new Set();
  for (const rotation of ["", "x", "x2", "x'", "z", "z'"]) {
    const scramble = `${rotation} ${examples[2]} ${new Alg(rotation).invert()} x y`.trim();
    const result = search(scramble, { limit: 8 });
    assert.equal(result.solutions.length, 8);
    for (const item of result.solutions) bottoms.add(item.bottom);
    const stickers = engine.parseScramble(scramble).inputFacelets;
    const fromStickers = engine.searchF2LSolutions(engine.parseFaceletInput(stickers), catalog.records, { ...settings, limit: 8 });
    assert.deepEqual(fromStickers, result);
  }
  assert.equal(bottoms.size, 6);
});

test("a chosen bottom searches only its four fronts, even with multiple completed crosses", () => {
  const scramble = "R U R' U' R U R' U' R U R' U' x y";
  assert.equal(search(scramble).initialDirections, 24);
  const dual = search(scramble, { bottoms: ["D", "F"] });
  assert.equal(dual.initialDirections, 8);
  assert.deepEqual(new Set(dual.solutions.map((item) => item.bottom)), new Set(["D", "F"]));
  const input = engine.parseScramble(scramble).inputFacelets;
  assert.equal(engine.bottomView(input).facelets, input);
  for (const bottom of engine.FACES) {
    const { rotation, facelets } = engine.bottomView(input, bottom);
    assert.equal(facelets[31], bottom);
    assert.equal(engine.applyAlgorithmToFacelets(input, rotation), facelets);
    assert.equal(engine.bottomView(facelets, bottom).rotation, "");
    const result = search(scramble, { bottoms: [bottom], limit: 4 });
    assert.equal(result.initialDirections, 4);
    assert.deepEqual(new Set(result.solutions.map((item) => item.bottom)), new Set([bottom]));
    assert.equal(new Set(result.solutions.map((item) => item.front)).size, 4);
    for (const solution of result.solutions) assert.equal(solution.stages[0][31], bottom);
  }
  assert.equal(search(examples[0], { bottoms: ["U"] }).initialDirections, 0);
  assert.equal(search("", { bottoms: ["U"] }).alreadySolvedDirections, 4);
});

test("each method works alone, including pseudo pairs and EO-only ZBLS", () => {
  for (const [category, scramble] of [
    ["f2l", examples[0]], ["advancedF2l", "S R S'"], ["pseudoslotting", "D R U' R' D'"],
    ["pseudoslotting", "D R U R' U' R U R' D'"], ["zbls", examples[3]], ["zbls", "F U R U' R' F'"],
    ["wv", "L' U2 R U' R' U2 L U'"], ["sv", "R U R' U2 L U' R U R' L'"],
  ]) {
    const { solutions } = search(scramble, { categories: [category] });
    assert.ok(solutions.length, `${category}: ${scramble}`);
    assert.ok(solutions.every((s) => s.steps.every((step) => step.record.category === category)));
  }
});

test("seeded cross positions include trapped pieces requiring extraction", () => {
  const triggers = ["R U R'", "L' U2 L", "R' U' R", "L U' L'", "F U' F'", "B' U B", "F' U F", "B U2 B'"];
  let seed = 13, extracted = false;
  for (let i = 0; i < 24; i++) {
    const scramble = Array.from({ length: 10 }, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return triggers[seed >>> 29];
    }).join(" ");
    const { solutions } = search(scramble, { limit: 8, categories: i % 2 ? ["f2l"] : settings.categories });
    assert.deepEqual(new Set(solutions.filter((s) => s.bottom === "D").map((s) => s.front)), new Set(["R", "F", "L", "B"]), scramble);
    extracted ||= solutions.some((s) => s.steps.some((step) => step.setup));
  }
  assert.ok(extracted);
});

test("distinguishes no cross, solved, disabled methods and timeout", () => {
  assert.equal(search("R U R' F D B").initialDirections, 0);
  assert.equal(search("").alreadySolvedDirections, 24);
  assert.equal(search(examples[0], { categories: ["wv"] }).solutions.length, 0);
  const result = engine.searchF2LSolutions(engine.parseScramble(examples[0]), catalog.records, { ...settings, timeoutMs: 0 });
  assert.ok(result.timedOut);
  assert.equal(result.solutions.length, 0);
});
