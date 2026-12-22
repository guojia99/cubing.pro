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
const main = page.locator("[data-two-one-look]");
const round = main.locator("[data-round]");
const table = main.locator("[data-study]");
const chooser = table.getByRole("combobox", { name: "选择定式" });
const options = () => chooser.locator("option").evaluateAll(list => list.map(o => o.value));
const previous = table.locator('[data-direction="previous"]');
const next = table.locator('[data-direction="next"]');
async function ready() {
  const failure = main.locator('[role="status"]').filter({ has: page.locator("button") });
  await round.or(failure).waitFor({ state: "visible", timeout: 60000 });
  if (await failure.isVisible()) assert.fail(`Failed to generate a round: ${await failure.innerText()}`);
}
const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const select = (name, value) => main.locator(`[data-${name}]:visible`).selectOption(value);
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

async function checkCards(before, current, after) {
  assert.equal(await chooser.inputValue(), current);
  assert.equal(await table.locator("[data-study-detail]").getAttribute("data-study-detail"), current);
  assert.deepEqual(await table.locator("nav code").allTextContents(), [before, current, after].filter(Boolean));
  assert.equal(await previous.isDisabled(), !before);
  assert.equal(await next.isDisabled(), !after);
  assert.equal(await overflow(), 0);
}

const thumbs = () => table.locator("nav svg:has(rect)").evaluateAll(list => list.map(svg => svg.innerHTML));
const colors = root => root.locator("[data-color]").evaluateAll(list => list.map(s => s.dataset.color));
const goal = () => table.locator("[data-study-detail]").getAttribute("data-goal");

async function chooseCase(method, subset, number) {
  await select("study-method", method);
  if (method !== "solved") {
    await table.locator("[data-study-subset]:enabled").waitFor();
    await select("study-subset", subset);
    await select("study-case", String(number));
  }
  await table.locator("[data-study-detail]").waitFor();
}

async function checkPatternGrid() {
  const grid = table.getByRole("radiogroup", { name: "选择定式" });
  const tiles = grid.locator('input[type="radio"]');
  const detail = table.locator("[data-study-detail]");
  async function checkSelection(alg) {
    assert.equal(await chooser.inputValue(), alg);
    assert.equal(await detail.getAttribute("data-study-detail"), alg);
    assert.equal(await grid.locator(":checked").inputValue(), alg);
    assert.ok(await grid.evaluate(list => {
      const tile = list.querySelector(":checked").parentElement.getBoundingClientRect();
      const bounds = list.getBoundingClientRect();
      return tile.top >= bounds.top - 1 && tile.bottom <= bounds.bottom + 1;
    }), "Selected pattern is visible within the list");
    assert.equal(await overflow(), 0);
  }
  assert.ok(await table.getByRole("button", { name: "全部定式", pressed: true }).isVisible());
  const all = await options();
  assert.equal(all.length, 430);
  assert.deepEqual(await grid.locator("code").allTextContents(), all);
  await checkSelection(all[0]);
  await page.setViewportSize({ width: 320, height: 720 });
  await chooser.selectOption(all.at(-1));
  await checkSelection(all.at(-1));
  await page.setViewportSize({ width: 1280, height: 920 });
  await checkSelection(all.at(-1));
  await page.setViewportSize({ width: 390, height: 844 });
  await checkSelection(all.at(-1));
  await select("group", "twisted");
  await chooseCase("CLL", "Anti-Sune", 1);
  const filtered = await options();
  assert.equal(filtered.length, 6);
  assert.deepEqual(await grid.locator("code").allTextContents(), filtered);
  await checkSelection(filtered[0]);
  assert.ok(await grid.evaluate(list => list.scrollHeight <= list.clientHeight));
  await page.setViewportSize({ width: 1280, height: 920 });
  assert.ok(await grid.evaluate(list => list.scrollHeight <= list.clientHeight));
  await tiles.nth(2).check();
  await checkSelection(filtered[2]);
  await tiles.nth(2).press("ArrowRight");
  await checkSelection(filtered[3]);
  assert.equal(await goal(), "CLL Anti-Sune 1");
  await checkCube(table, 0, 4);
  await steps(table).nth(1).click();
  await click("相邻定式");
  await checkCards(filtered[2], filtered[3], filtered[4]);
  await checkCube(table, 1, 4);
  await next.click();
  await click("全部定式");
  await checkSelection(filtered[4]);
  await checkCube(table, 0, 4);
  const preview = grid.locator("svg").nth(4);
  const original = await preview.innerHTML();
  await select("study-case", "2");
  await checkSelection(filtered[4]);
  assert.notEqual(await preview.innerHTML(), original);
  await table.getByRole("checkbox").uncheck();
  assert.equal(await tiles.count(), 4);
  await table.getByRole("searchbox").fill(filtered[0]);
  assert.equal(await tiles.count(), 1);
  await checkSelection(filtered[0]);
  await table.getByRole("searchbox").fill("ZZZ");
  assert.equal(await grid.or(detail).count(), 0);
  await click("重置筛选");
  await chooseCase("solved");
  await page.setViewportSize({ width: 390, height: 844 });
  await checkSelection(all[0]);
  await click("相邻定式");
}

