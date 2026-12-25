import assert from "node:assert/strict";
import { chromium } from "playwright";
import { cspCatalog, groupsFor, playCspMoves, solvesCsp } from "./catalog.browser.mjs";

// Deliberately include only the Odd branch for Square in the filter tests.
const groups = groupsFor([88, "Even"], [88, "Odd"], [90, "Odd"]);

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ locale: "zh-CN" });
  let catalog = groups;
  const reloadCatalog = async () => {
    await page.evaluate(() => localStorage.removeItem("alg_class_cache_v3_sq1_CSP"));
    await page.reload();
  };
  await page.route("**/public/algorithm/sq1/CSP*", (route) => route.fulfill({
    json: cspCatalog(catalog),
  }));
  await page.goto(`${process.env.ALGS_TEST_URL ?? "http://127.0.0.1:3000"}/tools/csp-practice/`);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const choose = (name) => page.getByRole("radiogroup").getByText(name, { exact: true }).click();
  const selected = (count, total) => page.getByText(`已选 ${count}/${total} 个 case`, { exact: true }).waitFor();
  const checkDiagram = async (container) => {
    const svg = container.locator(".puzzle-diagram svg").first();
    await svg.waitFor();
    const colors = await svg.locator("path[data-sid]").evaluateAll((paths) =>
      [...new Set(paths.map((path) => `${getComputedStyle(path).fill} / ${getComputedStyle(path).stroke}`))]);
    assert.deepEqual(colors, ["rgb(255, 255, 255) / rgb(0, 0, 0)"]);
  };
  const inspect = async (expected, previousScramble) => {
    await button(previousScramble ? "上题打乱" : "本题打乱").click();
    const dialog = page.getByRole("dialog");
    await dialog.getByText(expected, { exact: true }).waitFor();
    if (previousScramble) assert.equal(await dialog.locator("code").first().textContent(), previousScramble);
    await checkDiagram(dialog);
    await dialog.getByRole("button").click();
    await dialog.waitFor({ state: "hidden" });
  };

  await selected(0, 3);
  await checkDiagram(page);
  await choose("奇数");
  await selected(0, 2);
  assert.equal(await page.getByRole("checkbox", { name: "2 Slices" }).count(), 0);
  await page.getByText("5 Slices", { exact: true }).first().click();
  await selected(1, 2);
  await choose("偶数");
  await selected(0, 1);
  assert.ok(await button("新打乱").isDisabled());
  await button("全选").click();
  await selected(1, 1);
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press("Space");
  await inspect("Barrel / Barrel (Even)");
  const firstScramble = await page.locator("code").textContent();
  // With both variants selected, finishing Even must advance to Odd.
  await choose("全部");
  await selected(2, 3);
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press("Space");
  await page.locator(".fp-timer-running").waitFor();
  assert.equal(await page.locator("code").textContent(), firstScramble);
  await page.keyboard.press("Space");
  await page.locator("code").filter({ hasNotText: firstScramble }).waitFor();
  await inspect("Barrel / Barrel (Odd)");
  assert.equal(await page.locator(".csp-actions").getByRole("button", { name: "重做上题", exact: true }).count(), 0);
  assert.equal(await page.locator(".csp-results").getByRole("button", { name: "重做上题", exact: true }).count(), 1);
  await button("重做上题").click();
  await inspect("Barrel / Barrel (Even)");
  assert.equal(await page.locator(".csp-setup code").textContent(), firstScramble);

  await choose("偶数");
  await choose("按上下层形态");
  await selected(1, 1);
  await checkDiagram(page);
  assert.equal(await page.getByText("Square / Square", { exact: true }).count(), 0);
  await choose("奇数");
  await selected(1, 2);
  assert.equal(await button("重做上题").count(), 0);
  await choose("译名");
  await page.getByRole("searchbox").fill("桶/桶");
  await button("反选").click();
  await selected(0, 2);
  await page.getByText("桶 / 桶", { exact: true }).click();
  await button("新打乱").click();
  await inspect("桶 / 桶 (奇)");
  assert.equal(await button("重做上题").count(), 0, "Repeat belongs to the previous saved result, not the current unsolved question");
  await inspect("桶 / 桶 (偶)", firstScramble);

  // A failed catalog load must not erase the selection, including the hidden Even case.
  catalog = [{ name: "2 Slices", algs: [] }];
  await reloadCatalog();
  await page.getByRole("alert").filter({ hasText: "CSP case 加载失败" }).first().waitFor();
  await inspect("Barrel / Barrel (Even)", firstScramble);
  catalog = groups;
  await page.reload();
  await selected(1, 2);
  for (const name of ["按上下层形态", "奇数", "译名"]) {
    assert.ok(await page.getByRole("radio", { name, exact: true }).isChecked());
  }
  assert.equal(await page.getByRole("searchbox").inputValue(), "桶/桶");
  assert.ok(await page.getByRole("checkbox", { name: "桶 / 桶" }).isChecked());
  assert.equal(await button("重做上题").count(), 0);
  assert.ok(await button("本题打乱").isDisabled());
  await inspect("桶 / 桶 (偶)", firstScramble);
  assert.ok(await button("本题打乱").isDisabled());
  await button("新打乱").click();
  await inspect("桶 / 桶 (奇)");
  await choose("全部");
  await selected(1, 2);
  await choose("按中层转动次数");
  await selected(2, 3);
  await choose("偶数");
  await button("全不选").click();
  await choose("全部");
  await selected(1, 3);
  assert.ok(await page.getByRole("checkbox", { name: "桶 / 桶 (奇)" }).isChecked());
  await button("全不选").click();
  await selected(0, 3);
  await page.reload();
  await selected(0, 3);
  assert.ok(await button("新打乱").isDisabled());
  console.log("PASS CSP parity, filtered selection, saved preferences, new scrambles, Space and repeat");

  catalog = groupsFor([88, "Even"], [88, "Odd"], [90, "Odd"], [75, "Even"], [21, "Odd"]);
  await reloadCatalog();
  await selected(0, 5);
  await choose("奇数");
  await choose("自定义");
  const editor = page.getByRole("dialog", { name: "自定义形态名称" });
  await editor.waitFor();
  // Each layer gets exactly one input, even those hidden by a parity filter.
  assert.equal(await editor.getByRole("textbox").count(), 3);
  await editor.getByRole("searchbox").fill("桶");
  const barrel = editor.getByRole("textbox", { name: "Barrel", exact: true });
  await barrel.fill("  木桶  ");
  await button("保存").click();
  await editor.waitFor({ state: "hidden" });
  await choose("全部");
  await choose("按上下层形态");
  await page.getByRole("searchbox").fill("木桶");
  for (const label of ["木桶 / 木桶", "木桶 / 方", "贝壳 / 木桶"]) {
    await page.getByText(label, { exact: true }).waitFor();
  }
  await choose("原ID");
  await page.getByText("Barrel / Square", { exact: true }).waitFor();
  await choose("译名");
  await page.getByText("桶 / 方", { exact: true }).waitFor();
  await choose("自定义");
  await button("自定义形态名称").click();
  assert.equal(await barrel.inputValue(), "木桶");
  await button("重置").click();
  assert.equal(await barrel.inputValue(), "");
  await button("取消").click();
  await editor.waitFor({ state: "hidden" });
  await page.reload();
  await page.getByText("木桶 / 木桶", { exact: true }).waitFor();
  await button("自定义形态名称").click();
  await barrel.clear();
  await button("保存").click();
  await editor.waitFor({ state: "hidden" });
  await page.getByRole("searchbox").clear();
  await page.getByText("桶 / 方", { exact: true }).waitFor();
  console.log("PASS one name per layer, shared across both positions, filtering, switching styles, cancel, reload and clear");

  // Layer filters scope practice without overwriting cases selected outside their union.
  await selected(0, 4);
  await page.getByText("方 / 方", { exact: true }).click();
  await button("桶").click();
  await selected(0, 3);
  assert.equal(await page.getByRole("checkbox").count(), 3);
  assert.ok(await button("新打乱").isDisabled());
  await button("全选").click();
  await selected(3, 3);
  await button("方").press("Space");
  await selected(4, 4);
  assert.equal(await page.getByRole("checkbox").count(), 4);
  assert.equal(await page.getByText("桶 / 方", { exact: true }).count(), 1);
  assert.ok(await button("本题打乱").isDisabled());
  await choose("原ID");
  await page.reload();
  await selected(4, 4);
  for (const layer of ["Barrel", "Square"]) assert.equal(await button(layer).getAttribute("aria-pressed"), "true");
  await button("Barrel").click();
  await selected(2, 2);
  await page.getByRole("searchbox").fill("桶");
  await button("反选").click();
  await selected(1, 2);
  await page.getByRole("searchbox").clear();
  await button("新打乱").click();
  await inspect("Square / Square (Odd)");
  await button("Barrel").click();
  await button("Square").click();
  await selected(2, 3);
  assert.equal(await button("重做上题").count(), 1);
  await choose("偶数");
  await selected(2, 2);
  await button("Scallop").click();
  await button("Barrel").click();
  await selected(1, 1);
  assert.equal(await button("重做上题").count(), 0);
  await choose("奇数");
  await selected(0, 0);
  assert.ok(await button("新打乱").isDisabled());
  await choose("全部");
  await choose("按中层转动次数");
  await selected(4, 5);
  await choose("按上下层形态");
  await selected(1, 1);
  await button("取消形态筛选").click();
  await selected(3, 4);
  await button("重做上题").waitFor();
  console.log("PASS layer union, keyboard, search, parity, selection, draw and repeat scope, persistence and slice mode");

  // Include more than eight layers so that selecting all must reach collapsed tiles.
  catalog.push(...groupsFor([11, "Odd"], [42, "Odd"], [2, "Odd"]));
  await reloadCatalog();
  await selected(3, 7);
  const layers = page.getByRole("group", { name: "上层或下层包含任一形态（可多选）" });
  const selectAllLayers = layers.getByText("全选", { exact: true });
  const clearLayers = layers.getByText("取消", { exact: true });
  assert.ok(await clearLayers.isDisabled());
  assert.equal(await layers.locator("button[aria-pressed]").count(), 8);
  await selectAllLayers.click();
  await selected(3, 7);
  assert.ok(await selectAllLayers.isDisabled());
  await button("展开全部").click();
  assert.equal(await layers.getByRole("button", { pressed: true }).count(), 9);
  const tiles = layers.locator("button[aria-pressed]");
  assert.deepEqual(await tiles.evaluateAll(nodes => nodes.map(node => node.title)),
    ["Star", "7-1", "Left Pawn", "Shield", "Barrel", "Kite", "Muffin", "Scallop", "Square"]);
  assert.ok(await tiles.first().locator('[aria-hidden="true"]').first().evaluate(node => node.getBoundingClientRect().width >= 48));
  await button("Square").click();
  assert.ok(await selectAllLayers.isEnabled());
  await clearLayers.click();
  assert.ok(await clearLayers.isDisabled());
  assert.equal(await layers.getByRole("button", { pressed: true }).count(), 0);
  await selected(3, 7);
  console.log("PASS select and clear all shapes, including collapsed tiles, without changing case selection");

  // The 3-1-2 paired-edge trace needs a +1 correction at the default starts.
  catalog = groupsFor([31, "Odd"], [31, "Even"]);
  const paired = catalog[0].algs;
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await selected(0, 2);
  const dialog = page.getByRole("dialog");
  for (const item of paired) {
    const label = item.name.endsWith("(Odd)") ? "奇" : "偶";
    await choose(`${label}数`);
    await selected(0, 1);
    await button("全选").click();
    await button("新打乱").click();
    await page.locator(`.csp-timer-overlay [aria-label="奇偶性: ${label}"]`).waitFor();
    await button("本题打乱").click();
    await dialog.getByText(item.name, { exact: true }).waitFor();
    const scramble = await dialog.locator("code").first().textContent();
    const answers = dialog.getByRole("group", { name: "参考答案" });
    assert.equal(await answers.locator("code:visible").count(), 1);
    await answers.locator("summary").click();
    const moves = await answers.locator("code:visible").allTextContents();
    assert.equal(moves.length, item.algs.length);
    for (const answer of moves) assert.ok(solvesCsp(playCspMoves(scramble), answer), answer);
    await dialog.getByRole("button").click();
    await dialog.waitFor({ state: "hidden" });
    await button("奇偶推导").click();
    const total = dialog.locator(".csp-trace-total");
    const result = await total.locator(":scope > strong").textContent();
    assert.ok(result.includes(" + 1 = ") && result.endsWith(`(${label})`), result);
    assert.doesNotMatch(await total.locator(":scope > div").textContent(), /奇|偶/);
    await dialog.getByRole("button").click();
    await dialog.waitFor({ state: "hidden" });
  }
  console.log("PASS 3-1-2 paired-edge Odd and Even overlays, trace corrections and grip-adjusted answers");
} finally {
  await browser.close();
}
