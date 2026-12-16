import assert from "node:assert/strict";
import { chromium } from "playwright";

// The two Barrel variants have different slice counts. Square only has an Odd case.
const groups = [
  [2, "Barrel / Barrel (Odd)", "/(3,3)/(3,0)"],
  [5, "Barrel / Barrel (Even)", "/(3,3)/(1,2)/(2,-2)/(-2,2)/(2,-2)"],
  [7, "Square / Square (Odd)", "/(3,3)/(1,2)/(2,-2)/(-2,2)/(-1,-2)/(-3,-3)/"],
].map(([count, name, reference]) => ({
  name: `${count} Slices`, algs: [{ name, algs: [], scrambles: [reference] }],
}));

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ locale: "zh-CN" });
  let catalog = groups;
  await page.route("**/public/algorithm/sq1/CSP*", (route) => route.fulfill({
    json: { name: "CSP", sets: [{ name: "Cubeshape Parity", groups: catalog }] },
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
  const inspect = async (expected) => {
    await button("查看打乱").click();
    const dialog = page.getByRole("dialog");
    await dialog.getByText(expected, { exact: true }).waitFor();
    await checkDiagram(dialog);
    await dialog.getByRole("button").click();
    await dialog.waitFor({ state: "hidden" });
  };

  await selected(0, 3);
  await checkDiagram(page);
  await choose("奇数");
  await selected(0, 2);
  assert.equal(await page.getByRole("checkbox", { name: "5 Slices" }).count(), 0);
  await page.getByText("2 Slices", { exact: true }).first().click();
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
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press("Space");
  await page.locator(".fp-timer-running").waitFor();
  assert.equal(await page.locator("code").textContent(), firstScramble);
  await page.keyboard.press("Space");
  await page.locator("code").filter({ hasNotText: firstScramble }).waitFor();
  await inspect("Barrel / Barrel (Even)");

  await choose("按上下层形态");
  await selected(1, 1);
  await checkDiagram(page);
  assert.equal(await page.getByText("Square / Square", { exact: true }).count(), 0);
  await choose("奇数");
  await selected(1, 2);
  assert.ok(await button("重做本题").isDisabled());
  await choose("译名");
  await page.getByRole("searchbox").fill("桶/桶");
  await button("反选").click();
  await selected(0, 2);
  await page.getByText("桶 / 桶", { exact: true }).click();
  await button("新打乱").click();
  await inspect("桶 / 桶 (奇)");
  await button("重做本题").click();
  await inspect("桶 / 桶 (奇)");

  // A failed catalog load must not erase the selection, including the hidden Even case.
  catalog = [{ name: "2 Slices", algs: [] }];
  await page.reload();
  await page.getByRole("alert").filter({ hasText: "CSP case 加载失败" }).waitFor();
  catalog = groups;
  await page.reload();
  await selected(1, 2);
  for (const name of ["按上下层形态", "奇数", "译名"]) {
    assert.ok(await page.getByRole("radio", { name, exact: true }).isChecked());
  }
  assert.equal(await page.getByRole("searchbox").inputValue(), "桶/桶");
  assert.ok(await page.getByRole("checkbox", { name: "桶 / 桶" }).isChecked());
  assert.ok(await button("重做本题").isDisabled());
  assert.ok(await button("查看打乱").isDisabled());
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
} finally {
  await browser.close();
}
