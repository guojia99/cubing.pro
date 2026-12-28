import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

// Generate a short local, silent 3x3 clip. Each row is a separate observation
// of the front face after the next turn. No vision or puzzle code is used to
// produce the fixture, and no personal videos or downloaded media are needed.
async function makeClip(page) {
  await page.addScriptTag({ path: "node_modules/mediabunny/dist/bundles/mediabunny.min.cjs" });
  return Buffer.from(
    await page.evaluate(async () => {
      const { Output, WebMOutputFormat, BufferTarget, CanvasSource } = window.Mediabunny;
      const target = new BufferTarget();
      const output = new Output({ format: new WebMOutputFormat(), target });
      const canvas = document.createElement("canvas");
      canvas.width = 320;
      canvas.height = 240;
      const ctx = canvas.getContext("2d");
      const source = new CanvasSource(canvas, { codec: "vp9", bitrate: 2_000_000 });
      output.addVideoTrack(source);
      await output.start();
      const faces = [
        "552421152",
        "553423155",
        "553423210",
        "552421212",
        "552421451",
        "550424454",
        "550424212",
        "553423213",
      ];
      const colours = ["#eb1e18", "#fcfdfb", "#05d642", "#fc840c", "#fcdf00", "#083cf3"];
      let frame = 0;
      for (const [index, face] of faces.entries()) {
        ctx.fillStyle = "black";
        ctx.fillRect(0, 0, 320, 240);
        [...face].forEach((value, i) => {
          ctx.fillStyle = colours[value];
          ctx.fillRect(71 + (i % 3) * 60, 31 + Math.floor(i / 3) * 60, 59, 59);
        });
        for (let j = 0; j < (index ? 5 : 15); j++) await source.add(frame++ / 12, 1 / 12);
      }
      await output.finalize();
      return Array.from(new Uint8Array(target.buffer));
    }),
  );
}

