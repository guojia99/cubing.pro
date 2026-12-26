import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright';

// Run against the static export to cover the initial render of shared links.
const url = process.env.WCA_RATING_RANKING_URL ?? 'http://127.0.0.1:3000/wca/rating-ranking/';
const events = ['333', '222', '444', '555', '666', '777', '333bf', '333fm', '333oh',
  'clock', 'minx', 'pyram', 'skewb', 'sq1', '444bf', '555bf', '333mbf'];
const axes = keys => keys.map((key, i) => ({ key, points: 17 - i, score: 17 - i }));

function fixture({ view, scope, country, q, page, size, events: selection }, status) {
  const selected = selection ? selection.split(',') : events;
  const rank = q ? 520 : selection ? 8 : country ? 3 : (Number(page) - 1) * Number(size) + 1;
  const points = selection ? 16 : 15;
  return {
    view, scope, country, q, page: Number(page), size: Number(size), total: q ? 1 : 61,
    status, as_of: '2026-12-23', pending_as_of: status === 'ready' ? undefined : '2026-12-24',
    available_events: events, events: view === 'allEvents' ? selected : [],
    data: [{
      rank, name: 'Test Player', wca_id: '2000TEST01', country_id: 'China', country_iso2: 'CN',
      points, score: points, display_points: points * 100,
      breakdown: {
        overview: axes(['single', 'average', 'coverage', 'stability', 'improvement', 'activity', 'experience', 'honors']),
        groups: axes(['regular', 'other', 'short', 'blind', 'fewest', 'cube3', 'cube2', 'big', 'oneHand']),
        events: axes(selected),
      },
    }],
  };
}

