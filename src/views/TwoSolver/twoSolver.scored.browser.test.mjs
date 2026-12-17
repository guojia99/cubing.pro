import assert from 'node:assert/strict';
import { chromium } from 'playwright';

// Start `npm run dev -- -p 3129`, then run this file. This exercises the real
// worker, indexed formula data, CSS 3D cube, keyboard, touch and localStorage.
const url = process.env.TWO_SOLVER_URL || 'http://127.0.0.1:3129/tools/solver/222/';
const browser = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await context.newPage();
const errors = [];
const watchErrors = target => {
  target.on('pageerror', error => errors.push(error.message));
  target.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
};
watchErrors(page);
const root = page.locator('main[data-settings-open]');
async function showScoredPractice(target, main) {
  if (!await main.locator('[data-practice-mode]').count()) {
    await main.locator('button').filter({ hasText: /^练习$/ }).click();
  }
  const scored = main.locator('[data-practice-mode="scored"]');
  if (await scored.getAttribute('aria-pressed') !== 'true') await scored.click();
}
async function prepare(target, main) {
  await main.locator('[data-method]').selectOption('CLL');
  await main.locator('[data-base-color]').selectOption('D');
  await main.locator('[data-training-scramble]').fill('U');
  await main.locator('[data-prepare]').click();
  await main.locator('[data-training-cube]').waitFor({ timeout: 90000 });
}
try {
  await page.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
  await page.waitForFunction(() => document.querySelector('main[data-settings-open]')?.innerText.length > 30);
  await showScoredPractice(page, root);
  await root.locator('[data-training-scramble]').fill('U M');
  await root.locator('[data-prepare]').click();
  await root.getByRole('alert').waitFor();
  assert.equal(await root.locator('[data-training-cube]').count(), 0, 'unsupported custom scramble notation is rejected');
  await prepare(page, root);
  assert.equal(await root.locator('[data-reveal-score]').count(), 0, 'references stay hidden until a score is submitted');
  assert.equal(await root.evaluate(element => element.scrollWidth > element.clientWidth), false, 'training stage fits a mobile viewport');

  // Physical shortcuts and undo, including a prime applied with Shift.
  await page.keyboard.press('r');
  await page.keyboard.press('Shift+r');
  assert.equal(await root.locator('[data-moves]').getAttribute('data-moves'), "R R'");
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  assert.equal(await root.locator('[data-moves]').getAttribute('data-moves'), '');

  // Paste rejects unsupported turns and appends valid notation; face and key
  // buttons each contribute exactly one move.
  await root.locator('[data-paste]').locator('summary').click();
  const paste = root.locator('[data-paste] input');
  await paste.fill('R M');
  await root.locator('[data-paste] button[type="submit"]').click();
  await root.getByRole('alert').waitFor();
  assert.equal(await root.locator('[data-moves]').getAttribute('data-moves'), '');
  await paste.fill('R U');
  await root.locator('[data-paste] button[type="submit"]').click();
  assert.equal(await root.locator('[data-moves]').getAttribute('data-moves'), 'R U');
  await root.locator('[data-undo]').click();
  await root.locator('[data-undo]').click();
  await root.locator('[data-key="U"]').click();
  assert.equal(await root.locator('[data-moves]').getAttribute('data-moves'), 'U');
  await root.locator('[data-undo]').click();

  const face = root.locator('[data-face="F"]');
  const beforeDrag = await root.locator('[data-cube-view]').getAttribute('style');
  const box = await face.boundingBox();
  assert.ok(box);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 45, box.y + box.height / 2 + 14, { steps: 5 });
  await page.mouse.up();
  assert.equal(await root.locator('[data-moves]').getAttribute('data-moves'), '', 'dragging the camera does not turn a face');
  assert.notEqual(await root.locator('[data-cube-view]').getAttribute('style'), beforeDrag, 'dragging rotates the 3D view');
  await face.click({ force: true });
  assert.equal(await root.locator('[data-moves]').getAttribute('data-moves'), 'F', 'clicking a face adds exactly one turn');
  await root.locator('[data-undo]').click();

  // Reset clears both notation and its timer, while mode switches preserve a
  // live answer and disable background shortcuts when the editor is inactive.
  await page.keyboard.press('r');
  await root.locator('[data-reset-score]').click();
  assert.equal(await root.locator('[data-moves]').getAttribute('data-moves'), '');
  await page.keyboard.press('r');
  await root.locator('[data-practice-mode="timed"]').click();
  await root.locator('[data-practice-mode="scored"]').click();
  assert.equal(await root.locator('[data-moves]').getAttribute('data-moves'), 'R', 'timer toggle preserves the live answer');
  await root.locator('button').filter({ hasText: /^分析$/ }).click();
  await page.keyboard.press('u');
  await root.locator('button').filter({ hasText: /^练习$/ }).click();
  assert.equal(await root.locator('[data-moves]').getAttribute('data-moves'), 'R', 'analysis tab preserves the live answer and blocks shortcuts');
  await root.locator('[data-undo]').click();

  // Starting from a CLL-ready scramble, zero base moves are valid. References
  // become available only after scoring and can be replayed in all three modes.
  await root.locator('[data-submit-score]').click();
  assert.equal(await root.locator('[data-score]').getAttribute('data-score'), '100');
  await root.locator('[data-reveal-score]').click();
  assert.equal(await root.locator('[data-comparison]').count(), 1);
  assert.equal(await root.locator('[data-replay]').count(), 3);
  await root.locator('[data-replay="full"]').click();

  // Full solve boundary is mandatory and is invalidated if undo crosses it.
  await root.locator('[data-new-score]').click();
  await root.locator('[data-training-mode="full"]').click();
  await root.locator('[data-training-scramble]').fill('U');
  await root.locator('[data-prepare]').click();
  await root.locator('[data-training-cube]').waitFor({ timeout: 90000 });
  assert.equal(await root.locator('[data-submit-score]').isDisabled(), true, 'full solves require a marked base boundary');
  await page.keyboard.press('Shift+u');
  await root.locator('[data-mark]').click();
  assert.equal(await root.locator('[data-boundary]').inputValue(), '1');
  await root.locator('[data-undo]').click();
  assert.equal(await root.locator('[data-boundary]').inputValue(), '', 'undoing past the marker clears the boundary');
  assert.equal(await root.locator('[data-submit-score]').isDisabled(), true);
  await page.keyboard.press('Shift+u');
  await root.locator('[data-boundary]').selectOption('0');
  assert.equal(await root.locator('[data-moves]').getAttribute('data-moves'), "U'");
  await root.locator('[data-submit-score]').click();
  assert.notEqual(await root.locator('[data-score]').getAttribute('data-score'), 'DNF', 'valid full solve passes both boundary and solved checks');

  // A wrong base is stored as DNF and excluded from the mean.
  await root.locator('[data-new-score]').click();
  await root.locator('[data-training-mode="base"]').click();
  await root.locator('[data-training-scramble]').fill('U');
  await root.locator('[data-prepare]').click();
  await root.locator('[data-training-cube]').waitFor({ timeout: 90000 });
  await page.keyboard.press('r');
  await root.locator('[data-submit-score]').click();
  assert.equal(await root.locator('[data-score]').getAttribute('data-score'), 'DNF');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('cubing.pro.two-solver.scored.v1') || '[]').length), 3);

  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.querySelector('main[data-settings-open]')?.innerText.length > 30);
  await showScoredPractice(page, root);
  await root.locator('[data-score-history]').waitFor({ timeout: 10000 });
  assert.equal(await root.locator('[data-practice-mode="scored"]').getAttribute('aria-pressed'), 'true', 'reload test selects the scored mode, not merely its visible toggle');
  assert.equal(await root.evaluate(element => element.scrollWidth > element.clientWidth), false, 'history fits a mobile viewport');
  await root.locator('[data-score-history] > summary').click();
  await root.locator('[data-score-history] button').first().click();
  assert.equal(await root.locator('[data-score="DNF"]').count(), 1, 'saved DNF history opens after reload');
  assert.deepEqual(errors, [], 'page has no runtime or console errors');

  // Use a real touch-enabled browser context to check that pointer-up and the
  // synthesized click do not register the same turn twice.
  const touchContext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const touchPage = await touchContext.newPage();
  watchErrors(touchPage);
  const touchRoot = touchPage.locator('main[data-settings-open]');
  await touchPage.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
  await touchPage.waitForFunction(() => document.querySelector('main[data-settings-open]')?.innerText.length > 30);
  await showScoredPractice(touchPage, touchRoot);
  await prepare(touchPage, touchRoot);
  await touchRoot.locator('[data-face="F"]').tap();
  assert.equal(await touchRoot.locator('[data-moves]').getAttribute('data-moves'), 'F', 'a touch turn registers once');
  await touchContext.close();
  assert.deepEqual(errors, [], 'touch page has no runtime or console errors');
  console.log('Scored practice browser checks passed: hidden references, paste validation, keyboard, camera, touch, reset, scoring, history and mobile layout.');
} finally {
  await browser.close();
}
