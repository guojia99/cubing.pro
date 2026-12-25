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

async function serveAsset(route, path) {
  // Mirror the production HTML fallback. A missing .txt stays missing.
  const asset = path === playerPath ? "/wca/player/__dynamic__/index.html" : path;
  const file = resolve(dist, "." + (asset.endsWith("/") ? `${asset}index.html` : asset));
  if (!file.startsWith(dist + sep)) return route.fulfill({ status: 404 });
  const body = await readFile(file).catch(() => null);
  if (!body) return route.fulfill({ status: 404 });
  return route.fulfill({ contentType: contentTypes[extname(file)], body });
}

test("static WCA player links and tabs never request per-player route data", { timeout: 45_000 }, async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.WCA_PLAYER_CHROMIUM_EXECUTABLE });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1440, height: 980 } });
  await context.addInitScript(() => localStorage.setItem("cubing_pro_locale", "en-US"));
  const user = { id: 7, Name: "Menu Tester", CubeID: "LOCAL", WcaID: ` ${id.toLowerCase()} ` };
  const routeDataRequests = [];
  let playerDocuments = 0;
  let profileRequests = 0;

  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    const api = url.pathname.split("/v3/cube-api/")[1];
    if (api) {
      let json = { data: [] };
      if (api === "auth/current") json = { data: user };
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
    return serveAsset(route, path);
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
  const wcaProfileLink = page.locator(`a[href="https://www.worldcubeassociation.org/persons/${id}"]`);
  assert.equal(await wcaProfileLink.count(), 1, "the WCA icon opens the official WCA profile");
  assert.equal(playerDocuments, 1, "opening a player loads one document");
  assert.equal(profileRequests, 1, "the HTML fallback loads the real player's profile once");

  assert.deepEqual(await page.locator(".rating-row .rating-grade").allTextContents(), Array(8).fill("—"));
  assert.equal(await page.locator(".rating-overall .rating-grade").textContent(), "—");
  assert.equal(await page.locator(".rating-overall .rating-points").count(), 0);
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

  await page.evaluate(() => localStorage.setItem("authToken_cubing_pro", JSON.stringify({ token: "menu-fixture" })));
  const avatar = page.getByRole("button", { name: user.Name, exact: true });
  const wcaMenuItem = page.getByRole("menuitem", { name: "WCA profile", exact: true });
  await page.reload();
  await avatar.click();
  assert.equal(await wcaMenuItem.getAttribute("href"), playerPath);
  await wcaMenuItem.click();
  await page.waitForURL(origin + playerPath);
  await tabs.waitFor();
  assert.equal(context.pages().length, 1, "the profile opens in the current tab");
  assert.deepEqual(routeDataRequests, [], "the user menu uses the static player page");

  user.WcaID = "  ";
  await page.reload();
  await avatar.click();
  await page.getByRole("menuitem", { name: "Profile", exact: true }).waitFor();
  assert.equal(await wcaMenuItem.count(), 0, "users without a WCA ID have no WCA menu item");
  assert.deepEqual(errors, []);
});

function ratingFixture() {
  const pb = (best, world_rank, world_count = 10000) => ({ best, world_rank, world_count, country_rank: 3, continent_rank: 8 });
  const personal_records = {
    333: { single: pb(582, 15, 220000), average: pb(827, 3000, 180000) },
    222: { single: pb(155, 720), average: pb(310, 440) },
    444: { single: pb(2300, 1) }, 555: { single: pb(5430, 20) }, 666: { single: pb(15100, 750) },
    '333oh': { single: pb(1320, 1120), average: pb(1820, 2130) },
    '333bf': { single: { ...pb(5560, 840), world_participants: 16000 }, average: null }, '333fm': { single: pb(29, 500), average: pb(3067, 425) },
    clock: { single: pb(930, 5000) }, minx: { single: pb(6700, 950) }, pyram: { single: pb(320, 980) },
  };
  const benchmarks = {
    333: [276, 384], 222: [39, 86], 444: [2300], 555: [3431], 666: [6504], '333oh': [610, 810],
    '333bf': [1190], '333fm': [16, 2000], clock: [210], minx: [2260], pyram: [73],
  };
  for (const [event, record] of Object.entries(personal_records)) {
    record.single.world_best = benchmarks[event][0];
    if (record.average) record.average.world_best = benchmarks[event][1];
  }
  const player = { ...profile, name: 'Xiaochuan Lin (林晓川)', personal_records, competition_count: 16 };
  const competitions = Array.from({ length: 16 }, (_, i) => {
    const date = new Date(Date.now() - (16 - i) * 38 * 86400000).toISOString().slice(0, 10);
    const championship_types = { 2: ['world', 'AU'], 4: ['US', '_North America'], 7: ['VN'] }[i] ?? [];
    return { id: `Example${i}`, name: `Example ${i}`, start_date: date, end_date: date, country_iso2: 'CN',
      event_ids: ['333'], championship_types };
  });
  const results = competitions.map((competition, i) => ({
    id: i, competition_id: competition.id, competition_name: competition.name, event_id: '333', round_type_id: 'f',
    best: 720, average: [908, 899, 890, 902, 867, 870][i % 6], attempts: [720, 860, 902, 910, i % 4 ? 965 : -1],
    pos: i % 5 === 0 ? 1 : 4, format_id: 'a', regional_single_record: '', regional_average_record: '',
  }));
  return { player, competitions, results };
}

