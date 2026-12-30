import assert from "node:assert/strict";
import { test } from "node:test";
import { prepareCube } from "../Wca/Summary/cube";
import { createCubePlayback, homeAlgorithms } from "./homeCube";

test("each home algorithm moves the last layer and restores the first two layers", () => {
  for (const alg of homeAlgorithms) {
    const { states } = prepareCube(3, alg);
    const last = states.at(-1)!;
    assert.notDeepEqual(last, states[0], alg);
    states[0].forEach(({ center }, i) => {
      if (center[1] < 2) assert.equal(last[i].center.join(), center.join(), alg);
    });
  }
});

test("random demonstrations advance one turn at a time and carry all 54 facelets into the next algorithm", () => {
  const advance = createCubePlayback(() => 0);
  let frame = advance(0);
  assert.equal(frame.progress, 1);
  assert.notDeepEqual(frame.cube.turns, createCubePlayback(() => 0.99)(0).cube.turns);
  let transitions = 0;
  for (let i = 0; i < 400; i++) {
    const next = advance(0.05);
    if (frame.cube === next.cube) {
      const turns = (frame.progress - next.progress) * frame.cube.turns.length;
      assert.ok(turns >= 0 && turns < 1);
    } else {
      assert.equal(frame.progress, 0);
      assert.equal(next.progress, 1);
      assert.notDeepEqual(next.cube.turns, frame.cube.turns);
      assert.equal(next.cube.states[0].length, 54);
      assert.deepEqual(next.cube.states[0], frame.cube.states.at(-1));
      transitions++;
    }
    frame = next;
  }
  assert.ok(transitions >= 2);
});
