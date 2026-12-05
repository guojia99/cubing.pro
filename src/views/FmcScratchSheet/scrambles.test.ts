import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { FmError } from "@/services/333-fm";
import { createScratchBatch, localDate, localIsoWeek, type DiagramRequest, type DiagramResult } from "./scrambles";

test("date helpers use local dates and ISO week years at year boundaries", () => {
  assert.equal(localDate(new Date(2026, 11, 5, 23, 59)), "2026-12-05");
  for (const [date, expected] of [
    [new Date(2026, 11, 5), { year: 2026, week: 49 }],
    [new Date(2021, 0, 1), { year: 2020, week: 53 }],
    [new Date(2018, 11, 31), { year: 2019, week: 1 }],
    [new Date(2023, 0, 2), { year: 2023, week: 1 }],
  ] as const) assert.deepEqual(localIsoWeek(date), expected);
});

class DiagramWorker {
  static instances: DiagramWorker[] = [];
  request?: DiagramRequest;
  terminated = false;
  onmessage?: (event: { data: DiagramResult }) => void;
  onerror?: () => void;
  onmessageerror?: () => void;
  constructor() { DiagramWorker.instances.push(this); }
  postMessage(request: DiagramRequest) { this.request = request; }
  terminate() { this.terminated = true; }
  finish(data: DiagramResult) { this.onmessage?.({ data }); }
}

const svg = '<svg xmlns="http://www.w3.org/2000/svg"><path fill="#ff0"/></svg>';

function installWorker(t: TestContext) {
  DiagramWorker.instances = [];
  const originalWorker = Object.getOwnPropertyDescriptor(globalThis, "Worker");
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "Worker", { configurable: true, value: DiagramWorker });
  Object.defineProperty(globalThis, "window", { configurable: true, value: { setTimeout, clearTimeout } });
  t.after(() => {
    if (originalWorker) Object.defineProperty(globalThis, "Worker", originalWorker);
    else Reflect.deleteProperty(globalThis, "Worker");
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
  });
}

test("random generation returns a local diagram and releases its worker", async t => {
  installWorker(t);
  const pending = createScratchBatch({ kind: "random" }, new AbortController().signal);
  const [worker] = DiagramWorker.instances;
  assert.deepEqual(worker.request, { kind: "random" });
  worker.finish({ kind: "success", diagrams: [{ scramble: "R U F2", svg }] });
  const batch = await pending;
  assert.equal(batch.source.kind, "random");
  assert.equal(batch.name, "csTimer 333fm");
  assert.equal(batch.scrambles[0].number, 1);
  assert.equal(batch.scrambles[0].scramble, "R U F2");
  assert.equal(decodeURIComponent(batch.scrambles[0].image.split(",")[1]), svg);
  assert.equal(worker.terminated, true);
});

test("all imported diagrams finish before a complete batch is returned", async t => {
  installWorker(t);
  t.mock.method(globalThis, "fetch", async () => Response.json({ name: "Weekly 2026-49", scrambles: [
    { id: 10, number: 1, scramble: "R" }, { id: 30, number: 3, scramble: "U" },
  ] }));
  let settled = false;
  const pending = createScratchBatch({ kind: "weekly", year: 2026, week: 49 }, new AbortController().signal);
  void pending.then(() => { settled = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(settled, false);
  const [worker] = DiagramWorker.instances;
  assert.deepEqual(worker.request, { kind: "draw", scrambles: ["R", "U"] });
  worker.finish({ kind: "success", diagrams: [{ scramble: "R", svg }, { scramble: "U", svg }] });
  const batch = await pending;
  assert.deepEqual(batch.scrambles.map(({ number }) => number), [1, 3]);
  assert.ok(batch.scrambles.every(({ image }) => image.startsWith("data:image/svg+xml,")));
  assert.equal(worker.terminated, true);
});

test("cancelling diagram generation terminates the worker", async t => {
  installWorker(t);
  const controller = new AbortController();
  const pending = createScratchBatch({ kind: "random" }, controller.signal);
  const [worker] = DiagramWorker.instances;
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  assert.equal(worker.terminated, true);
  const alreadyAborted = createScratchBatch({ kind: "random" }, controller.signal);
  await assert.rejects(alreadyAborted, { name: "AbortError" });
  assert.equal(DiagramWorker.instances.length, 1);
});

test("worker errors reject the complete import and release resources", async t => {
  installWorker(t);
  for (const fail of [
    (worker: DiagramWorker) => worker.finish({ kind: "error", code: "invalidData" }),
    (worker: DiagramWorker) => worker.onerror?.(),
    (worker: DiagramWorker) => worker.onmessageerror?.(),
  ]) {
    const pending = createScratchBatch({ kind: "random" }, new AbortController().signal);
    const worker = DiagramWorker.instances.at(-1)!;
    fail(worker);
    await assert.rejects(pending, error => error instanceof FmError);
    assert.equal(worker.terminated, true);
  }
});