async function checkGoals() {
  assert.equal(await goal(), "solved");
  assert.equal(await table.locator("[data-study-method] option").count(), 16);
  assert.equal(await table.locator("[data-study-subset], [data-study-case], [data-finish]").count(), 0);
  for (const alg of ["L2 U2 L'", "L2 F U' L"]) {
    await chooser.selectOption(alg);
    await checkRoutes(alg);
  }
  await chooser.selectOption("R U R'");
  await checkRoutes("R U R'");
  const start = await colors(table);
  await steps(table).last().click();
  await checkCube(table, 3, 4);
  assert.equal((await colors(table)).join(""), "UUUULLLLFFFFRRRRBBBBDDDD");
  await table.locator("[data-train]").click();
  await answer(/^solved$/, [3], 4, "oll");
  assert.deepEqual(await colors(round), start);
  await click("定式表");
  await chooseCase("CLL", "H", 1);
  assert.equal(await goal(), "CLL H 1");
  assert.equal(await table.locator("[data-study-subset] option").count(), 7);
  assert.deepEqual(await table.locator("[data-study-case] option").allTextContents(), ["1", "2", "3", "4"]);
  assert.equal(await table.locator("[data-finish] code").textContent(), "R2 U2 R U2 R2");
  const endMap = () => table.locator('[data-map="end"] rect').evaluateAll(list => list.map(cell => cell.getAttribute("fill")));
  const paths = () => table.locator("[data-route]").evaluateAll(list => list.map(r => [r.dataset.from, r.dataset.to]));
  const h1 = { start: await colors(table), map: await endMap(), paths: await paths(), previews: await thumbs() };
  await steps(table).nth(2).click();
  await select("study-case", "2");
  assert.equal(await chooser.inputValue(), "R U R'");
  assert.equal(await goal(), "CLL H 2");
  await checkCube(table, 0, 4);
  assert.deepEqual(await paths(), h1.paths);
  assert.notDeepEqual(await endMap(), h1.map);
  assert.notDeepEqual(await colors(table), h1.start);
  (await thumbs()).forEach((svg, i) => assert.notEqual(svg, h1.previews[i]));
  await next.click();
  assert.equal(await goal(), "CLL H 2");
  await previous.click();
  assert.equal(await chooser.inputValue(), "R U R'");
  await select("study-subset", "Sune");
  assert.equal(await goal(), "CLL Sune 1");
  assert.equal(await table.locator("[data-study-case] option").count(), 6);
  await chooseCase("TCLL+", "Pinwheel", 3);
  assert.equal(await table.locator("[data-study-case] option").count(), 3);
  await select("study-subset", "Two-Face");
  assert.equal(await goal(), "TCLL+ Two-Face 1");
  assert.equal(await table.locator("[data-study-case] option").count(), 4);
  // A failed or superseded catalog request must not show a stale card.
  await page.route("**/two-solver/data/LS9.json", route => route.fulfill({ status: 503 }), { times: 1 });
  await select("study-method", "LS9");
  await table.getByRole("button", { name: "重试" }).waitFor();
  assert.equal(await table.locator("[data-study-detail], nav").count(), 0);
  await click("重试");
  assert.equal(await goal(), "LS-9 Hammer-A 1");
  const slow = "**/two-solver/data/LS8.json";
  const intercepted = Promise.withResolvers();
  await page.route(slow, route => intercepted.resolve(route), { times: 1 });
  await select("study-method", "LS8");
  const request = await intercepted.promise;
  await chooseCase("solved");
  await request.fulfill({ status: 503 });
  assert.equal(await goal(), "solved");
  assert.equal(await chooser.inputValue(), "R U R'");
  assert.deepEqual(await colors(table), start);
}

