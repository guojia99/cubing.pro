import assert from "node:assert/strict";
import { test } from "node:test";
import { cspPracticeKey } from "@/services/cubing-pro/algs/cspCatalog";
import { buildFormulaKey } from "@/services/cubing-pro/algs/formulaPracticeSelection";
import { formulaKey } from "@/views/Algs/components/formulaPracticeTimer";
import { legacyFormulaKey } from "@/views/Algs/utils/formulaPracticeCases";
import { buildAlgsKey } from "@/views/Algs/utils/storage";
import { compareCspShapes, layerGroup, matchesCspName, translateCspCaseName } from "./caseNames";
import { cleanCustomNames, cloudSettings, cspProficiencyStats, DEFAULT_SETTINGS, filterPracticeItems, parseSettings } from "./practice";

const items = [
  { id: "barrel:odd", shapeName: "Barrel / Barrel" },
  { id: "barrel:even", shapeName: "Barrel / Barrel" },
];

test("moving 3-2-1 Even to five slices retains its practice history, filters and custom formulas", () => {
  const group = { groupId: "18bda512100c0d28", name: "5 Slices" };
  const alg = { caseId: "706f29003a5ab9f7", name: "3-2-1 / Parallel Edges (Even)", algs: [] };
  const setName = "Cubeshape Parity";
  const item = { setName, groupName: group.name, alg };
  assert.equal(cspPracticeKey(group, alg), "0df59dc493621cb8:706f29003a5ab9f7");
  assert.equal(cspPracticeKey(group, { name: "Other" }), `${group.groupId}:Other`);
  const previous = buildFormulaKey(setName, "4 Slices", alg.name);
  assert.equal(formulaKey(item), previous);
  assert.equal(legacyFormulaKey(item), previous);
  assert.equal(buildAlgsKey("sq1", "CSP", setName, group.name, alg.name), buildAlgsKey("sq1", "CSP", setName, "4 Slices", alg.name));
  assert.equal(buildFormulaKey(setName, group.name, "Other"), `${setName}:5 Slices:Other`);
});

test("CSP counts the latest rating once per in-scope ID and separates one star from unrated", () => {
  const odd = { ...items[0], variant: "Odd" } as const;
  const even = { ...items[1], variant: "Even" } as const;
  const levels = { [odd.id]: "unknown", gone: "skilled" } as const;
  const stats = cspProficiencyStats([odd, even, odd], levels);
  assert.equal(stats.total, 2);
  assert.equal(stats.rated, 1);
  assert.deepEqual(stats.rows.filter(row => row.items.length), [
    { level: "unknown", items: [odd], odd: 1, even: 0 },
    { level: "unrated", items: [even], odd: 0, even: 1 },
  ]);
  const selected = cspProficiencyStats([even], { ...levels, [even.id]: "mastered" });
  assert.equal(selected.total, 1);
  assert.equal(selected.rated, 1);
  assert.deepEqual(selected.rows.filter(row => row.items.length), [{ level: "mastered", items: [even], odd: 0, even: 1 }]);
  assert.equal(cspProficiencyStats([], levels).rated, 0);
});

test("CSP restores pre-timer preferences and keeps filtered-out but valid selections", () => {
  const legacy = {
    mode: "shapes", parity: "Odd", caseNameStyle: "translated", search: "桶/桶",
    selectedIds: ["barrel:odd", "gone", "barrel:even", "barrel:odd"],
  };
  assert.deepEqual(parseSettings(JSON.stringify(legacy), items), {
    ...DEFAULT_SETTINGS, ...legacy, selectedIds: new Set(items.map(item => item.id)),
  });
  const settings = parseSettings(JSON.stringify({ version: 1, mode: "slices", parity: "all", selectedIds: [] }), items);
  assert.equal(settings.showScramblePreview, true);
  assert.equal(settings.scramblePreviewScale, 100);
  assert.equal(settings.showParity, true);
  assert.deepEqual(parseSettings('{"inspection":"true","holdMs":123,"selectedIds":false}', items), DEFAULT_SETTINGS);
});

