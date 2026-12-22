import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { cube2x2x2 } from "cubing/puzzles";

// Keep the TS implementation importable alongside cubing's ESM-only oracle.
const { outputFiles } = await build({
  stdin: {
    contents: ["./training", "./patterns", "./net", "./studyCases", ...["state", "library", "structure", "search"].map(name => `../TwoSolver/engine/${name}`)]
      .map(name => `export * from "${name}";`).join("\n"),
    resolveDir: import.meta.dirname,
  },
  bundle: true, write: false, format: "esm", platform: "node",
});
const engine = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text + "\n//# sourceURL=one-look.mjs").toString("base64")}`);
const { SOLVED, defaults, mirrorAlg, studyExample, optionsFor, pickExample, question, place, verdict, describe, matchesStructure } = engine;
const model = await engine.getModel();
const kp = await cube2x2x2.kpuzzle();
const entries = engine.patterns();
const faces = ["URF", "UBR", "ULB", "UFL", "DFR", "DLF", "DBL", "DRB"];
const moves = [..."URFDLB"].flatMap(f => [f, f + "'", f + "2"]);
const sample = () => 0.437;
const data = method => JSON.parse(readFileSync(`public/two-solver/data/${method}.json`, "utf8"));

const catalog = Object.fromEntries(engine.studyMethods.map(({ id }) => [id, engine.studySubsets(model, data(id))]));
const cllH1 = catalog.CLL.find(group => group.name === "H").cases[0];

function verifyTracks(example, mode, count) {
  const round = question(model, example, { ...defaults, mode, count }, sample);
  const final = round.targets.map(t => t.path.at(-1));
  assert.equal(new Set(final.map(engine.corner)).size, count);
  assert.ok(final.every(v => v >= 0 && v < 24));
  if (example.method) assert.equal(final.filter(v => v >= 12).length, Number(count === 4 && example.method.startsWith("LS")));
  assert.deepEqual(verdict(round, final), Array(count).fill("correct"));
  // Compare every frame to the public KPuzzle pattern, following physical
  // pieces even if two marked stickers have identical colors.
  let pattern = kp.defaultPattern().applyAlg(example.scramble).applyAlg(example.grip);
  const identities = [];
  for (let step = 0; step <= example.base.length; step++) {
    if (step) pattern = pattern.applyMove(example.base[step - 1]);
    const { pieces, orientation } = pattern.patternData.CORNERS;
    for (const [i, { color, path }] of round.targets.entries()) {
      const slot = engine.corner(path[step]);
      const index = (path[step] % 3 + 3 - orientation[slot]) % 3;
      if (!step) identities.push([pieces[slot], index]);
      assert.deepEqual([pieces[slot], index], identities[i]);
      assert.equal(faces[pieces[slot]][index], color);
      const opposite = "DLBURF"["URFDLB".indexOf(example.color)];
      assert.ok(faces[pieces[slot]].includes(opposite));
      if (mode === "side") assert.notEqual(color, opposite);
      else assert.equal(color, opposite);
    }
  }
  if (example.finish) assert.ok(pattern.applyAlg(example.finish).experimentalIsSolved({ ignorePuzzleOrientation: true, ignoreCenterOrientation: true }));
  return final;
}

test("free practice recognizes six bottom colors across all grips, face, twisted and last-slot setups", () => {
  const base = engine.parseMoves("x R U R' y2 F' L B2 D z'");
  const colors = new Set();
  for (const { tokens, state } of model.rotations) {
    const bottom = model.stickers(state)[4][0];
    colors.add(bottom);
    for (const [method, [subset]] of Object.entries(catalog)) {
      const scramble = [...tokens, ...engine.invert([...base, ...subset.cases[0].finish])];
      const example = engine.freeExample(model, scramble, base, "");
      assert.equal(example.color, bottom, `${tokens} ${method}`);
      assert.equal(example.tentative, false);
      assert.ok(matchesStructure(method, describe(model, example.frames.at(-1), bottom)));
      assert.ok(verifyTracks(example, "oll", 3).every(v => v < 12));
      assert.equal(verifyTracks(example, "oll", 4).filter(v => v >= 12).length, Number(method.startsWith("LS")));
    }
  }
  assert.equal(colors.size, 6);
});

test("arbitrary user moves retain their grip, repeats and cancellations for every color, mode and count", () => {
  const scramble = engine.parseMoves("F U2 B' L");
  const base = engine.parseMoves("z L L x' D B2 F y R R'");
  const initial = model.applySequence(SOLVED, scramble);
  const example = engine.freeExample(model, scramble, base, "");
  assert.equal(example.tentative, true);
  assert.equal(example.method, null);
  assert.equal(example.finish, null);
  assert.equal(example.grip, "");
  assert.equal(example.frames.length, base.length + 1);
  assert.deepEqual(example.frames[0], initial);
  assert.deepEqual(example.frames.at(-1), example.frames.at(-3));
  let spansBothLayers = false;
  for (const color of engine.FACE_NAMES) {
    const manual = engine.freeExample(model, scramble, base, color);
    assert.equal(manual.color, color);
    assert.equal(manual.tentative, false);
    assert.deepEqual(manual.frames, example.frames);
    for (const mode of ["position", "oll", "side"]) for (const count of [3, 4]) {
      const final = verifyTracks(manual, mode, count);
      if (count === 3 && final.some(v => v >= 12) && final.some(v => v < 12)) spansBothLayers = true;
    }
  }
  assert.ok(spansBothLayers, "Three targets remain available with fewer than three top-layer corners");
});

test("the 6 inserts and 8 variations stay first, with distinct, legal mirrors and HTM totals", () => {
  assert.deepEqual(entries.slice(0, 14).map(p => p.alg), [
    "R U R'", "L' U' L", "R U' R'", "L' U L", "R U2 R'", "L' U2 L",
    "U' R U R'", "R2 U' R'", "L2 U' L", "R2 U2 R'", "L U L", "R' U R'", "F L' U L", "F' L' U' L",
  ]);
  const algs = new Set(entries.map(p => p.alg));
  assert.equal(algs.size, entries.length);
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map(n => entries.filter(p => p.moves === n).length), [6, 12, 80, 158, 152, 16, 6]);
  const reflect = face => face === "R" ? "L" : face === "L" ? "R" : face;
  for (const { alg, moves } of entries) {
    assert.equal(mirrorAlg(mirrorAlg(alg)), alg);
    assert.ok(algs.has(mirrorAlg(alg)));
    assert.equal(moves, engine.parseMoves(alg).filter(m => /^[URFDLB]/.test(m)).length);
    const stickers = model.stickers(model.applySequence(SOLVED, alg.split(" ")));
    const mirrored = model.stickers(model.applySequence(SOLVED, mirrorAlg(alg).split(" ")));
    faces.forEach((slot, i) => {
      const other = faces.findIndex(s => [...slot].every(f => s.includes(reflect(f))));
      [...slot].forEach((f, j) => assert.equal(mirrored[other][faces[other].indexOf(reflect(f))], reflect(stickers[i][j]), alg));
    });
  }
});

test("all 5,670 four-sticker placements have a shortest representative modulo the 24 grips", () => {
  const mask = state => model.mask(state, "D");
  const shape = state => Math.min(...model.rotations.map(r => mask(model.applySequence(state, r.tokens))));
  assert.equal(model.rotations.length, 24);
  const shortest = new Map([[shape(SOLVED), 0]]);
  for (const { alg, moves } of entries) {
    const start = model.applySequence(SOLVED, engine.invert(alg.split(" ")));
    const key = shape(start);
    shortest.set(key, Math.min(moves, shortest.get(key) ?? Infinity));
  }
  // Independent reverse BFS over all 18 HTM moves. Visit each oriented mask
  // once, then group by rotation. A solved face needs the empty sequence.
  const seen = new Set([mask(SOLVED)]), depths = new Map();
  const queue = [{ state: SOLVED, depth: 0 }];
  for (const { state, depth } of queue) {
    const key = shape(state);
    if (!depths.has(key)) depths.set(key, depth);
    for (const move of moves) {
      const child = model.apply(state, move), id = mask(child);
      if (seen.has(id)) continue;
      seen.add(id);
      queue.push({ state: child, depth: depth + 1 });
    }
  }
  assert.equal(seen.size, 5670);
  assert.equal(depths.size, 258);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(n => [...depths.values()].filter(d => d === n).length), [1, 3, 10, 50, 130, 64]);
  assert.deepEqual(shortest, depths);
});

test("the default for every pattern is exactly solved, white up and green front, with no last-layer moves", () => {
  for (const { alg } of entries) {
    const example = studyExample(model, alg);
    assert.equal(example.method, "solved");
    assert.equal(example.finish, "");
    assert.deepEqual(model.applySequence(SOLVED, engine.parseMoves(example.scramble)), example.frames[0]);
    assert.deepEqual(example.frames.at(-1), SOLVED, alg);
  }
  verifyTracks(studyExample(model, "R U R'"), "oll", 4);
});

test("all numbered cases have distinct solutions up to AUF, with a shared white pattern per subset", () => {
  assert.equal(Object.keys(catalog).length, 15);
  assert.equal(Object.values(catalog).flat().length, 125);
  const aufs = [[], ["U"], ["U2"], ["U'"]];
  for (const [method, subsets] of Object.entries(catalog)) {
    const unique = new Set(), names = new Set(), bottomMasks = new Set();
    for (const subset of subsets) {
      const whiteMasks = new Set();
      for (const [index, target] of subset.cases.entries()) {
        assert.equal(target.number, String(index + 1));
        assert.equal(target.method, method);
        names.add(target.name);
        const inverse = engine.invert(target.finish);
        const key = Math.min(...aufs.flatMap(u => aufs.map(v => model.key(model.applySequence(SOLVED, [...u, ...inverse, ...v])))));
        assert.ok(!unique.has(key), target.name);
        unique.add(key);
        const last = model.applySequence(SOLVED, inverse);
        const info = describe(model, last, "D");
        assert.ok(matchesStructure(method, info), target.name);
        if (method.startsWith("TCLL")) assert.ok(info.twists[0] > 0);
        if (method.startsWith("LS")) {
          assert.equal(info.twists[0], -1);
          assert.ok(model.stickers(last)[0].includes("D"));
        }
        whiteMasks.add(model.mask(last, "U"));
        bottomMasks.add(model.mask(last, "D"));
        verifyTracks(studyExample(model, "x R U' R' U R' x'", target), "oll", 4);
      }
      assert.equal(whiteMasks.size, 1, `${method} ${subset.name}`);
    }
    assert.deepEqual(names, new Set(data(method).records.map(row => row.name.replace(/ \(Alg \d+\)$/, ""))));
    assert.equal(unique.size, method.startsWith("LS") ? 54 : method.startsWith("TCLL") ? 43 : 40);
    assert.equal(bottomMasks.size, 1);
    for (const mode of ["position", "oll", "side"]) for (const count of [3, 4]) {
      verifyTracks(studyExample(model, "x R U' R' U R' x'", subsets[0].cases[0]), mode, count);
    }
  }
});

test("all 430 bases reach each of the 732 selected cases and the displayed reference finishes the cube", () => {
  for (const { cases } of Object.values(catalog).flat()) for (const target of cases) {
    const goal = model.applySequence(SOLVED, engine.invert(target.finish));
    const offsetGoal = model.applySequence(model.apply(SOLVED, "U"), engine.invert(target.finish));
    for (const { alg } of entries) {
      const example = studyExample(model, alg, target);
      const last = example.frames.at(-1);
      assert.equal(example.caseName, target.name);
      assert.ok(!model.solved(example.frames[0]), `${target.name} ${alg} starts solved`);
      assert.ok(model.equal(example.frames[0], model.applySequence(SOLVED, example.scramble.split(" "))));
      assert.ok(model.equal(last, goal) || model.equal(last, offsetGoal));
      assert.ok(model.equal(SOLVED, model.applySequence(last, example.finish.split(" "))));
    }
  }
});

test("each study arrow joins the very same white sticker before and after the full base", () => {
  for (const { alg } of entries) {
    const { permutation, orientationDelta } = kp.algToTransformation(alg).transformationData.CORNERS;
    for (const target of [null, ...Object.values(catalog).flat().map(group => group.cases[0])]) {
      const example = studyExample(model, alg, target);
      const { method } = example;
      const tracks = engine.stickerTracks(model, example);
      const initial = model.stickers(example.frames[0]).flat();
      assert.equal(new Set(tracks.map(t => t.path[0])).size, 4);
      assert.equal(tracks.filter(t => t.path.at(-1) >= 12).length, Number(method.startsWith("LS")));
      for (const { path, color } of tracks) {
        const start = path[0], slot = permutation.indexOf(Math.floor(start / 3));
        assert.equal(initial[start], "U");
        assert.equal(color, "U");
        assert.equal(path.at(-1), 3 * slot + (start % 3 + orientationDelta[slot]) % 3, `${method} ${alg}`);
      }
    }
  }
});

test("white groups require shared edges and preserve the order seen on the face", () => {
  const { connectedWhites, grid } = engine;
  for (const face of "URFDLB") {
    const [a, b, c, d] = grid.filter(p => p.face === face);
    for (const pins of [[a, d], [c, b], [d]]) assert.deepEqual(connectedWhites(pins), []);
    for (const pins of [[a, b], [a, c], [b, d], [c, d]]) {
      assert.deepEqual(connectedWhites(pins), [{ face, indices: [0, 1] }]);
    }
    assert.deepEqual(connectedWhites([d, a, b]), [{ face, indices: [1, 2, 0] }]);
    assert.deepEqual(connectedWhites([d, c, b, a]), [{ face, indices: [3, 2, 1, 0] }]);
  }
  const tracks = engine.stickerTracks(model, studyExample(model, "R U R'", cllH1));
  const lines = engine.routes(tracks);
  assert.deepEqual(connectedWhites(lines.map(l => l.from)), []);
  assert.deepEqual(connectedWhites(lines.map(l => l.to)), [{ face: "F", indices: [3, 0] }, { face: "B", indices: [1, 2] }]);
});

test("position, twist and wrong slot are distinct, and a slot cannot contain two corners", () => {
  const example = studyExample(model, "R U R'", catalog.LS9[0].cases[0]);
  for (const mode of ["oll", "position", "side"]) {
    const round = question(model, example, { ...defaults, count: 3, mode }, sample);
    const [a, b, c] = round.targets.map(t => t.path.at(-1));
    const twisted = a - a % 3 + (a + 1) % 3;
    assert.deepEqual(verdict(round, [twisted, c, b]), [mode === "position" ? "correct" : "twist", "wrong", "wrong"]);
    assert.deepEqual(place([a, b, null], 2, twisted), [null, b, twisted]);
    assert.deepEqual(place([a, b, null], 1, b), [a, null, null]);
  }
});

test("real solver samples use the original grip, exact base length, color and family", async () => {
  const scramble = "R2 F2 R2 F' R F2 U2 F U'";
  assert.equal(optionsFor({ ...defaults, length: "5+" }, () => 0).maxDepth, 5);
  assert.equal(optionsFor({ ...defaults, length: "5+" }, () => .99).maxDepth, 6);
  for (const [family, length, color] of [["EG", 3, "R"], ["TCLL", 4, "D"], ["LS", 5, "B"], ["EG", "5+", "R"]]) {
    const options = optionsFor({ ...defaults, family, length, color }, () => .99);
    const library = await engine.buildLibrary(model, options.methods.map(data));
    const { solutions } = await engine.search(model, library, scramble, options);
    const example = pickExample(model, scramble, solutions, options, sample);
    assert.ok(example, family);
    assert.equal(example.color, color);
    assert.ok(options.methods.includes(example.method));
    assert.equal(example.base.length, options.maxDepth);
    assert.ok(example.frames.slice(0, -1).every(frame => !matchesStructure(example.method, describe(model, frame, color))));
    assert.equal(pickExample(model, scramble, solutions, { ...options, colors: [] }), null);
    assert.equal(pickExample(model, scramble, solutions.map(s => ({ ...s, original: "U" })), options), null);
    for (const mode of ["position", "oll", "side"]) for (const count of [3, 4]) verifyTracks(example, mode, count);
  }
});