async function checkNavigation() {
  const search = table.getByRole("searchbox");
  const mirrors = table.getByRole("checkbox");
  await page.setViewportSize({ width: 1280, height: 920 });
  const all = await options();
  assert.equal(all.length, 430);
  await checkCards(all.at(-1), all[0], all[1]);
  await chooser.selectOption(all[7]);
  await next.click();
  await checkCards(all[7], all[8], all[9]);
  await select("study-length", "1");
  assert.deepEqual(await options(), ["R'", "R", "R2", "L", "L'", "L2"]);
  await checkCards("L2", "R'", "R");
  await previous.click();
  await checkCards("L'", "L2", "R'");
  await next.click();
  await next.click();
  await checkCards("R'", "R", "R2");
  const original = await thumbs();
  assert.equal(original.length, 3);
  await chooseCase("LS1", "PBL", 4);
  await checkCards("R'", "R", "R2");
  (await thumbs()).forEach((svg, i) => assert.notEqual(svg, original[i]));
  await chooseCase("CLL", "H", 1);
  await chooser.selectOption("L'");
  await checkCards("L", "L'", "L2");
  await mirrors.uncheck();
  await checkCards("R2", "R'", "R");
  await select("group", "ud1");
  await checkCards("R", "R'", "R");
  await search.fill("r’");
  await checkCards(null, "R'", null);
  await search.fill("ZZZ");
  assert.equal(await table.locator("nav, [data-study-detail]").count(), 0);
  assert.ok(await table.getByText("没有符合条件的定式").isVisible());
  await click("重置筛选");
  await checkCards(all.at(-1), all[0], all[1]);
  await page.setViewportSize({ width: 320, height: 720 });
  const longest = all.reduce((best, alg, i) => alg.length > all[best].length ? i : best, 0);
  await chooser.selectOption(all[longest - 1]);
  const button = await next.boundingBox();
  for (let i = longest; i <= longest + 2; i++) {
    await page.touchscreen.tap(button.x + button.width / 2, button.y + button.height / 2);
    await checkCards(all[i - 1], all[i], all[i + 1]);
  }
  await chooser.selectOption(all.at(-1));
  await checkCards(all.at(-2), all.at(-1), all[0]);
  await table.locator("[data-train]").scrollIntoViewIfNeeded();
  assert.ok((await next.boundingBox()).y >= 0, "Keep the next card in reach while viewing the 3D replay");
  await next.click();
  await checkCards(all.at(-1), all[0], all[1]);
  await page.setViewportSize({ width: 390, height: 844 });
}