test("CSP preserves preview size while hidden and handles old or malformed sizes without losing selections", () => {
  const local = { ...DEFAULT_SETTINGS, selectedIds: new Set([items[0].id]), showScramblePreview: false, scramblePreviewScale: 160 };
  const backup = (scramblePreviewScale: unknown) => JSON.stringify({ ...cloudSettings(local), scramblePreviewScale });
  for (const scale of [50, 160, 200, 210, 400]) {
    assert.deepEqual(parseSettings(backup(scale), items, DEFAULT_SETTINGS), { ...local, scramblePreviewScale: scale });
  }
  const fallback = { ...local, scramblePreviewScale: 100 };
  assert.deepEqual(parseSettings(backup(undefined), items, local), fallback);
  for (const scale of [null, "100", 40, 105, 410]) {
    assert.deepEqual(parseSettings(backup(scale), items), fallback);
    assert.throws(() => parseSettings(backup(scale), items, local), { messageKey: "shared.error.backupFormat" });
  }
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

test("CSP matches any chosen shape on either layer exactly once, within the active parity", () => {
  const cases = [
    { shapeName: "Barrel / Barrel", variant: "Even" },
    { shapeName: "Barrel / Square", variant: "Odd" },
    { shapeName: "Kite / Barrel", variant: "Odd" },
    { shapeName: "Scallop / Kite", variant: "Even" },
    { shapeName: "6-2 / Star", variant: "Even" },
    { shapeName: "6 / Parallel Edges", variant: "Odd" },
  ] as const;
  const scope = { mode: "shapes" as const, parity: "all" as const, layerFilters: ["Barrel", "Kite"] };
  assert.deepEqual(filterPracticeItems(cases, scope), cases.slice(0, 4));
  assert.deepEqual(filterPracticeItems(cases, { ...scope, parity: "Odd" }), cases.slice(1, 3));
  assert.deepEqual(filterPracticeItems(cases, { ...scope, layerFilters: ["6"] }), [cases[5]]);
  assert.deepEqual(filterPracticeItems(cases, { ...scope, layerFilters: [] }), cases);
  assert.deepEqual(filterPracticeItems(cases, { ...scope, mode: "slices" }), cases);
});

test("CSP restores valid layer IDs once and leaves older backups unfiltered", () => {
  const local = { ...DEFAULT_SETTINGS, layerFilters: ["Barrel"] };
  const backup = cloudSettings(local);
  const raw = JSON.stringify({ ...backup, layerFilters: ["gone", "Barrel", "Barrel", "桶"] });
  assert.deepEqual(parseSettings(raw, items).layerFilters, ["Barrel"]);
  assert.deepEqual(parseSettings(raw, items, DEFAULT_SETTINGS).layerFilters, ["Barrel"]);
  assert.deepEqual(parseSettings(JSON.stringify({ ...backup, layerFilters: undefined }), items, local).layerFilters, []);
});

test("CSP cloud settings only contain selection, layer names and timer preferences", () => {
  const local = {
    ...DEFAULT_SETTINGS, selectedIds: new Set([items[0].id]), holdMs: 550 as const, inspection: true, scramblePreviewScale: 150,
    caseNameStyle: "custom" as const, customNames: { Barrel: "木桶" }, layerFilters: ["Barrel"],
    search: "private", proficiency: "mastered", timeMs: 5200, history: [{ scramble: "private" }],
  };
  const cloud = cloudSettings(local);
  assert.deepEqual(cloud, {
    version: 1, mode: "slices", parity: "all", caseNameStyle: "custom", customNames: { Barrel: "木桶" },
    selectedIds: [items[0].id], layerFilters: ["Barrel"], holdMs: 550, inspection: true,
    showScramblePreview: true, scramblePreviewScale: 150, showParity: true,
  });
  assert.deepEqual(parseSettings(JSON.stringify({ ...cloud, search: "private", history: local.history }), items, DEFAULT_SETTINGS), {
    ...DEFAULT_SETTINGS, selectedIds: local.selectedIds, holdMs: 550, inspection: true, scramblePreviewScale: 150,
    caseNameStyle: "custom", customNames: { Barrel: "木桶" }, layerFilters: ["Barrel"],
  });
});

test("CSP rejects missing, incompatible, and corrupt downloads instead of clearing local preferences", () => {
  const valid = cloudSettings(DEFAULT_SETTINGS);
  for (const raw of ["", "[]", "null", "{}", ...[
    { version: 2 }, { mode: "bad" }, { parity: "even" }, { caseNameStyle: 1 },
    { selectedIds: [42] }, { holdMs: 1000 }, { inspection: null },
    { layerFilters: [false] }, { layerFilters: {} },
    { customNames: [] }, { customNames: null }, { customNames: { Barrel: 4 } },
    { customNames: { Barrel: "x".repeat(33) } }, { customNames: { Barrel: "a\nb" } },
  ].map(patch => JSON.stringify({ ...valid, ...patch }))]) {
    assert.throws(() => parseSettings(raw, items, DEFAULT_SETTINGS), { messageKey: "shared.error.backupFormat" });
  }
});

test("CSP sorts compatible layer families together and keeps future shapes accessible", () => {
  const shapes = ["Kite", "Star", "Right 4-2", "8", "Perpendicular Edges", "4-4", "Paired Edges", "Left Fist", "New", "Parallel Edges"];
  assert.deepEqual(shapes.sort(compareCspShapes), ["Paired Edges", "Parallel Edges", "Perpendicular Edges", "Right 4-2",
    "Star", "4-4", "8", "Left Fist", "Kite", "New"]);
  assert.deepEqual(shapes.map(layerGroup), [0, 0, 0, 0, 1, 1, 1, 2, 2, 3]);
  assert.ok(compareCspShapes("6 / Parallel Edges", "6 / Perpendicular Edges") < 0);
});
