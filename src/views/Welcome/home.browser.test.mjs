import assert from "node:assert/strict";
import { chromium } from "playwright";

const origin = process.env.HOME_TEST_URL ?? "http://127.0.0.1:3000";

async function checkCubePlayback(page, fallback) {
  if (fallback) await page.evaluate(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === "webgl2" ? null : getContext.call(this, type, ...args);
    };
  });
  const selector = ".welcome-illustration canvas[data-ready]";
  const canvas = page.locator(selector);
  const waitForTurn = async () => {
    const initial = await canvas.evaluate(node => node.toDataURL());
    await page.waitForFunction(({ selector, initial }) => document.querySelector(selector).toDataURL() !== initial,
      { selector, initial }, { polling: 100, timeout: 5000 });
  };
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await waitForTurn();
  if (fallback) await page.emulateMedia({ reducedMotion: "reduce" });
  else await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(150);
  const frozen = await canvas.evaluate(node => node.toDataURL());
  await page.waitForTimeout(1100);
  assert.ok(await canvas.evaluate((node, frozen) => node.toDataURL() === frozen, frozen), "cube pauses when motion is reduced or offscreen");
  if (fallback) await page.emulateMedia({ reducedMotion: "no-preference" });
  else await page.evaluate(() => window.scrollTo(0, 0));
  await waitForTurn();
}

const browser = await chromium.launch();
let combinations = 0;
try {
  for (const width of [320, 390, 1440]) {
    for (const locale of ["zh-CN", "en-US"]) {
      for (const mode of ["light", "dark"]) {
        const context = await browser.newContext({ viewport: { width, height: 960 }, colorScheme: mode, reducedMotion: "reduce" });
        await context.addInitScript(({ locale, mode }) => {
          localStorage.setItem("cubing_pro_locale", locale);
          localStorage.setItem("cubing-pro-theme", mode);
        }, { locale, mode });
        await context.route("**/v3/cube-api/**", (route) => {
          const path = new URL(route.request().url()).pathname;
          const data = path.includes("otherLinks") ? { groups: [], links: [] } : [];
          return route.fulfill({ json: data });
        });
        const page = await context.newPage();
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.message));
        page.on("console", (message) => {
          if (message.type() === "error" && /hydrat|didn't match|invalid.*nest/i.test(message.text())) errors.push(message.text());
        });
        const response = await page.goto(origin, { waitUntil: "domcontentloaded" });
        assert.equal(response.status(), 200);
        await page.waitForFunction(({ locale, mode }) => document.documentElement.lang === locale && document.documentElement.classList.contains(mode), { locale, mode });
        const title = page.locator(".welcome-hero h1");
        await assert.doesNotReject(() => title.waitFor());
        assert.match(await title.innerText(), locale === "zh-CN" ? /魔方公式、练习与赛事/ : /Cube algorithms, practice and competitions/);
        const github = page.locator('.welcome-contribute a[href="https://github.com/guojia99/cubing.pro"]');
        assert.equal(await github.count(), 1);
        assert.equal(await github.innerText(), locale === "zh-CN" ? "GitHub 仓库" : "GitHub repository");
        assert.equal(await github.getAttribute("target"), "_blank");
        assert.equal(await github.getAttribute("rel"), "noopener noreferrer");
        assert.equal(await github.getAttribute("title"), locale === "zh-CN" ? "查看源码、反馈问题或参与贡献" : "Explore the source, report issues or contribute");
        const feedback = page.locator('.welcome-contribute a[href="https://github.com/guojia99/cubing.pro/issues/new"]');
        assert.equal(await feedback.count(), 1);
        assert.equal(await feedback.innerText(), locale === "zh-CN" ? "问题反馈" : "Report an issue");
        assert.equal(await feedback.getAttribute("target"), "_blank");
        assert.equal(await feedback.getAttribute("rel"), "noopener noreferrer");
        assert.equal(await feedback.getAttribute("title"), locale === "zh-CN" ? "提交问题、建议或功能需求" : "Report a bug, suggest an improvement or request a feature");
        const tools = page.locator(".welcome-tool-grid a");
        const targets = await tools.evaluateAll(links => links.map(link => link.getAttribute("href").replace(/\/$/, "")));
        assert.equal(new Set(targets).size, targets.length, "each tool appears once");
        for (const path of ["/tools/team-match", "/tools/floppy-reduction", "/tools/csp-practice", "/tools/pbl-practice",
          "/tools/video-review", "/tools/solver/222", "/tools/one-look/222", "/tools/solver/333/f2l", "/draw-tools/player-card",
          ...["sq1", "minx", "sk", "py", "fto"].map(name => `/draw-tools/${name}-d`)]) {
          assert.ok(targets.includes(path), path);
        }
        assert.ok(!targets.some(path => /bld|associative-words/.test(path)), "no unavailable tools");
        const icons = await tools.locator(".welcome-tool-icon").evaluateAll(nodes => nodes.map(el => el.innerHTML));
        assert.equal(icons.length, targets.length);
        assert.equal(new Set(icons).size, icons.length, "each existing tool has its own icon");
        for (const path of ["/algs", "/algs/custom", "/algs/shared", "/algs/222/CLL", "/algs/222/EG1", "/algs/333/OLL", "/algs/333/PLL",
          "/wca/summary", "/wca/statistics", "/group-competitions/pktimer", "/group-competitions/competitions"]) {
          assert.equal(await page.locator(`.welcome-directory a:is([href="${path}"], [href="${path}/"])`).count(), 1, path);
        }
        assert.equal(await page.locator('.welcome-hero a[href^="/wca/summary"]').count(), 1);
        const cube = page.locator(".welcome-illustration canvas");
        assert.ok(await cube.isVisible());
        assert.equal(await cube.getAttribute("data-ready"), null, "reduced motion keeps the static frame");
        assert.match(await cube.evaluate(node => getComputedStyle(node).backgroundImage), /welcome-cube\.webp/);
        if (locale === "zh-CN" && mode === "light" && width !== 320) await checkCubePlayback(page, width === 390);
        assert.equal(await page.locator('a[href^="/other/"]').count(), 0);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        const dock = page.locator("[data-mobile-dock]");
        assert.equal(await dock.isVisible(), width < 768);
        if (width < 768) {
          assert.equal(await dock.locator('[aria-current="page"]').count(), 1);
          await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
          assert.ok(await page.evaluate(() => document.querySelector('.welcome-contribute').getBoundingClientRect().bottom <=
            document.querySelector('.mobile-dock-toggle').getBoundingClientRect().top), "footer remains reachable above dock");
        }
        assert.equal(await page.locator('head link[rel="icon"]').getAttribute("href"), "/CubingProMiniIcon.png");
        assert.deepEqual(errors, []);
        console.log(`PASS home ${width}px ${locale} ${mode}: tool directory, icons, navigation, layout, hydration`);
        combinations += 1;
        await context.close();
      }
    }
  }
  console.log(`PASS ${combinations} homepage combinations`);
} finally {
  await browser.close();
}
