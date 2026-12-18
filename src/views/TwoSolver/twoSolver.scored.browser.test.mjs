import assert from 'node:assert/strict';
import { chromium } from 'playwright';

// Start `npm run dev -- -p 3129`, then run this file. This exercises the real
// worker, indexed formula data, CSS 3D cube, keyboard, touch and localStorage.
const url = process.env.TWO_SOLVER_URL || 'http://127.0.0.1:3129/tools/solver/222/';
const browser = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
await context.addInitScript(() => {
  localStorage.setItem('cubing_pro_locale', 'zh-CN');
  localStorage.setItem('cubing.pro.two-solver.settings.v1', JSON.stringify({ methods: ['CLL'], colors: ['D'], maxDepth: 5, moveSet: 'ruf' }));
});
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
async function prepare(main, color = 'D', scramble = 'U') {
  await main.locator('[data-method]').selectOption('CLL');
  await main.locator(`[data-base-color="${color}"]`).click();
  assert.equal(await main.locator('[data-base-color][aria-pressed="true"]').getAttribute('data-base-color'), color);
  await main.locator('[data-training-scramble]').fill(scramble);
  await main.locator('[data-prepare]').click();
  await main.locator('[data-training-cube]').waitFor({ timeout: 90000 });
}
function view(main) {
  return main.locator('[data-cube-view]').evaluate(cube => {
    const { m11, m21, m22, m23 } = new DOMMatrixReadOnly(getComputedStyle(cube).transform);
    return { side: m11, bottom: [m21, m22, m23] };
  });
}
async function dragFace(dx, dy) {
  await root.locator('[data-training-cube]').evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const box = await root.locator('[data-face="F"]').boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up();
}
try {
  await page.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
  await page.waitForFunction(() => document.querySelector('main[data-settings-open]')?.innerText.length > 30);
  await showScoredPractice(page, root);
  assert.equal(await root.locator('[data-base-color]').count(), 6, 'all colors are available even with yellow-only analysis settings');
  await root.locator('[data-training-scramble]').fill('U M');
  await root.locator('[data-prepare]').click();
  await root.getByRole('alert').waitFor();
  assert.equal(await root.locator('[data-training-cube]').count(), 0, 'unsupported custom scramble notation is rejected');
  await prepare(root);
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
  const scene = root.locator('[data-training-cube]');
  const fixed = root.getByRole('button', { name: '固定底面' });
  const free = root.getByRole('button', { name: '自由视角' });
  const stickers = () => scene.locator('[data-color]').evaluateAll(nodes => nodes.map(el => el.dataset.color));
  const original = await stickers();
  const home = await view(root);
  assert.equal(await fixed.getAttribute('aria-pressed'), 'true');
  await dragFace(0, -30);
  const raised = await view(root);
  assert.equal(raised.side, home.side);
  assert.ok(raised.bottom[2] > home.bottom[2] && raised.bottom[2] < 0, 'a short upward drag gives a small tilt');
  await dragFace(45, 0);
  const orbit = await view(root);
  assert.notEqual(orbit.side, home.side);
  assert.deepEqual(orbit.bottom, raised.bottom, 'orbiting keeps the chosen tilt');
  await free.click();
  await dragFace(0, 235);
  const flipped = await view(root);
  assert.ok(flipped.bottom[1] < -.95, 'free drag can flip the cube to show the bottom');
  await scene.press('q');
  assert.notDeepEqual(await view(root), flipped, 'keyboard roll');
  await root.getByRole('button', { name: '顺时针旋转视角', exact: true }).click();
  assert.ok(Math.abs((await view(root)).bottom[1] - flipped.bottom[1]) < .00001);
  await fixed.click();
  assert.deepEqual(await view(root), orbit, 'locking again restores the previous side and tilt');
  await dragFace(0, -220);
  const limit = await view(root);
  assert.ok(limit.bottom[1] > .95 && limit.bottom[2] > 0, 'fixed mode can peek at D without flipping');
  await dragFace(0, -30);
  assert.deepEqual(await view(root), limit, 'continued dragging at the limit is not a tap');
  await scene.press('Home');
  assert.deepEqual(await view(root), home);
  assert.deepEqual(await stickers(), original);
  assert.equal(await root.locator('[data-moves]').getAttribute('data-moves'), '', 'camera controls and drags never count as moves');
  await face.click();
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
  await root.locator('[data-replay="full"]').waitFor();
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

  // Turn the layer opposite each target, leaving its CLL base intact. The
  // training grip brings that color to D and is never charged to the player.
  for (const [color, scramble] of Object.entries({ D: 'U', U: 'D', F: 'B', B: 'F', R: 'L', L: 'R' })) {
    await root.locator('[data-new-score]').click();
    await prepare(root, color, scramble);
    assert.equal(await root.locator('[data-sticky-scramble] code').textContent(), scramble);
    assert.equal(await root.locator('[data-setup-rotation]').count(), color === 'D' ? 0 : 1);
    assert.equal(await scene.locator(`[data-face="D"] [data-color="${color}"]`).count(), 4);
    await root.locator('[data-submit-score]').click();
    assert.equal(await root.locator('[data-score]').getAttribute('data-score'), '100', `zero-step ${color} bottom`);
  }
  await root.locator('[data-repeat-score]').click();
  await page.keyboard.press('x');
  await page.keyboard.press('2');
  await root.locator('[data-submit-score]').click();
  assert.equal(await root.locator('[data-score]').getAttribute('data-score'), 'DNF', 'the chosen bottom must actually be on D');
  await root.locator('[data-new-score]').click();
  await root.locator('[data-training-mode="full"]').click();
  await prepare(root, 'R', 'L');
  await root.locator('[data-mark]').click();
  await page.keyboard.press('Shift+u');
  await root.locator('[data-submit-score]').click();
  assert.notEqual(await root.locator('[data-score]').getAttribute('data-score'), 'DNF', 'full solve uses the red grip');
  await page.reload({ waitUntil: 'networkidle' });
  await showScoredPractice(page, root);
  await root.locator('[data-score-history] > summary').click();
  await root.locator('[data-score-history] button').first().click();
  assert.equal(await root.locator('[data-setup-rotation]').getAttribute('data-setup-rotation'), 'z', 'history preserves the grip');
  assert.equal(await root.locator('[data-sticky-scramble] code').textContent(), 'L');
  const player = root.locator('[data-replay-panel] [data-solver-cube]');
  assert.equal(await player.count(), 0, 'hidden replay cannot cover the next round controls');
  await root.locator('[data-reference-play="full"]').click();
  assert.equal(await player.getAttribute('data-setup'), 'L z', 'replay starts in the saved red grip');
  await root.locator('[data-reveal-score]').click();
  await player.waitFor({ state: 'detached' });
  await root.locator('[data-new-score]').click();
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
  await prepare(touchRoot, 'U', 'D');
  const touchScene = touchRoot.locator('[data-training-cube]');
  const cdp = await touchContext.newCDPSession(touchPage);
  async function swipeCube(dy) {
    await touchScene.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const box = await touchScene.boundingBox();
    const point = i => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 + dy * i / 10 });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(0)] });
    for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(i)] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  await swipeCube(-180);
  const peek = await view(touchRoot);
  assert.ok(peek.bottom[1] > .95 && peek.bottom[2] > 0, 'fixed touch drag tilts only far enough to peek underneath');
  assert.equal(await touchRoot.locator('[data-moves]').getAttribute('data-moves'), '');
  await touchRoot.getByRole('button', { name: '重置视角' }).tap();
  await touchRoot.getByRole('button', { name: '自由视角' }).tap();
  await swipeCube(235);
  await cdp.detach();
  assert.ok((await view(touchRoot)).bottom[1] < -.95, 'touch can flip the cube');
  assert.equal(await touchRoot.locator('[data-moves]').getAttribute('data-moves'), '');
  await touchRoot.getByRole('button', { name: '重置视角' }).tap();
  await touchRoot.locator('[data-face="F"]').tap();
  assert.equal(await touchRoot.locator('[data-moves]').getAttribute('data-moves'), 'F', 'a touch turn registers once');
  await touchContext.close();
  assert.deepEqual(errors, [], 'touch page has no runtime or console errors');
  console.log('Scored practice browser checks passed: six bottoms, fixed/free cameras, touch, keyboard, scoring, replay, history and mobile layout.');
} finally {
  await browser.close();
}
