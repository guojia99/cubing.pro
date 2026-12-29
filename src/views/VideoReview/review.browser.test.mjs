import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

// Render fixed, independent grid readings as a silent VP9 clip. A second
// clip has a single visible face so the same scramble can still be matched,
// but the turn sequence cannot be certified.
async function makeClip(page, single = false) {
  await page.addScriptTag({ path: "node_modules/mediabunny/dist/bundles/mediabunny.min.cjs" });
  return Buffer.from(
    await page.evaluate(async (single) => {
      const { Output, WebMOutputFormat, BufferTarget, CanvasSource } = window.Mediabunny;
      const target = new BufferTarget();
      const output = new Output({ format: new WebMOutputFormat(), target });
      const canvas = document.createElement("canvas");
      canvas.width = single ? 320 : 420;
      canvas.height = single ? 240 : 360;
      const ctx = canvas.getContext("2d");
      const source = new CanvasSource(canvas, { codec: "vp9", bitrate: 2_000_000 });
      output.addVideoTrack(source);
      await output.start();
      const faces = single
        ? ["552421152", "553423155", "553423210", "552421212", "552421451", "550424454", "550424212", "553423213"]
        : [
            ["335004533", "251124255", "354012154"],
            ["335404233", "251124255", "354012554"],
            ["334403230", "145525212", "355014553"],
            ["334403403", "445425112", "355410553"],
            ["552403403", "444422111", "355410553"],
            ["304304255", "422422111", "010410553"],
            ["004004555", "422422111", "110110553"],
            ["004004555", "422422000", "110110111"],
            ["000000551", "044022022", "112112112"],
            ["000000000", "444222222", "222111111"],
            ["000000000", "222222222", "111111111"],
          ];
      const colours = [
        [235, 30, 24, 255],
        [252, 253, 251, 255],
        [5, 214, 66, 255],
        [252, 132, 12, 255],
        [252, 223, 0, 255],
        [8, 60, 243, 255],
      ];
      const shapes = [
        [195.178, 40.313, 135.538, 60.738, -105.894, 77.741],
        [224.822, 178.793, 105.894, -77.741, 0, 140.894],
        [89.284, 118.054, 135.538, 60.738, 0, 140.894],
      ];
      let frame = 0;
      for (const [index, grids] of faces.entries()) {
        if (single) {
          ctx.fillStyle = "black";
          ctx.fillRect(0, 0, 320, 240);
          [...grids].forEach((value, i) => {
            ctx.fillStyle = `rgb(${colours[value].slice(0, 3).join(",")})`;
            ctx.fillRect(71 + (i % 3) * 60, 31 + Math.floor(i / 3) * 60, 59, 59);
          });
        } else {
          const pixels = ctx.createImageData(canvas.width, canvas.height);
          for (const [j, [ox, oy, ux, uy, vx, vy]] of shapes.entries()) {
            const det = ux * vy - uy * vx;
            for (let y = 0; y < canvas.height; y++)
              for (let x = 0; x < canvas.width; x++) {
                const u = (3 * ((x - ox) * vy - (y - oy) * vx)) / det,
                  v = (3 * ((y - oy) * ux - (x - ox) * uy)) / det;
                if (u >= 0 && v >= 0 && u < 3 && v < 3 && u % 1 > 0.035 && v % 1 > 0.035) {
                  const cell = grids[j][Math.floor(u) + 3 * Math.floor(v)];
                  pixels.data.set(colours[cell], 4 * (y * canvas.width + x));
                }
              }
          }
          ctx.putImageData(pixels, 0, 0);
        }
        for (let j = 0; j < (index ? 8 : 48); j++) await source.add(frame++ / 30, 1 / 30);
      }
      await output.finalize();
      return Array.from(new Uint8Array(target.buffer));
    }, single),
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
  assert.match(await text(), /自动识别 100% · 全程核验通过/);
  const stats = page.getByRole("region", { name: "速拧统计" });
  assert.match(await stats.innerText(), /全程 TPS/);
  assert.match(await stats.innerText(), /10 步 ·/);
  await page.locator("summary").filter({ hasText: "六面状态" }).click();
  const states = page.waitForEvent("download");
  await button("下载六面状态 · JSON").click();
  const result = JSON.parse(await readFile(await (await states).path(), "utf8"));
  assert.equal(result.source, "video");
  assert.equal(result.reverseVerified, true);
  const expected = ["B", "F'", "U2", "D", "R2", "B2", "L'", "F", "U'", "R'"];
  assert.deepEqual(
    result.states.map((s) => s.move),
    [null, ...expected],
  );
  assert.equal(new Set(Object.values(result.states.at(-1).faces)).size, 6);
  assert.ok(Object.values(result.states.at(-1).faces).every((face) => new Set([...face]).size === 1));
  await button("下一步").click();
  await button("上一步").click();
  await page.getByPlaceholder("在当前帧添加字幕，持续 3 秒").fill("检查时间轴");
  await button("添加字幕").click();
  const download = page.waitForEvent("download");
  await button("下载字幕 · SRT").click();
  const subtitles = await readFile(await (await download).path(), "utf8");
  assert.match(subtitles, /检查时间轴/);
  assert.deepEqual(
    [...subtitles.matchAll(/· ([RUFLDB]2?'?)(?= ·|\n)/g)].map((m) => m[1]).filter((v, i, a) => v !== a[i - 1]),
    expected,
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
  await page.getByRole("button", { name: /· D$/ }).click();
  await button("追加已核对的 2 步").click();
  await button("载入当前记录").click();
  assert.deepEqual((await bulk.inputValue()).split("\n"), original.slice(0, 4));
  await resume.click();
  await page.getByRole("button", { name: /· R'$/ }).click();
  await button("追加已核对的 6 步").click();
  assert.match(await stats.innerText(), /10 步 ·/);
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
  await page.setViewportSize({ width: 1180, height: 900 });
  const incomplete = await makeClip(page, true);
  await page
    .locator("input[type=file][accept*=video]")
    .setInputFiles({ name: "single.webm", mimeType: "video/webm", buffer: incomplete });
  await button("重新分析").waitFor();
  await page.getByPlaceholder("粘贴完整打乱公式").fill(extra.moves);
  await button("使用输入的打乱").click();
  assert.match(await text(), /初态朝向已校准/);
  assert.match(await text(), /自动识别 0% · 无法识别/);
  assert.equal(await stats.count(), 0);
  await page.getByRole("button", { name: /查看原片/ }).click();
  const failedDownload = page.waitForEvent("download");
  await button("下载字幕 · SRT").click();
  const failedSrt = await readFile(await (await failedDownload).path(), "utf8");
  assert.match(failedSrt, /无法识别/);
  assert.doesNotMatch(failedSrt, /≈|TPS|· [RUFLDB]/);
  assert.deepEqual(errors, []);
  console.log("Video review browser checks passed");
} catch (error) {
  console.error((await text()).slice(-2000), errors);
  throw error;
} finally {
  await browser.close();
}
