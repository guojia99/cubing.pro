/** npm run check:csp [-- path/to/0107_sq1_cubingapp_csp.sql path/to/catalog.json]
 * CubeRoot's migration imports the CubingApp CSP catalog (MIT, Spencer Chubb,
 * 613a49885dc618023368e5f0c2a25024b8c7e9a5). Read data only; never execute SQL.
 */
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import cstimer from "cstimer_module";
import type { AlgClassDetail } from "../src/services/cubing-pro/algs/algs";
import { alignCspAlgorithm, cspCaseState, cspParity, playCspMoves, solvesCsp, traceCsp } from "../src/services/cubing-pro/algs/csp";
import traceReference from "../src/services/cubing-pro/algs/cspTraceReference.json";
import { generateCspScramble } from "../src/views/CspPractice/scramble";

const source = "https://api.github.com/repos/2017YANR02/cuberoot.me/contents/core/apps/api/migrations/0107_sq1_cubingapp_csp.sql?ref=08b1fa0b8d1be118bf956875ea43a9b45a4f5302";
const catalog = "https://cubing.pro/v3/cube-api/public/algorithm/sq1/CSP";
const target = "src/services/cubing-pro/algs/cspOffsets.json";

type Reference = { name: string; setup: string; algs: { alg: string }[][] };
async function load(file: string | undefined, url: string, accept = "application/json") {
  if (file) return readFile(file, "utf8");
  const response = await fetch(url, { headers: { Accept: accept } });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.text();
}

async function main() {
  const args = process.argv.slice(2).filter(arg => arg !== "--write");
  const sql = await load(args[0], source, "application/vnd.github.raw+json");
  const references: Reference[] = JSON.parse(sql.split("$cubingapp_csp_cases$")[1]);
  const offsets: Record<string, number> = {};
  for (const item of references) {
    const state = playCspMoves(item.setup);
    // Three source setups cut corners. Their opposite variants still give us the origin.
    if (!state || !item.algs.flat().some(({ alg }) => solvesCsp(state, alg))) {
      console.log("Skipping unusable CubeRoot setup:", item.name);
      continue;
    }
    const { top, bottom, parity } = cspCaseState(state);
    const key = `${top}/${bottom}`;
    const offset = parity ^ Number(item.name.endsWith("(Odd)"));
    if (key in offsets) assert.equal(offsets[key], offset, `Conflicting reference: ${item.name}`);
    offsets[key] = offset;
  }
  assert.equal(Object.keys(offsets).length, 90);
  const json = JSON.stringify(offsets, Object.keys(offsets).sort(), 2) + "\n";
  if (process.argv.includes("--write")) {
    await writeFile(target, json);
    console.log(`Wrote ${target}; rerun without --write to verify the catalog.`);
    return;
  }
  assert.equal(await readFile(target, "utf8"), json, "Stale counting origins; run check:csp -- --write");

  const data: AlgClassDetail = JSON.parse(await load(args[1], catalog));
  const cases = data.sets.flatMap(set => set.groups.flatMap(group => group.algs));
  assert.deepEqual(cases.map(item => item.name).sort(), references.map(item => item.name).sort());
  // Entering a scramble redraws SpeedCubeDB Trace at 0/0. Changing the hidden
  // counter values alone does not redraw the result.
  assert.deepEqual(Object.keys(traceReference).sort(), cases.map(item => item.name).sort(), "Trace reference cases changed");
  for (const item of cases) {
    const state = playCspMoves(item.scrambles?.[0] ?? "");
    assert.ok(state, item.name);
    const expected = traceReference[item.name as keyof typeof traceReference];
    assert.ok(expected, `Missing Trace reference: ${item.name}`);
    const trace = traceCsp(state);
    assert.equal(Object.values(trace.steps).map(step => step.bit).join(""), expected.bits, `SpeedCubeDB trace: ${item.name}`);
    assert.equal(trace.count % 2, expected.total, `SpeedCubeDB total: ${item.name}`);
    assert.equal(trace.parity, cspParity(state), `Trace correction: ${item.name}`);
  }
  cstimer.setSeed("cubing.pro-csp-audit");
  let checked = 0, corrected = 0, rejected = 0;
  for (const item of cases) {
    const reference = item.scrambles?.[0];
    assert.ok(reference, item.name);
    const state = playCspMoves(reference);
    assert.ok(state, item.name);
    const label = cspParity(state);
    assert.ok(label && item.name.endsWith(`(${label})`), `Wrong parity: ${item.name}`);
    const scramble = generateCspScramble({ reference });
    assert.ok(scramble, item.name);
    const random = playCspMoves(scramble);
    assert.ok(random, scramble);
    assert.equal(cspParity(random), label, item.name);
    assert.equal(traceCsp(random, { top: 0, bottom: 7 }).parity, label, `Practice trace: ${item.name}`);
    let usable = 0;
    for (const alg of item.algs) {
      checked++;
      const aligned = alignCspAlgorithm(state, alg);
      if (!aligned) {
        rejected++;
        console.log("Rejected:", item.name, alg);
        continue;
      }
      if (aligned !== alg) {
        corrected++;
        console.log("Adjusted:", item.name, alg, "→", aligned);
      }
      assert.ok(solvesCsp(state, aligned), item.name);
      const answer = alignCspAlgorithm(random, aligned);
      assert.ok(answer && solvesCsp(random, answer), `${item.name}: ${scramble} + ${aligned}`);
      usable++;
    }
    assert.ok(usable, `No usable algorithm: ${item.name}`);
  }
  console.log({ cases: cases.length, traceReferences: Object.keys(traceReference).length, checked, corrected, rejected });
}

void main();