async function mockRatingData(context) {
  const { player, competitions, results } = ratingFixture();
  const apiRequests = [];
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    const api = url.pathname.split('/v3/cube-api/')[1];
    if (api) {
      let json = { data: [] };
      if (api.startsWith(`wca/player/${id}`)) apiRequests.push(api);
      if (api === `wca/player/${id}`) json = player;
      if (api === `wca/player/${id}/competitions`) json = competitions;
      if (api === `wca/player/${id}/results`) json = results;
      return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json });
    }
    if (url.hostname === 'www.worldcubeassociation.org') return route.fulfill({ json: { person: {} } });
    if (url.origin !== origin) return route.abort();
    return serveAsset(route, decodeURIComponent(url.pathname));
  });
  return { player, competitions, results, apiRequests };
}

test('swiping radar labels and score bars scrolls without tooltips, tapping opens details', async t => {
  const browser = await chromium.launch({ executablePath: process.env.WCA_PLAYER_CHROMIUM_EXECUTABLE });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await mockRatingData(context);
  await context.addInitScript(() => localStorage.setItem('cubing_pro_locale', 'zh-CN'));
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(origin + playerPath);
  await page.locator('.rating-toolbar .toggle-option').nth(1).tap();
  const modal = page.locator('.player-rating-modal');
  const tips = page.locator('.rating-tooltip');
  const session = await context.newCDPSession(page);
  const swipe = async target => {
    const { x, y, top } = await target.evaluate(el => {
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      const box = el.getBoundingClientRect();
      return { x: box.left + box.width / 2, y: box.top + box.height / 2, top: window.scrollY };
    });
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (const distance of [20, 50, 90, 120]) {
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - distance }] });
    }
    await page.waitForFunction(start => window.scrollY > start, top);
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    assert.equal(await tips.count(), 0, 'scrolling should never mount a rating tooltip');
    assert.equal(await modal.count(), 0);
  };
  const row = page.locator('.rating-row[data-axis="short"]');
  const axis = page.locator('button.rating-axis').filter({ hasText: '正阶' });
  await swipe(row);
  await swipe(page.locator('.rating-row[data-axis="fewest"]'));
  await swipe(axis);
  for (const [target, name] of [[row, '短时'], [axis, '正阶']]) {
    await target.tap();
    assert.match(await modal.locator('.ant-modal-title').innerText(), new RegExp(name));
    await modal.locator('.ant-modal-close').tap();
    await modal.waitFor({ state: 'hidden' });
    assert.equal(await tips.count(), 0, 'restoring focus after a tap must not leave a tooltip');
  }
});

