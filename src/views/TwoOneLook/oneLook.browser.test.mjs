import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { cube2x2x2 } from "cubing/puzzles";

// Start `npm run dev -- -p 3131` or point TWO_ONE_LOOK_URL at a static export.
const url = process.env.TWO_ONE_LOOK_URL || "http://127.0.0.1:3131/tools/one-look/222/";
const kp = await cube2x2x2.kpuzzle();
const engine = process.env.TWO_ONE_LOOK_BROWSER === "webkit" ? webkit : chromium;
const browser = await engine.launch();
const page = await browser.newPage({ hasTouch: true, viewport: { width: 1280, height: 920 } });
const errors = [];
page.on("pageerror", err => errors.push(err.message));
const main = page.locator("main").filter({ has: page.locator("[data-mode]") }).last();
const round = main.locator("[data-round]");
const table = main.locator("[data-study]");
async function ready() {
  const failure = main.locator('[role="status"]').filter({ has: page.locator("button") });
  await round.or(failure).waitFor({ state: "visible", timeout: 60000 });
  if (await failure.isVisible()) assert.fail(`Failed to generate a round: ${await failure.innerText()}`);
}
const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const select = (name, value) => main.locator(`[data-${name}]`).selectOption(value);
const click = name => main.getByRole("button", { name, exact: true }).click();

const viewer = root => root.locator("[data-cube-step]");
const steps = root => root.locator("[data-play] ~ button");
const view = root => viewer(root).locator('[data-cube-cell="2"]').getAttribute("transform");

async function checkCube(root, step, expectedMarks) {
  const cube = viewer(root);
  assert.ok(await cube.isVisible());
  assert.equal(await cube.getAttribute("data-cube-step"), String(step));
  await cube.locator("[data-turning]").waitFor({ state: "detached" });
  const data = await root.evaluate(el => {
    const current = [...el.querySelectorAll("[data-color]")].slice(-24);
    const stickers = [...el.querySelectorAll("[data-cube-cell]")];
    return {
      net: current.map(s => [s.dataset.cell, s.textContent, getComputedStyle(s).backgroundColor]).sort(),
      cube: stickers.map(s => [s.dataset.cubeCell, s.textContent, getComputedStyle(s).fill]).sort(),
      visible: stickers.filter(s => getComputedStyle(s).visibility === "visible" && s.getBoundingClientRect().width > 10)
        .map(s => Number(s.dataset.cubeCell)).sort((a, b) => a - b),
    };
  });
  assert.equal(data.cube.length, 24);
  assert.deepEqual(data.visible, [0, 1, 2, 3, 5, 6, 9, 10, 13, 14, 17, 22], "Home view shows all twelve U, F and R stickers");
  assert.deepEqual(data.cube, data.net, "All sticker colors and marks match the current net");
  assert.equal(data.cube.filter(s => s[1]).length, expectedMarks);
}

async function camera(root, touch = false) {
  const cube = viewer(root);
  const initial = await view(root);
  const stage = cube.locator('[role="group"]');
  await stage.scrollIntoViewIfNeeded();
  const box = await stage.boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  if (touch && engine === chromium) {
    const client = await page.context().newCDPSession(page);
    await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + 60, y: y - 30 }] });
    await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await client.detach();
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 100, y - 70, { steps: 6 });
    await page.mouse.up();
  }
  assert.notEqual(await view(root), initial);
  await cube.locator("[data-reset-view]").click();
  assert.equal(await view(root), initial);
  await stage.press("ArrowLeft");
  assert.notEqual(await view(root), initial);
  await stage.press("Home");
  assert.equal(await view(root), initial);
  await click("放大魔方");
  assert.ok((await stage.boundingBox()).width > box.width);
  assert.equal(await overflow(), 0);
  if (root === round) assert.ok(await round.locator("button[data-cell]").first().isVisible());
  await click("缩小魔方");
}

// At time zero every destination sticker must project onto its source.
// Sample the actual drawing before the first animation frame and after the turn.
async function checkTurn(index, move, backwards = false) {
  const { before, start, face } = await steps(table).nth(index).evaluate(async button => {
    const svg = document.querySelector('[data-study] [role="group"] svg');
    const positions = () => [...svg.querySelectorAll("[data-cube-cell]")].map(s => {
      const { e, f } = s.transform.baseVal.getItem(0).matrix;
      return { cell: Number(s.dataset.cubeCell), x: Math.round(e * 100), y: Math.round(f * 100), visible: s.getAttribute("visibility") };
    }).sort((a, b) => a.cell - b.cell);
    const before = positions();
    button.click();
    await new Promise(resolve => requestAnimationFrame(resolve));
    return { before, start: positions(), face: svg.dataset.turning };
  });
  assert.equal(face, move[0]);
  const tr = kp.algToTransformation(move);
  const { permutation, orientationDelta } = (backwards ? tr.invert() : tr).transformationData.CORNERS;
  assert.equal(start.length, 24);
  for (const { cell, x, y, visible } of start) {
    const target = Math.floor(cell / 3);
    const source = 3 * permutation[target] + (cell % 3 + 3 - orientationDelta[target]) % 3;
    assert.deepEqual({ cell: source, x, y, visible }, before[source], `${move} must carry sticker ${source} to ${cell}`);
  }
  await checkCube(table, index, 4);
}