async function checkRoutes(alg, ls = false) {
  const { permutation, orientationDelta } = kp.algToTransformation(alg).transformationData.CORNERS;
  const routes = await table.locator("[data-route]").evaluateAll(groups => groups.map(group => {
    const path = group.querySelector("[data-curve]");
    const arrow = group.querySelector("[data-arrow]");
    const pins = [...group.parentElement.querySelectorAll("[data-pin]")].map(el => el.getBBox());
    const atPin = (distance, index) => {
      const p = path.getPointAtLength(distance), r = pins[index];
      return Math.abs(p.x - r.x - r.width / 2) < .1 && Math.abs(p.y - r.y - r.height / 2) < .1;
    };
    const { route, from, to } = group.dataset;
    const i = Number(route) * 2 - 2;
    const tip = arrow.transform.baseVal.getItem(0).matrix, target = pins[i + 1];
    const dx = target.x + target.width / 2 - tip.e, dy = target.y + target.height / 2 - tip.f;
    const angle = arrow.transform.baseVal.getItem(1).matrix;
    const pointsAtTarget = Math.abs(Math.max(Math.abs(dx), Math.abs(dy)) - 18) < 1 && dx * angle.a + dy * angle.b > 0;
    const others = pins.filter((_, j) => j !== i && j !== i + 1);
    const length = path.getTotalLength();
    let clear = true;
    for (let d = 0; d < length; d += 2) {
      const { x, y } = path.getPointAtLength(d);
      if (others.some(r => x > r.x && x < r.x + r.width && y > r.y && y < r.y + r.height)) clear = false;
    }
    return { route, from: Number(from), to: Number(to), clear, start: atPin(0, i), end: atPin(length, i + 1) && pointsAtTarget,
      dashed: path.hasAttribute("stroke-dasharray"), color: getComputedStyle(path).stroke };
  }));
  assert.equal(routes.length, 4);
  assert.equal(new Set(routes.map(r => r.color)).size, 4);
  assert.equal(routes.filter(r => r.to >= 12).length, Number(ls));
  for (const { route, from, to, clear, start, end, dashed, color } of routes) {
    assert.ok(clear, `Arrow ${route} in ${alg} must avoid other white stickers`);
    const slot = permutation.indexOf(Math.floor(from / 3));
    assert.equal(to, slot * 3 + (from % 3 + orientationDelta[slot]) % 3);
    assert.ok(start && end, "The visible arrow reaches the corresponding white sticker on both nets");
    assert.equal(dashed, from === to);
    const mark = table.locator(`[data-color="U"][data-cell="${from}"] b`);
    assert.equal(await mark.textContent(), route);
    assert.equal(await mark.evaluate(b => getComputedStyle(b).backgroundColor), color);
    assert.equal(await table.locator(`[data-cube-cell="${from}"] circle`).evaluate(c => getComputedStyle(c).fill), color);
  }
  const fourth = table.locator('[data-track="4"]');
  await fourth.click();
  await checkCube(table, 0, 1);
  assert.equal(await table.locator('[data-route][opacity="1"]').count(), 1);
  await steps(table).last().click();
  await checkCube(table, alg.split(" ").length, 1);
  assert.equal(await table.locator(`[data-color="U"][data-cell="${routes[3].to}"] b`).textContent(), "4");
  await fourth.click();
  assert.equal(await table.locator('[data-route][opacity="1"]').count(), 4);
  await steps(table).first().click();
  await checkCube(table, 0, 4);
}