test('speed targets show separate single and average gaps on the radar, including mobile', async t => {
  const browser = await chromium.launch({ executablePath: process.env.WCA_PLAYER_CHROMIUM_EXECUTABLE });
  t.after(() => browser.close());
  const context = await browser.newContext();
  const { player } = await mockRatingData(context);
  player.personal_records = { 333: {
    single: { best: 432, world_rank: 100, world_count: 293851, world_best: 251, country_rank: 10,
      world_top_times: { top3: 276, top10: 332, top25: 360, top50: 405, top200: 469, top1000: 570 } },
    average: { best: 624, world_rank: 200, world_count: 288445, world_best: 351, country_rank: 12,
      world_top_times: { top3: 407, top10: 443, top25: 520, top50: 549, top200: 624, top1000: 733 } },
  } };
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.addInitScript(() => localStorage.setItem('cubing_pro_locale', 'zh-CN'));
  await page.goto(`${origin}${playerPath}`);
  await page.locator('.rating-toolbar .toggle-option').last().click();
  await page.locator('.rating-axis').first().click();
  const modal = page.getByRole('dialog');
  const table = modal.getByRole('table', { name: '成绩阶梯' });
  await table.waitFor();
  assert.equal(await page.locator('.rating-s-gate').count(), 1);
  assert.deepEqual(await table.locator('tbody .rating-grade').allTextContents(),
    ['B', 'A', 'A+', 'S-', 'S', 'SS-', 'SS', 'SSS-', 'SSS', 'SSS+', 'Ex']);
  assert.deepEqual(await table.locator('small').allTextContents(), ['还差 0.27', '还差 0.75']);
  assert.deepEqual(await table.locator('tbody tr').nth(-3).locator('td').allTextContents(), ['3.60', '5.20', '—']);
  assert.deepEqual(await table.locator('tbody tr').nth(-2).locator('td').allTextContents(), ['3.32', '4.43', '26']);
  assert.deepEqual(await table.locator('tbody tr').last().locator('td').allTextContents(), ['—', '4.07', '27']);
  assert.deepEqual(await table.locator('[data-gate] td').allTextContents(), ['✓ 8.00', '✓ 10.00', '20']);
  assert.deepEqual(await table.locator('[aria-current=step] .rating-grade').allTextContents(), ['SS']);
  assert.deepEqual((await table.locator('td b').allTextContents()).slice(-4), ['✓ 5.70', '✓ 7.33', '✓ 4.69', '✓ 6.24']);
  assert.match(await modal.innerText(), /平均也要达到对应门槛/);
  assert.match(await modal.innerText(), /Kinch 56.25%/);
  assert.equal(await modal.locator('.rating-single-cap').count(), 0);
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'hidden' });
  Object.assign(player.personal_records[333].single, { best: 850, world_rank: 10000 });
  Object.assign(player.personal_records[333].average, { best: 1250, world_rank: 25000 });
  await page.reload();
  await page.locator('.rating-toolbar .toggle-option').last().click();
  await page.locator('.rating-axis').first().click();
  await table.waitFor();
  assert.equal(await modal.locator('.ant-modal-title .rating-grade').textContent(), 'A');
  assert.match(await modal.innerText(), /平均达到 12\.00 即可升至 A\+，还差 0\.50/);
  assert.deepEqual(await table.locator('[aria-current=step] .rating-grade').allTextContents(), ['S-']);
  assert.match(await modal.innerText(), /平均未达 A\+，单次按 18 分计入项目分/);
  assert.deepEqual(await table.locator('small').allTextContents(), ['还差 0.50', '还差 0.50']);
  assert.deepEqual(await table.locator('tbody tr').nth(2).locator('td').allTextContents(), ['✓ 10.00', '12.00还差 0.50', '18']);
  for (const width of [1280, 375, 320]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(await modal.locator('.ant-modal-body').evaluate(el => el.scrollWidth <= el.clientWidth));
  }
  Object.assign(player.personal_records[333].single, { best: 360, world_rank: 25 });
  for (const [world_rank, best, grade, hint] of [
    [27, 521, 'SSS-', /升至 SSS 需要平均进入世界前 25 名 · 5\.20/],
    [11, 449, 'SSS', /升至 SSS\+ 需要平均进入世界前 10 名 · 4\.43/],
    [4, 417, 'SSS+', /平均成绩进入世界前三/],
    [3, 407, 'Ex', /已达最高等级/],
  ]) {
    Object.assign(player.personal_records[333].average, { best, world_rank });
    await page.reload();
    await page.locator('.rating-toolbar .toggle-option').last().click();
    await page.locator('.rating-axis').first().click();
    await table.waitFor();
    assert.equal(await modal.locator('.ant-modal-title .rating-grade').textContent(), grade);
    assert.match(await modal.locator('.rating-summary').innerText(), hint);
    assert.ok(await modal.locator('.ant-modal-body').evaluate(el => el.scrollWidth <= el.clientWidth));
  }
});