test('rating deep links, local layouts, scoped ranks, selected events and snapshot states', { timeout: 100_000 }, async t => {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(12_000);
  const errors = [];
  const requests = [];
  let status = 'ready';
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem('cubing_pro_locale', 'zh-CN'));
  await page.route('**/v3/cube-api/**', route => {
    const api = new URL(route.request().url());
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (api.pathname.endsWith('/wca/country')) {
      return route.fulfill({ headers, json: [{ id: 'China', iso2: 'CN', name: 'China' }] });
    }
    if (!api.pathname.endsWith('/wca/ranks/ratings')) return route.fulfill({ headers, json: [] });
    const params = Object.fromEntries(api.searchParams);
    requests.push(params);
    if (status === 'pending') return route.fulfill({ headers, status: 503, json: { status } });
    return route.fulfill({ headers, json: fixture(params, status) });
  });

  const board = page.locator('.rating-board');
  const rank = value => board.getByText(`#${value}`, { exact: true }).waitFor();
  const mode = board.locator('.rating-view-switch');
  const selectedMode = mode.locator('.active[aria-pressed="true"]');
  const search = board.locator('.rb-filters input.ant-input');
  const entry = board.locator('.rb-entry');
  const spokes = entry.locator('.rating-radar line');
  const items = board.locator('.rb-events button');
  const presets = board.getByRole('group', { name: '快捷选择' });
  const selected = () => items.evaluateAll(buttons => buttons.flatMap((button, i) =>
    button.getAttribute('aria-pressed') === 'true' ? [i] : []));
  const actions = board.locator('.rb-actions button');
  const query = () => new URL(page.url()).searchParams;

  await page.goto(`${url}?view=groups&layout=list&page=2`);
  await rank(25);
  assert.equal(await selectedMode.textContent(), '项目分组');
  assert.equal(await board.locator('.ant-segmented-item-selected').textContent(), '列表');
  assert.equal(await entry.locator('.rb-axis').count(), 9);
  assert.match(await entry.getAttribute('href'), /2000TEST01/);
  await board.locator('.ant-segmented-item').first().click();
  await board.locator('.rb-entries[data-layout="cards"]').waitFor();
  assert.equal(query().get('layout'), null);
  assert.equal(query().get('page'), '2');
  assert.equal(await entry.locator('.rb-axis').count(), 0);
  assert.equal(requests.length, 1);

  await board.locator('.rb-info .ant-pagination-item-3').click();
  await rank(49);
  await page.goBack();
  await rank(25);
  await page.goForward();
  await rank(49);
  await mode.locator('button').first().click();
  await rank(1);
  assert.equal(await spokes.count(), 8);
  await board.locator('.rb-filters .ant-select').click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '中国' }).click();
  await rank(3);
  assert.equal(requests.at(-1).scope, 'country');
  assert.equal(requests.at(-1).country, 'China');
  const beforeSearch = requests.length;
  await search.fill('2000');
  await search.fill('2000TEST01');
  await rank(520);
  assert.equal(requests.length, beforeSearch + 1);
  assert.equal(requests.at(-1).q, '2000TEST01');
  await search.fill('');
  await rank(3);

  await page.setViewportSize({ width: 375, height: 820 });
  await page.goto(`${url}?view=allEvents&layout=list`);
  await rank(1);
  assert.equal(await selectedMode.textContent(), '全项目');
  assert.equal(await items.count(), events.length);
  const beforeDraft = requests.length;
  await actions.nth(1).click();
  await items.nth(0).click();
  await items.nth(1).click();
  assert.ok(await actions.last().isDisabled());
  await items.nth(2).click();
  assert.equal(requests.length, beforeDraft);
  await actions.last().click();
  await rank(8);
  assert.equal(query().get('events'), '333,222,444');
  assert.equal(await spokes.count(), 3);
  assert.equal(await entry.locator('.rb-axis').count(), 3);
  assert.equal(await entry.locator('.rating-points').textContent(), '1600');
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  assert.ok(await entry.evaluate(el => el.querySelector('.rb-details').getBoundingClientRect().top >=
    el.querySelector('.rating-card-chart').getBoundingClientRect().bottom - 1));
  await actions.first().click();
  await actions.last().click();
  await rank(1);
  assert.equal(requests.at(-1).events, undefined);
  assert.equal(await spokes.count(), events.length);

  const beforeQuickPick = requests.length;
  assert.equal(await presets.getByRole('button').count(), 5);
  const cubes = presets.getByRole('button', { name: '正阶' });
  await cubes.click();
  assert.deepEqual(await selected(), [0, 1, 2, 3, 4, 5, 8]);
  assert.equal(await cubes.getAttribute('aria-pressed'), 'true');
  await items.nth(8).click();
  assert.equal(await cubes.getAttribute('aria-pressed'), 'false');
  await presets.getByRole('button', { name: '异形' }).click();
  assert.deepEqual(await selected(), [9, 10, 11, 12, 13]);
  assert.equal(requests.length, beforeQuickPick);
  await actions.last().click();
  await rank(8);
  assert.equal(requests.length, beforeQuickPick + 1);
  assert.equal(requests.at(-1).events, 'clock,minx,pyram,skewb,sq1');
  assert.equal(await spokes.count(), 5);
  assert.ok(await actions.last().isDisabled());
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  await page.reload();
  await rank(8);
  assert.equal(await presets.getByRole('button', { pressed: true }).textContent(), '异形');
  await cubes.click();
  await items.nth(8).click();
  await actions.last().click();
  await entry.locator('.rb-axis').nth(5).waitFor();
  assert.equal(query().get('events'), '333,222,444,555,666,777');
  assert.equal(await presets.getByRole('button', { pressed: true }).count(), 0);

  for (const state of ['building', 'failed']) {
    status = state;
    await page.goto(url);
    await rank(1);
    assert.equal(await board.locator('time').getAttribute('datetime'), '2026-12-23');
    assert.match(await board.locator('.ant-alert').textContent(), /上次结果.*2026-12-24/);
  }
  status = 'pending';
  await page.goto(url);
  await board.getByText(/首次榜单/).waitFor();
  assert.equal(await entry.count(), 0);
  status = 'ready';
  await board.locator('.ant-alert button').click();
  await rank(1);
  assert.deepEqual(errors, []);
});
