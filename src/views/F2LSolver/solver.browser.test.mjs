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

function readView(scene) {
  return scene.locator("[data-cube-view]").evaluate((cube) => {
    const { m11, m21, m22, m23 } = new DOMMatrixReadOnly(getComputedStyle(cube).transform);
    return { m11, m21, m22, m23 };
  });
}
function assertOrbit(view, home) {
  assert.notEqual(view.m11, home.m11, "the visible sides change");
  assert.deepEqual([view.m21, view.m22, view.m23], [home.m21, home.m22, home.m23], "horizontal orbit keeps the chosen tilt");
}
function pitch(view) {
  assert.equal(view.m21, 0, "fixed-bottom view cannot roll");
  return Math.round(Math.atan2(view.m23, view.m22) * 180 / Math.PI);
}
async function drag(scene, dx, dy) {
  await scene.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
  const box = await scene.boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up();
}

try {
  const response = await page.goto(url, { waitUntil: "networkidle", timeout: 60000 });
  assert.equal(response.status(), 200);
  const scrambleInput = page.getByRole("textbox", { name: "打乱", exact: true });
  const crossInput = page.getByRole("textbox", { name: "十字解法" });
  const solveCross = page.getByRole("button", { name: "自动求解十字" });
  const scrambleTab = page.getByRole("button", { name: "打乱", exact: true });
  const stickerTab = page.getByRole("button", { name: "贴纸编辑" });
  const stickerInput = page.getByRole("textbox", { name: "贴纸编辑 URFDLB" });
  await scrambleInput.waitFor();
  await page.waitForFunction(() => document.documentElement.lang === "zh-CN" && document.documentElement.classList.contains("light"));
  assert.match(await page.getByRole("heading", { level: 1 }).innerText(), /F2L/);
  const solverDialog = page.locator('dialog[aria-labelledby="f2l-dialog-title"]');
  const settingsButton = page.getByRole("button", { name: "求解设置", exact: true });
  const bottomPicker = page.getByRole("group", { name: "底色", exact: true });
  const dialogTitle = solverDialog.locator("#f2l-dialog-title");
  const closeSolverDialog = async () => {
    if (await solverDialog.evaluate((element) => element.open)) {
      await solverDialog.getByRole("button", { name: "完成", exact: true }).click();
      await solverDialog.waitFor({ state: "hidden" });
    }
  };
  const openSettings = async () => {
    if (await solverDialog.evaluate((element) => element.open)) {
      if (await dialogTitle.innerText() === "求解设置") return;
      await closeSolverDialog();
    }
    await settingsButton.click();
    await bottomPicker.waitFor();
  };
  const openCandidates = async () => {
    if (await solverDialog.evaluate((element) => element.open)) {
      if (await dialogTitle.innerText() === "十字候选") return;
      await closeSolverDialog();
    }
    await page.getByRole("button", { name: /十字候选/ }).click();
    await filters.waitFor();
  };
  const pick = async (name) => {
    await closeSolverDialog();
    await openSettings();
    await bottomPicker.getByRole("button", { name, exact: true }).click();
    await closeSolverDialog();
  };
  const filters = page.getByRole("group", { name: "十字候选", exact: true });
  const filterStage = async (name) => {
    await openCandidates();
    await filters.getByRole("button", { name, exact: true }).click();
  };
  const shortPair = filters.getByRole("checkbox", { name: "可接 3–4 步 F2L" });
  const options = page.getByRole("region", { name: "十字候选" });
  const cards = options.getByRole("button");
  const activeCard = options.getByRole("button", { pressed: true });
  const cardColors = async () => {
    await openCandidates();
    return new Set(await cards.evaluateAll((nodes) => nodes.map((node) => node.textContent.trim()[0])));
  };
  const sample = "D2 F' R2 U' R U F L2 B D2 R2 B' U D2 L2 F2 U2 F2 L'";
  const preview = page.locator('fieldset').filter({ has: page.locator('#f2l-cross') }).getByRole("group", { name: /3D 魔方/ });
  const routes = page.locator("article[data-direction]");
  const solveButton = page.getByRole("button", { name: "求解 F2L" });
  assert.equal(await solveButton.count(), 0, "F2L starts automatically without a solve button");
  const random = page.getByRole("group", { name: "csTimer 随机打乱" });
  async function fillCross() {
    await closeSolverDialog();
    const before = await scrambleInput.inputValue();
    await solveCross.click();
    await page.getByRole("button", { name: /十字候选/ }).waitFor();
    assert.equal(await scrambleInput.inputValue(), before);
    return crossInput.inputValue();
  }
  async function generate(stage, bottom) {
    await closeSolverDialog();
    const previous = await scrambleInput.inputValue();
    const previousState = await preview.getAttribute("data-facelets");
    await random.getByRole("button", { name: stage, exact: true }).click();
    await page.waitForFunction((old) => {
      const input = [...document.querySelectorAll("textarea")].find((item) => item.getAttribute("aria-label") === "打乱");
      return input && input.value !== old;
    }, previous);
    const scramble = await scrambleInput.inputValue();
    assert.equal(await crossInput.inputValue(), "", "a new scramble clears the cross");
    assert.match(scramble, /^[URFDLB][2']?( [URFDLB][2']?)+$/);
    assert.notEqual(scramble, previous);
    const state = await preview.getAttribute("data-facelets");
    assert.notEqual(state, previousState);
    assert.equal(state[31], bottom);
    assert.ok((await page.locator('[class*="stage"] span').allTextContents()).includes(`${bottom} · ${stage}`));
  }
  assert.ok(await solveCross.isDisabled());
  await scrambleInput.fill("R ?");
  assert.ok(await solveCross.isDisabled());
  const scramble = "R U' R' L' U L R' U R L U' L'"; // D-only cross
  const unsolved = "R U R' F D B";
  const cancel = page.getByRole("button", { name: "取消搜索", exact: true });
  await scrambleInput.fill(unsolved);
  await page.waitForTimeout(400); // Longer than the input debounce.
  assert.equal(dataResponses.length, 0, "an invalid or missing cross does not load the catalogs");

  // Keep the first catalog request pending so cancellation is testable on fast machines.
  const catalogs = "**/f2l-solver/data/*.json";
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await context.route(catalogs, async (route) => {
    await held;
    await route.continue();
  });
  try {
    await scrambleInput.fill(scramble);
    await cancel.waitFor();
    assert.ok(await scrambleInput.isEditable() && await crossInput.isEditable());
    await cancel.click();
    await openSettings();
    await closeSolverDialog();
    await page.waitForTimeout(400);
    assert.equal(await cancel.count(), 0, "closing settings does not restart a cancelled search");
    assert.equal(await routes.count(), 0);
  } finally {
    release();
    await context.unroute(catalogs);
  }
  await crossInput.fill("U");
  await crossInput.fill("?");
  await page.getByRole("alert").filter({ hasText: "十字解法无效" }).waitFor();
  await crossInput.fill("");
  await routes.first().waitFor({ timeout: 90000 });
  assert.equal(await solveButton.count(), 0, "a valid cross directly produces F2L routes");
  assert.ok(await routes.evaluateAll((items) => items.every((item) => item.dataset.direction.startsWith("D/"))));
  const previousScramble = await scrambleInput.inputValue();
  await random.getByRole("button", { name: "3×3", exact: true }).click();
  await page.waitForFunction((old) => {
    const input = [...document.querySelectorAll("textarea")].find((item) => item.getAttribute("aria-label") === "打乱");
    return input && input.value !== old;
  }, previousScramble);
  assert.match(await scrambleInput.inputValue(), /^[URFDLB][2']?( [URFDLB][2']?)+$/);
  assert.equal(await crossInput.inputValue(), "");
  await fillCross();
  await scrambleInput.fill(unsolved);
  assert.equal(await crossInput.inputValue(), "");
  assert.equal(await routes.count(), 0, "no result is shown until the scramble has a cross");
  await openSettings();
  const categories = await page.getByRole("group", { name: "公式库" }).getByRole("checkbox").all();
  assert.equal(categories.length, 6);
  for (const checkbox of categories) await checkbox.uncheck();
  await closeSolverDialog();
  const auto = await fillCross();
  assert.match(auto, /^[URFDLB][2']?( [URFDLB][2']?)*$/);
  await page.getByRole("alert").filter({ hasText: "请至少选择一个公式库" }).waitFor();
  assert.equal(await cancel.count(), 0);
  assert.equal(await routes.count(), 0, "the search waits until a formula category is enabled");
  await openSettings();
  for (const checkbox of categories) await checkbox.check();
  await closeSolverDialog();
  await routes.first().waitFor({ timeout: 90000 });
  const chosen = (await preview.getAttribute("data-facelets"))[31];
  assert.ok((await page.locator('[class*="stage"] span').allTextContents()).some((s) => s.startsWith(`${chosen} ·`)));
  assert.equal(await fillCross(), auto, "the automatic cross is recalculated from the original scramble");
  await routes.first().waitFor();
  await openCandidates();
  await activeCard.click();
  await solverDialog.waitFor({ state: "hidden" });
  assert.ok(await routes.count() > 0, "picking the current cross preserves the results");
  await pick(chosen === "D" ? "白色 U" : "黄色 D");
  assert.equal(await crossInput.inputValue(), "", "a new bottom discards an incompatible automatic cross");
  await pick("黄色 D");
  await crossInput.fill("Q ?");
  await page.getByRole("alert").filter({ hasText: "十字解法无效" }).waitFor();
  assert.equal(await routes.count(), 0);
  const fixedCross = await fillCross();
  assert.ok(fixedCross, "auto cross can replace invalid manual moves");
  await routes.first().waitFor({ timeout: 90000 });
  const afterCross = await preview.getAttribute("data-facelets");
  await stickerTab.click();
  assert.equal(await stickerInput.inputValue(), afterCross, "the editor imports the post-cross state");
  assert.equal(await crossInput.inputValue(), "", "imported states do not apply the cross twice");
  await scrambleTab.click();
  await crossInput.fill("");
  const beforeCross = await preview.getAttribute("data-facelets");
  assert.notEqual(beforeCross, afterCross);
  await stickerTab.click();
  assert.equal(await stickerInput.inputValue(), beforeCross, "changing only the cross refreshes the imported stickers");
  await solveCross.click();
  await page.locator('textarea[aria-label="贴纸编辑 URFDLB"]:enabled').waitFor();
  assert.equal(await crossInput.inputValue(), fixedCross);
  assert.equal(await preview.getAttribute("data-facelets"), afterCross);
  await scrambleTab.click();
  await crossInput.fill(fixedCross);
  await routes.first().waitFor({ timeout: 90000 });
  await pick("白色 U");
  assert.equal(await crossInput.inputValue(), fixedCross, "selecting a bottom keeps manual moves");
  for (const name of ["白色 U", "红色 R", "绿色 F", "黄色 D", "橙色 L", "蓝色 B"]) {
    await pick(name);
    for (const stage of ["Cross", "X-Cross", "XX-Cross", "XXX-Cross"]) await generate(stage, name.at(-1));
  }
  await pick("黄色 D");
  await generate("Cross", "D");
  await generate("Cross", "D");
  assert.equal(await fillCross(), "", "a complete cross needs zero moves");
  await routes.first().waitFor({ timeout: 90000 });

  await pick("六色底");
  await scrambleInput.fill(sample);
  await fillCross();
  assert.deepEqual(await cardColors(), new Set("URFDLB"));
  await pick("双色底");
  assert.equal(await cards.count(), 0, "changing the color range clears old candidates");
  await openSettings();
  const firstColor = bottomPicker.getByRole("combobox", { name: "底色 1" });
  const secondColor = bottomPicker.getByRole("combobox", { name: "底色 2" });
  assert.deepEqual([await firstColor.inputValue(), await secondColor.inputValue()], ["D", "U"]);
  assert.ok(await firstColor.locator('option[value="U"]').isDisabled());
  assert.ok(await secondColor.locator('option[value="D"]').isDisabled());
  await closeSolverDialog();
  await fillCross();
  assert.deepEqual(await cardColors(), new Set("DU"));
  const stages = ["Cross", "X-Cross", "XX-Cross", "XXX-Cross"];
  assert.deepEqual(new Set(await cards.locator("b").allTextContents()), new Set(stages));
  assert.equal(await crossInput.inputValue(), await activeCard.locator("code").first().textContent());
  const order = options.getByRole("combobox");
  await order.selectOption("moves");
  const lengths = await cards.evaluateAll((nodes) => nodes.map((node) => node.querySelector("code").textContent.split(" ").length));
  assert.deepEqual(lengths, [...lengths].sort((a, b) => a - b));
  await order.selectOption("grip");
  const hands = (await cards.allTextContents()).map((text) => Number(text.match(/(\d+)\/100/)[1]));
  assert.deepEqual(hands, [...hands].sort((a, b) => b - a));
  await order.selectOption("recommended");
  const costs = await cards.evaluateAll((nodes) => nodes.map((node) => {
    const [cross, next] = node.querySelectorAll("code");
    return cross.textContent.split(" ").length + (next?.textContent.split(" ").length ?? 4);
  }));
  assert.deepEqual(costs, [...costs].sort((a, b) => a - b), "recommendations include the short continuation");
  for (const [i, stage] of ["Cross", "XC", "XXC", "XXXC"].entries()) {
    await filterStage(stage);
    assert.deepEqual(new Set(await cards.locator("b").allTextContents()), new Set([stages[i]]));
    assert.equal(await crossInput.inputValue(), await activeCard.locator("code").first().textContent());
    assert.equal(await page.locator('[class*="stage"] span').textContent(), `${(await preview.getAttribute("data-facelets"))[31]} · ${stages[i]}`);
  }
  await filterStage("全部");
  await shortPair.check();
  assert.ok(await cards.evaluateAll((nodes) => nodes.every((node) => node.querySelectorAll("code").length === 2)));
  const nextMoves = await cards.evaluateAll((nodes) => nodes.map((node) => node.querySelectorAll("code")[1].textContent.split(" ").length));
  assert.deepEqual(new Set(nextMoves), new Set([3, 4]));
  await closeSolverDialog();
  await crossInput.fill("R2");
  await filterStage("XXC");
  assert.equal(await crossInput.inputValue(), "R2", "filtering does not overwrite manual moves");
  assert.equal(await activeCard.count(), 0);
  const pickedAlgorithm = await cards.first().locator("code").first().textContent();
  await cards.first().click();
  assert.equal(await crossInput.inputValue(), pickedAlgorithm);
  assert.equal(await scrambleInput.inputValue(), sample);
  await openCandidates();
  await shortPair.uncheck();
  await filterStage("全部");
  await openSettings();
  await firstColor.selectOption("R");
  await secondColor.selectOption("F");
  await closeSolverDialog();
  await fillCross();
  assert.deepEqual(await cardColors(), new Set("RF"), "dual choices need not be opposite colors");
  await pick("单色底");
  await pick("黄色 D");
  await scrambleInput.fill("R U' R'");
  assert.equal(await fillCross(), "");
  await filterStage("XC");
  await page.getByText(/没有找到符合条件的候选/).waitFor();
  await filterStage("XXXC");
  assert.equal(await activeCard.locator("code").first().textContent(), "—", "restore zero-move cross after empty results");
  assert.equal(await activeCard.locator("code").last().textContent(), "R U R'");
  await filterStage("全部");
  await closeSolverDialog();
  assert.ok(dataResponses.some(({ status }) => status === 200), "an existing cross automatically loads the formula catalogs");
  await scrambleInput.fill(scramble);
  const original = await preview.getAttribute("data-facelets");
  await pick("白色 U");
  assert.equal((await preview.getAttribute("data-facelets"))[31], "U");
  assert.equal(await scrambleInput.inputValue(), scramble);
  assert.equal(await routes.count(), 0);
  await page.getByRole("alert").filter({ hasText: "所选底色的十字" }).waitFor();
  await pick("黄色 D");
  const fixed = page.getByRole("button", { name: "固定底面", exact: true }).first();
  const free = page.getByRole("button", { name: "自由视角", exact: true }).first();
  const rollRight = page.getByRole("button", { name: "顺时针旋转视角", exact: true });
  const home = await readView(preview);
  assert.equal(await fixed.getAttribute("aria-pressed"), "true");
  assert.equal(await preview.evaluate((scene) => getComputedStyle(scene).touchAction), "pan-y");
  assert.equal(await rollRight.count(), 0);
  await drag(preview, 0, -30);
  const raised = await readView(preview);
  assert.equal(raised.m11, home.m11, "a vertical drag keeps the same sides");
  assert.ok(pitch(home) < pitch(raised) && pitch(raised) < 0, "a short drag raises the cube gradually");
  await drag(preview, 0, -235);
  assert.equal(pitch(await readView(preview)), 15, "a long drag only reveals a sliver of the bottom");
  await preview.press("ArrowUp");
  assert.equal(pitch(await readView(preview)), 15, "keyboard respects the upper limit");
  await drag(preview, 0, 235);
  assert.equal(pitch(await readView(preview)), -45, "dragging back cannot flip the cube");
  await preview.press("ArrowDown");
  assert.equal(pitch(await readView(preview)), -45);
  await preview.press("Home");
  await preview.press("ArrowUp");
  assert.equal(pitch(await readView(preview)), pitch(home) + 5);
  await preview.press("ArrowDown");
  assert.deepEqual(await readView(preview), home);
  for (const key of ["e", "q"]) {
    await preview.press(key);
    assert.deepEqual(await readView(preview), home, `fixed bottom ignores ${key}`);
  }
  await preview.press("ArrowRight");
  assertOrbit(await readView(preview), home);
  await preview.press("ArrowLeft");
  assert.deepEqual(await readView(preview), home);
  await drag(preview, 120, 20);
  const orbit = await readView(preview);
  assert.notEqual(orbit.m11, home.m11);
  assert.ok(pitch(orbit) < pitch(home), "diagonal drag tilts and orbits without rolling");
  await free.click();
  assert.equal(await preview.evaluate((scene) => getComputedStyle(scene).touchAction), "none");
  assert.deepEqual(await readView(preview), orbit, "free viewing starts from the current side");
  await drag(preview, 0, 235);
  const inverted = await readView(preview);
  assert.ok(inverted.m22 < -.95, "drag continues past the pole to an upside-down view");
  await drag(preview, 90, 0);
  assert.notEqual((await readView(preview)).m11, inverted.m11);
  await fixed.click();
  assert.deepEqual(await readView(preview), orbit, "relocking restores the last fixed side and tilt");
  assert.equal(await preview.getAttribute("data-facelets"), original);
  await openSettings();
  assert.equal(await bottomPicker.getByRole("button", { name: "黄色 D" }).getAttribute("aria-pressed"), "true");
  await closeSolverDialog();
  await preview.press("Home");
  assert.deepEqual(await readView(preview), home);
  await free.click();
  await preview.press("e");
  await page.getByRole("button", { name: "2D", exact: true }).click();
  assert.equal(await fixed.count(), 0, "camera controls are hidden in 2D");
  await pick("白色 U");
  assert.equal(await preview.count(), 0, "changing the bottom keeps the 2D view");
  assert.equal((await page.locator("[data-facelets]").getAttribute("data-facelets"))[31], "U");
  await page.getByRole("button", { name: "3D", exact: true }).click();
  assert.equal(await free.getAttribute("aria-pressed"), "true", "view mode survives 2D and bottom changes");
  assert.deepEqual(await readView(preview), home, "a new bottom resets the camera");
  await pick("六色底");
  await preview.press("e");
  assert.ok((await readView(preview)).m21 < -.2);
  await preview.press("Home");
  await rollRight.click();
  assert.ok((await readView(preview)).m21 < -.2, "roll around the screen normal");
  await preview.press("q");
  assert.ok(Math.abs((await readView(preview)).m21) < .0001);
  for (let i = 0; i < 14; i++) await preview.press("ArrowUp");
  assert.ok((await readView(preview)).m22 < -.95, "keyboard can flip over the other pole");
  await fixed.click();
  assert.deepEqual(await readView(preview), home);
  await drag(preview, -90, 0);
  assertOrbit(await readView(preview), home);
  await page.getByRole("button", { name: "重置视角", exact: true }).click();
  assert.deepEqual(await readView(preview), home);
  assert.equal(await preview.getAttribute("data-facelets"), original);
  assert.equal(await scrambleInput.inputValue(), scramble);
  await openSettings();
  await page.getByLabel("最多路线").selectOption("8");
  await closeSolverDialog();
  await routes.first().waitFor();
  assert.ok(await routes.count() <= 8, "changing the route limit refreshes the search automatically");
  await pick("黄色 D");
  await scrambleInput.fill(`${scramble} R`);
  assert.equal(await fillCross(), "R'");
  assert.equal(await preview.getAttribute("data-facelets"), original);
  await routes.first().waitFor({ timeout: 90000 });
  assert.ok(workers.some((worker) => new URL(worker).origin === new URL(origin).origin), "search runs in a real same-origin worker");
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
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(url).origin });
  await firstRoute.getByRole("button", { name: "复制完整路线" }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  const steps = await firstRoute.locator("code").allTextContents();
  assert.equal(copied, `R'\n${steps.join(" ")}`, "the copied route starts with the cross, then the F2L lead-in and steps");
  const sources = firstRoute.locator('ol button[aria-haspopup="dialog"]');
  const formulas = await sources.evaluateAll((buttons) => buttons.map((button) => button.title.replace(/^公式来源: /, "")));
  assert.equal(formulas.length, await firstRoute.locator("li").count());
  assert.ok(formulas.length > 1);
  const catalogRequests = dataResponses.length;
  const dialog = page.getByRole("dialog");
  async function checkSource(index) {
    await dialog.locator(".algs-formula-detail-modal__list")
      .getByRole("button", { name: formulas[index], exact: true, pressed: true }).waitFor();
    await dialog.locator(".algs-formula-detail-modal__preview").getByRole("button", { name: "复制公式" }).waitFor();
    assert.equal(page.url(), url);
    assert.equal(context.pages().length, 1, "the formula opens in the solver tab");
    assert.equal(dataResponses.length, catalogRequests, "the dialog reuses the worker's catalogs");
  }
  await sources.first().click();
  await checkSource(0);
  await dialog.getByRole("button", { name: /下一个/ }).click();
  await checkSource(1);
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.ok(await sources.first().evaluate((button) => document.activeElement === button));
  assert.equal(await resultSection.getByRole("combobox").nth(1).inputValue(), "grip");
  const replay = firstRoute.getByRole("button", { name: "逐步回放" });
  await replay.click();
  assert.equal(await replay.getAttribute("aria-expanded"), "true");
  const replayScene = firstRoute.getByRole("group", { name: /3D 魔方/ });
  const start = await replayScene.getAttribute("data-facelets");
  const fixedReplay = firstRoute.getByRole("button", { name: "固定底面" });
  const freeReplay = firstRoute.getByRole("button", { name: "自由视角" });
  assert.equal(await fixedReplay.getAttribute("aria-pressed"), "true");
  await drag(replayScene, 0, -30);
  assert.deepEqual(await readView(replayScene), raised, "replay supports the same limited tilt");
  await drag(replayScene, 90, 0);
  const replayOrbit = await readView(replayScene);
  assertOrbit(replayOrbit, raised);
  await freeReplay.click();
  assert.equal(await fixed.getAttribute("aria-pressed"), "true", "preview mode is independent of replay");
  await drag(replayScene, 0, 235);
  const replayView = await readView(replayScene);
  assert.ok(replayView.m22 < -.95);
  assert.equal(await replayScene.getAttribute("data-facelets"), start);
  await firstRoute.getByRole("button", { name: "下一步", exact: true }).click();
  const stepOne = await replayScene.getAttribute("data-facelets");
  assert.notEqual(stepOne, start);
  assert.deepEqual(await readView(replayScene), replayView, "seeking keeps the chosen camera");
  assert.deepEqual(await readView(preview), home, "preview and replay cameras are independent");
  await fixedReplay.click();
  assert.deepEqual(await readView(replayScene), replayOrbit);
  assert.equal(await replayScene.getAttribute("data-facelets"), stepOne);
  assert.equal(await firstRoute.getByRole("slider").inputValue(), "1", "locking the bottom does not restart replay");
  await sources.last().click();
  await checkSource(formulas.length - 1);
  await dialog.locator(".algs-formula-detail-modal__close").click();
  await dialog.waitFor({ state: "hidden" });
  assert.equal(await firstRoute.getByRole("slider").inputValue(), "1");
  assert.equal(await replayScene.getAttribute("data-facelets"), stepOne);
  assert.deepEqual(await readView(replayScene), replayOrbit);
  await freeReplay.click();
  // Check responsive overflow while routes and their controls are visible, in both themes.
  await openSettings();
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 960 });
    assert.ok(await bottomPicker.getByRole("button").evaluateAll((items) => items.length > 0 && items.every((el) => el.offsetWidth >= 32)),
      `bottom buttons remain easy to tap at ${width}px`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), false,
      `no horizontal overflow at ${width}px`);
    assert.ok(await solverDialog.evaluate((element) => element.scrollWidth <= element.clientWidth),
      `settings dialog does not overflow at ${width}px`);
  }
  await closeSolverDialog();
  await page.getByRole("button", { name: "外观" }).click();
  await page.getByRole("button", { name: "深色", exact: true }).click();
  await page.waitForFunction(() => document.documentElement.classList.contains("dark"));
  await page.getByRole("button", { name: "外观" }).click();
  await page.locator(".chakra-menu__content").waitFor({ state: "hidden" });
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 960 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), false,
      `no dark-theme horizontal overflow at ${width}px`);
    if (width === 320) {
      await firstRoute.getByRole("button", { name: "播放", exact: true }).click();
      await sources.nth(1).click();
      const slider = firstRoute.locator('input[type="range"]');
      const position = await slider.inputValue();
      await checkSource(1);
      assert.ok(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth));
      await page.waitForTimeout(650); // Longer than the 520 ms between turns.
      assert.equal(await slider.inputValue(), position, "playback is suspended while reading the formula");
      await dialog.locator(".algs-formula-detail-modal__close").click();
      await dialog.waitFor({ state: "hidden" });
      await page.waitForFunction((from) => document.querySelector('article[data-direction] input[type="range"]').value !== from, position);
      await firstRoute.getByRole("button", { name: "暂停", exact: true }).click();
    }
  }

  await crossInput.fill("R' U");
  assert.equal(await routes.count(), 0, "editing the cross clears stale routes");
  await routes.first().waitFor({ timeout: 90000 });
  await generate("X-Cross", "D");
  assert.equal(await routes.count(), 0, "a new scramble clears stale routes");
  await pick("双色底");
  await scrambleInput.fill(sample);
  await fillCross();
  await filterStage("XXXC");
  await shortPair.check();
  for (const color of ["D", "U"]) {
    await openCandidates();
    const option = cards.filter({ hasText: new RegExp(`^${color}`) }).first();
    const algorithm = await option.locator("code").first().textContent();
    await option.click();
    await solverDialog.waitFor({ state: "hidden" });
    assert.equal(await routes.count(), 0, "changing candidates discards the previous F2L search");
    assert.equal(await crossInput.inputValue(), algorithm);
    assert.equal((await preview.getAttribute("data-facelets"))[31], color);
    await routes.first().waitFor({ timeout: 90000 });
    assert.deepEqual(new Set(await routes.evaluateAll((items) => items.map((route) => route.dataset.direction[0]))), new Set([color]));
    await firstRoute.getByRole("button", { name: "复制完整路线" }).click();
    assert.ok((await page.evaluate(() => navigator.clipboard.readText())).startsWith(await crossInput.inputValue()));
  }
  await filterStage("全部");
  await shortPair.uncheck();
  await pick("六色底");

  // All six crosses are solved here. Restrict the worker before it divides
  // the route budget, and keep the original coordinates in the sticker editor.
  const multiCross = "R U R' U' R U R' U' R U R' U' x y";
  await scrambleInput.fill(multiCross);
  const raw = await preview.getAttribute("data-facelets");
  await pick("白色 U");
  await routes.first().waitFor({ timeout: 90000 });
  const selected = await routes.evaluateAll((items) => items.map((route) => route.dataset.direction));
  assert.deepEqual(new Set(selected), new Set(["U/F", "U/R", "U/L", "U/B"]));
  await pick("绿色 F");
  assert.equal(await routes.count(), 0, "a new bottom clears stale results");
  await stickerTab.click();
  assert.equal(await stickerInput.inputValue(), raw);
  assert.equal((await preview.getAttribute("data-facelets"))[31], "F");
  await routes.first().waitFor({ timeout: 90000 });
  assert.deepEqual(new Set(await routes.evaluateAll((items) => items.map((route) => route.dataset.direction))),
    new Set(["F/U", "F/R", "F/L", "F/D"]));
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
  await scrambleTab.click();
  assert.equal(await scrambleInput.inputValue(), multiCross, "mode switching preserves the scramble");
  await crossInput.fill("U");
  await page.getByRole("button", { name: "重置", exact: true }).click();
  assert.equal(await scrambleInput.inputValue(), "");
  assert.equal(await crossInput.inputValue(), "");
  assert.ok(await solveCross.isDisabled());
  assert.deepEqual(pageErrors, [], "no uncaught page errors");
  assert.deepEqual(consoleErrors.filter((text) => /hydration|uncaught|cannot read properties/i.test(text)), [], "no hydration or runtime console errors");
  console.log("F2L solver browser checks passed: automatic search, cancellation and recovery, csTimer scrambles, single/dual/six bottoms, Cross through XXXC, short insertions, manual edits, full route copying, worker/catalogs, four fronts, cameras, scoring, sources, replay, sticker editing, themes and responsive widths.");
} finally {
  await context.close();
  await browser.close();
}