test('event ladders highlight the highest achieved result independently of the event grade', async t => {
  const browser = await chromium.launch({ executablePath: process.env.WCA_PLAYER_CHROMIUM_EXECUTABLE });
  t.after(() => browser.close());
  const context = await browser.newContext();
  const { player, apiRequests } = await mockRatingData(context);
  player.personal_records = {
    skewb: {
      single: { best: 217, world_rank: 1390, world_count: 75320, world_best: 73,
        world_top_times: { top3: 80, top10: 86, top25: 96, top50: 104, top200: 133, top1000: 196 } },
      average: { best: 360, world_rank: 842, world_count: 72223, world_best: 137,
        world_top_times: { top3: 151, top10: 157, top25: 180, top50: 206, top200: 266, top1000: 374 } },
    },
    222: { single: { best: 208, world_rank: 20000 }, average: { best: 328, world_rank: 12000 } },
    '333bf': { single: { best: 13615, world_rank: 4868, world_count: 12520, world_participants: 20763, world_best: 1156 } },
    '333fm': { single: { best: 19, world_rank: 80 }, average: { best: 2167, world_rank: 36 } },
    '333mbf': { single: { best: 680354800, world_rank: 66, world_count: 4391, world_participants: 6976, world_best: 380350302 } },
  };
  player.rating_targets = { as_of: '2026-12-22', events: {
    '333bf': { single: { by_points: { 11: 15624, 12: 11383, 20: 1959 } }, average: { by_points: { 20: 4402 } } },
  } };
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.addInitScript(() => localStorage.setItem('cubing_pro_locale', 'zh-CN'));
  await page.goto(origin + playerPath);
  await page.locator('.rating-toolbar .toggle-option').last().click();
  const modal = page.getByRole('dialog');
  const table = modal.getByRole('table', { name: '成绩阶梯' });
  const current = table.locator('[aria-current=step]');
  for (const [event, grade] of [['skewb', 'SS-'], ['222', 'S-'], ['333bf', 'C'], ['333fm', 'S+'], ['333mbf', 'S'], ['555bf'], ['fto']]) {
    await page.locator(`.rating-row[data-axis="event-${event}"]`).click();
    await table.waitFor();
    assert.deepEqual(await current.locator('.rating-grade').allTextContents(), grade ? [grade] : [], event);
    assert.equal(await table.locator('[data-gate] .rating-grade').innerText(), 'S');
    assert.equal(await table.locator('[data-gate] span').innerText(), '竞技门槛');
    if (event === 'skewb') {
      assert.equal(await modal.locator('.ant-modal-title .rating-grade').textContent(), 'S+');
      assert.deepEqual(await current.locator('td').allTextContents(), ['1.96还差 0.21', '✓ 3.74', '22']);
      assert.deepEqual(await table.locator('small').allTextContents(), ['还差 0.21', '还差 0.94']);
      const background = row => row.evaluate(el => getComputedStyle(el).backgroundColor);
      assert.notEqual(await background(current), await background(table.locator('[data-gate]')));
    }
    if (event === '333bf') {
      assert.deepEqual(await table.locator('[data-gate] td').allTextContents(), ['19.59', '44.02', '20']);
      assert.deepEqual(await table.locator('small').allTextContents(), ['还差 22.32']);
      assert.match(await modal.innerText(), /WCA 每日数据/);
      assert.equal(await modal.locator('time').getAttribute('datetime'), '2026-12-22');
    }
    if (event === '333mbf') {
      assert.deepEqual(await table.locator('thead th').allTextContents(), ['成绩阶梯', '单次', '得分']);
      assert.deepEqual(await current.locator('td').allTextContents(), ['✓ 31/31 59:08', '20']);
      assert.match(await table.innerText(), /净分还差 4 分/);
    }
    if (event === '555bf') {
      assert.equal(await table.locator('td b, small').count(), 0);
      assert.match(await modal.innerText(), /2026-12-23/);
      assert.equal(await modal.locator('time').count(), 0);
    }
    if (event === 'fto') assert.match(await modal.innerText(), /暂时只显示分数门槛/);
    for (const width of [1280, 375, 320]) {
      await page.setViewportSize({ width, height: 844 });
      assert.ok(await modal.locator('.ant-modal-body').evaluate(el => el.scrollWidth <= el.clientWidth), `${event} at ${width}px`);
    }
    await page.keyboard.press('Escape');
    await modal.waitFor({ state: 'hidden' });
  }
  assert.equal(apiRequests.filter(path => path === `wca/player/${id}`).length, 1);
});

