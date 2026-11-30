import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const bundle = await build({
  stdin: {
    contents: `export * from "./src/components/puzzles/model";
      export * from "./src/components/puzzles/shortPuzzleSetup";`,
    resolveDir: root,
  },
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  plugins: [{
    name: "native-cubing",
    setup(builder) {
      builder.onResolve({ filter: /^cubing\// }, ({ path }) => ({
        path: import.meta.resolve(path),
        external: true,
      }));
    },
  }],
});
const { generateIndependentScramble } =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`);

test("server-side calls do not fall back to formula inverses", async () => {
  assert.equal(await generateIndependentScramble("3x3x3", "R' U R"), null);
});

test("the browser worker produces an exact state scramble distinct from the formula and its inverse", async () => {
  const browserBundle = await build({
    stdin: {
      contents: `
        import { generateIndependentScramble } from "./src/components/puzzles/shortPuzzleSetup";
        import { applyPuzzleAlg, parsePuzzleAlg, puzzleLoader } from "./src/components/puzzles/model";
        window.generateIndependent = async (puzzle, formula) => {
          const model = await import("./src/components/puzzles/model");
          const sourceSetup = await model.inversePuzzleAlg(formula, puzzle);
          const generated = await generateIndependentScramble(puzzle, sourceSetup);
          if (generated === null) return { generated, matchesFormula: false, matchesInverse: false, identical: false };
          const kpuzzle = await puzzleLoader(puzzle).kpuzzle();
          const solved = kpuzzle.defaultPattern();
          const replay = text => applyPuzzleAlg(solved, parsePuzzleAlg(text, puzzle, "setup"), puzzle);
          const signature = (text, domain) => Array.from(parsePuzzleAlg(text, puzzle, domain).experimentalLeafMoves(),
            move => move.quantum.toString() + ":" + move.amount).join(" ");
          return {
            generated,
            matchesFormula: signature(generated, "setup") === signature(formula, "formula"),
            matchesInverse: signature(generated, "setup") === signature(sourceSetup, "setup"),
            identical: replay(generated).isIdentical(replay(sourceSetup)),
          };
        };
      `,
      resolveDir: root,
    },
    bundle: true,
    write: false,
    format: "esm",
  });
  const server = createServer(async (request, response) => {
    if (request.url === "/") {
      response.setHeader("Content-Type", "text/html");
      response.end('<script type="module" src="/fixture.js"></script>');
      return;
    }
    response.setHeader("Content-Type", "text/javascript");
    if (request.url === "/fixture.js") {
      response.end(browserBundle.outputFiles[0].text);
      return;
    }
    const asset = /^\/two-solver\/scrambler\/([\w.-]+\.js)$/.exec(request.url ?? "");
    if (asset) {
      const content = await readFile(join(root, "public/two-solver/scrambler", asset[1])).catch(() => null);
      if (content) { response.end(content); return; }
    }
    response.statusCode = 404;
    response.end();
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  let browser;
  try {
    browser = await chromium.launch();
    const page = await browser.newPage();
    const workers = [];
    const errors = [];
    page.on("console", (message) => { if (message.type() === "error") console.error(message.text()); });
    page.on("worker", (worker) => workers.push(worker.url()));
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.waitForFunction(() => typeof window.generateIndependent === "function");

    for (const [puzzle, formula] of [
      ["2x2x2", "R U R' U R U2 R'"],
      ["3x3x3", "x R U R' U' x'"],
      ["4x4x4", "Rw"],
      ["square1", "(3,3) / (-3,3)"],
    ]) {
      const result = await page.evaluate(
        ([puzzle, formula]) => window.generateIndependent(puzzle, formula),
        [puzzle, formula],
      );
      assert.ok(result.generated, `${puzzle} should have an independent state-derived scramble`);
      assert.equal(result.matchesFormula, false, `${puzzle} scramble must not reuse the formula`);
      assert.equal(result.matchesInverse, false, `${puzzle} scramble must not reuse the formula inverse`);
      assert.equal(result.identical, true, `${puzzle} scramble must preserve the complete target state`);
    }
    assert.ok(workers.some((url) => url.endsWith("/search-worker-entry.js")));
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
