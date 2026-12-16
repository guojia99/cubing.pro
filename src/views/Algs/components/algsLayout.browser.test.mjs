import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { unzipSync } from 'fflate';
import { Alg } from 'cubing/alg';
import { cube3x3x3 } from 'cubing/puzzles';
import { chromium } from 'playwright';

// Run against a Next dev/start server: ALGS_TEST_URL=http://127.0.0.1:3000 npm run test:algs:layout
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const origin = process.env.ALGS_TEST_URL ?? 'http://127.0.0.1:3000';
const formulaWithAuf = "U2 R U R' U' L L'";
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
try {
  await page.route('**/public/formula-forum/counts?*', route => route.fulfill({ json: { data: { groups: {}, solutions: {} } } }));
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  await page.addInitScript((formulaWithAuf) => {
    if (localStorage.getItem('algs-layout-seeded')) return;
    const leadingCases = [[formulaWithAuf], ["R U R' U' F B", "D D D"], ["F2", "R R R", "B2"]];
    const cases = Array.from({ length: 19 }, (_, i) => ({
      name: i % 3 ? `Case ${i + 1}` : `Long subcase name ${i + 1} with detailed label`,
      algs: leadingCases[i] ?? Array.from({ length: 1 + i % 4 }, (_, j) => j === 0 ? Array.from({ length: i % 5 === 0 ? 28 : 3 }, () => "R U R' U'").join(' ') : "F R U R' U' F'"),
      solutionIds: Array.from({ length: 1 + i % 4 }, (_, index) => (i * 4 + index + 1).toString(16).padStart(16, '0')),
      scrambles: ["R U R' U'"],
      image: `<svg xmlns="http://www.w3.org/2000/svg" width="${i % 2 ? 90 : 180}" height="90"><rect width="90" height="90" fill="#22a8cb"/></svg>`,
    }));
    const data = { name: 'PLL Formula Workbench', sets: [{ name: 'Main', groups: [
      { name: 'Group A', groupId: 'aaaaaaaaaaaaaaaa', algs: cases.slice(0, 11) },
      { name: 'Group B', groupId: 'bbbbbbbbbbbbbbbb', algs: cases.slice(11, 18) },
      { name: 'Group C', groupId: 'cccccccccccccccc', algs: cases.slice(18) },
    ] }] };
    localStorage.setItem('alg_class_cache_v3_333_PLL', JSON.stringify({ data, ts: Date.now() }));
    localStorage.setItem('alg_cubemap_cache', JSON.stringify({ data: { CubeKeys: ['333'], ClassMap: { '333': [{ name: 'PLL' }] } }, ts: Date.now() }));
    localStorage.setItem('algs_use_visualcube_renderer', '0');
    localStorage.setItem('algs_columns_per_row_by_repo', JSON.stringify({ '333::PLL': 8 }));
    localStorage.setItem('algs_formula_font_size', '18');
    const key = '333-PLL-Main-Group_B-Case_18';
    localStorage.setItem(`algs_custom_${key}`, JSON.stringify(["U y R2 F2 R2"]));
    localStorage.setItem('algs_user_selection', JSON.stringify({ [key]: { source: 'custom', index: 0 } }));
    localStorage.setItem('algs-layout-seeded', '1');
  }, formulaWithAuf);
  await page.goto(`${origin}/algs/333/PLL/`, { waitUntil: 'domcontentloaded' });
  await page.locator('.algs-formula-card').first().waitFor({ timeout: 60000 });

  const formulaModal = page.locator('.algs-formula-detail-modal');
  const copyFormula = formulaModal.locator('.algs-formula-detail-modal__preview').getByRole('button', { name: '复制公式', exact: true });
  const scrambleText = formulaModal.getByText('打乱', { exact: true }).locator('..').locator(':scope > :last-child');
  const solved = (await cube3x3x3.kpuzzle()).defaultPattern();
  async function verifyScramble(formula, shorterBy) {
    await scrambleText.waitFor();
    await scrambleText.getByRole('status').waitFor({ state: 'hidden' });
    const scramble = new Alg(await scrambleText.innerText());
    const solution = new Alg(formula);
    assert.ok(solved.applyAlg(scramble).applyAlg(solution).isIdentical(solved), 'scramble must reproduce the selected formula state');
    assert.ok([...scramble.experimentalLeafMoves()].length <= [...solution.experimentalLeafMoves()].length - shorterBy, 'scramble should be shorter than the inverse formula');
  }

  async function verifyCopiedFormula(formula) {
    await copyFormula.click();
    await page.waitForFunction(async (expected) => (await navigator.clipboard.readText()) === expected, formula);
  }

  async function measure() {
    return page.evaluate(() => {
      const rect = (el) => { const box = el.getBoundingClientRect(); return { x: box.x, y: box.y, width: box.width, height: box.height, right: box.right }; };
      const grids = [...document.querySelectorAll('.algs-case-grid')].map((grid) => ({
        ...rect(grid), gap: parseFloat(getComputedStyle(grid).gap), columns: getComputedStyle(grid).gridTemplateColumns.split(' ').length,
        cards: [...grid.querySelectorAll('.algs-formula-card')].map(rect),
      }));
      const heading = document.querySelector('.algs-detail-group-heading');
      return {
        grids, overflow: document.documentElement.scrollWidth > innerWidth + 1,
        shell: rect(document.querySelector('.algs-detail-shell')),
        center: rect(document.querySelector('.algs-detail-content')),
        header: rect(document.querySelector('.algs-detail-header')),
        heading: [...heading.children].map(rect),
        formulaSize: getComputedStyle(document.querySelector('.algs-formula-card-formula')).fontSize,
        titleSize: getComputedStyle(document.querySelector('.algs-formula-card-title')).fontSize,
      };
    });
  }
  for (const width of [320, 390, 600, 768, 1024, 1280, 1440, 1720, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(150);
    const m = await measure();
    assert.equal(m.overflow, false, `page overflow at ${width}`);
    assert.equal(m.formulaSize, '18px', 'formula font setting must remain unchanged');
    assert.ok(parseFloat(m.titleSize) <= 12);
    assert.ok(m.header.height <= (width >= 880 ? 80 : 148), `header is ${m.header.height}px tall at ${width}px`);
    const first = m.grids[0].cards[0];
    for (const grid of m.grids) {
      assert.equal(grid.gap, 8);
      for (const card of grid.cards) {
        assert.ok(Math.abs(card.width - first.width) < 1, `unequal card width at ${width}`);
        assert.ok(Math.abs(card.height - first.height) < 1, `unequal card height at ${width}`);
      }
      const row = grid.cards.filter((card) => Math.abs(card.y - grid.cards[0].y) < 1);
      if (row.length === grid.columns) assert.ok(Math.abs(row.at(-1).right - grid.right) < 1, `row does not fill at ${width}`);
      for (let i = 1; i < row.length; i++) assert.ok(Math.abs(row[i].x - row[i - 1].right - 8) < 1);
    }
    const centers = m.heading.map((item) => item.y + item.height / 2);
    assert.ok(Math.max(...centers) - Math.min(...centers) < 1, 'tag and heading center lines differ');
    assert.ok(Math.abs(m.center.width - m.shell.width) < 1, `formulas must fill available width at ${width}`);
    console.log(`PASS ${width}px: ${m.grids[0].columns} columns, cards ${first.width.toFixed(1)} x ${first.height.toFixed(1)}, 8px gaps`);
  }

  const stagedSearch = '**/two-solver/scrambler/search.js';
  let releaseSearch;
  const searchGate = new Promise(resolve => { releaseSearch = resolve; });
  const delaySearch = async (route) => {
    await searchGate;
    await route.continue();
  };
  await page.route(stagedSearch, delaySearch);
  try {
    const requested = page.waitForRequest(stagedSearch);
    await page.locator('.algs-formula-card').nth(1).click();
    await requested;
    await formulaModal.getByRole('button', { name: 'D D D', exact: true }).click();
    await formulaModal.getByRole('button', { name: /下一个/ }).click();
    await formulaModal.getByRole('button', { name: 'R R R', exact: true }).click();
    releaseSearch();
    await verifyScramble('R R R', 2);
  } finally {
    releaseSearch();
    await page.unroute(stagedSearch, delaySearch);
  }
  await page.keyboard.press('Escape');
  await formulaModal.waitFor({ state: 'hidden' });

  await page.locator('.algs-formula-card').first().click();
  await verifyScramble(formulaWithAuf.slice(3), 2);
  await verifyCopiedFormula(formulaWithAuf.slice(3));
  await page.keyboard.press('Escape');
  await formulaModal.waitFor({ state: 'hidden' });

  await page.setViewportSize({ width: 390, height: 844 });
  const header = page.locator('.algs-detail-header');
  const config = header.getByRole('button', { name: '配置', exact: true });
  const filter = header.getByRole('button', { name: '过滤', exact: true });
  const drawer = page.getByRole('dialog', { name: '配置', exact: true });
  assert.equal(await page.locator('.algs-practice-tools-panel:visible, .algs-filter-panel:visible').count(), 0);
  await config.click();
  await drawer.getByRole('tab', { name: '外观' }).waitFor();
  assert.equal(await drawer.getByRole('tab', { name: '外观' }).getAttribute('aria-selected'), 'true');
  const aufSwitch = drawer.getByRole('checkbox', { name: '移除公式起手 AUF', exact: true });
  const firstFormula = page.locator('.algs-formula-card').first().locator('.algs-formula-card-formula');
  assert.equal(await aufSwitch.isChecked(), true, 'initial AUF removal is enabled by default');
  assert.equal(await firstFormula.innerText(), formulaWithAuf.slice(3), 'the displayed formula matches the copied formula');
  const yellow = drawer.locator('input[type=color][aria-label=黄色]');
  assert.equal(await drawer.locator('input[type=color]').count(), 6);
  const initialYellow = await yellow.inputValue();
  await yellow.fill('#a21fea');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('algs_puzzle_preferences_v1'))?.palette?.yellow === '#a21fea');
  await aufSwitch.press('Space');
  await page.waitForFunction(() => localStorage.getItem('algs_remove_initial_auf') === '0');
  assert.equal(await firstFormula.innerText(), formulaWithAuf, 'disabling AUF removal restores the original formula text');
  await page.keyboard.press('Escape');
  await drawer.waitFor({ state: 'hidden' });
  await page.locator('.algs-formula-card').first().click();
  await verifyScramble(formulaWithAuf, 2);
  await verifyCopiedFormula(formulaWithAuf);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.algs-formula-card').first().waitFor();
  await page.locator('.algs-detail-header').getByRole('button', { name: '配置', exact: true }).click();
  const persistedAufSwitch = drawer.getByRole('checkbox', { name: '移除公式起手 AUF', exact: true });
  await persistedAufSwitch.waitFor();
  assert.equal(await persistedAufSwitch.isChecked(), false, 'AUF preference persists after reload');
  assert.equal(await yellow.inputValue(), '#a21fea', 'custom sticker color persists across reloads');
  await persistedAufSwitch.press('Space');
  await page.waitForFunction(() => localStorage.getItem('algs_remove_initial_auf') === '1');
  await drawer.getByRole('tab', { name: '练习工具' }).click();
  await drawer.locator('.algs-practice-tools-panel').waitFor();
  await drawer.getByRole('button', { name: /公式练习/ }).first().click();
  await page.locator('.fp-dialog').waitFor();
  await drawer.waitFor({ state: 'hidden' });
  const close = page.locator('.fp-close');
  assert.equal(await close.innerText(), '');
  assert.equal(await close.getAttribute('aria-label'), '关闭练习器');
  await close.click();
  await page.locator('.fp-dialog').waitFor({ state: 'hidden' });

  await page.setViewportSize({ width: 1440, height: 900 });
  await filter.click();
  const filterTab = drawer.getByRole('tab', { name: '过滤' });
  assert.equal(await filterTab.getAttribute('aria-selected'), 'true');
  const groupA = drawer.getByRole('button', { name: 'Group A', exact: true });
  await groupA.click();
  await page.waitForFunction(() => document.querySelectorAll('.algs-formula-card').length === 8);
  await groupA.click();
  await drawer.getByRole('link', { name: /Main · Group B/ }).click();
  await drawer.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => window.scrollY > 0);
  assert.equal(await filter.evaluate((element) => element === document.activeElement), true);

  await page.getByRole('searchbox').fill('Case 2');
  await page.waitForFunction(() => document.querySelectorAll('.algs-formula-card').length === 1);
  const searched = await measure();
  assert.ok(searched.grids[0].cards[0].width < searched.grids[0].width, 'a partial row keeps the common card width instead of stretching one card');
  await page.getByRole('searchbox').fill('');

  async function download(format, count, extension) {
    await header.getByRole('button', { name: '导出公式' }).click();
    const dialog = page.getByRole('dialog', { name: '导出公式' });
    await dialog.getByText(`当前筛选的 ${count} 个情况`).waitFor();
    const pending = page.waitForEvent('download');
    await dialog.getByRole('button', { name: format }).click();
    const file = await pending;
    assert.ok(file.suggestedFilename().endsWith(extension), file.suggestedFilename());
    await dialog.waitFor({ state: 'hidden' });
    return readFile(await file.path());
  }
  await page.waitForFunction(() => document.querySelectorAll('.algs-formula-card').length === 19);
  const pdf = await PDFDocument.load(await download(/PDF/, 19, '.pdf'));
  assert.ok(pdf.getPageCount() > 1);
  const pngs = Object.values(unzipSync(await download(/PNG/, 19, '.zip')));
  assert.equal(pngs.length, pdf.getPageCount());
  const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];
  for (const png of pngs) assert.deepEqual([...png.slice(0, 8)], pngSignature);
  await page.getByRole('searchbox').fill('Case 18');
  await page.waitForFunction(() => document.querySelectorAll('.algs-formula-card').length === 1);
  assert.equal(await firstFormula.innerText(), 'R2 F2 R2');
  // Check the text being painted as well as the actual pixels encoded in the file.
  await page.evaluate(() => {
    window.exportText = [];
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      window.exportText.push(args[0]);
      return fillText.apply(this, args);
    };
  });
  const single = await download(/PNG/, 1, '.png');
  assert.deepEqual([...single.slice(0, 8)], pngSignature);
  assert.ok(await page.evaluate(() => window.exportText.includes('R2 F2 R2')), 'export uses the selected custom formula without initial AUF');
  const palettePixels = await page.evaluate(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const canvas = document.createElement('canvas');
    canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    image.close();
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let count = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] === 0xa2 && pixels[i + 1] === 0x1f && pixels[i + 2] === 0xea) count++;
    }
    return count;
  }, single.toString('base64'));
  assert.ok(palettePixels > 100, 'the exported diagram contains the custom sticker color');
  await page.getByRole('searchbox').fill('');
  await config.click();
  await drawer.getByRole('button', { name: '恢复默认配色' }).click();
  assert.equal(await yellow.inputValue(), initialYellow);
  await page.keyboard.press('Escape');
  await drawer.waitFor({ state: 'hidden' });

  for (const columns of [2, 4, 8]) {
    await page.evaluate((columns) => {
      localStorage.setItem('algs_columns_per_row_by_repo', JSON.stringify({ '333::PLL': columns }));
      localStorage.setItem('algs_formula_font_size', '32');
      localStorage.setItem('algs_diagram_max_size', '280');
    }, columns);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('.algs-formula-card').first().waitFor();
    for (const width of [320, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(150);
      const m = await measure();
      const sizes = m.grids.flatMap((grid) => grid.cards);
      assert.equal(m.overflow, false);
      assert.equal(m.formulaSize, '32px');
      assert.ok(m.grids.every((grid) => grid.columns <= columns));
      assert.ok(sizes.every((card) => Math.abs(card.height - sizes[0].height) < 1));
      assert.ok(sizes.every((card) => Math.abs(card.width - sizes[0].width) < 1));
    }
  }

  for (const hidden of [false, true]) {
    await page.evaluate((hidden) => {
      localStorage.setItem('algs_columns_per_row_by_repo', JSON.stringify({ '333::PLL': 1 }));
      localStorage.setItem('algs_hide_formula_diagram', hidden ? '1' : '0');
    }, hidden);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('.algs-formula-card--wide').first().waitFor();
    for (const width of [320, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(150);
      const m = await measure();
      const sizes = m.grids.flatMap((grid) => grid.cards);
      assert.equal(m.overflow, false);
      assert.ok(sizes.every((card) => Math.abs(card.height - sizes[0].height) < 1), 'wide cards must have identical height');
      assert.ok(sizes.every((card) => Math.abs(card.width - sizes[0].width) < 1), 'wide cards must have identical width');
    }
    await page.locator('.algs-formula-wide-preview').first().click();
    await page.locator('.algs-formula-detail-modal').waitFor();
    await page.keyboard.press('Escape');
  }

  await page.goto(`${origin}/algs/`, { waitUntil: 'domcontentloaded' });
  const overview = page.locator('.algs-library');
  await overview.getByRole('button', { name: 'PLL', exact: true }).waitFor();
  assert.equal(await overview.getByRole('button', { name: '导入配置', exact: true }).count(), 0);
  await overview.getByRole('button', { name: '配置', exact: true }).click();
  await drawer.getByRole('button', { name: '导入配置', exact: true }).waitFor();
  await drawer.getByRole('button', { name: '导出配置', exact: true }).waitFor();
  await drawer.evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)));
  await page.keyboard.press('Escape');
  await drawer.waitFor({ state: 'hidden' });
  await overview.getByRole('button', { name: '今天我要练什么', exact: true }).click();
  await page.getByRole('dialog', { name: '今天我要练什么', exact: true }).waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS compact full-width layout, configuration tabs, filter interactions and group navigation, practice launch, uniform card sizes, search, formula details, and library configuration');
} finally {
  await browser.close();
}
