import assert from "node:assert/strict";
import { before, test } from "node:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { build } from "esbuild";
import type { CubeModel } from "./state";
import type { Benchmarks, Challenge, TrainingMode, TrainingRecord } from "./scoring";
import type { MethodData, SearchOptions, SearchResult, Solution } from "./types";

type Scoring = typeof import("./scoring") & typeof import("./state") & typeof import("./library") & typeof import("./search");
let scoring: Scoring;
let model: CubeModel;

const options: SearchOptions = {
  methods: ["CBL"], colors: ["D"], maxDepth: 5, moveSet: "all", maxSolutions: 20, timeLimitMs: 1000,
};
const candidateDefaults: Omit<Solution, "method" | "color" | "baseMoves" | "moves" | "base" | "execution"> = {
  id: "candidate", caseName: "test", group: "test", orientation: "", preAuf: "", algorithm: "", postAuf: "",
  original: "", originalMoves: 0, cancelled: 0,
  ergonomics: { score: 100, cost: 0, regrips: 0, rotations: 0, confidence: "estimated", notes: [] },
  sourceApi: "test",
};

function solution(overrides: Partial<Solution> = {}): Solution {
  const value = { ...candidateDefaults, method: "CBL" as const, color: "D", baseMoves: 0, moves: 0, base: "", execution: "", ...overrides };
  if (overrides.original === undefined) value.original = [value.orientation, value.base, value.preAuf, value.algorithm, value.postAuf].filter(Boolean).join(" ");
  return value;
}

function result(solutions: Solution[], reason: SearchResult["reason"] = "complete"): SearchResult {
  return { solutions, nodes: 1, elapsedMs: 1, complete: reason === "complete", reason,
    data: { loaded: 1, rejected: 0 }, depthReached: 0 };
}

function challenge(mode: TrainingMode, scramble: string, refs: Benchmarks): Challenge {
  return { mode, scramble, method: "CBL", color: "D", options, benchmarks: refs };
}