const browser = await chromium.launch({ channel: process.env.VIDEO_REVIEW_BROWSER || undefined });
const page = await browser.newPage({ locale: "zh-CN", acceptDownloads: true });
const errors = [];
page.on("pageerror", (err) => errors.push(err.message));
const competition = "ReviewTest2026";
const normal = { group: "A", extra: false, number: 1, moves: "F D2 L' B R F2" };
const extra = { group: "B", extra: true, number: 1, moves: "R U F' L B2 R2 D' U2 F B'" };
const queries = [];
await page.addInitScript(() => localStorage.setItem("cubing_pro_locale", "zh-CN"));
await page.route("**/v3/cube-api/**", async (route) => {
  const url = new URL(route.request().url());
  const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
  if (route.request().method() === "GET" && url.pathname.includes("/wca/competitions")) {
    if (url.pathname.endsWith("/competitions"))
      return route.fulfill({ headers, json: [{ id: competition, name: "Review Test" }] });
    const round = url.searchParams.get("round") || "",
      event = url.searchParams.get("event");
    queries.push([event, round]);
    const scrambles = round === "1" ? [normal, extra] : round === "f" ? [normal] : [];
    return route.fulfill({ headers, json: { competition, event, round, rounds: round ? [] : ["1", "f"], scrambles } });
  }
  return route.fulfill({ headers, status: 204 });
});
const button = (name) => page.getByRole("button", { name, exact: true });
const text = () => page.locator("fieldset").innerText();
const url = new URL("/tools/video-review/", process.env.VIDEO_REVIEW_TEST_URL || "http://127.0.0.1:3000");
try {
  await page.goto(url.href, { waitUntil: "domcontentloaded" });
  await button("选择本地视频").waitFor();
  const buffer = await makeClip(page);
  await page.getByPlaceholder("搜索比赛名、城市或 WCA 比赛 ID").fill(competition);
  await page.getByText("选择项目或导入视频以查看轮次。", { exact: true }).waitFor();
  await page
    .locator("input[type=file][accept*=video]")
    .setInputFiles({ name: "inspection.webm", mimeType: "video/webm", buffer });
  await button("重新分析").waitFor();
  assert.match(await text(), /自动识别阶数 · 三阶/);
  const round = page.getByLabel("轮次", { exact: true });
  await round.selectOption("1");
  await page.getByText("全轮打乱 · 2", { exact: true }).waitFor();
  assert.match(await text(), /推荐 · B 组 · 备用 #1/);
  await button("确认打乱").click();
  assert.match(await text(), /已确认 · B 组 · 备用 #1/);
  assert.match(await text(), /推测转动 7 /);
  const stats = page.getByRole("region", { name: "速拧统计" });
  assert.match(await stats.innerText(), /仅统计已记录片段/);
  assert.match(await stats.innerText(), /7 步 ·/);
  assert.match(await stats.innerText(), /未记录转体/);
  await page.getByPlaceholder("在当前帧添加字幕，持续 3 秒").fill("检查时间轴");
  await button("添加字幕").click();
  const download = page.waitForEvent("download");
  await button("下载字幕 · SRT").click();
  const subtitles = await readFile(await (await download).path(), "utf8");
  assert.match(subtitles, /检查时间轴/);
  assert.deepEqual(
    [...subtitles.matchAll(/· ≈ ([RU]2?'?)/g)].map((m) => m[1]).filter((v, i, a) => v !== a[i - 1]),
    ["U", "R", "U'", "R'", "U2", "R", "U"],
  );
  await page.getByText("批量校正转动", { exact: true }).click();
  await button("载入当前记录").click();
  const bulk = page.locator("details textarea");
  const original = (await bulk.inputValue()).split("\n");
  await bulk.fill(original.slice(0, 2).join("\n"));
  await button("应用").click();
  assert.match(await stats.innerText(), /2 步 ·/);
  const resume = page.getByRole("button", { name: /从末步继续识别/ });
  await resume.click();
  await button("追加已核对的 1 步").waitFor();
  assert.match(await text(), /2 步 · 尚未验证还原/);
  await button("取消").click();
  await resume.click();
  await page.getByRole("button", { name: /· ≈ R'$/ }).click();
  await button("追加已核对的 2 步").click();
  await button("载入当前记录").click();
  assert.deepEqual((await bulk.inputValue()).split("\n"), original.slice(0, 4));
  await resume.click();
  await page.getByRole("button", { name: /· ≈ U$/ }).click();
  await button("追加已核对的 3 步").click();
  assert.match(await stats.innerText(), /7 步 ·/);
  await button("载入当前记录").click();
  assert.deepEqual((await bulk.inputValue()).split("\n"), original);
  assert.match(await text(), /检查时间轴/);
  await round.selectOption("f");
  await page.getByText("全轮打乱 · 1", { exact: true }).waitFor();
  assert.doesNotMatch(await text(), /已确认 · B 组/);
  assert.equal(await stats.count(), 0);
  assert.deepEqual(queries, [
    ["333", ""],
    ["333", "1"],
    ["333", "f"],
  ]);
  await page.getByPlaceholder("粘贴完整打乱公式").fill(extra.moves);
  await button("使用输入的打乱").click();
  assert.match(await text(), /已确认 · 手动输入/);
  // A separate solved timeline gives deterministic splits regardless of the video decoder's frame timing.
  const project = {
    version: 1,
    event: "333",
    scramble: "U R",
    range: { inspection: 0, start: 0.5, end: 3.5 },
    moves: [
      { time: 1.5, move: "R'" },
      { time: 3, move: "U'" },
    ],
    markers: null,
    notes: [],
    view: { shape: "original", zoom: 1, fill: false, showModel: true, showPanel: true },
  };
  await page.locator("input[type=file][accept*=json]").setInputFiles({
    name: "stats.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await stats.getByText("全程 TPS").waitFor();
  await button("速拧统计").click();
  assert.equal(await stats.locator("table").isVisible(), false);
  await button("速拧统计").click();
  assert.deepEqual(await stats.locator("tbody strong").allTextContents(), ["1.00", "0.50"]);
  await button("跳转到PLL").click();
  assert.equal(await page.getByLabel("播放进度").inputValue(), "1.5");
  await page.getByLabel("阶段", { exact: true }).selectOption("f2l");
  await button("标记阶段").click();
  await button("跳转到F2L").waitFor();
  await button("自动分段").click();
  await button("跳转到PLL").waitFor();
  const stop = page.getByRole("spinbutton", { name: "计时结束" });
  await stop.fill("4");
  await stop.blur();
  assert.deepEqual(await stats.locator("tbody strong").allTextContents(), ["1.00", "0.40"]);
  await stats.getByText("按步号计算 TPS").click();
  await stats.getByLabel("起始步号").fill("2");
  assert.match(await stats.innerText(), /0.67 TPS · 1 步 · 1.50s/);
  await stats.getByLabel("结束步号").fill("1");
  assert.equal(await button("定位片段").isDisabled(), true);
  await stats.getByText(/检查长间隔/).click();
  await stats.getByLabel("长间隔阈值").selectOption("2");
  assert.match(await stats.innerText(), /没有达到阈值的间隔/);
  const csv = page.waitForEvent("download");
  await button("导出统计 · CSV").click();
  const data = await readFile(await (await csv).path(), "utf8");
  assert.match(data, /全程,PLL,否,1.5000,4.0000,2.5000,71.43,2,2,1,0.40,1,0,2,0,/);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.deepEqual(errors, []);
  console.log("Video review browser checks passed");
} catch (error) {
  console.error((await text()).slice(-2000), errors);
  throw error;
} finally {
  await browser.close();
}