async function checkPlayback() {
  await checkCube(table, 0, 4);
  await camera(table, true);
  await checkTurn(1, "R");
  await checkTurn(2, "U");
  await checkTurn(3, "R'");
  await checkTurn(2, "R'", true);
  await steps(table).first().click();
  const play = table.locator("[data-play]");
  await play.click();
  await table.locator('[data-cube-step="1"]').waitFor();
  await play.click();
  assert.equal(await play.textContent(), "播放做底");
  await checkCube(table, 1, 4);
  await play.click();
  await table.locator('[data-cube-step="3"]').waitFor();
  await checkCube(table, 3, 4);
  await play.click();
  await checkCube(table, 0, 4);
  await steps(table).nth(2).click();
  assert.equal(await play.textContent(), "播放做底");
  await checkCube(table, 2, 4);
  await play.click();
  await click("预判练习");
  assert.equal(await table.locator("[data-play]").count(), 0);
  await click("定式表");
  assert.equal(await play.textContent(), "播放做底");
  await checkCube(table, 2, 4);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await steps(table).nth(1).click();
  assert.equal(await table.locator("[data-turning]").count(), 0);
  await page.emulateMedia({ reducedMotion: "no-preference" });
}

async function answer(method, lengths, count, mode) {
  await ready();
  assert.match(await round.getAttribute("data-round"), method);
  const base = await round.locator("[data-base]").textContent();
  assert.ok(lengths.includes(base.split(" ").filter(m => !/^[xyz]/.test(m)).length));
  await select("mode", mode);
  await select("count", String(count));
  const markCount = count * (mode === "position" ? 3 : 1);
  await checkCube(round, 0, markCount);
  assert.equal(await round.locator("[data-play]").count(), 0);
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
  await checkCube(round, 0, markCount);
  await round.locator("[data-check]").click();
  await checkCube(round, base.split(" ").length, markCount);
  assert.equal(await round.locator('[data-result="correct"]').count(), count);
  assert.equal(await round.locator("[data-color]").count(), 48);
  await click("起手");
  const stickers = await round.locator("[data-color]").evaluateAll(cells => cells.map(c => c.dataset.color));
  assert.deepEqual(stickers.slice(0, 24), stickers.slice(24));
  await steps(round).nth(1).click();
  await checkCube(round, 1, markCount);
  await round.locator("[data-play]").click();
  await click("重练");
  await checkCube(round, 0, markCount);
  assert.equal(await round.locator("[data-play]").count(), 0);
  assert.equal(await round.locator("[data-check]").isDisabled(), true);
  assert.equal(await overflow(), 0);
}

try {
  await page.addInitScript(() => localStorage.setItem("cubing_pro_locale", "zh-CN"));
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await ready();
  await camera(round);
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
  await checkPlayback();
  const lastRow = table.locator("[data-pattern]").last();
  await lastRow.click();
  await checkCube(table, 0, 4);
  assert.equal(await lastRow.getAttribute("aria-pressed"), "true");
  await page.waitForFunction(() => document.querySelector("[data-train]").getBoundingClientRect().bottom <= innerHeight);
  await checkTurn(1, "R2");
  await select("group", "diagonalUD");
  await table.locator(`[data-pattern="x R U R' F' R'"]`).click();
  await checkTurn(1, "x");
  await select("group", "");
  await select("study-length", "4");
  assert.ok((await table.innerText()).includes("158 条定式"));
  await select("group", "variation");
  await select("study-method", "LS7");
  await checkCube(table, 0, 4);
  await table.getByRole("checkbox").uncheck();
  await table.locator('input[type="search"]').fill("FL’UL");
  assert.equal(await table.locator("[data-pattern]").count(), 1);
  assert.equal(await overflow(), 0);
  await checkTurn(1, "F");
  await checkTurn(2, "L'");
  await steps(table).nth(3).click();
  await checkCube(table, 3, 4);
  await table.locator("[data-train]").click();
  await answer(/^LS7$/, [4], 3, "oll");
  assert.equal(await round.locator("[data-base]").textContent(), "F L' U L");
  await round.locator("[data-next]").click();
  await ready();
  assert.equal(await round.locator("[data-base]").textContent(), "F L' U L");
  await checkCube(round, 0, 3);
  await click("返回随机练习");
  await ready();
  assert.equal(await main.locator("[data-family]").inputValue(), "LS");
  assert.deepEqual(errors, []);
  console.log("Verified worker, three prediction modes, exact answers, 3D stickers, camera, replay, pattern filters and mobile layout.");
} finally {
  await browser.close();
}
