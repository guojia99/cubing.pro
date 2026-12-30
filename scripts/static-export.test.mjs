import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const scriptsDir = fileURLToPath(new URL("./", import.meta.url));
const pagePath = "src/app/(main)/[...path]/page.tsx";
const originalPage = "// Keep the original page intact.\nexport const dynamicParams = true;\n";
const manifestPath = ".static-export-algs.json";
const snippetPath = "dist/nginx-dynamic-fallback.conf.snippet";
const apiBase = "https://backend.test/v3/cube-api";
const routes = [["algs", "333", "PLL"], ["algs", "333", "LS1"]];

function write(root, relative, content) {
  const filename = path.join(root, relative);
  mkdirSync(path.dirname(filename), { recursive: true });
  writeFileSync(filename, content);
}

function fixture(t) {
  const root = mkdtempSync(path.join(tmpdir(), "cubing-static-export-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  write(root, pagePath, originalPage);
  write(root, "dist/tools/one-look/222/index.html", '<meta content="/tools/one-look/222"><main data-two-one-look=""></main>');
  write(root, "dist/tools/one-look/222/index.txt", '{"content":"/tools/one-look/222"}');
  return root;
}

function writeManifest(root, paths = routes, overrides = {}) {
  write(root, manifestPath, JSON.stringify({ version: 1, apiBase, paths, ...overrides }));
}

function writeRoute(root, segments) {
  for (const file of ["index.html", "index.txt"]) {
    write(root, path.join("dist", ...segments, file), `fixture ${file}\n`);
  }
}

function run(root, script) {
  const result = spawnSync(process.execPath, [path.join(scriptsDir, script)], {
    cwd: root,
    encoding: "utf8",
    timeout: 10_000,
  });
  assert.ifError(result.error);
  assert.equal(result.signal, null, result.stderr);
  return result;
}

function assertSuccess(result) {
  assert.equal(result.status, 0, result.stderr || result.stdout);
}

function assertFailure(result, reason) {
  assert.notEqual(result.status, 0, result.stdout);
  assert.match(result.stderr, reason);
}

function assertRestored(root) {
  assert.equal(readFileSync(path.join(root, pagePath), "utf8"), originalPage);
  assert.equal(existsSync(path.join(root, `${pagePath}.bak`)), false);
  assert.equal(existsSync(path.join(root, manifestPath)), false);
}

test("prepare removes stale manifest, preserves backup, and restore recovers the original page", (t) => {
  const root = fixture(t);
  writeManifest(root);
  assertSuccess(run(root, "prepare-static-export.mjs"));
  assert.equal(existsSync(path.join(root, manifestPath)), false);
  assert.equal(readFileSync(path.join(root, `${pagePath}.bak`), "utf8"), originalPage);
  assert.equal(
    readFileSync(path.join(root, pagePath), "utf8"),
    originalPage.replace("dynamicParams = true", "dynamicParams = false"),
  );

  writeManifest(root);
  assertSuccess(run(root, "prepare-static-export.mjs"));
  assert.equal(existsSync(path.join(root, manifestPath)), false);
  assert.equal(readFileSync(path.join(root, `${pagePath}.bak`), "utf8"), originalPage);

  writeManifest(root);
  assertSuccess(run(root, "restore-static-export.mjs"));
  assertRestored(root);

  writeManifest(root);
  assertSuccess(run(root, "restore-static-export.mjs"));
  assertRestored(root);
});

test("post excludes private hand weights without touching the runtime or the local model", (t) => {
  const root = fixture(t);
  writeManifest(root);
  for (const route of routes) writeRoute(root, route);
  const base = "vendor/mediapipe/1.5.0/";
  write(root, `public/${base}hand_landmarker.task`, "local");
  write(root, `dist/${base}hand_landmarker.task`, "local");
  write(root, `dist/${base}vision_bundle.js`, "runtime");
  assertSuccess(run(root, "post-static-export.mjs"));
  assert.equal(existsSync(path.join(root, `dist/${base}hand_landmarker.task`)), false);
  assert.equal(existsSync(path.join(root, `public/${base}hand_landmarker.task`)), true);
  assert.equal(existsSync(path.join(root, `dist/${base}vision_bundle.js`)), true);
});

test("post verifies every manifest route including LS1 before writing nginx fallback rules", (t) => {
  const root = fixture(t);
  writeManifest(root);
  routes.forEach((segments) => writeRoute(root, segments));
  const result = run(root, "post-static-export.mjs");
  assertSuccess(result);
  assert.match(result.stdout, /Verified 2 algorithm routes/);
  assert.ok(result.stdout.includes(apiBase));
  const snippet = readFileSync(path.join(root, snippetPath), "utf8");
  assert.equal((snippet.match(/location ~/g) ?? []).length, 4);
  for (const placeholder of [
    "/competition/__dynamic__/index.html",
    "/player/__dynamic__/index.html",
    "/wca/player/__dynamic__/index.html",
    "/admin/organizers/__dynamic__/comp/__dynamic__/result/index.html",
  ]) {
    assert.ok(snippet.includes(`try_files $uri $uri/ ${placeholder} =404;`));
  }
  assert.equal(snippet.includes("/algs/"), false);
});

for (const file of ["index.html", "index.txt"]) {
  test(`post rejects a placeholder exported for the one-look trainer in ${file}`, (t) => {
    const root = fixture(t);
    writeManifest(root);
    routes.forEach((segments) => writeRoute(root, segments));
    write(root, `dist/tools/one-look/222/${file}`, file === "index.html"
      ? '<meta content="/tools/one-look/222"><h1>二阶做底预判器</h1>'
      : '["PlaceholderPage",{"content":"/tools/one-look/222"}]');
    assertFailure(run(root, "post-static-export.mjs"), /Invalid one-look trainer export/);
    assert.equal(existsSync(path.join(root, snippetPath)), false);
  });
}

test("post rejects a missing LS1 directory even when PLL is complete", (t) => {
  const root = fixture(t);
  writeManifest(root);
  writeRoute(root, routes[0]);
  assertFailure(run(root, "post-static-export.mjs"), /Algorithm export is incomplete:.*algs\/333\/LS1\/index\.html/);
  assert.equal(existsSync(path.join(root, snippetPath)), false);
});

test("post reads original Chinese, spaced, and percent-encoded path segments without transforming them", (t) => {
  const root = fixture(t);
  const originalRoutes = [
    ["algs", "\u4e09\u9636 + cube", " \u4e2d\u6587 LS1 "],
    ["algs", "%E4%B8%89%E9%98%B6%20cube", "%E4%B8%AD%E6%96%87%20LS1"],
  ];
  writeManifest(root, originalRoutes);
  originalRoutes.forEach((segments) => writeRoute(root, segments));
  assertSuccess(run(root, "post-static-export.mjs"));

  rmSync(path.join(root, snippetPath));
  rmSync(path.join(root, "dist", ...originalRoutes[0]), { recursive: true });
  writeRoute(root, originalRoutes[0].map(encodeURIComponent));
  assertFailure(run(root, "post-static-export.mjs"), /Algorithm export is incomplete/);
  assert.equal(existsSync(path.join(root, snippetPath)), false);
});

for (const [label, file, kind] of [
  ["missing HTML", "index.html", "missing"],
  ["empty HTML", "index.html", "empty"],
  ["HTML directory", "index.html", "directory"],
  ["HTML present but text missing", "index.txt", "missing"],
  ["HTML present but text empty", "index.txt", "empty"],
  ["HTML present but text is a directory", "index.txt", "directory"],
]) {
  test(`post rejects ${label} and leaves an existing nginx snippet untouched`, (t) => {
    const root = fixture(t);
    writeManifest(root);
    routes.forEach((segments) => writeRoute(root, segments));
    const relative = path.join("dist", ...routes[1], file);
    rmSync(path.join(root, relative));
    if (kind === "empty") write(root, relative, "");
    if (kind === "directory") mkdirSync(path.join(root, relative));
    write(root, snippetPath, "existing nginx configuration\n");
    const result = run(root, "post-static-export.mjs");
    assertFailure(result, /Algorithm export is incomplete/);
    assert.ok(result.stderr.includes(path.join(...routes[1], file)));
    assert.equal(readFileSync(path.join(root, snippetPath), "utf8"), "existing nginx configuration\n");
  });
}

for (const [label, contents] of [
  ["missing manifest", undefined],
  ["invalid JSON", "{broken"],
  ["wrong version", JSON.stringify({ version: 2, apiBase, paths: routes })],
  ["missing version", JSON.stringify({ apiBase, paths: routes })],
  ["missing paths", JSON.stringify({ version: 1, apiBase })],
  ["non-array paths", JSON.stringify({ version: 1, apiBase, paths: {} })],
  ["empty paths", JSON.stringify({ version: 1, apiBase, paths: [] })],
]) {
  test(`post rejects ${label} even when exported directories exist`, (t) => {
    const root = fixture(t);
    routes.forEach((segments) => writeRoute(root, segments));
    if (contents !== undefined) write(root, manifestPath, contents);
    assertFailure(run(root, "post-static-export.mjs"), /manifest|JSON|ENOENT/);
    assert.equal(existsSync(path.join(root, snippetPath)), false);
  });
}

test("post rejects malformed paths instead of normalizing or skipping them", async (t) => {
  const invalidPaths = [
    null, "algs/333/LS1", {}, [],
    ["algs", "333"], ["algs", "333", "LS1", "extra"],
    ["player", "333", "LS1"],
  ];
  for (const segment of ["", " ", ".", "..", "../LS1", "a/b", "a\\b", "\0", "a\nb", "a\tb", "\u001f", "\u007f", 333, null]) {
    invalidPaths.push(["algs", segment, "LS1"], ["algs", "333", segment]);
  }
  for (const segments of invalidPaths) {
    await t.test(JSON.stringify(segments), (t) => {
      const root = fixture(t);
      writeRoute(root, routes[0]);
      writeManifest(root, [routes[0], segments]);
      assertFailure(run(root, "post-static-export.mjs"), /Invalid algorithm path/);
      assert.equal(existsSync(path.join(root, snippetPath)), false);
    });
  }
});

// Only ESLint and Next are simulated. Preparation, validation, and restoration run
// as real child processes using the original scripts and an isolated cwd.
const runnerHarness = `
import assert from "node:assert/strict";
import childProcess from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { scriptsDir, pagePath, manifestPath, apiBase, routes, scenario, memory } = JSON.parse(process.argv[1]);
if (memory) {
  process.availableMemory = () => memory.available * 1024 ** 3;
  process.constrainedMemory = () => memory.limit * 1024 ** 3;
}
const realSpawnSync = childProcess.spawnSync;
let lintEnv;
childProcess.spawnSync = (command, args, options) => {
  assert.equal(command, process.execPath);
  const step = {
    "scripts/prepare-static-export.mjs": "prepare",
    "node_modules/eslint/bin/eslint.js": "lint",
    "node_modules/next/dist/bin/next": "build",
    "scripts/post-static-export.mjs": "post",
    "scripts/restore-static-export.mjs": "restore",
  }[args[0]];
  assert.ok(step, "Unexpected child command: " + JSON.stringify(args));
  appendFileSync("calls.jsonl", JSON.stringify({ step, args }) + "\\n");
  if (step === "lint") {
    assert.deepEqual(args, ["node_modules/eslint/bin/eslint.js", "src"]);
    assert.equal(options.env.CUBE_BUILD_LOW_MEMORY, "1");
    lintEnv = options.env;
    return { status: scenario === "lint-failure" ? 19 : 0 };
  }
  if (step === "build") {
    const lowMemory = options.env.CUBE_BUILD_LOW_MEMORY === "1";
    assert.deepEqual(lintEnv, lowMemory ? options.env : undefined);
    assert.deepEqual(args, ["node_modules/next/dist/bin/next", "build", ...(lowMemory ? ["--no-lint"] : [])]);
    assert.equal(options.env.NEXT_OUTPUT_EXPORT, "1");
    if (memory) {
      const { CUBE_BUILD_LOW_MEMORY, NODE_OPTIONS, UV_THREADPOOL_SIZE } = options.env;
      writeFileSync("build-env.json", JSON.stringify({ CUBE_BUILD_LOW_MEMORY, NODE_OPTIONS, UV_THREADPOOL_SIZE }));
    }
    assert.ok(readFileSync(pagePath, "utf8").includes("dynamicParams = false;"));
    assert.equal(existsSync(manifestPath), false);
    writeFileSync(manifestPath, JSON.stringify({ version: 1, apiBase, paths: routes }));
    if (scenario === "spawn-error") throw new Error("simulated next spawn failure");
    if (scenario === "build-failure") return { status: 17 };
    if (scenario === "signal-failure") return { status: null, signal: "SIGTERM" };
    for (const segments of routes) {
      const directory = path.join("dist", ...segments);
      mkdirSync(directory, { recursive: true });
      writeFileSync(path.join(directory, "index.html"), "<html>fixture</html>");
      if (scenario !== "post-failure") writeFileSync(path.join(directory, "index.txt"), "fixture RSC");
    }
    return { status: 0 };
  }
  assert.deepEqual(args, ["scripts/" + path.basename(args[0])]);
  const result = realSpawnSync(command, [path.join(scriptsDir, path.basename(args[0]))], options);
  if (step === "restore" && scenario === "restore-failure") return { status: 23 };
  return result;
};
syncBuiltinESMExports();
await import(pathToFileURL(path.join(scriptsDir, "build-static.mjs")).href);
`;

test("static build selects low-memory defaults once and respects explicit options", (t) => {
  const defaults = {
    CUBE_BUILD_LOW_MEMORY: "1",
    NODE_OPTIONS: "--max-old-space-size=1408 --max-semi-space-size=8",
    UV_THREADPOOL_SIZE: "1",
  };
  const normal = { CUBE_BUILD_LOW_MEMORY: "0" };
  const custom = {
    CUBE_BUILD_LOW_MEMORY: "1",
    NODE_OPTIONS: "--no-warnings --max_old_space_size=2048 --max-semi-space-size=12",
    UV_THREADPOOL_SIZE: "3",
  };
  function buildEnv(available, limit, overrides = {}) {
    const root = fixture(t);
    const env = { ...process.env };
    for (const key of Object.keys(defaults)) delete env[key];
    const memory = { available, limit };
    const result = spawnSync(process.execPath, [
      "--input-type=module", "--eval", runnerHarness,
      JSON.stringify({ scriptsDir, pagePath, manifestPath, apiBase, routes, scenario: "success", memory }),
    ], { cwd: root, encoding: "utf8", env: { ...env, ...overrides }, timeout: 10_000 });
    assertSuccess(result);
    assertRestored(root);
    return JSON.parse(readFileSync(path.join(root, "build-env.json"), "utf8"));
  }
  assert.deepEqual(buildEnv(4, 0), defaults);
  assert.deepEqual(buildEnv(16, 2), defaults);
  assert.deepEqual(buildEnv(16, 0), normal);
  assert.deepEqual(buildEnv(2, 0, normal), normal);
  assert.deepEqual(buildEnv(16, 0, custom), custom);
  assert.deepEqual(buildEnv(2, 0, { NODE_OPTIONS: "--no-warnings" }), {
    ...defaults, NODE_OPTIONS: `--no-warnings ${defaults.NODE_OPTIONS}`,
  });
});

test("only low-memory exports use the non-incremental application and route type check", (t) => {
  const project = path.resolve(scriptsDir, "..");
  function typescriptConfig(exportMode, lowMemory) {
    const result = spawnSync(process.execPath, [
      "--import", "tsx", "--eval",
      'console.log(JSON.stringify(require("./next.config.ts").default.typescript ?? {}))',
    ], {
      cwd: project, encoding: "utf8", timeout: 10_000,
      env: { ...process.env, NEXT_OUTPUT_EXPORT: exportMode, CUBE_BUILD_LOW_MEMORY: lowMemory },
    });
    assertSuccess(result);
    const config = JSON.parse(result.stdout);
    assert.ok(!config.ignoreBuildErrors);
    return config.tsconfigPath ?? "tsconfig.json";
  }
  assert.equal(typescriptConfig("0", "1"), "tsconfig.json");
  assert.equal(typescriptConfig("1", "0"), "tsconfig.json");
  const config = typescriptConfig("1", "1");
  const root = fixture(t);
  for (const name of ["tsconfig.json", config]) {
    write(root, name, readFileSync(path.join(project, name)));
  }
  const included = [pagePath, "src/lib/shared.ts", "next-env.d.ts", "next.config.ts", "config/routes.ts", ".next/types/validator.ts"];
  const excluded = ["src/page.test.tsx", "src/lib/helper.spec.ts", "src/__tests__/case.ts", "scripts/tool.ts", "build/old.ts"];
  for (const file of [...included.slice(1), ...excluded]) write(root, file, "");
  const parsed = ts.getParsedCommandLineOfConfigFile(path.join(root, config), {}, ts.sys);
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.options.strict, true);
  assert.equal(parsed.options.incremental, false);
  assert.deepEqual(parsed.fileNames.map((file) => path.relative(root, file)).sort(), included.sort());
});

for (const [scenario, expectedStatus, expectedCalls, lowMemory = "0"] of [
  ["success", 0, ["prepare", "build", "post", "restore"]],
  ["low-memory", 0, ["prepare", "lint", "build", "post", "restore"], "1"],
  ["lint-failure", 19, ["prepare", "lint", "restore"], "1"],
  ["build-failure", 17, ["prepare", "build", "restore"]],
  ["post-failure", 1, ["prepare", "build", "post", "restore"]],
  ["prepare-failure", 1, ["prepare", "restore"]],
  ["spawn-error", 1, ["prepare", "build", "restore"]],
  ["signal-failure", 1, ["prepare", "build", "restore"]],
  ["restore-failure", 23, ["prepare", "build", "post", "restore"]],
]) {
  test(`runner ${scenario}: preserves exit status and always restores and cleans the manifest`, (t) => {
    const root = fixture(t);
    writeManifest(root, [["algs", "stale", "old-build"]]);
    if (scenario === "prepare-failure") {
      // A prior backup lets the real restore repair a page missing at prepare time.
      write(root, `${pagePath}.bak`, originalPage);
      rmSync(path.join(root, pagePath));
    }
    const result = spawnSync(process.execPath, [
      "--input-type=module", "--eval", runnerHarness,
      JSON.stringify({ scriptsDir, pagePath, manifestPath, apiBase, routes, scenario }),
    ], {
      cwd: root, encoding: "utf8", timeout: 10_000,
      env: { ...process.env, CUBE_BUILD_LOW_MEMORY: lowMemory },
    });
    assert.ifError(result.error);
    assert.equal(result.signal, null, result.stderr);
    assert.equal(result.status, expectedStatus, result.stderr || result.stdout);
    const calls = readFileSync(path.join(root, "calls.jsonl"), "utf8")
      .trim().split("\n").map((line) => JSON.parse(line).step);
    assert.deepEqual(calls, expectedCalls, result.stderr);
    assertRestored(root);
    if (scenario === "post-failure") assert.match(result.stderr, /Algorithm export is incomplete/);
    if (scenario === "prepare-failure") assert.match(result.stderr, /ENOENT/);
    if (scenario === "spawn-error") assert.match(result.stderr, /simulated next spawn failure/);
    assert.equal(existsSync(path.join(root, snippetPath)), ["success", "low-memory", "restore-failure"].includes(scenario));
  });
}
