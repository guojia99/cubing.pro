import assert from "node:assert/strict";
import { chromium } from "playwright";

const origin = process.env.F2L_SOLVER_TEST_URL ?? process.env.HOME_TEST_URL ?? "http://127.0.0.1:3000";
const url = new URL("/tools/solver/333/f2l/", origin).href;
const browser = await chromium.launch({ headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, locale: "zh-CN", colorScheme: "light" });
const dataResponses = [];
const workers = [];
const pageErrors = [];
const consoleErrors = [];
context.on("response", (response) => {
  if (response.url().includes("/f2l-solver/data/")) dataResponses.push({ url: response.url(), status: response.status() });
});
context.addInitScript(() => {
  localStorage.setItem("cubing_pro_locale", "zh-CN");
  localStorage.setItem("cubing-pro-theme", "light");
});
const page = await context.newPage();
page.setDefaultTimeout(30000);
page.on("worker", (worker) => workers.push(worker.url()));
page.on("pageerror", (error) => pageErrors.push(error.stack || error.message));
page.on("console", (message) => {
  if (message.type() === "error") consoleErrors.push(message.text());
});

try {
  const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  assert.equal(response.status(), 200);
  const scrambleInput = page.getByRole("textbox", { name: "打乱与十字步骤" });
  await scrambleInput.waitFor();
  await page.waitForFunction(() => document.documentElement.lang === "zh-CN" && document.documentElement.classList.contains("light"));
  assert.match(await page.getByRole("heading", { level: 1 }).innerText(), /F2L/);

  // The example sets a legal state that already has its cross. The worker loads
  // the real six local catalogs, then searches and renders actual source-backed routes.
  await page.getByRole("button", { name: "Cross", exact: true }).click();
  assert.ok(await page.locator("[class*=\"stage\"]").innerText());
  await page.getByLabel("最多路线").selectOption("8");
  await page.getByRole("button", { name: "开始求解" }).click();
  const routes = page.locator("article[data-direction]");
  await routes.first().waitFor({ timeout: 90000 });
  await page.waitForFunction(() => document.querySelectorAll("article[data-direction]").length > 0, null, { timeout: 90000 });
  assert.ok(workers.some((worker) => new URL(worker).origin === new URL(origin).origin), "search runs in a real same-origin worker");
  await page.waitForFunction(() => document.querySelectorAll("article[data-direction]").length > 0);
  assert.equal(new Set(dataResponses.filter(({ status }) => status === 200).map(({ url }) => new URL(url).pathname)).size, 6,
    "all six formula catalogs load through actual browser requests");
  assert.ok(await routes.count() <= 8);

  const direction = page.getByLabel("全部方向");
  const directions = await direction.locator("option").evaluateAll((options) => options.map((option) => option.value).filter(Boolean));
  assert.ok(directions.length >= 2, "the results expose multiple cube orientations");
  await direction.selectOption(directions[0]);
  assert.ok(await routes.count() > 0);
  for (const route of await routes.all()) assert.equal(await route.getAttribute("data-direction"), directions[0]);
  await direction.selectOption("");

  const resultSection = page.locator("section").filter({ has: routes.first() });
  await resultSection.getByRole("combobox").nth(1).selectOption("grip");
  const scores = await routes.locator("header div span b").evaluateAll((nodes) => nodes.map((node) => Number(node.textContent)));
  assert.ok(scores.length > 0 && scores.every((score) => Number.isFinite(score) && score >= 1 && score <= 100));
  assert.deepEqual(scores, [...scores].sort((a, b) => b - a), "smoothness sorting is descending");

  const firstRoute = routes.first();
  const formulaLink = firstRoute.locator("ol a").first();
  await formulaLink.waitFor();
  assert.match(await formulaLink.getAttribute("href"), /^\/algs\/333\//);
  assert.equal(await formulaLink.getAttribute("target"), "_blank");
  const replay = firstRoute.getByRole("button", { name: "逐步回放" });
  await replay.click();
  assert.equal(await replay.getAttribute("aria-expanded"), "true");
  await firstRoute.getByRole("button", { name: "下一步" }).click();
  assert.equal(await firstRoute.locator('li[aria-current="step"]').count(), 1, "replay advances and marks its current formula");

  // Check responsive overflow while routes and their controls are visible, in both themes.
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 960 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), false,
      `no horizontal overflow at ${width}px`);
  }
  await page.getByRole("button", { name: "外观" }).click();
  await page.getByRole("button", { name: "深色", exact: true }).click();
  await page.waitForFunction(() => document.documentElement.classList.contains("dark"));
  await page.getByRole("button", { name: "外观" }).click();
  await page.locator(".chakra-menu__content").waitFor({ state: "hidden" });
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 960 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), false,
      `no dark-theme horizontal overflow at ${width}px`);
  }

  // Switching to sticker mode imports the scramble's exact 54-sticker state.
  await page.getByRole("button", { name: "贴纸编辑" }).click();
  const stickerInput = page.getByRole("textbox", { name: "贴纸编辑 URFDLB" });
  assert.equal((await stickerInput.inputValue()).length, 54);
  await page.getByRole("button", { name: "B", exact: true }).click();
  // Pick a sticker whose current color differs from B, so the edit is certainly invalid.
  const stickerButtons = await page.locator("[class*=\"net\"] button").all();
  let painted = false;
  for (const sticker of stickerButtons) {
    if (!(await sticker.getAttribute("aria-label"))?.endsWith(": B")) {
      await sticker.click();
      painted = true;
      break;
    }
  }
  assert.ok(painted, "the sticker net exposes editable stickers");
  assert.ok((await page.locator('[role="alert"]').filter({ hasText: "贴纸状态不合法" }).innerText()).includes("贴纸状态不合法"));
  await page.getByRole("button", { name: "打乱与十字步骤" }).click();
  assert.match(await scrambleInput.inputValue(), /R U' R'/, "mode switching preserves the scramble");
  await page.getByRole("button", { name: "重置" }).click();
  assert.equal(await scrambleInput.inputValue(), "");
  assert.deepEqual(pageErrors, [], "no uncaught page errors");
  assert.deepEqual(consoleErrors.filter((text) => /hydration|uncaught|cannot read properties/i.test(text)), [], "no hydration or runtime console errors");
  console.log("F2L solver browser checks passed: real worker/catalogs, orientations, scoring, source links, replay, sticker editing, themes and responsive widths.");
} finally {
  await context.close();
  await browser.close();
}
