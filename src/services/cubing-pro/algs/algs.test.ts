import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { selectedFormula } from "@/views/Algs/utils/selectedFormula";
import { buildAlgsKey, setAlgsSelection } from "@/views/Algs/utils/storage";
import { cspPracticeKey, CSP_REVISION } from "./cspCatalog";
import { Request } from "../request";
import { getAlgCubeClass, hasStableCatalogIds, type AlgClassDetail, type AlgItem } from "./algs";

const groupId = "abcdef0123456789";
const solutionId = "0123456789abcdef";
const oldKey = "alg_class_cache_333_OLL";
const newKey = "alg_class_cache_v3_333_OLL";

function catalog(item: Partial<AlgItem> = {}): AlgClassDetail {
  return { name: "OLL", sets: [{ name: "S", groups: [{ name: "G", groupId, algs: [
    { name: "Case", algs: ["R", "", "U"], solutionIds: [solutionId, null, "bbbbbbbbbbbbbbbb"], ...item },
  ] }] }] };
}

test("catalog IDs are required on every group and nonempty move, including slots after an empty move", () => {
  assert.ok(hasStableCatalogIds(catalog()));
  assert.ok(hasStableCatalogIds(catalog({ algs: [], solutionIds: undefined })));
  for (const invalid of [undefined, null, "", solutionId.slice(1), `${solutionId}0`, solutionId.toUpperCase(), "g".repeat(16)]) {
    const data = catalog();
    data.sets.push({ name: "Other", groups: [{ name: "Other", groupId: invalid ?? undefined, algs: [] }] });
    assert.equal(hasStableCatalogIds(data), false);
    assert.equal(hasStableCatalogIds(catalog({ solutionIds: [solutionId, null, invalid ?? null] })), false);
  }
  for (const ids of [undefined, [], [solutionId, null], [solutionId, null, solutionId, solutionId]]) {
    assert.equal(hasStableCatalogIds(catalog({ solutionIds: ids })), false);
  }
});

function cacheFixture(t: TestContext, response = catalog()) {
  const entries = new Map<string, string>();
  const storage = {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => entries.set(key, value),
    removeItem: (key: string) => entries.delete(key),
  };
  for (const [key, value] of Object.entries({ localStorage: storage, window: { location: { hostname: "127.0.0.1" } } })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : Reflect.deleteProperty(globalThis, key));
  }
  const requests: string[] = [];
  const adapter = Request.defaults.adapter;
  Request.defaults.adapter = async config => {
    requests.push(`${config.method} ${config.url}`);
    return { data: response, status: 200, statusText: "OK", headers: {}, config };
  };
  t.after(() => { Request.defaults.adapter = adapter; });
  const seed = (key: string, data: unknown) => storage.setItem(key, JSON.stringify({ data, ts: Date.now() }));
  return { entries, seed, requests, response };
}

test("a legacy class entry is bypassed and removed only for the class saved in v3", async t => {
  const { entries, seed, requests, response } = cacheFixture(t);
  seed(oldKey, catalog({ solutionIds: undefined }));
  seed("alg_class_cache_222_CLL", {});
  assert.deepEqual(await getAlgCubeClass("333", "OLL"), response);
  assert.deepEqual(requests, ["get /public/algorithm/333/OLL"]);
  assert.deepEqual(JSON.parse(entries.get(newKey)!).data, response);
  assert.equal(entries.has(oldKey), false);
  assert.equal(entries.has("alg_class_cache_222_CLL"), true);
});

test("a malformed v3 entry is bypassed and replaced with fresh IDs", async t => {
  const { entries, seed, requests, response } = cacheFixture(t);
  for (const malformed of [catalog({ solutionIds: [solutionId] }), { sets: [{ groups: [null] }] }]) {
    seed(newKey, malformed);
    assert.deepEqual(await getAlgCubeClass("333", "OLL"), response);
    assert.deepEqual(JSON.parse(entries.get(newKey)!).data, response);
  }
  assert.deepEqual(requests, Array(2).fill("get /public/algorithm/333/OLL"));
});

