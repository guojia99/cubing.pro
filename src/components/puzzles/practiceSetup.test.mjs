import assert from 'node:assert/strict';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import 'fake-indexeddb/auto';

const root = fileURLToPath(new URL('../../../', import.meta.url));

async function loadHelper(mock = false) {
  const result = await build({
    stdin: { contents: `export * from './src/components/puzzles/practiceSetup';
      ${mock ? '' : `export * from './src/components/puzzles/model';
      export { prepareFormulaSetup } from './src/views/Algs/utils/formulaSetup';
      export * from './src/services/cubing-pro/algs/formulaPracticeHistory';`}`, resolveDir: root },
    bundle: true, write: false, format: 'esm', platform: 'node',
    plugins: [{ name: 'setup-model', setup(builder) {
      if (mock) {
        builder.onResolve({ filter: /^\.\/model$/ }, () => ({ path: 'model', namespace: 'mock' }));
        builder.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({ contents: `
          globalThis.setupModelLoads++;
          export const resolvePuzzle = (cube) => cube === 'unknown' ? null : '3x3x3';
          export const parsePuzzleAlg = () => ({experimentalLeafMoves: function* () {yield 'R';}});
          export async function inversePuzzleAlg(formula) {
            globalThis.setupCalls.push(formula);
            if (formula === 'invalid') throw new Error('invalid move');
            if (formula.startsWith('slow-')) await new Promise(resolve => globalThis.setupWaiters.push(resolve));
            return formula === 'empty' ? '' : "R'";
          }
        ` }));
      } else {
        builder.onResolve({ filter: /^cubing\// }, ({ path }) => ({ path: import.meta.resolve(path), external: true }));
      }
    } }],
  });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
}

test('backend setups bypass model loading; cache isolates libraries and retries failures', async () => {
  globalThis.setupModelLoads = 0;
  globalThis.setupCalls = [];
  const { hasPracticeScramble, preparePracticeSetups } = await loadHelper(true);
  assert.equal(hasPracticeScramble(['', '  ', 'R U']), true);
  assert.equal(hasPracticeScramble(['', '  ']), false);
  assert.deepEqual(await preparePracticeSetups('333', 'PLL', [null, [], [' ']]), [[], [], []]);
  assert.equal(globalThis.setupModelLoads, 0, 'no model evaluation for backend-only or empty formulas');
  const formulas = [null, ['R', 'R', 'invalid', 'empty', ' ']];
  assert.deepEqual(await preparePracticeSetups('333', 'PLL', formulas), [[], ["R'"]]);
  assert.deepEqual(globalThis.setupCalls, ['R', 'invalid', 'empty']);
  await preparePracticeSetups('333', 'PLL', [['R', 'invalid']]);
  assert.deepEqual(globalThis.setupCalls, ['R', 'invalid', 'empty', 'invalid']);
  await preparePracticeSetups('333', 'OLL', [['R']]);
  await preparePracticeSetups('222', 'OLL', [['R']]);
  assert.equal(globalThis.setupCalls.filter(value => value === 'R').length, 3);
  assert.deepEqual(await preparePracticeSetups('unknown', 'PLL', [['R']]), [[]]);
});

test('300 concurrent formulas share pending work outside the 256 completed cache limit', async () => {
  globalThis.setupCalls = [];
  globalThis.setupWaiters = [];
  const { preparePracticeSetups } = await loadHelper(true);
  const formulas = Array.from({ length: 300 }, (_, index) => [`slow-${index}`]);
  const first = preparePracticeSetups('333', 'Concurrent', formulas);
  const second = preparePracticeSetups('333', 'Concurrent', formulas);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(globalThis.setupCalls.length, 300);
  assert.equal(globalThis.setupWaiters.length, 300);
  for (const resolve of globalThis.setupWaiters) resolve();
  assert.deepEqual(await first, await second);
  assert.equal(globalThis.setupCalls.length, 300, 'in-flight work must never be evicted');
  await preparePracticeSetups('333', 'Concurrent', [['slow-299']]);
  assert.equal(globalThis.setupCalls.length, 300, 'completed setups are reused');
  const evicted = preparePracticeSetups('333', 'Concurrent', [['slow-0']]);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(globalThis.setupCalls.length, 301, 'old completed setups are still bounded');
  globalThis.setupWaiters.at(-1)();
  await evicted;
});

test('real model validates moves and physical SQ1 cuts in the library formula domain', async () => {
  const { preparePracticeSetups } = await loadHelper();
  assert.deepEqual(await preparePracticeSetups('333', 'PLL', [["R U R'", 'NOT_A_MOVE'], ['answer'], ['// comment']]), [["R U' R'"], [], []]);
  assert.deepEqual(await preparePracticeSetups('unknown', 'PLL', [['R']]), [[]]);
  assert.deepEqual(await preparePracticeSetups('skewb', 'library', [['R'], ['H'], ['unknown']]), [["UR'"], ["UR' F UR F'"], []]);
  assert.deepEqual(await preparePracticeSetups('pyram', 'library', [['S']]), [["L R' L' R"]]);
  const sq1 = await preparePracticeSetups('sq1', 'library', [['/ (1,0)'], ['(0,0) /']]);
  assert.deepEqual(sq1[0], [], 'inverse would turn then slice through a joined corner');
  assert.equal(sq1[1].length, 1);
  assert.equal((await preparePracticeSetups('sq1', 'library', [["[B B] /U'eD'"]]))[0].length, 1);
});

test('LP practice keeps the two different starting positions for S U', async () => {
  const { prepareFormulaSetup, catalogStageSetup } = await loadHelper();
  for (const setup of ["B L' B' L U' L R' L' R", "L R' L' R U' L R' L' R"]) {
    const result = await prepareFormulaSetup({
      cube: 'fto', classId: 'FTO LP', formulas: ['S U'], scrambles: [setup], removeInitialAuf: true,
    });
    assert.equal(result.setup, setup);
    assert.equal(result.parts.formula, 'S U');
    assert.equal(catalogStageSetup('FTO TCP', setup), undefined);
  }
});

test('native FTO setups survive practice history and remain separate from backend notation', async () => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true, value: { getItem: () => null },
  });
  const { preparePracticeSetups, preparePuzzle, parsePuzzleAlg, applyPuzzleAlg,
    createPracticeSession, appendFormulaPracticeRecord, getFormulaPracticeHistory } = await loadHelper();
  const formulas = ['r', 'xr', '{F,U} S'];
  const setups = await preparePracticeSetups('fto', 'Native round trip', formulas.map(formula => [formula]));
  assert.match(setups[0][0], /2R'/);
  assert.match(setups[1][0], /Rv'/);
  const session = await createPracticeSession('fto', 'Native round trip', { mode: 'sequential', selectedFormulas: formulas });
  for (const [index, formula] of formulas.entries()) {
    assert.equal(setups[index].length, 1);
    const scramble = setups[index][0];
    assert.match(scramble, /^\/\/ cubing-pro:native\n/);
    await appendFormulaPracticeRecord('fto', 'Native round trip', session, {
      timeMs: 1000, formulaKey: formula, formulaName: formula, setName: 'Set', groupName: 'Group',
      scramble, scrambleIndex: 0, image: '', algs: [formula],
    });
  }
  const records = await getFormulaPracticeHistory('fto', 'Native round trip');
  assert.equal(records.length, 3);
  for (const record of records) {
    assert.equal(record.scramble, setups[formulas.indexOf(record.formulaKey)][0]);
    const state = await preparePuzzle('fto', record.algs[0], record.scramble, 'scramble');
    assert.equal(state.warning, undefined);
    assert.match(state.setup, /^\/\/ cubing-pro:native\n/);
    assert.ok(applyPuzzleAlg(state.pattern, parsePuzzleAlg(record.algs[0], 'fto'), 'fto')
      .isIdentical(state.kpuzzle.defaultPattern()));
    const replay = await preparePuzzle('fto', record.algs[0], state.setup, 'scramble');
    assert.ok(replay.pattern.isIdentical(state.pattern));
  }
  assert.throws(() => parsePuzzleAlg("2R' Rv'", 'fto', 'setup'), /Unsupported/);
  assert.equal(parsePuzzleAlg('Bl Br', 'fto', 'setup').toString(), 'BL BR');
  assert.equal(parsePuzzleAlg('R', 'skewb').toString(), 'UR');
  assert.equal(parsePuzzleAlg('R', 'skewb', 'setup').toString(), 'R');
});