test('player radar switches locally, shows rating evidence and fits mobile screens', { timeout: 45_000 }, async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.WCA_PLAYER_CHROMIUM_EXECUTABLE });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1440, height: 980 } });
  const { player, competitions, results, apiRequests } = await mockRatingData(context);
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const url = `${origin}${playerPath}?from=ranking#wca`;
  const card = page.locator('.wca-player-container');
  const modal = page.getByRole('dialog');
  const rows = page.locator('.rating-row');
  const axes = page.locator('.rating-axis');
  const overall = card.locator('.player-rating-identity .rating-overall');
  const assertEventAlignment = async () => {
    const metrics = await rows.evaluateAll(items => items.map(row => {
      const name = row.querySelector('.rating-axis-name');
      const track = row.querySelector('.rating-track').getBoundingClientRect();
      const grade = row.querySelector('.rating-grade').getBoundingClientRect();
      const left = row.getBoundingClientRect().left;
      return { label: name.textContent, clipped: name.scrollWidth > name.clientWidth,
        start: track.left - left, end: track.right - left, grade: grade.right - left };
    }));
    for (const item of metrics) {
      assert.ok(!item.clipped, item.label);
      for (const edge of ['start', 'end', 'grade']) {
        assert.ok(Math.abs(item[edge] - metrics[0][edge]) < 1, `${item.label} ${edge} misaligned`);
      }
    }
  };
  const assertScore = async (label, points, grade) => {
    assert.equal(await overall.locator('.rating-overall-label > span').first().textContent(), label);
    assert.equal(await overall.locator('.rating-points').textContent(), points);
    assert.equal(await overall.locator('.rating-grade').textContent(), grade);
    const color = selector => overall.locator(selector).evaluate(el => getComputedStyle(el).color);
    assert.equal(await color('.rating-points'), await color('.rating-grade'));
  };
  const switcher = page.locator('.rating-toolbar .toggle-option');
  await page.addInitScript(() => {
    localStorage.setItem('cubing_pro_locale', 'zh-CN');
    localStorage.setItem('cubing-pro-theme', window.innerWidth < 600 ? 'dark' : 'light');
  });
  await page.goto(url);
  await card.waitFor();
  assert.equal(await axes.count(), 8);
  assert.equal(await rows.count(), 8);
  const grades = ['S+', 'B+', 'B-', 'SS+', 'B-', 'A-', 'C+', 'C-'];
  assert.deepEqual(await rows.locator('.rating-grade').allTextContents(), grades);
  assert.deepEqual(await axes.locator('.rating-grade').allTextContents(), grades);
  const initialRequests = [...apiRequests];
  await assertScore('综合评分', '1653', 'A-');
  await overall.click();
  assert.match(await modal.innerText(), /加权分 1653 \/ 2700/);
  assert.match(await modal.innerText(), /升至 A 还需 47 分/);
  const breakdown = await modal.locator('.rating-breakdown td:is(:nth-child(2), :nth-child(4))').allTextContents();
  assert.equal(breakdown.length, 16);
  assert.ok(breakdown.every(value => /^\d+$/.test(value)));
  const contributions = await modal.locator('.rating-breakdown td:nth-child(4)').allTextContents();
  assert.equal(contributions.reduce((total, value) => total + Number(value), 0), 1653);
  assert.deepEqual(await modal.locator('tbody .rating-grade').allTextContents(), grades);
  assert.deepEqual(await modal.locator('tbody td:nth-child(3)').allTextContents(),
    ['20%', '25%', '15%', '10%', '10%', '5%', '10%', '5%']);
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'hidden' });
  await page.locator('.rating-help').focus();
  await page.keyboard.press('Tab');
  const axisTip = page.getByRole('tooltip').filter({ hasText: '单次 · S+' });
  await axisTip.waitFor();
  await rows.nth(1).hover();
  const tooltip = page.getByRole('tooltip').filter({ hasText: '加权分 15.23 / 27' });
  await tooltip.waitFor();
  await axisTip.waitFor({ state: 'hidden' });
  assert.equal(await page.locator('.rating-tooltip:visible').count(), 1);
  assert.match(await tooltip.innerText(), /4 个项目 · 项目均分 14.8/);
  assert.match(await tooltip.innerText(), /升至 A- 还需 0.77 分/);
  assert.doesNotMatch(await tooltip.innerText(), /需世界第/);
  await rows.nth(1).click();
  await tooltip.waitFor({ state: 'hidden' });
  assert.equal(await modal.locator('.rating-event').count(), 4);
  assert.deepEqual(await modal.locator('.rating-bonus').allTextContents(), ['+30%', '+20%', '+10%']);
  assert.match(await modal.innerText(), /1.6667%/);
  assert.match(await modal.innerText(), /#3,000 \/ 180,000/);
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'hidden' });
  await rows.nth(2).click();
  assert.match(await modal.innerText(), /11\/17/);
  assert.match(await modal.innerText(), /加权分 13.3/);
  assert.equal(await modal.locator('.rating-trend').count(), 17);
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'hidden' });
  await rows.nth(3).click();
  assert.match(await modal.innerText(), /成功 76\/80 次/);
  assert.match(await modal.innerText(), /曲线稳定度 96.05% · 加权成功率 95%/);
  assert.match(await modal.innerText(), /升至 SSS- 还需 1.06 个百分点/);
  assert.deepEqual(await modal.locator('tbody td').allTextContents(), ['100%', '86.84%', '76/80']);
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'hidden' });
  await rows.nth(4).click();
  assert.match(await modal.innerText(), /计分比例 49.86%/);
  assert.match(await modal.innerText(), /长期占 80%，近一年占 20%/);
  assert.deepEqual(await modal.locator('tbody td').allTextContents(), ['16', '0%', '-0.83%']);
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'hidden' });
  await rows.nth(6).click();
  assert.match(await modal.innerText(), /锦标赛 3 场 · 大赛积分 7 分/);
  assert.match(await modal.innerText(), /世锦赛 1 · 洲际赛 1 · 国家赛 1/);
  assert.deepEqual(await modal.locator('.rating-championship b').allTextContents(), ['国家赛 · 1 分', '洲际赛 · 2 分', '世锦赛 · 4 分']);
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'hidden' });
  await switcher.nth(1).click();
  assert.equal(await axes.count(), 9);
  assert.equal(await rows.count(), 9);
  await assertScore('项目分组评分', '1352', 'B-');
  const groupGrades = await axes.locator('.rating-grade').allTextContents();
  const groupNames = await rows.locator('.rating-axis-name').allTextContents();
  await overall.click();
  assert.match(await modal.innerText(), /项目分组评分 1352 \/ 2700/);
  assert.match(await modal.innerText(), /升至 B 还需 48 分/);
  assert.match(await modal.innerText(), /九个分组等权/);
  const groupTable = modal.locator('table[aria-label="项目分组评分"]');
  assert.deepEqual(await groupTable.locator('tbody th').allTextContents(), groupNames.map((name, i) => `${name} ${groupGrades[i]}`));
  assert.deepEqual(await groupTable.locator('tbody tr').nth(3).locator('td').allTextContents(), ['1/4', '10.47']);
  assert.doesNotMatch(await groupTable.innerText(), /权重/);
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'hidden' });
  assert.equal(await rows.nth(7).locator('.rating-grade').textContent(), 'A-');
  await axes.nth(7).click();
  assert.equal(await modal.locator('.rating-member').count(), 4);
  const details = await modal.innerText();
  assert.match(details, /16\.6 \/ 27/);
  assert.match(details, /3\/4/);
  assert.match(details, /0.2%/);
  assert.match(details, /7.5%/);
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'hidden' });
  await page.locator('.rating-row[data-axis="blind"]').click();
  const blindDetails = await modal.innerText();
  assert.match(blindDetails, /加权分 10\.47 \/ 27/);
  assert.match(blindDetails, /14\.96 × 60%/);
  assert.match(blindDetails, /组内均分 3\.74 × 40%/);
  assert.match(blindDetails, /升至 S- 至少需要两项成绩/);
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'hidden' });
  await switcher.last().click();
  assert.equal(await axes.count(), 18);
  assert.equal(await rows.count(), 18);
  await assertEventAlignment();
  assert.equal(await axes.locator('.cubing-icon').count(), 18);
  await assertScore('全项目评分', '1052', 'C-');
  assert.equal(await axes.nth(2).locator('.rating-grade').textContent(), 'SSS+');
  assert.equal(await card.locator('.rating-ex-point').count(), 0);
  await axes.first().click();
  assert.doesNotMatch(await modal.innerText(), /NR #/);
  assert.match(await modal.innerText(), /Kinch 47.42%/);
  assert.deepEqual(await modal.locator('.rating-pb .rating-bonus').allTextContents(), ['30%', '70%']);
  assert.equal((await modal.innerText()).match(/5\.82/g)?.length, 1);
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'hidden' });
  await axes.nth(6).click();
  assert.match(await modal.innerText(), /尝试人数 16,000 · 底分 8/);
  assert.doesNotMatch(await modal.innerText(), /NR #/);
  assert.deepEqual(await modal.locator('.rating-pb .rating-bonus').allTextContents(), ['100%']);
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'hidden' });
  await rows.last().click();
  assert.match(await modal.innerText(), /FTO 暂无成绩，不计入评分/);
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'hidden' });
  await overall.click();
  assert.match(await modal.innerText(), /全项目评分 1052 \/ 2700/);
  assert.equal(await modal.locator('tbody tr').count(), 18);
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'hidden' });
  await page.locator('.rating-help').click();
  await modal.getByText(/Cubing Pro 自定义评级/).waitFor();
  assert.match(await modal.innerText(), /单次 20% · 平均 25% · 全能 15%/);
  assert.match(await modal.innerText(), /九个分组等权/);
  assert.match(await modal.innerText(), /30%、20%、10%/);
  assert.match(await modal.innerText(), /均分，占 40%/);
  assert.match(await modal.innerText(), /Kinch 60%、世界名次 35%、世界排名比例 5%/);
  assert.match(await modal.innerText(), /前 3、10、50、200、1000 .*27、26、25、23、22 分/);
  assert.match(await modal.innerText(), /第 1–3 名为 Ex，4–10 名为 SSS\+，11–25 名为 SSS，26–50 名为 SSS-/);
  assert.match(await modal.innerText(), /单次 70%、平均 30%/);
  assert.match(await modal.innerText(), /平均成绩进入世界前三.*仅多盲按单次世界排名判定/);
  assert.match(await modal.innerText(), /> 98%/);
  assert.equal(await modal.locator('table').first().locator('td').count(), 27);
  assert.match(await modal.innerText(), /计入 DNF，排除仅有 DNS/);
  assert.match(await modal.innerText(), /每少 1\/3 步加 1 分/);
  assert.equal(await modal.locator('table[aria-label="最少步"] tbody tr').count(), 7);
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'hidden' });
  await switcher.first().click();
  await assertScore('综合评分', '1653', 'A-');
  assert.equal(page.url(), url);
  assert.deepEqual(apiRequests, initialRequests);
  await page.setViewportSize({ width: 375, height: 844 });
  await page.reload();
  await card.waitFor();
  await page.locator('html.dark').waitFor();
  await assertScore('综合评分', '1653', 'A-');
  for (const view of [0, 1, 2]) {
    await switcher.nth(view).click();
    const { chart, bars, viewport, width } = await page.evaluate(() => ({
      chart: document.querySelector('.rating-chart').getBoundingClientRect().bottom,
      bars: document.querySelector('.rating-bars').getBoundingClientRect().top,
      viewport: window.innerWidth, width: document.documentElement.scrollWidth,
    }));
    assert.ok(chart <= bars);
    assert.equal(width, viewport);
    if (view === 2) await assertEventAlignment();
    if (view === 1) {
      await assertScore('项目分组评分', '1352', 'B-');
      await overall.click();
      assert.deepEqual(await modal.locator('tbody .rating-grade').allTextContents(), groupGrades);
      assert.ok(await modal.locator('.ant-modal-body').evaluate(el => el.scrollWidth <= el.clientWidth));
      await page.keyboard.press('Escape');
      await modal.waitFor({ state: 'hidden' });
    }
    if (view === 0) {
      await axes.first().click();
      assert.equal(await modal.locator('.rating-event').count(), 11);
      assert.equal(await modal.locator('.rating-event').first().locator('.rating-grade').textContent(), 'SSS+');
      assert.ok(await modal.locator('.ant-modal-body').evaluate(el => el.scrollWidth <= el.clientWidth));
      await page.keyboard.press('Escape');
      await modal.waitFor({ state: 'hidden' });
      for (const index of [3, 4, 6]) {
        await rows.nth(index).click();
        await modal.waitFor();
        assert.ok(await modal.locator('.ant-modal-body').evaluate(el => el.scrollWidth <= el.clientWidth));
        await page.keyboard.press('Escape');
        await modal.waitFor({ state: 'hidden' });
      }
    }
  }
  await switcher.nth(1).click();
  await page.locator('.rating-row[data-axis="fewest"]').click();
  assert.match(await modal.innerText(), /30\.67/);
  assert.match(await modal.innerText(), /每少 1\/3 步加 1 分/);
  assert.doesNotMatch(await modal.innerText(), /NR #|Kinch/);

  // Older snapshots may omit counts, and a new competitor may have no attempt data yet.
  player.personal_records = { 333: { single: { best: 582, world_rank: 1 }, average: { best: 827, world_rank: 4 } } };
  player.competition_count = 1;
  competitions.splice(1);
  delete competitions[0].championship_types;
  results.splice(1);
  results[0].attempts = null;
  await page.reload();
  await card.waitFor();
  assert.deepEqual((await rows.locator('.rating-grade').allTextContents()).slice(0, 5), ['A+', '—', 'F-', '—', '—']);
  assert.equal(await overall.locator('.rating-grade').textContent(), 'D');
  await overall.click();
  assert.deepEqual(await modal.locator('tbody td:nth-child(3)').allTextContents(),
    ['36.36%', '—', '27.27%', '—', '—', '9.09%', '18.18%', '9.09%']);
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'hidden' });
  for (const [index, text] of [[3, '暂无实际尝试记录'], [4, '尚无项目积累到 6 个有效时期'], [6, '缺少锦标赛标记，暂按参赛场次评分']]) {
    await rows.nth(index).click();
    await modal.getByText(text, { exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await modal.waitFor({ state: 'hidden' });
  }
  await rows.first().click();
  await modal.getByText('升级还需要更多项目达到评分条件').waitFor();
  assert.equal(await modal.locator('.rating-event .rating-grade').textContent(), 'SSS+');
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'hidden' });
  await rows.nth(1).click();
  await modal.getByText('榜单数据不足，暂不评级').waitFor();
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'hidden' });
  await rows.nth(2).click();
  await modal.getByText('升级还需要更多项目达到评分条件').waitFor();

  // The all-round score is just below 4, so two decimals would incorrectly show a zero gap.
  const ranked = world_rank => ({ best: 800, world_rank, world_count: 10000 });
  player.personal_records = {
    333: { single: ranked(3), average: ranked(5) },
    222: { single: ranked(1309) }, 444: { single: ranked(1309) },
  };
  await page.reload();
  await card.waitFor();
  await rows.nth(2).click();
  assert.match(await modal.innerText(), /加权分 3.9989 \/ 27/);
  assert.match(await modal.innerText(), /升至 E- 还需 0.0011 分/);

  player.personal_records = {
    333: { single: ranked(1), average: ranked(4) },
    '333bf': { single: ranked(50), average: ranked(3) },
    '333mbf': { single: { ...ranked(2), best: 790360000 } },
  };
  await page.reload();
  await switcher.last().click();
  const exRows = page.locator('.rating-row:has(.rating-grade[data-band="Ex"])');
  assert.deepEqual(await exRows.evaluateAll(items => items.map(row => row.dataset.axis)), ['event-333bf', 'event-333mbf']);
  const radii = await card.locator('.rating-ex-point').evaluateAll(items =>
    items.map(el => Math.hypot(el.cx.baseVal.value, el.cy.baseVal.value)));
  assert.equal(radii.length, 2);
  assert.ok(radii.every(radius => radius > 100));
  assert.deepEqual(errors, []);
});
