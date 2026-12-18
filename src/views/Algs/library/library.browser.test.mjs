// Run after build:static. All API calls are intercepted; never write to a live account.
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import assert from "node:assert/strict";
const types = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".html": "text/html",
  ".txt": "text/plain",
  ".svg": "image/svg+xml",
};
const root = resolve("dist");
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    let path = resolve(root, "." + decodeURIComponent(url.pathname));
    if (!path.startsWith(root + "/")) throw Error("path");
    if (!extname(path)) path = resolve(path, "index.html");
    const file = await readFile(path);
    res.writeHead(200, { "Content-Type": types[extname(path)] ?? "application/octet-stream" });
    res.end(file);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
const browser = await chromium.launch({ headless: true });
try {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = "http://127.0.0.1:" + server.address().port;
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: "zh-CN" });
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const entries = [];
  let blocked = false;
  await page.route("**/*", async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname;
    if (url.origin === origin && !path.includes("cube-api")) return route.continue();
    const ok = (data) => route.fulfill({ json: { code: "200", data } });
    if (path.endsWith("/auth/current")) return ok({ id: 1, Name: "Test", Auth: 1, CubeID: "TEST" });
    if (path.endsWith("/user/formula-library"))
      return ok({
        items: entries,
        usage: { used: entries.length * 100, total: 10485760, remaining: 10485760 - entries.length * 100 },
      });
    if (req.method() === "PUT" && path.includes("/user/formula-library/")) {
      if (blocked) return route.fulfill({ status: 409, json: { msg: "quota_exceeded" } });
      const { data } = req.postDataJSON();
      const item = { id: path.split("/").at(-1), data, revision: "123456abcdefabcd" };
      entries.push(item);
      return ok({ item });
    }
    if (path.endsWith("/public/shared-formulas")) return ok({ items: [], total: 0 });
    if (path.endsWith("/shared-formulas/reactions")) return ok({ favorites: [], votes: [] });
    return ok({});
  });
  await page.addInitScript(() => {
    localStorage.setItem("cubing_pro_locale", "zh-CN");
    localStorage.setItem("algs_custom_333-PLL-Case", '["U R U"]');
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  try {
    await page.goto(origin + "/algs/custom/");
    await page.getByText("PLL · Case", { exact: false }).first().waitFor();
    await button("+ 添加公式").click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("标题").fill("测试公式");
    await dialog.getByLabel("解法 1").fill("U R");
    await dialog.getByLabel("私人备注").fill("notes");
    await dialog.getByRole("button", { name: "保存", exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    // A refresh would mask a stale modal lock. Exercise real pointer clicks first.
    await button("编辑").first().click();
    await dialog.getByRole("button", { name: "取消", exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    await page.locator("summary").filter({ hasText: "2D / 3D" }).first().click();
    await button("2D").first().waitFor();
    await page.reload();
    await page.getByText("测试公式", { exact: false }).first().waitFor();
    assert.equal(await page.getByText("PLL · Case", { exact: false }).count(), 1);
    await page.evaluate(() =>
      localStorage.setItem("authToken_cubing_pro", JSON.stringify({ token: "mock", expire: "2099-01-01T00:00:00Z" })),
    );
    await page.reload();
    await page.getByText("公式存储额度", { exact: true }).waitFor();
    assert.ok((await page.locator("body").innerText()).includes("10 MiB"));
    await button("上传至云端").first().click();
    await page.getByText("云端 · 1", { exact: true }).waitFor();
    assert.equal(entries.length, 1);
    blocked = true;
    await button("上传至云端").click();
    await page.getByText("云端空间不足", { exact: false }).waitFor();
    assert.equal(await button("上传至云端").count(), 1);
    assert.equal(await page.evaluate(() => localStorage.getItem("algs_custom_333-PLL-Case")), '["U R U"]');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    // Simulate two independently edited copies of the same UUID.
    const pending = await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const db = indexedDB.open("cubing-personal-formulas");
          db.onerror = () => reject(db.error);
          db.onsuccess = () => {
            const rows = db.result.transaction("entries").objectStore("entries").getAll();
            rows.onsuccess = () => {
              db.result.close();
              resolve(rows.result[0]);
            };
          };
        }),
    );
    entries.push({ ...pending, revision: "3333333333333333", data: { ...pending.data, title: "云端变更" } });
    blocked = false;
    await page.reload();
    await button("都保留").waitFor();
    await button("都保留").click();
    await page.getByText("云端 · 3", { exact: true }).waitFor();
    assert.notEqual(entries[2].id, pending.id);
    assert.equal(entries[2].data.title, pending.data.title);
    assert.equal(entries[1].data.title, "云端变更");
    await page.reload();
    await page.getByText("本机 · 0", { exact: true }).waitFor();
    await page.goto(origin + "/algs/shared/");
    await button("收藏快照").waitFor();
    assert.deepEqual(errors, []);
    console.log("PASS mobile, legacy migration, device persistence, quota, upload rejection, community");
  } catch (e) {
    console.error((await page.locator("body").innerText()).slice(-650), errors.slice(0, 3));
    throw e;
  }
} finally {
  await browser.close();
  server.close();
}
