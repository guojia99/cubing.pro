import assert from "node:assert/strict";
import { test } from "node:test";
import { cloudSettings, DEFAULT_SETTINGS, parseSettings } from "./practice";

const items = [{ id: "barrel:odd" }, { id: "barrel:even" }];

test("CSP restores pre-timer preferences and keeps filtered-out but valid selections", () => {
  const legacy = {
    mode: "shapes", parity: "Odd", caseNameStyle: "translated", search: "桶/桶",
    selectedIds: ["barrel:odd", "gone", "barrel:even", "barrel:odd"],
  };
  assert.deepEqual(parseSettings(JSON.stringify(legacy), items), {
    ...DEFAULT_SETTINGS, ...legacy, selectedIds: new Set(items.map(item => item.id)),
  });
  assert.deepEqual(parseSettings('{"inspection":"true","holdMs":123,"selectedIds":false}', items), DEFAULT_SETTINGS);
});

test("CSP cloud settings only contain selection and timer preferences", () => {
  const local = {
    ...DEFAULT_SETTINGS, selectedIds: new Set([items[0].id]), holdMs: 550 as const, inspection: true,
    search: "private", proficiency: "mastered", timeMs: 5200, history: [{ scramble: "private" }],
  };
  const cloud = cloudSettings(local);
  assert.deepEqual(cloud, {
    version: 1, mode: "slices", parity: "all", caseNameStyle: "original",
    selectedIds: [items[0].id], holdMs: 550, inspection: true,
  });
  assert.deepEqual(parseSettings(JSON.stringify({ ...cloud, search: "private", history: local.history }), items, true), {
    ...DEFAULT_SETTINGS, selectedIds: local.selectedIds, holdMs: 550, inspection: true,
  });
});

test("CSP rejects missing, incompatible, and corrupt downloads instead of clearing local preferences", () => {
  const valid = cloudSettings(DEFAULT_SETTINGS);
  for (const raw of ["", "[]", "null", "{}", ...[
    { version: 2 }, { mode: "bad" }, { parity: "even" }, { caseNameStyle: 1 },
    { selectedIds: [42] }, { holdMs: 1000 }, { inspection: null },
  ].map(patch => JSON.stringify({ ...valid, ...patch }))]) {
    assert.throws(() => parseSettings(raw, items, true), { messageKey: "shared.error.backupFormat" });
  }
});
