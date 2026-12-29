import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from 'playwright';

// Check the displayed RUF sequence, after the sample has been solved and normalized.
const bundle = await build({
  stdin: { contents: 'export * from "./engine/state"; export * from "./engine/difficulty";', resolveDir: import.meta.dirname },
  bundle: true, write: false, platform: 'node', format: 'esm',
});
const engine = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`);
const model = await engine.CubeModel.create();
const check = engine.createDifficultyCheck(model);
const hard = { noPairs: true, minFace: 5, minTcll: 5 };
const url = process.env.TWO_SOLVER_URL || 'http://127.0.0.1:3129/tools/solver/222/';
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
await page.route('**/v3/cube-api/**', route => route.fulfill({ json: [] }));
await page.addInitScript(() => localStorage.setItem('cubing_pro_locale', 'zh-CN'));
const main = page.locator('main[data-settings-open]');
const dock = page.locator('[data-mobile-dock]');
const dialog = page.getByRole('dialog', { name: '练习设置', exact: true });
const noPairs = dialog.getByRole('checkbox', { name: /无连色/ });
const face = dialog.getByRole('combobox', { name: '做底最少步数' });
const tcll = dialog.getByRole('combobox', { name: 'TCLL 最少步数' });
const button = name => page.getByRole('button', { name, exact: true });
const scramble = main.locator('[data-sticky-scramble] code');
async function practice() {
  await main.getByRole('tab', { name: '练习', exact: true }).click();
  await scramble.filter({ hasText: /^[RUF]/ }).waitFor();
  assert.equal(await dock.isVisible(), false, 'focus mode hides the dock');
}
async function verifyDifficulty() {
  await button('下一条').and(page.locator(':enabled')).waitFor();
  const text = await scramble.innerText();
  assert.match(text, /^[RUF](?:2|')?(?: [RUF](?:2|')?)*$/);
  assert.ok(check(model.applySequence(engine.SOLVED, engine.parseMoves(text)), hard), text);
}
try {
  assert.ok((await page.goto(url, { waitUntil: 'domcontentloaded' })).ok());
  await practice();
  const current = await scramble.innerText();
  await button('练习设置').click();
  assert.equal(await noPairs.isChecked(), false);
  assert.equal(await face.inputValue(), '0');
  assert.equal(await tcll.inputValue(), '0');
  await noPairs.check();
  await face.selectOption('5');
  await tcll.selectOption('5');
  await button('应用').click();
  assert.equal(await scramble.innerText(), current, 'settings keep the current question');
  await button('下一条').click();
  await verifyDifficulty();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await practice();
  await verifyDifficulty();
  await button('退出专注').click();
  await dock.waitFor();
  assert.equal(await dock.getAttribute('data-collapsed'), 'true');
  await button('开始观察').click();
  await dock.waitFor({ state: 'hidden' });
  await button('开始还原').click();
  assert.equal(await dock.isVisible(), false);
  await button('停止计时').click();
  await dock.waitFor();
  await main.locator('[data-practice-mode="scored"]').click();
  await button('练习设置').click();
  assert.equal(await noPairs.isChecked(), true);
  assert.equal(await face.inputValue(), '5');
  assert.equal(await tcll.inputValue(), '5');
  await button('重置本页').click();
  assert.equal(await noPairs.isChecked(), false);
  assert.equal(await face.inputValue(), '0');
  assert.equal(await tcll.inputValue(), '0');
  await button('取消').click();
  await button('练习设置').click();
  assert.equal(await noPairs.isChecked(), true, 'cancel discards the draft reset');
  await button('取消').click();
  await main.locator('[data-method]').selectOption('CLL');
  await main.locator('[data-training-scramble]').fill('U');
  await main.locator('[data-prepare]').click();
  await main.locator('[data-training-cube]').waitFor();
  assert.equal(await scramble.innerText(), 'U', 'explicit scrambles bypass the random filters');
  assert.deepEqual(errors, []);
  console.log('PASS difficulty, next scramble, reload, focus, timer, scored controls and custom input');
} finally {
  await browser.close();
}
