import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = process.env.APP_HEADER_URL || 'http://127.0.0.1:3129';
const browser = await chromium.launch({ headless: true });
const expected = [
  'menu:app-header-nav-group-competitions:trigger',
  'menu:app-header-nav-wca:trigger',
  'menu:app-header-nav-tools:trigger',
  'menu:app-header-nav-more:trigger',
  'menu:app-header-language:trigger',
  'menu:app-header-appearance:trigger',
  'dialog:app-header-mobile-nav:trigger',
];

try {
  for (const { width, theme, locale } of [
    { width: 1440, theme: 'light', locale: 'zh-CN' },
    { width: 390, theme: 'dark', locale: 'en-US' },
  ]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    await context.addInitScript(({ theme, locale }) => {
      localStorage.setItem('cubing-pro-theme', theme);
      localStorage.setItem('cubing_pro_locale', locale);
      // Exercise local restoration without spending time on solver search.
      localStorage.setItem('cubing.pro.two-solver.settings.v1', JSON.stringify({
        methods: [], colors: ['U'], maxDepth: 0, moveSet: 'ruf',
      }));
      localStorage.setItem('cubing.pro.two-solver.ui.v1', JSON.stringify({ version: 1, scramble: 'R U2 F' }));
    }, { theme, locale });
    await context.route('**/v3/cube-api/**', route => route.fulfill({ json: [] }));
    const page = await context.newPage();
    const dock = page.locator('[data-mobile-dock]');
    const toggle = dock.locator('[aria-expanded]');
    const errors = [];
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('pageerror', error => errors.push(error.message));

    for (const path of ['/tools/solver/222/', '/settings/']) {
      for (let visit = 0; visit < 2; visit++) {
        const response = visit === 0
          ? await page.goto(new URL(path, origin).href, { waitUntil: 'networkidle' })
          : await page.reload({ waitUntil: 'networkidle' });
        assert.ok(response.ok());
        const html = await response.text();
        const ids = await page.evaluate(html => {
          const attributes = document => [...document.querySelectorAll('[data-app-header] [data-part="trigger"]')]
            .map(node => ({ id: node.id, uid: node.getAttribute('data-uid'),
              controls: node.getAttribute('data-controls'), owner: node.getAttribute('data-ownedby') }));
          return { server: attributes(new DOMParser().parseFromString(html, 'text/html')), client: attributes(document) };
        }, html);
        assert.deepEqual(ids.server.map(node => node.id), expected);
        // User actions replace the server-side skeleton once authentication settles.
        const bell = 'popover:app-header-notifications:trigger';
        assert.equal(ids.client.filter(node => node.id === bell).length, 1);
        assert.deepEqual(ids.client.filter(node => node.id !== bell), ids.server, 'SSR and hydrated navigation IDs must match');
        assert.equal(await page.evaluate(ids => ids.every(id => document.querySelectorAll(`[id="${id}"]`).length === 1), expected), true);
        assert.deepEqual(errors, []);
        assert.equal(await dock.isVisible(), width < 768);
        if (width < 768) assert.equal(await toggle.getAttribute('aria-expanded'), String(path === '/settings/'));
      }
      if (width < 768 && path.startsWith('/tools/')) {
        await toggle.click();
        assert.deepEqual(await dock.getByRole('link').evaluateAll(links => links.map(link => link.pathname.replace(/\/$/, ''))), ['/welcome', '/algs']);
        const menus = dock.locator('button[aria-haspopup="dialog"]');
        assert.equal(await menus.count(), 3);
        assert.equal(await menus.first().getAttribute('aria-current'), 'location');
        const drawer = page.getByRole('dialog');
        for (const [index, ids] of [['tools'], ['wca'], ['group-competitions', 'more']].entries()) {
          await menus.nth(index).click();
          await drawer.waitFor();
          assert.deepEqual(await drawer.locator('section[aria-labelledby]').evaluateAll(sections =>
            sections.map(section => section.getAttribute('aria-labelledby'))), ids.map(id => `mobile-nav-${id}`));
          if (index === 0) {
            assert.ok(await drawer.getByRole('link').count() >= 14);
            assert.equal(await drawer.locator('a[aria-current="page"]').count(), 1);
          }
          await page.keyboard.press('Escape');
          await drawer.waitFor({ state: 'hidden' });
        }
        await toggle.click();
        assert.equal(await dock.getByRole('button').count(), 1);
        assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
      }
    }

    const triggers = width >= 1280 ? expected.slice(0, 6) : expected.slice(4);
    for (const id of triggers) {
      const trigger = page.locator(`[id="${id}"]`);
      await trigger.click();
      await page.waitForFunction(id => document.getElementById(id)?.getAttribute('aria-expanded') === 'true', id);
      const controls = await trigger.getAttribute('aria-controls') || await trigger.getAttribute('data-controls');
      if (controls) await page.locator(`[id="${controls}"]`).waitFor({ state: 'visible' });
      else await page.locator('[data-scope="dialog"][data-part="content"]').waitFor({ state: 'visible' });
      await page.mouse.move(0, 899);
      await page.locator('[data-part="content"][data-state="open"]').last().focus();
      await page.keyboard.press('Escape');
      await page.waitForFunction(id => document.getElementById(id)?.getAttribute('aria-expanded') === 'false', id);
    }
    assert.deepEqual(errors, []);
    console.log(`PASS ${width}px ${theme} ${locale}: SSR IDs, reloads, dock, unique IDs and ${triggers.length} interactive controls`);
    await context.close();
  }
} finally {
  await browser.close();
}
