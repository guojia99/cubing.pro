import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";

const origin = process.env.ADMIN_I18N_ORIGIN || "http://127.0.0.1:3000";
const sponsor = (nickname, amount, pinned = false) => ({ nickname, amount, pinned, wcaID: "", other: "", avatar: "" });
const original = [
  sponsor("Studio", 9.5, true),
  { ...sponsor("Custom nickname", 40, true), wcaID: "2018TEST01", other: "First event", contentId: "keep" },
  sponsor("First tie", 20), sponsor("Largest", 100), sponsor("Second tie", 20),
];
const players = [
  { wca_id: "2026CHEN01", name: "Chen Lin (陈林)" },
  { wca_id: "2026CHEN02", name: "Chen Wei (陈伟)" },
];

async function setup(t, beforeSave) {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: "reduce", serviceWorkers: "block" });
  page.setDefaultTimeout(10_000);
  await page.addInitScript(() => {
    localStorage.setItem("cubing_pro_locale", "zh-CN");
    localStorage.setItem("authToken_cubing_pro", JSON.stringify({ token: "offline-fixture", expire: "2099-01-01" }));
  });
  const writes = [];
  let rows = original;
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.split("/v3/cube-api")[1];
    if (!path) return url.origin === origin && request.method() === "GET" ? route.continue() : route.abort();
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const respond = (json, status = 200) => route.fulfill({ headers, status, json });
    if (path === "/auth/current") return respond({ code: "200", data: { id: 1, Auth: 31, Name: "Admin", CubeID: "2026TEST01" } });
    if (path === "/admin/system_result/acknowledgments") {
      if (request.method() === "PUT") {
        const next = request.postDataJSON();
        writes.push(next);
        if (await beforeSave?.(writes.length) === false) return respond({}, 500);
        rows = next;
      }
      return respond(rows);
    }
    if (path.startsWith("/wca/players/")) {
      const query = decodeURIComponent(path.split("/").at(-1));
      if (query === "offline") return respond({}, 503);
      const data = players.filter((p) => p.name.includes(query) || p.wca_id === query.toUpperCase());
      return respond({ data, total: data.length });
    }
    return respond({ code: "200", data: { value: "" } });
  });
  await page.goto(`${origin}/admin/acknowledgments/`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.getByText("Studio", { exact: true }).waitFor({ timeout: 30_000 });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog");
  const save = async () => {
    await button("保存").click();
    await dialog.waitFor({ state: "hidden" });
    await button("添加").and(page.locator(":enabled")).waitFor();
  };
  return { page, writes, button, dialog, save };
}

test("sorts each section stably, protects pending writes and restores the server order on failure", async (t) => {
  const pending = Promise.withResolvers();
  const { page, button, dialog, writes } = await setup(t, (n) => n === 1 ? pending.promise : true);
  const sort = button(/一键排序/);
  const sorted = [original[1], original[0], original[3], original[2], original[4]];
  await sort.click();
  await page.getByText("保存中…").waitFor();
  for (const action of ["添加", "拖动排序", "编辑", "重新加载"]) assert.ok(await button(action).first().isDisabled());
  pending.resolve(false);
  await page.getByText("保存失败", { exact: true }).waitFor();
  await sort.and(page.locator(":enabled")).waitFor();
  assert.deepEqual(writes, [sorted]);
  await sort.click();
  await page.getByText(/已在各分区内/).waitFor();
  assert.deepEqual(writes, [sorted, sorted]);
  assert.ok(await sort.isDisabled());
  await button("预览展示效果").click();
  const cards = dialog.locator(".thanks-person");
  await cards.nth(sorted.length - 1).waitFor();
  assert.equal(await dialog.locator(".thanks-featured .thanks-person").count(), 2);
  assert.equal(await dialog.locator(".thanks-others .thanks-person").count(), 3);
  const contents = await cards.allTextContents();
  assert.equal(contents.length, sorted.length);
  sorted.forEach((row, i) => assert.ok(contents[i].includes(row.nickname)));
});

test("searches names and IDs, fills a blank name, and keeps custom sponsor data on mobile", async (t) => {
  const { page, dialog, button, save, writes } = await setup(t);
  const id = dialog.getByRole("combobox");
  const name = dialog.getByRole("textbox", { name: "名称" });
  const amount = dialog.getByRole("spinbutton");
  async function selectByName() {
    await id.fill("陈");
    const option = dialog.locator(".ant-select-item-option").filter({ hasText: "陈伟" });
    await option.waitFor();
    const input = await id.boundingBox();
    const popup = await dialog.locator(".ant-select-dropdown").boundingBox();
    assert.ok(popup.y >= input.y + input.height && popup.y < input.y + input.height + 30);
    assert.ok(popup.x >= 0 && popup.x + popup.width <= page.viewportSize().width);
    await option.click();
    assert.equal(await id.inputValue(), "2026CHEN02");
  }
  await button("添加").click();
  await selectByName();
  assert.equal(await name.inputValue(), "陈伟");
  await id.fill("2026chen01");
  await id.press("Enter");
  await dialog.locator('input[value="陈林"]').waitFor();
  await amount.clear();
  await amount.pressSequentially("10.56");
  await save();
  assert.deepEqual(writes[0], [...original, { ...sponsor("陈林", 10.56), wcaID: "2026CHEN01" }]);

  await page.setViewportSize({ width: 390, height: 844 });
  await button("编辑").nth(1).click();
  await selectByName();
  assert.equal(await name.inputValue(), original[1].nickname);
  assert.equal(await amount.inputValue(), "40");
  await save();
  assert.deepEqual(writes[1][1], { ...original[1], wcaID: "2026CHEN02" });
});

test("rejects stray search text, but accepts manual and empty WCA IDs", async (t) => {
  const { button, page, dialog, save, writes } = await setup(t);
  await button("编辑").first().click();
  const id = dialog.getByRole("combobox");
  await id.fill("offline");
  await dialog.getByText(/网络请求失败/).waitFor();
  await id.fill("missing");
  await dialog.getByText("未找到选手").waitFor();
  await button("保存").click();
  await page.getByText(/编号格式不正确/).waitFor();
  assert.equal(writes.length, 0);
  await id.fill("2026test99");
  await save();
  assert.deepEqual(writes[0][0], { ...original[0], wcaID: "2026TEST99" });
  await button("编辑").first().click();
  await id.clear();
  await save();
  assert.deepEqual(writes[1], original);
});
