import assert from "node:assert/strict";
import { test } from "node:test";
import { fillMusicChannel, maxMusicMB, musicGain, MusicError, MusicSizeError, readLocalMusic } from "./music";

test("a short clip loops continuously across second boundaries without changing its samples", () => {
  const source = Float32Array.of(1, 2, 3);
  const chunk = new Float32Array(8);
  fillMusicChannel(chunk, source, 8, 0, 8);
  assert.deepEqual([...chunk], [1, 2, 3, 1, 2, 3, 1, 2]);
  fillMusicChannel(chunk, source, 8, 1, 8);
  assert.deepEqual([...chunk], [3, 1, 2, 3, 1, 2, 3, 1]);
  assert.deepEqual([...source], [1, 2, 3]);
  assert.throws(() => fillMusicChannel(chunk, new Float32Array(), 8, 0, 8), MusicError);
});

test("long clips start at the correct sample and only the end of the video fades", () => {
  const source = Float32Array.from({ length: 24 }, (_, i) => i);
  const chunk = new Float32Array(4);
  fillMusicChannel(chunk, source, 4, 1, 4);
  assert.deepEqual([...chunk], [4, 5, 6, 7]);
  fillMusicChannel(chunk, source, 4, 2, 4);
  assert.deepEqual([...chunk], [8, 9 * 0.875, 10 * 0.75, 11 * 0.625]);
  fillMusicChannel(chunk, Float32Array.of(1), 4, 3, 4);
  assert.deepEqual([...chunk], [0.5, 0.375, 0.25, 0.125]);
  assert.equal(musicGain(0), 0);
});

test("empty, oversized and cancelled files do not start decoding", async () => {
  const task = new AbortController();
  await assert.rejects(readLocalMusic({ size: 0 } as File, task.signal), MusicError);
  await assert.rejects(readLocalMusic({ size: maxMusicMB * 1024 * 1024 + 1 } as File, task.signal), MusicSizeError);
  task.abort();
  await assert.rejects(readLocalMusic({ size: 1 } as File, task.signal), { name: "AbortError" });
});