test('personal practice preserves initial AUF, explicit scramble and solved setup', async () => {
  const {prepareFormulaSetup} = await loadHelper();
  const request = {cube: '333', classId: 'personal:owner:entry', formulas: ["U R U'"], removeInitialAuf: false};
  for (const exactSetup of ["D2 U'", '']) {
    const result = await prepareFormulaSetup({...request, exactSetup});
    assert.equal(result.setup, exactSetup);
    assert.equal(result.parts.formula, "U R U'");
  }
});

test('FTO formula setup checks catalog states and falls back to the native inverse', async () => {
  const { prepareFormulaSetup, preparePuzzle, parsePuzzleAlg, applyPuzzleAlg } = await loadHelper();
  const formula = "L R' L' R' B' R' B";
  const matching = "L' B' L' R L B L' R' L'";
  const request = {cube: 'fto', classId: 'FTO L3T', formulas: [formula], removeInitialAuf: true};
  const catalog = await prepareFormulaSetup({...request, scrambles: ['invalid', 'U', matching]});
  assert.equal(catalog.setup, matching);

  const withRegrip = "{B,U} U' R U' R' Rw U R' U' R Rw' U'";
  const fallback = await prepareFormulaSetup({...request, formulas: [withRegrip], scrambles: [matching]});
  assert.match(fallback.setup, /^\/\/ cubing-pro:native\n/);
  for (const { setup, parts } of [catalog, fallback]) {
    const state = await preparePuzzle('fto', parts.formula, setup, 'scramble');
    const answer = parsePuzzleAlg(parts.formula, 'fto');
    assert.ok(applyPuzzleAlg(state.pattern, answer, 'fto').isIdentical(state.kpuzzle.defaultPattern()));
  }
});