test("a valid v3 entry is served without a request", async t => {
  const { seed, requests } = cacheFixture(t);
  const cached = { ...catalog(), name: "From cache" };
  seed(newKey, cached);
  assert.deepEqual(await getAlgCubeClass("333", "OLL"), cached);
  assert.deepEqual(requests, []);
});

test("CSP refreshes old and incomplete snapshots, accepts mixed lengths, and isolates archived responses", async t => {
  const item: AlgItem = {
    name: "Kite / Kite (Odd)", cspCaseNumber: 89, parity: "Odd", solutionZ2: [false, true],
    algs: ["/ / / / / / / /", "/ / / / / /"], scrambles: ["/ / / / / / / /", "/ / / / / /"], solutionIds: [solutionId, groupId],
  };
  const data = (revision: string, row = item): AlgClassDetail => ({
    name: "CSP", revision, sets: [{ name: "Cubeshape Parity", groups: [{ groupId, name: "6 Slices", algs: [row] }] }],
  });
  const current = data(CSP_REVISION);
  const { seed, requests } = cacheFixture(t, current);
  for (const cached of [data(""), data(CSP_REVISION, { ...item, solutionZ2: [false] })]) {
    seed("alg_class_cache_v3_sq1_CSP", cached);
    assert.deepEqual(await getAlgCubeClass("sq1", "CSP"), current);
  }
  seed("alg_class_cache_v3_sq1_CSP_legacy", data("legacy"));
  assert.deepEqual(await getAlgCubeClass("sq1", "CSP", "legacy"), data("legacy"));
  assert.deepEqual(await getAlgCubeClass("sq1", "CSP"), current);
  assert.deepEqual(requests, Array(2).fill("get /public/algorithm/sq1/CSP"));
});

test("CSP preferences follow the original setup and solution ID, with shortest first on fallback", t => {
  cacheFixture(t);
  const args = ["sq1", "CSP", "Cubeshape Parity", "2 Slices"] as const;
  const item: AlgItem = { name: "Barrel / Barrel (Even)", cspCaseNumber: 88, algs: ["/ / /", "/ /", "/ /"], solutionIds: [solutionId, groupId, "aaaaaaaaaaaaaaaa"] };
  const key = buildAlgsKey(...args, item.name);
  assert.equal(key, "sq1-CSP-Cubeshape_Parity-2_Slices-Barrel_/_Barrel_(Odd)");
  assert.equal(cspPracticeKey({ name: args[3] }, item), "fe3d17d03af293a0:cb1b60a94b85ef75");
  for (const stale of [undefined, "ffffffffffffffff"]) {
    setAlgsSelection(key, { source: "library", index: 0, solutionId: stale });
    assert.equal(selectedFormula(...args, item).selectedIdx, 1);
  }
  setAlgsSelection(key, { source: "library", index: 2, solutionId });
  assert.equal(selectedFormula(...args, item).selectedIdx, 0);
});

test("a response missing stable IDs can be displayed but does not populate v3 or remove legacy data", async t => {
  const { entries, seed, requests, response } = cacheFixture(t, catalog({ solutionIds: undefined }));
  seed(oldKey, response);
  assert.deepEqual(await getAlgCubeClass("333", "OLL"), response);
  assert.equal(entries.has(newKey), false);
  assert.equal(entries.has(oldKey), true);
  assert.deepEqual(requests, ["get /public/algorithm/333/OLL"]);
});


test("a v2 catalog is refreshed once for optional set IDs; ID-less responses still cache", async t => {
  const { seed, entries, requests } = cacheFixture(t);
  seed("alg_class_cache_v2_333_OLL", catalog());
  await getAlgCubeClass("333", "OLL");
  await getAlgCubeClass("333", "OLL");
  assert.equal(requests.length, 1);
  assert.equal(entries.has("alg_class_cache_v2_333_OLL"), false);
  assert.equal(entries.has(newKey), true);
});
