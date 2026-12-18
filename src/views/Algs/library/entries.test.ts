import test from "node:test";
import assert from "node:assert/strict";
import { blank, copy, fingerprint, legacy, matches, parseBackup, preview } from "./entries";

const entry = {
  id: crypto.randomUUID(),
  data: { ...blank(), title: "右手", solutions: ["U R U'", "F2 L"], tags: ["PLL"], setup: "D U2", notes: "private" },
};
test("legacy setup stays unknown; explicit solved and initial AUF are distinct", () => {
  const old = legacy("algs_custom_333-PLL-T", JSON.stringify(["U R U'"]));
  assert.equal(old?.data.setup, null);
  assert.deepEqual(old?.data.solutions, ["U R U'"]);
  assert.notEqual(fingerprint({ ...entry.data, setup: null }), fingerprint({ ...entry.data, setup: "" }));
  assert.equal(legacy("algs_custom_333-invalid", "broken"), undefined);
  for (const q of ["右", "pll", "d u", "F2", "U R"]) assert.equal(matches(entry.data, q), true);
  assert.equal(matches(entry.data, "private"), false);
});
test("conflict retains cloud revision and retries find equal content regardless of id", () => {
  const cloud = { ...entry, revision: "old", data: { ...entry.data, notes: "other" } };
  const [conflict] = preview([entry], [cloud]);
  assert.equal(conflict.remote?.revision, "old");
  assert.equal(conflict.same, undefined);
  const retry = { ...entry, id: crypto.randomUUID() };
  assert.equal(preview([entry], [cloud, retry])[0].same, retry);
  assert.deepEqual(parseBackup(JSON.stringify({ version: 1, items: [{ ...entry, revision: "old" }] })), [entry]);
  assert.throws(() =>
    parseBackup(JSON.stringify({ version: 1, items: [{ ...entry, data: { ...entry.data, solutions: [] } }] })),
  );
  const snapshot = copy(entry);
  assert.notEqual(snapshot.id, entry.id);
  assert.equal(snapshot.data.notes, "");
});