async function placeAnswers(root, base, count, mode, lower) {
  const { permutation, orientationDelta } = kp.algToTransformation(base).transformationData.CORNERS;
  assert.equal(await root.locator("button[data-cell]").count(), (lower ? 8 : 4) * (mode === "position" ? 1 : 3));
  assert.equal(await root.locator("[data-check]").isDisabled(), true);
  let bottom = 0;
  for (let i = 1; i <= count; i++) {
    const marker = root.locator("[data-color] b").filter({ hasText: String(i) }).first();
    const source = Number(await marker.locator("..").getAttribute("data-cell"));
    const slot = permutation.indexOf(Math.floor(source / 3));
    assert.ok(slot >= 0 && slot < (lower ? 8 : 4));
    if (slot >= 4) bottom++;
    const destination = slot * 3 + (mode === "position" ? 0 : (source % 3 + orientationDelta[slot]) % 3);
    await root.locator(`button[data-cell="${destination}"]`).click();
  }
  return bottom;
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
  assert.equal(await main.locator("[data-route]:visible").count(), 0);
  const lower = count === 4 && (await round.getAttribute("data-round")).startsWith("LS");
  const bottom = await placeAnswers(round, base, count, mode, lower);
  assert.equal(bottom, Number(lower));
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

async function freeTimer() {
  const free = main.locator("[data-free]");
  const scramble = free.locator("[data-free-scramble]");
  const input = free.locator("[data-free-base]");
  const start = free.getByRole("button", { name: "开始计时" });
  const timer = free.getByRole("timer");
  const recent = free.getByRole("region", { name: "最近练习" }).getByRole("button").filter({ hasText: "4/4" });
  const targets = () => free.locator("[data-target]").allTextContents();
  const bottom = () => free.locator("[data-bottom]").getAttribute("data-bottom");
  const custom = "R2 U2 R' U2 R' U' R'";
  await click("自由计时");
  await viewer(free).waitFor();
  assert.ok(await scramble.inputValue());
  assert.ok(await start.isDisabled());
  await checkCube(free, 0, 0);
  await scramble.fill("M");
  assert.equal(await scramble.getAttribute("aria-invalid"), "true");
  await scramble.fill(custom);
  await input.fill("R M");
  assert.ok(await start.isDisabled());
  assert.ok(await free.getByRole("alert").isVisible());
  await click("撤销一步");
  await click("′");
  assert.equal(await input.inputValue(), "R'");
  await free.locator('[data-key="x"]').click();
  await click("2");
  assert.equal(await input.inputValue(), "R' x2");
  await click("清空");
  await input.pressSequentially("R U R'");
  assert.equal(await input.inputValue(), "R U R'");
  assert.equal(await bottom(), "D");
  for (const color of "URFDLB") {
    await free.locator(`[data-bottom-choice="${color}"]`).click();
    assert.equal(await bottom(), color);
  }
  await click("自动");
  assert.equal(await bottom(), "D");
  await select("count", "4");
  assert.equal(await overflow(), 0);
  await checkCube(free, 0, 0);
  await input.press("Enter");
  await free.locator('[data-running="true"]').waitFor();
  await checkCube(free, 0, 4);
  assert.equal(await free.locator('[data-color="U"] b').count(), 4);
  const original = await targets();
  assert.equal(original.length, 4);
  await timer.filter({ hasNotText: /^0\.00$/ }).waitFor();
  await page.keyboard.press("Space");
  await free.locator('[data-running="false"]').waitFor();
  const elapsed = await timer.innerText();
  assert.equal(await free.locator("[data-play]").count(), 0);
  assert.equal(await placeAnswers(free, "R U R'", 4, "oll", true), 0);
  await free.locator("[data-check]").click();
  await checkCube(free, 3, 4);
  assert.equal(await free.locator('[data-result="correct"]').count(), 4);
  assert.equal(await timer.innerText(), elapsed);
  assert.ok((await recent.innerText()).includes(elapsed));
  await click("重练");
  await free.locator('[data-running="true"]').waitFor();
  assert.deepEqual(await targets(), original);
  assert.ok(await free.locator("[data-check]").isDisabled());
  assert.ok(await recent.isDisabled());
  assert.ok((await timer.boundingBox()).y > 64 && (await timer.boundingBox()).y < 360);
  await click("停止计时");
  await click("修改做底");
  assert.equal(await scramble.inputValue(), custom);
  assert.equal(await input.inputValue(), "R U R'");
  await page.setViewportSize({ width: 1280, height: 900 });
  const arbitrary = "z L L x' D B2 F y R R'";
  await input.fill(arbitrary);
  await free.locator('[data-bottom-choice="B"]').click();
  await select("count", "3");
  await select("mode", "position");
  await start.click();
  assert.equal(await free.locator("[data-base]").textContent(), arbitrary);
  await checkCube(free, 0, 9);
  await placeAnswers(free, arbitrary, 3, "position", true);
  await free.locator("[data-check]").click();
  await free.locator('[data-running="false"]').waitFor();
  await checkCube(free, 10, 9);
  assert.equal(await free.locator('[data-result="correct"]').count(), 3);
  assert.notEqual(await timer.innerText(), "0.00");
  await steps(free).first().click();
  await steps(free).nth(1).click();
  await checkCube(free, 1, 9);
  await free.locator("[data-next]").click();
  await viewer(free).waitFor();
  assert.ok(await scramble.inputValue());
  assert.equal(await input.inputValue(), "");
  await recent.click();
  assert.equal(await scramble.inputValue(), custom);
  assert.equal(await input.inputValue(), "R U R'");
  assert.equal(await bottom(), "D");
  assert.equal(await free.getByRole("button", { name: "自动" }).getAttribute("aria-pressed"), "true");
  assert.equal(await free.locator("[data-count]").inputValue(), "4");
  assert.equal(await free.locator("[data-mode]").inputValue(), "oll");
  await click("预判练习");
  assert.equal(await main.locator("[data-family]").inputValue(), "LS");
  await click("自由计时");
  assert.equal(await input.inputValue(), "R U R'");
  assert.equal(await overflow(), 0);
}

async function switchTrainers() {
  const solver = page.locator("main[data-settings-open]");
  const toBase = main.getByRole("link", { name: "做底训练器", exact: true });
  const toLook = solver.getByRole("link", { name: "二阶做底预判器", exact: true });
  for (const [width, tab] of [[1280, "自由计时"], [390, "定式表"], [320, "预判练习"]]) {
    await page.setViewportSize({ width, height: 844 });
    await click(tab);
    assert.equal(await overflow(), 0);
    const source = page.url();
    await toBase.click();
    const baseMode = solver.locator('[data-training-mode="base"][aria-pressed="true"]');
    await baseMode.waitFor();
    await page.reload();
    await baseMode.waitFor();
    assert.equal(await solver.locator('#practice-tab').getAttribute("aria-selected"), "true");
    assert.equal(await solver.locator('[data-practice-mode="scored"]').getAttribute("aria-pressed"), "true");
    assert.ok(await toLook.isVisible(), "The return link stays visible in mobile scored practice");
    assert.equal(await solver.evaluate(el => el.scrollWidth - el.clientWidth), 0);
    await toLook.click();
    async function checkReturn() {
      await main.getByRole("button", { name: tab, exact: true, pressed: true }).waitFor();
      assert.equal(page.url(), source);
      assert.equal(await page.locator('body[data-two-practice-active]').count(), 0);
      // Let the initial scramble worker finish loading before a hard reload.
      await round.waitFor({ state: "attached" });
      if (tab === "自由计时") await viewer(main.locator("[data-free]")).waitFor();
      if (tab === "定式表") await chooser.waitFor();
    }
    await checkReturn();
    await page.reload();
    await checkReturn();
  }
  await main.getByRole("link", { name: "二阶求解器", exact: true }).click();
  await solver.locator('#analysis-tab[aria-selected="true"]').waitFor();
  await toLook.click();
  await main.getByRole("button", { name: "预判练习", pressed: true }).waitFor();
}

try {
  await page.addInitScript(() => localStorage.setItem("cubing_pro_locale", "zh-CN"));
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await ready();
  assert.deepEqual(await main.locator("[data-count]:visible option").allTextContents(), ["3", "4"]);
  assert.equal(await main.locator("[data-count]:visible").inputValue(), "3");
  assert.equal(await round.locator('[data-color="U"] b').count(), 3);
  await camera(round);
  await answer(/^(CLL|EG1|EG2|LEG1)$/, [3], 3, "position");
  await select("length", "4");
  await select("family", "TCLL");
  await select("color-filter", "D");
  await answer(/^TCLL[+-]$/, [4], 4, "oll");
  assert.ok((await round.innerText()).includes("黄色底"));
  await select("length", "5");
  await select("family", "LS");
  await select("color-filter", "");
  await page.setViewportSize({ width: 390, height: 844 });
  await answer(/^LS[1-9]$/, [5], 3, "side");
  await answer(/^LS[1-9]$/, [5], 4, "side");
  await select("length", "5+");
  await answer(/^LS[1-9]$/, [5, 6], 4, "position");
  await click("定式表");
  assert.ok((await table.innerText()).includes("430 条定式"));
  await checkPatternGrid();
  await checkGoals();
  await checkNavigation();
  await checkRoutes("R U R'");
  assert.match(await table.locator('[data-track="2"]').innerText(), /回原位/);
  const groups = side => table.locator(`[data-connected="${side}"] [data-face]`).allTextContents();
  assert.deepEqual(await groups("from"), []);
  assert.deepEqual(await groups("to"), ["F41", "B23"]);
  const front = table.locator('[data-connected="to"] [data-face="F"] button').first();
  await front.click();
  assert.equal(await table.locator('[data-track="4"]').getAttribute("aria-pressed"), "true");
  await front.click();
  await chooseCase("LS1", "PBL", 4);
  assert.deepEqual(await groups("from"), [], "Diagonal U stickers must stay separate");
  assert.deepEqual(await groups("to"), ["U213"]);
  // Closely spaced white bars and three-sticker groups leave little room to turn.
  const search = table.locator('input[type="search"]');
  for (const [method, subset, number, alg] of [
    ["LS1", "PBL", 4, "F U' L U L"], ["LS3", "Stollery-C", 1, "U2 R' U' R'"], ["LS5", "Stollery", 2, "R2 U R2 U' R2"],
  ]) {
    await chooseCase(method, subset, number);
    await search.fill(alg);
    await chooser.selectOption(alg);
    await checkRoutes(alg, true);
  }
  await search.fill("");
  await chooseCase("CLL", "H", 1);
  await checkPlayback();
  await chooser.selectOption("R2 U' R'");
  await checkCube(table, 0, 4);
  assert.equal(await chooser.inputValue(), "R2 U' R'");
  await checkTurn(1, "R2");
  await select("group", "diagonalUD");
  await chooser.selectOption("x R U R' F' R'");
  await checkTurn(1, "x");
  await select("group", "");
  await select("study-length", "4");
  assert.ok((await table.innerText()).includes("158 条定式"));
  await select("group", "variation");
  await chooseCase("LS7", "Antisune-B", 5);
  await checkCube(table, 0, 4);
  await table.getByRole("checkbox").uncheck();
  await table.locator('input[type="search"]').fill("FL’UL");
  assert.equal(await chooser.locator("option").count(), 1);
  assert.equal(await overflow(), 0);
  assert.equal(await goal(), "LS-7 Antisune-B 5");
  const selectedStart = await colors(table);
  await checkRoutes("F L' U L", true);
  await checkTurn(1, "F");
  await checkTurn(2, "L'");
  await steps(table).nth(3).click();
  await checkCube(table, 3, 4);
  await table.locator("[data-train]").click();
  await answer(/^LS7$/, [4], 4, "oll");
  assert.ok((await round.innerText()).includes("LS-7 Antisune-B 5"));
  assert.deepEqual(await colors(round), selectedStart);
  assert.equal(await round.locator("[data-base]").textContent(), "F L' U L");
  await round.locator("[data-next]").click();
  await ready();
  assert.ok((await round.innerText()).includes("LS-7 Antisune-B 5"));
  assert.deepEqual(await colors(round), selectedStart);
  assert.equal(await round.locator("[data-base]").textContent(), "F L' U L");
  await checkCube(round, 0, 4);
  await click("返回随机练习");
  await ready();
  assert.equal(await main.locator("[data-family]").inputValue(), "LS");
  await freeTimer();
  await switchTrainers();
  assert.deepEqual(errors, []);
  console.log("Verified solved and numbered case targets, catalog retry, trainer navigation, free timing, six colors, manual moves, history, full grid, adjacent cards, dropdown, filtered previews, 3/4-corner answers, LS bottom slot, white sticker arrows, focus, 3D, camera, replay and mobile layout.");
} finally {
  await browser.close();
}
