import assert from "node:assert/strict";
import { chromium } from "playwright";
import { cspCatalog, groupsFor, playCspMoves, solvesCsp } from "./catalog.browser.mjs";

const origin = process.env.ALGS_TEST_URL ?? "http://127.0.0.1:3000";
const trainer = `${origin}/tools/csp-practice/`;
const library = `${origin}/algs/sq1/CSP/`;
const groups = groupsFor([89, "Odd"]);
const kite = groups[0].algs[0];
const legacy = {
  name: "Barrel / Barrel (Odd)", algs: ["-3,0 / -3,-3 /"], scrambles: ["/(3,3)/(3,0)"],
  caseId: "cb1b60a94b85ef75", solutionIds: ["aaaaaaaaaaaaaaaa"],
};
const archive = { ...cspCatalog([{ name: "2 Slices", groupId: "fe3d17d03af293a0", algs: [legacy] }]), revision: "legacy" };
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ locale: "zh-CN" });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(15000);
  let archivedRequests = 0;
  await page.route("**/public/algorithm/sq1/CSP*", route => {
    const old = new URL(route.request().url()).searchParams.get("revision") === "legacy";
    if (old) archivedRequests++;
    return route.fulfill({ json: old ? archive : cspCatalog(groups) });
  });
  await page.route("**/public/formula-forum/counts?*", route => route.fulfill({ json: { data: { groups: {}, solutions: {} } } }));
  const button = name => page.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog");
  const preference = () => page.evaluate(() => localStorage.getItem("algs_user_selection"));
  const openChoices = async index => {
    await page.getByRole("checkbox", { name: "6 Slices" }).waitFor({ state: "attached" });
    await button("查看公式").click();
    await dialog.locator("code").first().waitFor();
    assert.equal(await dialog.locator("code").first().textContent(), kite.algs[index]);
    assert.equal(await button("首选公式").getAttribute("aria-pressed"), "true");
    assert.equal(await dialog.getByRole("link").first().getAttribute("href"), `/algs/sq1/CSP/?solutionId=${kite.solutionIds[index]}`);
  };
  await page.goto(trainer);
  await openChoices(1);
  assert.equal(await preference(), null);
  await button("设为首选").click();
  assert.equal(await dialog.locator("code").first().textContent(), kite.algs[0]);
  const saved = await preference();
  assert.equal(Object.values(JSON.parse(saved))[0].solutionId, kite.solutionIds[0]);
  await page.reload();
  await openChoices(0);
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  await button("全选").click();
  await button("新打乱").click();
  await button("本题打乱").click();
  const scramble = await dialog.locator("code").first().textContent();
  const answer = await dialog.getByRole("group", { name: "参考答案" }).locator("code").first().textContent();
  assert.equal(answer.split("/").length - 1, 8);
  assert.ok(solvesCsp(playCspMoves(scramble), answer));
  console.log("PASS shortest first, explicit solution ID, fixed six-slice group and eight-slice answer for the current grip");

  const modal = page.locator(".algs-formula-detail-modal");
  const preview = modal.locator(".algs-formula-detail-modal__preview");
  await page.goto(`${library}?solutionId=${kite.solutionIds[1]}`);
  await preview.getByText(kite.algs[1], { exact: true }).waitFor();
  assert.equal(await preference(), saved, "a linked preview must not change the preferred solution");
  await modal.locator(".algs-formula-detail-modal__close").click();
  await modal.waitFor({ state: "hidden" });
  const card = page.locator(".algs-formula-card");
  assert.equal(await card.locator(".algs-formula-card-formula").first().getAttribute("title"), kite.algs[0]);
  await card.click();
  await preview.getByText(kite.algs[0], { exact: true }).waitFor();
  await modal.locator("button[aria-pressed]").filter({ hasText: kite.algs[1] }).click();
  const updated = await preference();
  assert.equal(Object.values(JSON.parse(updated))[0].solutionId, kite.solutionIds[1]);
  await page.goto(trainer);
  await openChoices(1);
  assert.equal(archivedRequests, 0);
  console.log("PASS library cards, previews and trainer share the preferred ID and retain the initial turn");

  for (const target of [{ solutionId: legacy.solutionIds[0] }, {
    set: "Cubeshape Parity", group: "2 Slices", case: legacy.name, alg: legacy.algs[0],
  }]) {
    await page.goto(`${library}?${new URLSearchParams(target)}`);
    await modal.getByText("历史版本", { exact: true }).waitFor();
    await preview.getByText(legacy.algs[0], { exact: true }).waitFor();
    assert.equal(await modal.getByRole("radiogroup").count(), 0);
    await modal.locator("button[aria-pressed]").filter({ hasText: legacy.algs[0] }).click();
    assert.equal(await preference(), updated);
    assert.equal(await card.count(), 1);
    assert.equal(await card.locator(".algs-formula-card-formula").first().getAttribute("title"), kite.algs[1]);
  }
  assert.equal(archivedRequests, 1);
  assert.deepEqual(errors, []);
  console.log("PASS archived IDs and exact tuples open without replacing the current grid or preferences");
} finally {
  await browser.close();
}
