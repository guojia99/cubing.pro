import assert from "node:assert/strict";
import { chromium } from "playwright";

const url = `${process.env.ALGS_TEST_URL ?? "http://127.0.0.1:3000"}/tools/csp-practice/`;
const groups = [
  [2, "Odd", "/(3,3)/(3,0)"],
  [5, "Even", "/(3,3)/(1,2)/(2,-2)/(-2,2)/(2,-2)"],
].map(([count, parity, reference]) => ({
  groupId: `g${count}`, name: `${count} Slices`,
  algs: [{ caseId: parity, name: `Barrel / Barrel (${parity})`, algs: [`answer ${parity}`], scrambles: [reference] }],
}));
const catalog = { name: "CSP", sets: [{ name: "Cubeshape Parity", groups }] };
const browser = await chromium.launch();
const errors = [];
const writes = [];
const cloud = { version: 1, mode: "shapes", parity: "Odd", selectedIds: ["g2:Odd"], caseNameStyle: "translated", holdMs: 300, inspection: true };
const isConfig = res => res.url().endsWith("/user/kv/csp_practice_config");
let reads = 0;
let backup;
let delayRead;
try {
  const page = await browser.newPage({ locale: "zh-CN", hasTouch: true });
  page.setDefaultTimeout(12000);
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", async route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path.endsWith("/public/algorithm/sq1/CSP")) return route.fulfill({ json: catalog });
    // Keep the mock account and every API write inside this test, including on static builds.
    if (!path.includes("/cube-api/") && !req.headers().authorization) return route.continue();
    let data = {};
    if (req.method() === "POST") writes.push({ path, body: req.postDataJSON() });
    if (path.endsWith("/auth/current")) data = { id: 123, name: "Tester" };
    if (isConfig(req)) {
      reads++;
      await delayRead;
      if (!backup) return route.fulfill({ status: 404, json: { code: "NOT_FOUND" } });
      data = { value: JSON.stringify(backup) };
    }
    return route.fulfill({ json: { code: "OK", data } });
  });
  const button = name => page.getByRole("button", { name, exact: true });
  const choose = name => page.getByRole("radiogroup").getByText(name, { exact: true }).click();
  const dialog = page.locator(".csp-dialog");
  const close = async () => {
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
  };
  const ready = page.locator('.fp-timer-ready[aria-disabled="false"]');
  const history = n => button(`练习记录 ${n}`);
  const setup = page.locator(".csp-setup code");
  const results = page.locator(".csp-results");
  const time = page.locator("#fp-manual-time");
  await page.goto(url);
  await page.getByText("已选 0/2 个 case").waitFor();
  await button("计时器选项").click();
  await dialog.getByText("登录后可同步练习配置到云端").waitFor();
  assert.equal(await button("上传").count(), 0);
  await close();
  await choose("偶数");
  await button("全选").click();
  await button("全屏").click();
  await page.waitForFunction(() => document.fullscreenElement === document.documentElement);
  await ready.waitFor();
  const scramble = await setup.textContent();
  assert.equal(await page.locator(".csp-setup").textContent(), scramble);
  await page.keyboard.press("Space");
  await page.locator(".fp-timer-running").waitFor();
  await page.keyboard.press("Space");
  await history(1).waitFor();
  await ready.waitFor();
  assert.notEqual(await setup.textContent(), scramble);
  await results.getByText("Barrel / Barrel (Even)").waitFor();
  await button("熟练").click();
  await page.locator(".fp-timer:focus").waitFor();
  await page.keyboard.press("Space");
  await page.locator(".fp-timer-running").waitFor();
  await page.keyboard.press("Escape");
  await ready.waitFor();
  await history(1).click();
  await dialog.locator("summary").click();
  assert.equal(await dialog.locator("code").textContent(), scramble);
  await dialog.getByText("answer Even").waitFor();
  assert.equal(await dialog.getByRole("button", { name: "熟练", exact: true }).getAttribute("aria-pressed"), "true");
  await close();
  await button("退出全屏").click();
  await page.waitForFunction(() => !document.fullscreenElement);
  await ready.waitFor();
  assert.equal(await page.locator(".csp-setup").textContent(), await setup.textContent());
  console.log("PASS fullscreen solve, automatic draw, rating focus, cancellation, nested history and exact case details");

  await button("手动输入成绩").click();
  for (let n = 2; n <= 13; n++) {
    await time.fill("1234");
    await time.press("Enter");
    await history(n).waitFor();
  }
  const resultCenters = await Promise.all(["上次成绩", "12.34", "ao5 12.34", "ao12 12.34"].map(async label => {
    const { y, height } = await results.getByText(label, { exact: true }).first().boundingBox();
    return y + height / 2;
  }));
  assert.ok(Math.max(...resultCenters) - Math.min(...resultCenters) <= 1, "Result labels and times should be vertically centered");
  await history(13).click();
  assert.equal(await dialog.locator("summary").count(), 12);
  await button("下一页").click();
  await dialog.getByText("第 2 / 2 页 · 共 13 条").waitFor();
  await button("删除记录").click();
  await button("确认").click();
  await dialog.getByText("共 12 条").waitFor();
  await close();
  await history(12).waitFor();
  console.log("PASS manual times, ao5/ao12, pagination, confirmed deletion and last-page recovery");

  assert.equal(reads, 0);
  await page.evaluate(() => localStorage.setItem("authToken_cubing_pro", JSON.stringify({ token: "mock" })));
  const missing = page.waitForResponse(isConfig);
  await page.reload();
  assert.equal((await missing).status(), 404);
  await history(12).waitFor();
  assert.equal(reads, 1);
  assert.ok(await page.getByRole("radio", { name: "偶数", exact: true }).isChecked());
  assert.equal(await button("熟练").getAttribute("aria-pressed"), "true");
  await choose("自定义");
  await page.getByRole("textbox", { name: "Barrel" }).fill("木桶");
  await button("保存").click();
  await results.getByText("木桶 / 木桶 (偶)").waitFor();
  await button("新打乱").click();
  await ready.waitFor();
  await button("查看打乱").click();
  await dialog.getByText("木桶 / 木桶 (偶)").waitFor();
  await dialog.getByRole("button").click();
  await history(12).click();
  await dialog.locator("summary").first().getByText("木桶 / 木桶 (偶)").waitFor();
  await dialog.locator('[data-part="close-trigger"]').click();
  await choose("按上下层形态");
  await button("木桶").click();
  await page.getByRole("searchbox").fill("barrel");
  await button("计时器选项").click();
  await button("上传").waitFor();
  assert.deepEqual(writes, []);
  const upload = page.waitForResponse(res => res.url().endsWith("/user/kv/") && res.request().method() === "POST");
  await button("上传").click();
  await upload;
  assert.equal(writes.length, 1);
  const { value, ...metadata } = writes[0].body;
  assert.deepEqual(metadata, { key: "csp_practice_config", type: 3 });
  assert.deepEqual(JSON.parse(value), {
    version: 1, mode: "shapes", parity: "Even", selectedIds: ["g5:Even"], caseNameStyle: "custom",
    customNames: { Barrel: "木桶" }, layerFilters: ["Barrel"], holdMs: 0, inspection: false,
  });
  assert.equal(reads, 1);
  backup = cloud;
  await button("下载").click();
  await dialog.locator('input[type="checkbox"]:checked').waitFor({ state: "attached" });
  assert.equal(await dialog.getByRole("combobox").inputValue(), "300");
  await close();
  assert.equal(await page.getByRole("searchbox").inputValue(), "barrel");
  assert.equal(await button("桶").getAttribute("aria-pressed"), "false");
  await results.getByText("桶 / 桶 (偶)").waitFor();
  await history(12).waitFor();
  assert.equal(reads, 2);
  await choose("自定义");
  await results.getByText("木桶 / 木桶 (偶)").waitFor();
  backup = { ...cloud, caseNameStyle: "custom", customNames: { Barrel: "油桶" }, layerFilters: ["Barrel"] };
  await page.reload();
  await results.getByText("油桶 / 油桶 (偶)").waitFor();
  assert.equal(await button("油桶").getAttribute("aria-pressed"), "true");
  assert.equal(reads, 3);
  assert.equal(await page.getByRole("searchbox").inputValue(), "barrel");
  await page.getByText("已选 1/1 个 case").waitFor();
  await history(12).waitFor();
  assert.ok(await page.getByRole("radio", { name: "奇数", exact: true }).isChecked());
  console.log("PASS signed-out gating, missing backup, custom names in solves and preview, preferences-only upload and auto restore");

  await button("新打乱").click();
  await ready.waitFor();
  await page.keyboard.press("Space");
  await page.locator(".fp-timer-inspecting").waitFor();
  await page.keyboard.press("Escape");
  await ready.waitFor();
  await page.keyboard.press("Space");
  await page.locator(".fp-timer-inspecting").waitFor();
  await page.keyboard.down("Space");
  await page.locator(".fp-timer-armed").waitFor();
  await page.keyboard.up("Space");
  await page.locator(".fp-timer-running").waitFor();
  await page.keyboard.press("Space");
  await history(13).waitFor();
  await results.getByText("油桶 / 油桶 (奇)").waitFor();
  assert.equal(await button("熟练").getAttribute("aria-pressed"), "false");
  await ready.waitFor();
  await history(13).click();
  await button("清空记录").click();
  await button("取消").click();
  await button("清空记录").click();
  await button("确认").click();
  await dialog.getByText("暂无练习记录").waitFor();
  await close();
  await history(0).waitFor();
  await button("计时器选项").click();
  await dialog.getByText("启用 15 秒观察倒计时").click();
  await dialog.getByRole("combobox").selectOption("0");
  await close();
  await page.setViewportSize({ width: 320, height: 700 });
  await ready.tap();
  await page.locator(".fp-timer-running").tap();
  await history(1).waitFor();
  await ready.waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(reads, 3);
  const unchanged = page.waitForResponse(isConfig);
  await page.reload();
  await (await unchanged).finished();
  await results.getByText("油桶 / 油桶 (奇)").waitFor();
  await button("计时器选项").click();
  assert.equal(await dialog.getByRole("combobox").inputValue(), "0");
  assert.equal(await dialog.getByRole("checkbox").isChecked(), false);
  await dialog.locator('[data-part="close-trigger"]').click();
  backup = { ...cloud, customNames: { Barrel: false } };
  const malformed = page.waitForResponse(isConfig);
  await page.reload();
  await malformed;
  await results.getByText("油桶 / 油桶 (奇)").waitFor();
  backup = { ...cloud, customNames: { Barrel: "旧名称" } };
  let release;
  delayRead = new Promise(resolve => { release = resolve; });
  const waiting = page.waitForRequest(isConfig);
  await page.reload();
  await waiting;
  await button("自定义形态名称").click();
  await page.getByRole("textbox", { name: "Barrel" }).fill("本机");
  await button("保存").click();
  const delayed = page.waitForResponse(isConfig);
  release();
  await (await delayed).finished();
  await history(1).click();
  await dialog.getByText("本机 / 本机 (奇)").waitFor();
  await dialog.locator('[data-part="close-trigger"]').click();
  assert.equal(reads, 6);
  // Deleting only the local settings must not let an orphaned sync marker hide the backup.
  backup = { ...cloud, caseNameStyle: "custom", customNames: { Barrel: "油桶" } };
  await page.evaluate(() => localStorage.removeItem("cubing.pro.csp-practice.settings.v1"));
  await page.reload();
  await results.getByText("油桶 / 油桶 (奇)").waitFor();
  await history(1).waitFor();
  assert.equal(reads, 7);
  assert.equal(writes.length, 1);
  assert.deepEqual(errors, []);
  console.log("PASS inspection, parity ratings, touch timing, invalid and late backups, no automatic uploads");
} finally {
  await browser.close();
}
