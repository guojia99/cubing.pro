/** npm run check:csp [-- path/to/0107_sq1_cubingapp_csp.sql path/to/catalog.json]
 * CubeRoot's migration imports the CubingApp CSP catalog (MIT, Spencer Chubb,
 * 613a49885dc618023368e5f0c2a25024b8c7e9a5). Read data only; never execute SQL.
 */
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import type { AlgClassDetail } from "../src/services/cubing-pro/algs/algs";
import { cspSliceGroup } from "../src/services/cubing-pro/algs/cspCatalog";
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
  const cases = data.sets.flatMap(set => set.groups.flatMap(group =>
    group.algs.map(item => ({ ...item, group: group.name }))));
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
  let seed = 0xc5a;
  const randomNumber = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const errors: string[] = [];
  let checked = 0, grips = 0, aligned = 0;
  for (const item of cases) {
    const reference = item.scrambles?.[0];
    assert.ok(reference, item.name);
    const state = playCspMoves(reference);
    assert.ok(state, item.name);
    const label = item.name.endsWith("(Odd)") ? "Odd" : "Even";
    assert.equal(cspParity(state), label, `Wrong parity: ${item.name}`);
    const scramble = generateCspScramble({ reference, algs: item.algs, parity: label }, randomNumber);
    assert.ok(scramble, item.name);
    const random = playCspMoves(scramble);
    assert.ok(random, scramble);
    assert.equal(cspParity(random), label, item.name);
    assert.equal(traceCsp(random, { top: 0, bottom: 7 }).parity, label, `Practice trace: ${item.name}`);
    const seams = (pieces: number[]) => pieces.map((p, i) => p === pieces[i - 1]);
    assert.deepEqual(seams(random.pieces), seams(state.pieces), `Wrong grip: ${item.name}`);
    // Keep testing the alignment fallback for historical scrambles separately.
    const positions = [];
    for (let top = -5; top <= 6; top++) {
      for (let bottom = -5; bottom <= 6; bottom++) {
        const rotated = playCspMoves(`(${top},${bottom})`, state);
        if (rotated && playCspMoves("/", rotated)) positions.push(rotated);
      }
    }
    grips += positions.length;
    assert.ok(item.algs.length && positions.length, item.name);
    for (const [index, alg] of item.algs.entries()) {
      checked++;
      const description = `${item.name} #${index + 1}: ${alg}`;
      const actualGroup = cspSliceGroup(alg);
      if (item.group !== actualGroup) {
        errors.push(`Expected ${item.group}, got ${actualGroup}: ${description}`);
      }
      if (!solvesCsp(state, alg)) {
        const fix = alignCspAlgorithm(state, alg);
        errors.push(`${fix ? `Wrong grip (try ${fix})` : "Unsolvable"}: ${description}`);
        continue;
      }
      assert.ok(solvesCsp(random, alg), `${description} on ${scramble}`);
      for (const position of positions) {
        const moves = alignCspAlgorithm(position, alg);
        assert.ok(moves && solvesCsp(position, moves), `Cannot align ${description}`);
        aligned++;
      }
    }
  }
  console.log({ cases: cases.length, traceReferences: Object.keys(traceReference).length, checked, grips, aligned });
  assert.equal(errors.length, 0, errors.join("\n"));
}

void main();
