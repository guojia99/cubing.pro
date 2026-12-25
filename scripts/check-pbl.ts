/** npm run check:pbl [-- path/to/saved-catalog.json] */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { playCspMoves } from "../src/services/cubing-pro/algs/csp";
import { isSq1Solved } from "../src/vendor/puzzle-drawing/shared/src/sq1_notation";
import { drawQuestion, pblCatalog, pblName } from "../src/views/PblPractice/practice";

async function main() {
  const file = process.argv[2];
  const catalog = file ? JSON.parse(readFileSync(file, "utf8"))
    : await fetch("https://cubing.pro/v3/cube-api/public/algorithm/sq1/PBL").then(response => response.json());
  const items = pblCatalog(catalog);
  assert.equal(new Set(items.map(item => item.id)).size, 967);
  for (const item of items) {
    const first = drawQuestion([item])!;
    const second = drawQuestion([item], first)!;
    assert.notEqual(first.scramble, second.scramble);
    for (const { scramble, answer } of [{ scramble: item.alg.scrambles[0], answer: item.alg.algs[0] }, first, second]) {
      const state = playCspMoves(scramble);
      assert.ok(state, scramble);
      assert.equal(pblName(state), item.id);
      const solved = playCspMoves(answer, state);
      assert.ok(solved && isSq1Solved(solved), `${item.id} ${scramble} -> ${answer}`);
    }
  }
  console.log(`Verified ${items.length} unique PBL cases, their previews and two generated solves each.`);
}

void main();
