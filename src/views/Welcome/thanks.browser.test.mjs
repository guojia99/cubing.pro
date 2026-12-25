import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";

const origin = process.env.HOME_TEST_URL ?? "http://127.0.0.1:3000";
const sponsor = (nickname, amount, wcaID = "", pinned = false) => ({ nickname, amount, wcaID, pinned, avatar: "", other: "Private note" });
const rows = [
  sponsor("First", 99999.99, " 2021test01 "),
  sponsor("Special", 12.5, "2022TEST02", true),
  sponsor("Anonymous", 0, "-"),
  { ...sponsor("Studio", 40, "2023TEST03", true), avatar: "/CubingProLogo.png" },
  sponsor("Third", 1, "invalid-id"),
  sponsor("LongDisplayNameWithoutSpaces", 50, "2021TEST01"),
  sponsor("Fifth", 60),
  sponsor("Sixth", 99),
  sponsor("After expansion", 25, "2024TEST04"),
  sponsor("Last", 3),
];

async function setup(t, sponsors, path = "/") {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: "reduce", serviceWorkers: "block" });
  await page.addInitScript(() => localStorage.setItem("cubing_pro_locale", "zh-CN"));
  const lookups = [];
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    const api = url.pathname.split("/v3/cube-api")[1];
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (api) {
      if (api === "/public/acknowledgments") return route.fulfill({ headers, json: sponsors });
      return route.fulfill({ headers, json: api.includes("otherLinks") ? { groups: [], links: [] } : [] });
    }
    if (url.hostname === "www.worldcubeassociation.org" && url.pathname === "/api/v0/persons") {
      const ids = url.searchParams.get("wca_ids").split(",");
      lookups.push(ids);
      const json = ids.filter((id) => id !== "2022TEST02").map((id) => ({
        person: { name: id, wca_id: id, avatar: { thumb_url: `${origin}/CubingProMiniIcon.png` } }, personal_records: {},
      }));
      return route.fulfill({ headers, json });
    }
    return url.origin === origin && route.request().method() === "GET" ? route.continue() : route.abort();
  });
  await page.goto(`${origin}${path}`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  const wall = page.locator(".thanks-wall");
  await wall.waitFor();
  return { page, wall, lookups };
}

test("the wall keeps both groups in saved order and only looks up visible sponsors without a custom avatar", async (t) => {
  const { page, wall, lookups } = await setup(t, rows);
  const names = wall.locator(".thanks-name");
  const visible = ["Special", "Studio", "First", "Anonymous", "Third", "LongDisplayNameWithoutSpaces", "Fifth", "Sixth"];
  assert.deepEqual(await names.allTextContents(), visible);
  assert.equal(await wall.locator(".thanks-count").textContent(), "10 位");
  assert.equal(await wall.locator(".thanks-art image").getAttribute("href"), "/CubingProMiniIcon.png");
  assert.doesNotMatch(await wall.textContent(), /Private note|invalid-id|¥0/);
  const first = wall.getByRole("link", { name: "First", exact: true });
  assert.equal(await first.getAttribute("href"), "/wca/player/2021TEST01/");
  await wall.locator('.thanks-featured img[src="/CubingProLogo.png"]').waitFor();
  await wall.locator('.thanks-others img[src$="CubingProMiniIcon.png"]').first().waitFor();
  assert.deepEqual(lookups, [["2022TEST02", "2021TEST01"]]);

  const toggle = wall.getByRole("button", { name: "展开其余 2 位" });
  await toggle.click();
  await wall.locator(".thanks-person").filter({ hasText: "After expansion" }).locator("img").waitFor();
  assert.deepEqual(await names.allTextContents(), [...visible, "After expansion", "Last"]);
  const collapse = wall.getByRole("button", { name: "收起名单" });
  assert.equal(await collapse.getAttribute("aria-expanded"), "true");
  await collapse.click();
  assert.equal(await toggle.getAttribute("aria-expanded"), "false");
  assert.deepEqual(await names.allTextContents(), visible);
  assert.deepEqual(lookups, [["2022TEST02", "2021TEST01"], ["2024TEST04"]]);

  for (const width of [320, 390, 640, 1440]) {
    await page.setViewportSize({ width, height: 960 });
    const overflow = await wall.evaluate((section) => [...section.querySelectorAll(".thanks-others li, .thanks-id, .thanks-amount")]
      .filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent));
    assert.deepEqual(overflow, [], `Overflow at ${width}px`);
  }
});

test("the sponsorship page omits the featured section and toggle for a short unpinned list", async (t) => {
  const { wall, lookups } = await setup(t, [sponsor("Club", 12.34)], "/buy-coffee/");
  assert.equal(await wall.locator("h3, .thanks-featured, button, a").count(), 0);
  assert.equal(await wall.locator(".thanks-amount").textContent(), "¥12.34");
  assert.deepEqual(lookups, []);
});
