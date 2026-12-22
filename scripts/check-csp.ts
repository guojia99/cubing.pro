/** npm run check:csp [-- --live --backend ../cubing-pro/build/Algs/algs/sq1/csp]
 * SquanGo recalculates labels after rendering. Check the settled cards, not
 * the initial customAlgorithms field. The saved signs are its tracer output
 * in the independent setup enumeration below, with both permutation signs.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cspAnswer, cspLayouts, playCspMoves, solvesCsp, traceCsp, type CspParity } from "../src/services/cubing-pro/algs/csp";
import { cspPracticeKey, cspSliceGroup, shortestCspIndex } from "../src/services/cubing-pro/algs/cspCatalog";
import { invertSq1Alg, simplifySq1Alg } from "../src/vendor/puzzle-drawing/shared/src/sq1_notation";
import preset from "../src/services/cubing-pro/algs/cspMatt.json";
import cases from "./fixtures/squango.json";
import legacy from "./fixtures/cspLegacy.json";

const args = process.argv.slice(2);
const backend = args.indexOf("--backend");
function readSnapshot(file: string) {
  return JSON.parse(readFileSync(join(args[backend + 1], `${file}.json`), "utf8"));
}
const rows = backend < 0 ? null : readSnapshot("algs_info");
const scrambles = rows && readSnapshot("scrambles");
const parities = ["Odd", "Even"] as const;
const raw = (alg: string) => alg.replace(/^z2 /, "");
const checks: { scramble: string; parity: CspParity }[] = [];
const opposite = invertSq1Alg(cases[89].Odd[0]);
let solutions = 0, adapted = 0, total = 0;

function verify(scramble: string, parity: CspParity, id: number) {
  const state = playCspMoves(scramble);
  assert.ok(state, scramble);
  const trace = traceCsp(state);
  assert.equal(trace.caseNumber, id, scramble);
  assert.equal(trace.parity, parity, scramble);
  checks.push({ scramble: scramble.replaceAll(" ", ""), parity });
  return state;
}

for (const item of cases) {
  for (const parity of parities) {
    const moves = item[parity].map(raw);
    const setups = moves.map(m => invertSq1Alg(m));
    for (const [i, setup] of setups.entries()) {
      assert.ok(solvesCsp(verify(setup, parity, item.id), moves[i]));
      solutions++;
    }
    if (rows) {
      const key = (item.id - 1) * 2 + parities.indexOf(parity) + 1;
      const row = rows[key];
      assert.equal(row.name, `${item.name} (${parity})`);
      assert.equal(row.cspCaseNumber, item.id);
      assert.equal(row.parity, parity);
      assert.deepEqual(row.a, moves);
      assert.deepEqual(row.solutionZ2, item[parity].map(a => a.startsWith("z2 ")));
      assert.deepEqual(scrambles[key], setups);
      assert.equal(row.group, cspSliceGroup(moves[shortestCspIndex(moves)]));
    }
  }
  const reference = invertSq1Alg(item.Even.find(a => !a.startsWith("z2 "))!);
  const seen = new Set<string>();
  for (const swap of [false, true]) for (let u = 0; u < 12; u++) for (let d = 0; d < 12; d++) {
    const setup = simplifySq1Alg(`${reference} ${swap ? "/(6,6)/" : ""}(${u},${d})`, "wca");
    const state = playCspMoves(setup);
    if (!state || !playCspMoves("/", state)) continue;
    const key = state.pieces.map((p, i, all) => Number(p === all[i - 1])).join("");
    if (seen.has(key)) continue;
    seen.add(key);
    for (const [i, scramble] of [setup, simplifySq1Alg(`${opposite} ${setup}`, "wca")].entries()) {
      const parity = item.signs[(seen.size - 1) * 2 + i] === "O" ? "Odd" : "Even";
      const target = verify(scramble, parity, item.id);
      total++;
      for (const a of item[parity]) {
        const answer = cspAnswer(target, raw(a), a.startsWith("z2 "));
        assert.ok(answer && solvesCsp(target, answer), `#${item.id} ${scramble} → ${a}`);
        adapted++;
      }
    }
  }
  assert.equal(seen.size * 2, item.signs.length);
  assert.equal(cspLayouts(playCspMoves(reference)!).length, seen.size);
}
const keys = new Set<string>();
for (const old of legacy) {
  const item = cases.find(c => old.name === `${c.name} (Odd)` || old.name === `${c.name} (Even)`);
  assert.ok(item);
  const parity = old.parity === "Odd" ? "Odd" : "Even";
  verify(old.setup, parity, item.id);
  const key = cspPracticeKey({ name: "" }, { name: `${item.name} (${parity})`, cspCaseNumber: item.id });
  assert.equal(key, old.key);
  keys.add(key);
}
assert.deepEqual([cases.length, solutions, total, adapted, keys.size], [90, 397, 7356, 16160, 179]);
if (rows) assert.equal(Object.keys(rows).length, 180);
console.log(`Verified ${solutions} formulas, ${total} traces, ${adapted} grip-adjusted answers, ${keys.size} legacy setups.`);

async function checkLive() {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(preset.source, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".algo-line[data-algo]");
    const expected = cases.flatMap(c => parities.flatMap(p => c[p].map(a => `${c.id}:${p.toLowerCase()}:${a}`)));
    for (let i = 0; i < 80 && await page.locator(".card[data-case-name]").count() < 90; i++) {
      await page.evaluate(() => window.scrollBy(0, window.innerHeight * 0.85));
      await page.waitForTimeout(100);
    }
    await page.waitForFunction(() => !!window.ParityTracerLibrary);
    await page.waitForTimeout(4000);
    const actual = await page.locator(".algo-line[data-algo]").evaluateAll(lines => lines.map(line => {
      const { case: id, parity, algo } = (line as HTMLElement).dataset;
      return `${id}:${parity}:${line.querySelector(".z2-prefix") ? "z2 " : ""}${algo}`;
    }));
    const byBranch = (a: string, b: string) => a.split(":", 2).join(":").localeCompare(b.split(":", 2).join(":"));
    assert.deepEqual(actual.sort(byBranch), expected.sort(byBranch));
    for (let i = 0; i < checks.length; i += 300) {
      const batch = checks.slice(i, i + 300);
      const results = await page.evaluate(data => data.map(({ scramble }) => window.ParityTracerLibrary.createModal({
        scrambleText: scramble, returnOnlyValue: true,
      })), batch);
      assert.deepEqual(results, batch.map(check => check.parity));
    }
    console.log(`Matched all ${actual.length} live formulas and ${checks.length} SquanGo tracer results.`);
  } finally {
    await browser.close();
  }
}

declare global {
  interface Window {
    ParityTracerLibrary: { createModal(input: { scrambleText: string; returnOnlyValue: true }): string };
  }
}
if (args.includes("--live")) void checkLive();
