import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import test from "node:test";
import { chromium } from "playwright";

// Run against the output of npm run build:static.
const dist = resolve(process.env.WCA_PLAYER_STATIC_DIR ?? "dist");
const origin = "http://static.test";
const id = "2020TEST01";
const playerPath = `/wca/player/${id}/`;
const name = "Fixture Player";
const profile = {
  wcaId: id, name, countryId: "China", country_iso2: "CN", gender: "m",
  personal_records: {}, medals: {}, records: {}, geos: [],
};
const contentTypes = {
  ".html": "text/html", ".txt": "text/plain", ".js": "text/javascript",
  ".css": "text/css", ".svg": "image/svg+xml",
};

test("static WCA player links and tabs never request per-player route data", { timeout: 45_000 }, async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.WCA_PLAYER_CHROMIUM_EXECUTABLE });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1440, height: 980 } });
  await context.addInitScript(() => localStorage.setItem("cubing_pro_locale", "en-US"));
  const routeDataRequests = [];
  let playerDocuments = 0;
  let profileRequests = 0;

  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    const api = url.pathname.split("/v3/cube-api/")[1];
    if (api) {
      let json = { data: [] };
      if (api.startsWith("wca/players/")) json = [{ wca_id: id, name, iso2: "CN" }];
      if (api === "public/acknowledgments") json = [{ wcaID: id, nickname: name }];
      if (api === `wca/player/${id}`) {
        profileRequests++;
        json = profile;
      }
      if ([`wca/player/${id}/competitions`, `wca/player/${id}/results`].includes(api)) json = [];
      if (api === "diy_static/diy_rankings") json = { data: [{ id: "fixture", Description: "Fixture Board" }] };
      if (api === "diy_static/diy_rankings/fixture/results") {
        json = { data: { items: [{ id: 1, wca_id: id, name, rank: 1, score: 1000 }], total: 1 } };
      }
      return route.fulfill({ headers: { "access-control-allow-origin": "*" }, json });
    }
    if (url.hostname === "www.worldcubeassociation.org") return route.fulfill({ json: { person: {} } });
    if (url.origin !== origin) return route.abort();

    const path = decodeURIComponent(url.pathname);
    if (path.startsWith("/wca/player/") && path.endsWith(".txt")) routeDataRequests.push(path);
    const isPlayerPage = path === playerPath;
    if (isPlayerPage) playerDocuments++;
    // Mirror the production HTML fallback. A missing .txt stays missing.
    const asset = isPlayerPage ? "/wca/player/__dynamic__/index.html" : path;
    const file = resolve(dist, "." + (asset.endsWith("/") ? `${asset}index.html` : asset));
    if (!file.startsWith(dist + sep)) return route.fulfill({ status: 404 });
    const body = await readFile(file).catch(() => null);
    if (!body) return route.fulfill({ status: 404 });
    return route.fulfill({ contentType: contentTypes[extname(file)], body });
  });

  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const playerLink = page.getByRole("link", { name: id, exact: true });
  const tabs = page.locator(".wca-player-statics-tab");
  const competitions = tabs.getByRole("tab", { name: "Competitions", exact: true });
  const eventStats = tabs.getByRole("tab", { name: "Event Stats", exact: true });

  await page.goto(`${origin}/wca/players/`);
  await page.getByPlaceholder("Enter WCA ID or name").fill(id);
  await playerLink.hover();
  await page.waitForLoadState("networkidle");
  assert.deepEqual(routeDataRequests, [], "visible or hovered search links do not prefetch player route data");

  await page.goto(`${origin}/wca/diy-ranking/`);
  await playerLink.hover();
  await page.waitForLoadState("networkidle");
  assert.deepEqual(routeDataRequests, [], "the DIY table does not prefetch player route data");
  await playerLink.click();
  await page.waitForURL(origin + playerPath);
  await tabs.waitFor();
  await page.waitForLoadState("networkidle");
  assert.equal(playerDocuments, 1, "opening a player loads one document");
  assert.equal(profileRequests, 1, "the HTML fallback loads the real player's profile once");

  await competitions.click();
  await page.waitForURL(`${origin}${playerPath}?tab=competitions`);
  assert.equal(await competitions.getAttribute("aria-selected"), "true");
  await page.waitForLoadState("networkidle");
  assert.equal(playerDocuments, 1, "switching tabs stays in the current document");
  assert.equal(profileRequests, 1, "switching tabs reuses the loaded player info");
  assert.deepEqual(routeDataRequests, [], "opening the HTML fallback and changing tabs make no player .txt requests");

  await page.goto(`${origin}${playerPath}?tab=eventStats&from=ranking#wca`);
  await eventStats.waitFor();
  assert.equal(await eventStats.getAttribute("aria-selected"), "true");
  await competitions.click();
  await page.waitForURL(`${origin}${playerPath}?tab=competitions&from=ranking#wca`);
  await page.waitForLoadState("networkidle");
  assert.deepEqual(routeDataRequests, [], "direct links and tab changes make no player .txt requests");

  await page.goto(`${origin}/welcome/`);
  const thanksLink = page.getByRole("link", { name, exact: true });
  await thanksLink.hover();
  assert.equal(await thanksLink.getAttribute("href"), playerPath);
  await page.waitForLoadState("networkidle");
  assert.deepEqual(routeDataRequests, [], "the home page acknowledgment link does not prefetch player route data");
  assert.deepEqual(errors, []);
});