test('modal lazily prepares only the current question and discards stale setup results', async () => {
  const bundle = await build({
    stdin: { contents: `
      import React, {useState} from 'react';
      import {createRoot} from 'react-dom/client';
      import {ChakraProvider} from '@chakra-ui/react';
      import {system} from './src/theme';
      import {I18nProvider} from './src/contexts/I18nProvider';
      import Modal from './src/views/Algs/components/FormulaPracticeModal';
      import {getFormulaPracticeHistory} from './src/services/cubing-pro/algs/formulaPracticeHistory';
      window.setupCalls = []; window.independentCalls = []; window.setupLoads = 0; window.setupWaiters = {};
      window.readPracticeHistory = getFormulaPracticeHistory;
      const item = (name, algs, scrambles) => ({setName: 'Set', groupName: 'Group', alg: {name, algs, scrambles, custom: {preserve: true}}});
      window.setupItem = item;
      function Host() {
        const [props, setProps] = useState({open: true, cube: '333', classId: 'Backend', flatAlgs: [item('Old', ['slow-old'], [])]});
        window.setSetupProps = patch => setProps(previous => ({...previous, ...patch}));
        return <Modal {...props} onClose={() => setProps(previous => ({...previous, open: false}))}/>;
      }
      createRoot(document.getElementById('root')).render(<React.StrictMode><ChakraProvider value={system}><I18nProvider><Host/></I18nProvider></ChakraProvider></React.StrictMode>);
    `, loader: 'tsx', resolveDir: root },
    bundle: true, write: false, outdir: '/practice-setup', jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"development"', 'process.env': '{}' },
    plugins: [{ name: 'controlled-setup', setup(builder) {
      builder.onResolve({ filter: /^@\/components\/puzzles\/model$/ }, () => ({ path: 'model', namespace: 'mock' }));
      builder.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({ contents: `
        window.setupLoads++;
        export const resolvePuzzle = cube => cube === '333' ? '3x3x3' : null;
        export const puzzleLoader = () => ({kpuzzle: async () => ({defaultPattern: () => ({})})});
        export const parsePuzzleAlg = formula => {
          if (formula === 'invalid') throw new Error('invalid formula');
          return {formula, experimentalLeafMoves: function* () {yield 'R';}};
        };
        export const applyPuzzleAlg = (_pattern, {formula}) => ({formula, isIdentical: other => other.formula === formula});
        export async function inversePuzzleAlg(formula) {
          window.setupCalls.push(formula);
          if (formula.startsWith('slow')) await new Promise(resolve => window.setupWaiters[formula] = resolve);
          return 'inverse:' + formula;
        }
      ` }));
      builder.onResolve({ filter: /^@\/components\/puzzles\/shortPuzzleSetup$/ }, () => ({ path: 'independent', namespace: 'mock-independent' }));
      builder.onLoad({ filter: /.*/, namespace: 'mock-independent' }, () => ({ contents: `
        export async function generateIndependentScramble(puzzle, sourceSetup) {
          window.independentCalls.push({puzzle, sourceSetup});
          if (sourceSetup === 'inverse:L') return null;
          if (sourceSetup === 'inverse:B') throw new Error('query failed');
          return 'independent:' + sourceSetup.slice('inverse:'.length);
        }
      ` }));
      builder.onResolve({ filter: /^\.\/AlgsCubeDiagram$/ }, () => ({ path: 'diagram', namespace: 'diagram' }));
      builder.onLoad({ filter: /.*/, namespace: 'diagram' }, () => ({ contents: `export default function Diagram() { return null; }` }));
      builder.onResolve({ filter: /^\.\/formulaPracticeTimer$/ }, () => ({ path: 'timer', namespace: 'timer' }));
      builder.onLoad({ filter: /.*/, namespace: 'timer' }, () => ({ contents: `
        import {PracticeTimer as Base} from '${root}/src/views/Algs/components/formulaPracticeTimer.ts';
        export * from '${root}/src/views/Algs/components/formulaPracticeTimer.ts';
        export class PracticeTimer extends Base {
          configure(input) {window.setupDraft = input; return super.configure(input);}
        }
      `, resolveDir: root }));
    } }],
  });
  const js = bundle.outputFiles.find(file => file.path.endsWith('.js')).text;
  const css = bundle.outputFiles.find(file => file.path.endsWith('.css')).text;
  const server = http.createServer((request, response) => {
    response.setHeader('Content-Type', request.url === '/bundle.js' ? 'text/javascript' : request.url === '/bundle.css' ? 'text/css' : 'text/html');
    response.end(request.url === '/bundle.js' ? js : request.url === '/bundle.css' ? css : '<html><head><link rel="stylesheet" href="/bundle.css"></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    const start = page.getByRole('button', {name: '开始练习', exact: true});
    await start.waitFor();
    await page.getByRole('radio', {name: '按顺序', exact: true}).check();
    assert.equal(await page.evaluate(() => window.setupLoads), 0, 'the puzzle model is lazy while the config is open');
    await start.click();
    await page.waitForFunction(() => window.setupWaiters['slow-old']);
    const timer = page.locator('.fp-timer');
    await page.waitForFunction(() => document.querySelector('.fp-timer')?.getAttribute('aria-disabled') === 'true');
    assert.equal(await timer.evaluate(element => element.disabled), false, 'the timer remains focusable while setup is pending');
    await timer.focus(); await page.keyboard.press('Space');
    assert.match(await timer.getAttribute('class'), /fp-timer-ready/);
    await page.evaluate(() => window.setSetupProps({flatAlgs: [window.setupItem('Latest', ['invalid', 'D2 R', 'L'], [])]}));
    await page.getByRole('button', {name: '全选', exact: true}).waitFor();
    await page.getByRole('button', {name: '全选', exact: true}).click();
    await start.click();
    await page.waitForFunction(() => document.querySelector('.fp-scramble')?.textContent === 'independent:D2 R');
    assert.equal(await timer.getAttribute('aria-disabled'), 'false');
    assert.deepEqual(await page.evaluate(() => window.setupCalls), ['slow-old', 'D2 R'], 'only valid formulas for the current question are prepared');
    await page.evaluate(() => window.setupWaiters['slow-old']());
    assert.deepEqual(await page.evaluate(() => window.independentCalls.map(call => call.sourceSetup)),
      ['inverse:D2 R'], 'a stale inverse must not start a solver for the previous question');
    assert.equal(await page.locator('.fp-scramble').textContent(), 'independent:D2 R', 'a stale completion cannot replace the current setup');
    assert.deepEqual(await page.evaluate(() => window.setupDraft.algs.map(item => item.alg)), [
      {name: 'Latest', algs: ['invalid', 'D2 R', 'L'], scrambles: [], custom: {preserve: true}},
    ], 'session snapshots preserve metadata appended to each formula');
    await page.getByRole('button', {name: '题目详情', exact: true}).click();
    assert.deepEqual(await page.locator('.fp-detail .fp-alg').allTextContents(), ['D2 R'], 'the prepared answer comes from one valid library variant');
    assert.equal(await page.locator('.fp-detail .fp-scramble').textContent(), 'independent:D2 R');
    await page.getByRole('button', {name: '返回', exact: true}).click();
    await timer.focus(); await page.keyboard.down('Space');
    assert.match(await timer.getAttribute('class'), /fp-timer-armed/);
    await page.keyboard.up('Space');
    assert.match(await timer.getAttribute('class'), /fp-timer-running/);
    await page.keyboard.down('Space'); await page.keyboard.up('Space');
    await page.waitForFunction(() => document.querySelector('.fp-timer')?.className.includes('fp-timer-ready'));
    const records = await page.evaluate(() => window.readPracticeHistory('333', 'Backend'));
    assert.equal(records.length, 1);
    assert.equal(records[0].formulaName, 'Latest');
    assert.equal(records[0].scramble, 'independent:D2 R');
    assert.deepEqual(records[0].algs, ['D2 R'], 'records carry the answer that matches the scramble');
    await page.evaluate(() => window.setSetupProps({flatAlgs: [window.setupItem('Latest', ['invalid', 'D2 R', 'L'], [])]}));
    await page.getByRole('button', {name: '练习配置', exact: true}).click();
    assert.equal(await page.getByRole('button', {name: '继续练习', exact: true}).isEnabled(), true);
    await page.getByRole('button', {name: '继续练习', exact: true}).click();
    await page.waitForFunction(() => document.querySelector('.fp-scramble')?.textContent === 'independent:D2 R');
    assert.deepEqual(await page.evaluate(() => window.setupCalls), ['slow-old', 'D2 R'], 'resuming the same current question reuses its prepared state');

    await page.evaluate(() => window.setSetupProps({classId: 'With setups', flatAlgs: [
      window.setupItem('Backend mismatch', ['L'], ['original setup', 'alternate setup']),
      window.setupItem('Search failed', ['B'], []),
      window.setupItem('Unavailable', ['invalid'], []),
    ]}));
    await page.getByRole('radio', {name: '按顺序', exact: true}).check();
    await start.click();
    await page.waitForFunction(() => document.querySelector('.fp-scramble')?.textContent === 'inverse:L');
    assert.deepEqual(await page.evaluate(() => window.setupDraft.algs[0].alg.scrambles), ['original setup', 'alternate setup']);
    assert.deepEqual(await page.evaluate(() => window.independentCalls.at(-1)), {
      puzzle: '3x3x3', sourceSetup: 'inverse:L',
    });
    assert.equal(await timer.getAttribute('aria-disabled'), 'false');
    await page.getByRole('button', {name: '下一题', exact: true}).click();
    await page.waitForFunction(() => document.querySelector('.fp-scramble')?.textContent === 'inverse:B');
    assert.equal(await timer.getAttribute('aria-disabled'), 'false');
    await page.getByRole('button', {name: '下一题', exact: true}).click();
    await page.waitForFunction(() => document.querySelector('.fp-scramble')?.textContent === '暂无打乱');
    assert.equal(await timer.getAttribute('aria-disabled'), 'true');
    await timer.focus(); await page.keyboard.press('Space');
    assert.match(await timer.getAttribute('class'), /fp-timer-ready/);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});
