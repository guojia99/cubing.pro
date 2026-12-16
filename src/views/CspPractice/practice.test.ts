import assert from "node:assert/strict";
import { test } from "node:test";
import { matchesCspName, translateCspCaseName } from "./caseNames";
import { cleanCustomNames, cloudSettings, DEFAULT_SETTINGS, parseSettings } from "./practice";

const items = [
  { id: "barrel:odd", shapeName: "Barrel / Barrel" },
  { id: "barrel:even", shapeName: "Barrel / Barrel" },
];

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

test("CSP reuses a layer name on either side and falls back to the site's language", () => {
  const names = { Barrel: "油桶" };
  assert.equal(translateCspCaseName("Barrel / Barrel", "zh-CN", names), "油桶 / 油桶");
  assert.equal(translateCspCaseName("Barrel / Square", "zh-CN", names), "油桶 / 方");
  assert.equal(translateCspCaseName("Kite / Barrel", "zh-CN", names), "风筝 / 油桶");
  assert.equal(translateCspCaseName("Kite / Barrel", "en-US", names), "Kite / 油桶");
  assert.equal(translateCspCaseName("2 Slices", "zh-CN", names), "中层转动 2 次");
  for (const search of ["barrel", "桶", "油桶", "风筝/油桶", "KITE/BARREL"]) {
    assert.ok(matchesCspName("Kite / Barrel", search, "zh-CN", names), search);
  }
  assert.ok(matchesCspName("Kite / Barrel", "L", "zh-CN", { Barrel: "L" }));
  assert.ok(!matchesCspName("Left Fist / Barrel", "L", "zh-CN", names));
});

test("CSP keeps only named catalog layers and preserves local names with older backups", () => {
  const names = cleanCustomNames({ Barrel: "  圆桶 ", Square: "方", history: "private", "Barrel / Barrel": "double" }, items);
  assert.deepEqual(names, { Barrel: "圆桶" });
  assert.deepEqual(cleanCustomNames({ Barrel: "   " }, items), {});
  const local = { ...DEFAULT_SETTINGS, customNames: names, search: "圆桶" };
  const old = JSON.stringify({ ...cloudSettings(DEFAULT_SETTINGS), customNames: undefined });
  assert.deepEqual(parseSettings(old, items, local), local);
  const reset = JSON.stringify(cloudSettings(DEFAULT_SETTINGS));
  assert.deepEqual(parseSettings(reset, items, local), { ...local, customNames: {} });
  const bad = JSON.stringify({ ...cloudSettings(local), customNames: { Barrel: 1 } });
  assert.deepEqual(parseSettings(bad, items).customNames, {});
});

test("CSP cloud settings only contain selection, layer names and timer preferences", () => {
  const local = {
    ...DEFAULT_SETTINGS, selectedIds: new Set([items[0].id]), holdMs: 550 as const, inspection: true,
    caseNameStyle: "custom" as const, customNames: { Barrel: "木桶" },
    search: "private", proficiency: "mastered", timeMs: 5200, history: [{ scramble: "private" }],
  };
  const cloud = cloudSettings(local);
  assert.deepEqual(cloud, {
    version: 1, mode: "slices", parity: "all", caseNameStyle: "custom", customNames: { Barrel: "木桶" },
    selectedIds: [items[0].id], holdMs: 550, inspection: true,
  });
  assert.deepEqual(parseSettings(JSON.stringify({ ...cloud, search: "private", history: local.history }), items, DEFAULT_SETTINGS), {
    ...DEFAULT_SETTINGS, selectedIds: local.selectedIds, holdMs: 550, inspection: true, caseNameStyle: "custom", customNames: { Barrel: "木桶" },
  });
});

test("CSP rejects missing, incompatible, and corrupt downloads instead of clearing local preferences", () => {
  const valid = cloudSettings(DEFAULT_SETTINGS);
  for (const raw of ["", "[]", "null", "{}", ...[
    { version: 2 }, { mode: "bad" }, { parity: "even" }, { caseNameStyle: 1 },
    { selectedIds: [42] }, { holdMs: 1000 }, { inspection: null },
    { customNames: [] }, { customNames: null }, { customNames: { Barrel: 4 } },
    { customNames: { Barrel: "x".repeat(33) } }, { customNames: { Barrel: "a\nb" } },
  ].map(patch => JSON.stringify({ ...valid, ...patch }))]) {
    assert.throws(() => parseSettings(raw, items, DEFAULT_SETTINGS), { messageKey: "shared.error.backupFormat" });
  }
});
