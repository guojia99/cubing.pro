import assert from "node:assert/strict";
import { chromium } from "playwright";
import { cube2x2x2 } from "cubing/puzzles";

// Start `npm run dev -- -p 3131` or point TWO_ONE_LOOK_URL at a static export.
const url = process.env.TWO_ONE_LOOK_URL || "http://127.0.0.1:3131/tools/one-look/222/";
const kp = await cube2x2x2.kpuzzle();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 920 } });
const errors = [];
page.on("pageerror", err => errors.push(err.message));
const main = page.locator("main").filter({ has: page.locator("[data-mode]") }).last();
const round = main.locator("[data-round]");
const table = main.locator("[data-study]");
const ready = () => round.waitFor({ state: "visible", timeout: 60000 });
const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const select = (name, value) => main.locator(`[data-${name}]`).selectOption(value);
const click = name => main.getByRole("button", { name, exact: true }).click();

async function answer(method, lengths, count, mode) {
  await ready();
  assert.match(await round.getAttribute("data-round"), method);
  const base = await round.locator("[data-base]").textContent();
  assert.ok(lengths.includes(base.split(" ").filter(m => !/^[xyz]/.test(m)).length));
  await select("mode", mode);
  await select("count", String(count));
  const { permutation, orientationDelta } = kp.algToTransformation(base).transformationData.CORNERS;
  assert.equal(await round.locator("button[data-cell]").count(), mode === "position" ? 4 : 12);
  assert.equal(await round.locator("[data-check]").isDisabled(), true);
  for (let i = 1; i <= count; i++) {
    const marker = round.locator("[data-color] b").filter({ hasText: String(i) }).first();
    const source = Number(await marker.locator("..").getAttribute("data-cell"));
    const slot = permutation.indexOf(Math.floor(source / 3));
    assert.ok(slot >= 0 && slot < 4);
    const destination = slot * 3 + (mode === "position" ? 0 : (source % 3 + orientationDelta[slot]) % 3);
    await round.locator(`button[data-cell="${destination}"]`).click();
  }
  await round.locator("[data-check]").click();
  assert.equal(await round.locator('[data-result="correct"]').count(), count);
  assert.equal(await round.locator("[data-color]").count(), 48);
  await click("起手");
  const stickers = await round.locator("[data-color]").evaluateAll(cells => cells.map(c => c.dataset.color));
  assert.deepEqual(stickers.slice(0, 24), stickers.slice(24));
  await click("重练");
  assert.equal(await round.locator("[data-check]").isDisabled(), true);
  assert.equal(await overflow(), 0);
}

try {
  await page.addInitScript(() => localStorage.setItem("cubing_pro_locale", "zh-CN"));
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await answer(/^(CLL|EG1|EG2|LEG1)$/, [3], 1, "position");
  await select("length", "4");
  await select("family", "TCLL");
  await select("color-filter", "D");
  await answer(/^TCLL[+-]$/, [4], 2, "oll");
  assert.ok((await round.innerText()).includes("黄色底"));
  await select("length", "5");
  await select("family", "LS");
  await select("color-filter", "");
  await page.setViewportSize({ width: 390, height: 844 });
  await answer(/^LS[1-9]$/, [5], 3, "side");
  await select("length", "5+");
  await answer(/^LS[1-9]$/, [5, 6], 1, "position");
  await click("定式表");
  assert.ok((await table.innerText()).includes("430 条定式"));
  const lastRow = table.locator("[data-pattern]").last();
  await lastRow.click();
  assert.equal(await lastRow.getAttribute("aria-pressed"), "true");
  await page.waitForFunction(() => document.querySelector("[data-train]").getBoundingClientRect().bottom <= innerHeight);
  await select("study-length", "4");
  assert.ok((await table.innerText()).includes("158 条定式"));
  await select("group", "variation");
  await select("study-method", "LS7");
  await table.getByRole("checkbox").uncheck();
  await table.locator('input[type="search"]').fill("FL’UL");
  assert.equal(await table.locator("[data-pattern]").count(), 1);
  assert.equal(await overflow(), 0);
  await table.locator("[data-train]").click();
  await answer(/^LS7$/, [4], 3, "oll");
  assert.equal(await round.locator("[data-base]").textContent(), "F L' U L");
  await round.locator("[data-next]").click();
  await ready();
  assert.equal(await round.locator("[data-base]").textContent(), "F L' U L");
  await click("返回随机练习");
  await ready();
  assert.equal(await main.locator("[data-family]").inputValue(), "LS");
  assert.deepEqual(errors, []);
  console.log("Verified worker, three prediction modes, exact answers, replay, pattern filters and mobile layout.");
} finally {
  await browser.close();
}
