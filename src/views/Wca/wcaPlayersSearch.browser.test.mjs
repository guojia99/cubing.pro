import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";

const entry = process.env.WCA_PLAYERS_URL ?? "http://127.0.0.1:3000/wca/players/";
const players = Array.from({ length: 11 }, (_, i) => ({
  wca_id: `2018GUOZ${String(i + 1).padStart(2, "0")}`, name: `Guo ${i + 1}`, iso2: "CN", gender: "m",
}));

async function setup(t, respond) {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: "reduce" });
  page.setDefaultTimeout(10_000);
  await page.addInitScript(() => localStorage.setItem("cubing_pro_locale", "zh-CN"));
  const requests = [];
  await page.route("**/v3/cube-api/**", async (route) => {
    const url = new URL(route.request().url());
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    const query = url.pathname.split("/wca/players/")[1];
    if (!query || route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const search = [decodeURIComponent(query), Number(url.searchParams.get("page")), Number(url.searchParams.get("size"))];
    requests.push(search);
    const body = JSON.stringify(await respond(...search));
    return route.fulfill({ headers, contentType: "application/json", body });
  });
  await page.goto(entry, { waitUntil: "networkidle" });
  const input = page.getByRole("textbox", { name: "WCA 选手查询" });
  const rows = page.locator("tr[data-row-key]");
  return { page, input, rows, requests };
}

test("legacy null suggests a valid ID prefix and legacy matches still link to the player", async (t) => {
  const { page, input, rows, requests } = await setup(t, query => query === "2018GUOZ0" ? players.slice(0, 9) : null);
  await page.setViewportSize({ width: 390, height: 844 });
  await input.fill(" 2018guoz0x ");
  await page.getByText("WCA ID 的最后两位应为数字。").waitFor();
  assert.equal(await page.locator(".wca-page [role=alert]").count(), 0);
  await page.getByRole("button", { name: /2018GUOZ0/ }).click();
  await rows.first().waitFor();
  assert.equal(await input.inputValue(), "2018GUOZ0");
  assert.equal(await rows.count(), 9);
  assert.equal(await page.getByRole("link", { name: "2018GUOZ01" }).getAttribute("href"), "/wca/player/2018GUOZ01/");
  assert.deepEqual(requests, [["2018guoz0x", 1, 10], ["2018GUOZ0", 1, 10]]);
});

test("paging requests one page at a time, resets on new input and distinguishes bad data from no matches", async (t) => {
  let malformed = true;
  const { page, input, rows, requests } = await setup(t, (query, number, size) => {
    if (query === "Guo") return { data: players.slice((number - 1) * size, number * size), total: players.length };
    if (query === "missing") return { data: [], total: 0 };
    if (malformed) {
      malformed = false;
      return { data: [{ name: "Missing ID" }], total: 1 };
    }
    return [];
  });
  await input.fill("Guo");
  await rows.nth(9).waitFor();
  await page.locator(".ant-pagination-item-2").click();
  await page.getByRole("link", { name: "2018GUOZ11" }).waitFor();
  assert.equal(await rows.count(), 1);
  await input.fill("missing");
  await page.getByText("未找到匹配的选手").waitFor();
  assert.equal(await rows.count(), 0);
  assert.deepEqual(requests, [["Guo", 1, 10], ["Guo", 2, 10], ["missing", 1, 10]]);
  await input.fill("invalid");
  await page.getByText(/查询结果格式异常/).waitFor();
  await page.getByRole("button", { name: "重新查询" }).click();
  await page.getByText("未找到匹配的选手").waitFor();
  assert.equal(await page.locator(".wca-page [role=alert]").count(), 0);
});

test("composition and invalid lengths suppress searches and clearing cancels an in-flight request", async (t) => {
  const pending = Promise.withResolvers();
  const { page, input, rows, requests } = await setup(t, query => query === "郭" ? pending.promise : players);
  await input.dispatchEvent("compositionstart");
  await input.fill("guo");
  await page.waitForTimeout(400);
  assert.deepEqual(requests, []);
  await input.fill("郭");
  const started = page.waitForRequest(r => r.method() === "GET" && decodeURIComponent(r.url()).includes("/players/郭"));
  await input.dispatchEvent("compositionend");
  const request = await started;
  const cancelled = page.waitForEvent("requestfailed", r => r === request);
  await input.clear();
  pending.resolve([players[0]]);
  await cancelled;
  assert.equal(await rows.count(), 0);
  await input.fill("a".repeat(33));
  await page.getByText(/不能超过 32/).waitFor();
  await input.fill("a".repeat(32));
  await input.press("Enter");
  await rows.first().waitFor();
  assert.equal(await rows.count(), 10);
  assert.deepEqual(requests, [["郭", 1, 10], ["a".repeat(32), 1, 10]]);
});
