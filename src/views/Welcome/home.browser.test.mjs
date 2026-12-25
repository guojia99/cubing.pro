import assert from "node:assert/strict";
import { chromium } from "playwright";

const origin = process.env.HOME_TEST_URL ?? "http://127.0.0.1:3000";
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
        const github = page.locator('.welcome-hero a[href="https://github.com/guojia99/cubing.pro"]');
        assert.equal(await github.count(), 1);
        assert.equal(await github.innerText(), locale === "zh-CN" ? "GitHub 仓库" : "GitHub repository");
        assert.equal(await github.getAttribute("target"), "_blank");
        assert.equal(await github.getAttribute("rel"), "noopener noreferrer");
        assert.equal(await github.getAttribute("title"), locale === "zh-CN" ? "查看源码、反馈问题或参与贡献" : "Explore the source, report issues or contribute");
        const feedback = page.locator('.welcome-hero a[href="https://github.com/guojia99/cubing.pro/issues/new"]');
        assert.equal(await feedback.count(), 1);
        assert.equal(await feedback.innerText(), locale === "zh-CN" ? "问题反馈" : "Report an issue");
        assert.equal(await feedback.getAttribute("target"), "_blank");
        assert.equal(await feedback.getAttribute("rel"), "noopener noreferrer");
        assert.equal(await feedback.getAttribute("title"), locale === "zh-CN" ? "提交问题、建议或功能需求" : "Report a bug, suggest an improvement or request a feature");
        const shortcuts = await page.locator(".welcome-shortcuts a").evaluateAll((links) => links.map((link) => link.getAttribute("href").replace(/\/$/, "")));
        assert.deepEqual(shortcuts.sort(), ["/algs", "/tools/floppy-reduction", "/tools/pbl-practice", "/tools/solver/222", "/tools/solver/333/f2l"].sort());
        assert.equal(await page.locator('.welcome-hero a[href^="/wca/summary"]').count(), 1);
        assert.equal(await page.locator('.welcome-directory-group a[href^="/wca/summary"]').count(), 1);
        const groups = page.locator(".welcome-directory-group");
        assert.equal(await groups.count(), 5);
        const directorySizes = await groups.evaluateAll((elements) => elements.map((element) => element.querySelectorAll(".welcome-directory-link").length).sort((a, b) => a - b));
        assert.deepEqual(directorySizes, [3, 4, 4, 4, 4]);
        for (const tool of ["csp-practice", "pbl-practice"]) {
          assert.equal(await groups.locator(`a[href^="/tools/${tool}"]`).count(), 1);
        }
        const size = await groups.evaluateAll((elements) => ({
          heights: elements.map((element) => element.getBoundingClientRect().height),
          rows: elements.flatMap((element) => [...element.querySelectorAll(".welcome-directory-link")].map((row) => row.getBoundingClientRect().height)),
          overflow: document.documentElement.scrollWidth - innerWidth,
        }));
        assert.ok(Math.max(...size.heights) - Math.min(...size.heights) <= 1, `Unequal directory heights: ${JSON.stringify(size)}`);
        assert.ok(Math.max(...size.rows) - Math.min(...size.rows) <= 1, `Unequal entry heights: ${JSON.stringify(size)}`);
        assert.ok(size.overflow <= 1, `Page overflow: ${size.overflow}px`);
        assert.equal(await page.locator('a[href^="/other/"]').count(), 0);
        for (const image of await page.locator(".welcome-group-image img, .welcome-hero-mark img").all()) {
          await image.evaluate((element) => element.decode());
          assert.ok(await image.evaluate((element) => element.naturalWidth > 0));
        }
        assert.equal(await page.locator('head link[rel="icon"]').getAttribute("href"), "/CubingProMiniIcon.png");
        assert.deepEqual(errors, []);
        console.log(`PASS home ${width}px ${locale} ${mode}: content, links, equal heights, images, hydration`);
        combinations += 1;
        await context.close();
      }
    }
  }
  console.log(`PASS ${combinations} homepage combinations`);
} finally {
  await browser.close();
}