before(async () => {
  const bundled = await build({
    stdin: {
      contents: ["scoring", "state", "library", "search"].map(name => `export * from "./${name}";`).join("\n"),
      resolveDir: __dirname,
    },
    bundle: true, write: false, platform: "node", format: "esm",
  });
  scoring = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`) as Scoring;
  model = await scoring.CubeModel.create();
});

test("benchmarks choose the shortest verified base and shortest full candidate independently", () => {
  const scramble = "R";
  const initial = scoring.initialState(model, scramble);
  const candidates = [
    solution({ id: "long-base", base: "R' U", execution: "R' U U' F F'", baseMoves: 2, moves: 5 }),
    solution({ id: "short-base", base: "R'", execution: "R' U U' F F'", baseMoves: 1, moves: 5 }),
    solution({ id: "short-full", base: "R' U U'", execution: "R' U U'", baseMoves: 3, moves: 3 }),
    solution({ id: "other-method", method: "CLL", base: "R'", execution: "R'", baseMoves: 1, moves: 1 }),
  ];
  const refs = scoring.benchmarks(model, initial, { method: "CBL", color: "D" }, result(candidates));
  assert.deepEqual(refs, {
    base: { count: 1, alg: "R'", name: "test" },
    full: { count: 3, alg: "R' U U'", name: "test" },
    reason: "complete",
  });
});

test("base mode gives full credit for a verified zero move attempt", () => {
  const reference: Benchmarks = {
    base: { count: 0, alg: "", name: "solved" }, full: { count: 0, alg: "", name: "solved" }, reason: "complete",
  };
  const score = scoring.scoreAttempt(model, challenge("base", "", reference), scoring.emptyAttempt);
  assert.equal(score.failure, null);
  assert.equal(score.value, 100);
  assert.equal(score.base, 0);
  assert.equal(score.total, 0);
  assert.equal(score.baseEfficiency, 100);
  assert.equal(score.totalEfficiency, 100);
});

test("full mode validates the base boundary before final solved state", () => {
  const refs: Benchmarks = {
    base: { count: 1, alg: "R'", name: "test" }, full: { count: 1, alg: "R'", name: "test" }, reason: "time",
  };
  const question = challenge("full", "R", refs);
  assert.equal(scoring.scoreAttempt(model, question, { moves: ["R'"], boundary: null }).failure, "boundary");
  assert.equal(scoring.scoreAttempt(model, question, { moves: ["R'"], boundary: 0 }).failure, "base");
  assert.equal(scoring.scoreAttempt(model, question, { moves: ["R'", "U"], boundary: 1 }).failure, "unsolved");
  const good = scoring.scoreAttempt(model, question, { moves: ["R'"], boundary: 1 });
  assert.equal(good.failure, null);
  assert.equal(good.value, Math.round(good.baseEfficiency * .35 + good.totalEfficiency * .4 + good.smoothness * .25));
});

test("base mode rejects a wrong target structure and does not award a partial score", () => {
  const refs: Benchmarks = {
    base: { count: 1, alg: "R'", name: "test" }, full: { count: 1, alg: "R'", name: "test" }, reason: "limit",
  };
  const score = scoring.scoreAttempt(model, challenge("base", "R", refs), { moves: [], boundary: null });
  assert.equal(score.failure, "base");
  assert.equal(score.value, null);
  assert.equal(score.base, 0);
});

test("score quality weights base efficiency, total efficiency, and estimated smoothness", () => {
  const refs: Benchmarks = {
    base: { count: 1, alg: "R'", name: "test" }, full: { count: 2, alg: "R' U U'", name: "test" }, reason: "cancelled",
  };
  const score = scoring.scoreAttempt(model, challenge("full", "R", refs), { moves: ["R'", "U", "U'"], boundary: 1 });
  assert.equal(score.failure, null);
  assert.equal(score.base, 1);
  assert.equal(score.total, 3);
  assert.equal(score.baseEfficiency, 100);
  assert.equal(score.totalEfficiency, 200 / 3);
  assert.equal(score.value, Math.round(100 * .35 + (200 / 3) * .4 + score.smoothness * .25));
});

test("attempt editing supports keyboard modifiers, marker changes, limits, and undo invalidation", () => {
  let attempt = scoring.emptyAttempt;
  attempt = scoring.editAttempt(attempt, { type: "append", moves: ["R", "U"] });
  assert.deepEqual(attempt.moves, ["R", "U"]);
  attempt = scoring.editAttempt(attempt, { type: "mark", at: 2 });
  attempt = scoring.editAttempt(attempt, { type: "append", moves: ["F"] });
  assert.equal(attempt.boundary, 2);
  attempt = scoring.editAttempt(attempt, { type: "undo" });
  assert.deepEqual(attempt, { moves: ["R", "U"], boundary: 2 });
  attempt = scoring.editAttempt(attempt, { type: "undo" });
  assert.deepEqual(attempt, { moves: ["R"], boundary: null });
  attempt = scoring.editAttempt(attempt, { type: "prime" });
  assert.deepEqual(attempt.moves, ["R'"]);
  attempt = scoring.editAttempt(attempt, { type: "double" });
  assert.deepEqual(attempt.moves, ["R2"]);
  const tooMany = scoring.editAttempt({ moves: Array.from({ length: 100 }, () => "R"), boundary: null }, { type: "append", moves: ["U"] });
  assert.equal(tooMany.moves.length, 100);
  assert.deepEqual(scoring.editAttempt(attempt, { type: "clear" }), scoring.emptyAttempt);
});

test("history reader keeps only current bounded records and rejects unsafe notation", () => {
  const valid: TrainingRecord = {
    ...challenge("base", "R U", { base: { count: 1, alg: "R'", name: "test" }, full: { count: 2, alg: "R' U'", name: "test" }, reason: "complete" }),
    id: "valid", date: Date.now(), elapsedMs: 500, moves: ["R'"], boundary: null, version: scoring.TRAINING_VERSION,
    score: { failure: null, value: 90, base: 1, total: 1, baseEfficiency: 100, totalEfficiency: 100, smoothness: 60 },
  };
  const unsafe = { ...valid, id: "unsafe", moves: ["M"] };
  const old = { ...valid, id: "old", version: "old" };
  const white = { ...valid, id: "white", color: "U", options: { ...options, colors: ["U"], setupRotation: "x2" } };
  const wrongGrip = { ...white, options: { ...white.options, setupRotation: "R" } };
  assert.deepEqual(scoring.readRecords(JSON.stringify([valid, unsafe, old, white, wrongGrip])), [valid, white]);
  assert.deepEqual(scoring.readRecords(null), []);
  assert.equal(scoring.averageScore([valid, { ...valid, id: "dnf", score: { ...valid.score, failure: "base", value: null } }]), 90);
  assert.equal(scoring.averageScore([{ ...valid, score: { ...valid.score, value: null } }]), null);
});


test("practice grips account for custom rotations without changing the scramble or its move budget", () => {
  for (const { tokens } of model.rotations) {
    const scramble = [...tokens, "R", "R'"].join(" ");
    for (const color of scoring.FACE_NAMES) {
      const setup = scoring.practiceRotation(model, scramble, color);
      assert.ok(setup === undefined || scoring.isSetupRotation(setup));
      const initial = scoring.initialState(model, scramble, setup);
      assert.deepEqual(model.stickers(initial).slice(4).map(row => row[0]), Array(4).fill(color));
      assert.equal(model.key(initial), model.key(scoring.initialState(model, scramble)));
    }
  }
  const max = "x U ".repeat(100).trim();
  const grip = scoring.practiceRotation(model, max, "U");
  assert.equal(grip, "x2");
  assert.deepEqual(scoring.initialState(model, max, grip), model.apply(scoring.initialState(model, max), "x2"));
  assert.throws(() => scoring.validateOptions({ ...options, setupRotation: "R" }));
});

test("CLL references, zero-step credit and full solves use the selected bottom in all six frames", async () => {
  const dataset = JSON.parse(readFileSync(path.resolve(__dirname, "../../../../public/two-solver/data/CLL.json"), "utf8")) as MethodData;
  const formula = dataset.records[0]?.algs[0];
  assert.ok(formula, "CLL dataset has a representative formula");
  const inverse = scoring.invert(scoring.parseMoves(formula));
  const library = await scoring.buildLibrary(model, [{ ...dataset, records: [dataset.records[0]] }]);
  for (const color of scoring.FACE_NAMES) {
    const setupRotation = scoring.practiceRotation(model, "", color);
    const scramble = model.conjugate(inverse, setupRotation ? [setupRotation] : []).join(" ");
    const searchOptions: SearchOptions = { ...options, methods: ["CLL"], colors: [color], setupRotation, maxDepth: 0, timeLimitMs: 10000 };
    const found = await scoring.search(model, library, scramble, searchOptions);
    const initial = scoring.initialState(model, scramble, setupRotation);
    const refs = scoring.benchmarks(model, initial, { method: "CLL", color }, found);
    assert.ok(refs, `Missing references for ${color} bottom`);
    assert.equal(refs.base.count, 0);
    const row: Challenge = { mode: "base", method: "CLL", color, scramble, options: searchOptions, benchmarks: refs };
    assert.equal(scoring.scoreAttempt(model, row, scoring.emptyAttempt).value, 100);
    assert.equal(scoring.scoreAttempt(model, row, { moves: ["x2"], boundary: null }).failure, "base");
    const full = scoring.scoreAttempt(model, { ...row, mode: "full" }, { moves: scoring.parseMoves(refs.full.alg), boundary: 0 });
    assert.equal(full.failure, null);
    assert.equal(full.total, refs.full.count);
  }
});

test("cancelled searches never become reference benchmarks; partial searches remain usable", () => {
  const valid = solution({ base: "R'", execution: "R'", baseMoves: 1, moves: 1 });
  const initial = scoring.initialState(model, "R");
  assert.equal(scoring.benchmarks(model, initial, { method: "CBL", color: "D" }, result([valid], "cancelled")), null);
  assert.ok(scoring.benchmarks(model, initial, { method: "CBL", color: "D" }, result([valid], "time")));
  assert.ok(scoring.benchmarks(model, initial, { method: "CBL", color: "D" }, result([valid], "limit")));
});
