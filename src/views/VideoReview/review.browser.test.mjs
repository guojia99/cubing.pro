import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

// Render fixed, independent grid readings as a silent VP9 clip. A second
// clip has a single visible face so the same scramble can still be matched,
// but the turn sequence cannot be certified.
async function makeClip(page, kind = "cube", fps = 60) {
  await page.addScriptTag({ path: "node_modules/mediabunny/dist/bundles/mediabunny.min.cjs" });
  const options = { kind, fps };
  return Buffer.from(
    await page.evaluate(async ({ kind, fps }) => {
      const single = kind === "single";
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
        if (kind === "clock" || kind === "montage") {
          if (index > (kind === "montage" ? 2 : 0)) break;
          ctx.fillStyle = "#101010";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          if (index === 1) {
            // No dial is visible between attempts. Keep the source timeline.
            await source.add(frame / fps, 6);
            frame += 6 * fps;
            continue;
          }
          const hours = index ? [11, 8, 11, 10, 1, 3, 2, 3, 4] : [5, 10, 3, 4, 9, 4, 6, 1, 10];
          for (const [i, hour] of hours.entries()) {
            const x = 120 + (i % 3) * 90,
              y = 90 + Math.floor(i / 3) * 90,
              angle = (hour * Math.PI) / 6;
            ctx.beginPath();
            ctx.fillStyle = "#fff";
            ctx.arc(x, y, 30, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.strokeStyle = "#ef1616";
            ctx.lineWidth = 5;
            ctx.moveTo(x, y);
            ctx.lineTo(x + Math.sin(angle) * 22, y - Math.cos(angle) * 22);
            ctx.stroke();
          }
        } else if (single) {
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
        const hold = Math.round(((index && kind !== "montage" ? 8 : 48) * fps) / 30);
        for (let j = 0; j < hold; j++) {
          // Omit four consecutive frames during inspection only.
          if (kind !== "drop" || frame < 30 || frame >= 34) await source.add(frame / fps, 1 / fps);
          frame++;
        }
      }
      await output.finalize();
      return Array.from(new Uint8Array(target.buffer));
    }, options),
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
const clock = {
  group: "A",
  number: 3,
  extra: false,
  moves: "UR4+ DR5- DL0+ UL3+ U5- R1- D6+ L2+ ALL2+ y2 U4- R5+ D1- L5+ ALL4+",
};
const clockSecond = {
  ...clock,
  number: 2,
  moves: "UR1- DR4+ DL3+ UL0+ U1- R0+ D2- L5- ALL3+ y2 U6+ R4- D5+ L0+ ALL4-",
};
const opencv = "**/vendor/opencv/4.11.0/opencv.js";
let cvLoads = 0;
page.on("response", (response) => {
  if (response.url().endsWith("/vendor/opencv/4.11.0/opencv.js") && response.ok()) cvLoads++;
});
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
    const scrambles =
      round === "1" ? [normal, extra] : round === "f" ? (event === "clock" ? [clock, clockSecond] : [normal]) : [];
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
  assert.equal(cvLoads, 0);
  const buffer = await makeClip(page);
  await page.getByPlaceholder("搜索比赛名、城市或 WCA 比赛 ID").fill(competition);
  await page.getByText("选择项目或导入视频以查看轮次。", { exact: true }).waitFor();
  await page
    .locator("input[type=file][accept*=video]")
    .setInputFiles({ name: "inspection.webm", mimeType: "video/webm", buffer });
  await button("重新分析").waitFor();
  assert.match(await text(), /自动识别项目 · 三阶/);
  assert.match(await text(), /可读帧 \d+ \/ 256/);
  assert.match(await text(), /最低 60 fps/);
  assert.match(await text(), /计时区间帧率达标/);
  const position = page.getByLabel("播放进度");
  await button("下一帧").click();
  assert.ok(Math.abs(Number(await position.inputValue()) - 1 / 60) < 0.001);
  await button("上一帧").click();
  assert.equal(Number(await position.inputValue()), 0);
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
  assert.match(await text(), /录入解法与多面画面吻合的步骤 · 10 \/ 10/);
  await button("按画面顺序找核对点").click();
  assert.match(await text(), /全段唯一匹配 · [1-9]\d* \/ 10 · 其中多面 [1-9]/);
  await button("收起顺序核对").click();
  const enteredStates = page.waitForEvent("download");
  await button("下载六面状态 · JSON").click();
  const entered = JSON.parse(await readFile(await (await enteredStates).path(), "utf8"));
  assert.equal(entered.source, "manual");
  assert.equal(entered.states[1].referenceMatch.faces, 3);
  await button("框选识别区域").click();
  const preview = page.getByLabel("复盘画面");
  const bounds = await preview.boundingBox();
  for (const edge of [0.05, 0.95])
    await preview.click({ position: { x: bounds.width * edge, y: bounds.height * edge } });
  await button("恢复全画面").waitFor();
  await button("重新分析").waitFor();
  assert.match(await text(), /已确认 · B 组/);
  assert.match(await stats.innerText(), /10 步 ·/);
  const saved = page.waitForEvent("download");
  await button("保存复盘").click();
  const cropped = JSON.parse(await readFile(await (await saved).path(), "utf8"));
  assert.equal(cropped.moves.length, 10);
  assert.ok(Math.abs(cropped.view.region.w - 0.9) < 0.01);
  assert.ok(Math.abs(cropped.view.region.h - 0.9) < 0.01);
  await button("恢复全画面").click();
  await page.getByText(/录入解法与多面画面吻合的步骤 · 10 \/ 10/).waitFor();
  await button("重新分析").waitFor();
  assert.match(await text(), /已确认 · B 组/);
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
  const intervalOnly = page.getByLabel("仅分析选定片段");
  await intervalOnly.check();
  await page.getByText(/可读帧 \d+ \/ 21[56]/).waitFor();
  await intervalOnly.uncheck();
  await page.getByText(/可读帧 \d+ \/ 256/).waitFor();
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
  assert.match(await stats.innerText(), /0\.67 TPS · 1 步 · 1\.50秒/);
  // Change the site language while a split is open, keeping the imported timeline intact.
  for (const [locale, label, split] of [
    ["en-US", "Export stats · CSV", "0.67 TPS · 1 turn · 1.50s"],
    ["ja", "統計を出力 · CSV", "0.67 TPS · 1 手 · 1.50s"],
    ["yue-Hant-HK", "匯出統計 · CSV", "0.67 TPS · 1 步 · 1.50秒"],
    ["ko", "통계 내보내기 · CSV", "0.67 TPS · 1회 회전 · 1.50초"],
    ["fr", "Exporter les statistiques · CSV", "0,67 TPS · 1 mouvement · 1,50s"],
    ["es", "Exportar estadísticas · CSV", "0,67 TPS · 1 movimiento · 1,50s"],
    ["zh-CN", "导出统计 · CSV", "0.67 TPS · 1 步 · 1.50秒"],
  ]) {
    await page.evaluate((value) => {
      const key = "cubing_pro_locale";
      localStorage.setItem(key, value);
      window.dispatchEvent(new StorageEvent("storage", { key, newValue: value }));
    }, locale);
    await button(label).waitFor();
    await page.getByText(split, { exact: true }).waitFor();
    if (locale === "fr") {
      assert.match(await text(), /Moyenne de la vidéo source · \d+,\d{2} i\/s/);
      assert.equal(await page.getByRole("spinbutton", { name: "Start", exact: true }).inputValue(), "0.500");
    }
  }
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
  const puzzle = page.getByLabel("项目", { exact: true });
  const lowRate = await makeClip(page, "cube", 30);
  await page.locator("input[type=file][accept*=video]").setInputFiles({
    name: "cube-30fps.webm",
    mimeType: "video/webm",
    buffer: lowRate,
  });
  await button("重新分析").waitFor();
  await round.selectOption("1");
  await page.getByText("推荐 · B 组 · 备用 #1", { exact: true }).waitFor();
  await button("确认打乱").click();
  assert.match(await text(), /自动识别 0% · 无法识别/);
  assert.match(await text(), /原片帧率不足/);
  assert.match(await text(), /画面检查/);
  assert.match(await text(), /初态朝向已校准/);
  assert.equal(await stats.count(), 0);
  await page.getByText("批量校正转动", { exact: true }).click();
  await bulk.fill(original.slice(0, 2).join("\n"));
  await button("应用").click();
  assert.match(await stats.innerText(), /2 步 ·/);
  assert.match(await stats.innerText(), /TPS/);
  assert.equal(await resume.count(), 0);
  await button("恢复自动识别").click();
  assert.match(await text(), /自动识别 0% · 无法识别/);
  assert.equal(await stats.count(), 0);

  // The same 30 fps video can be verified for OH. Switching events must
  // recompute the gate even when both events use a 3×3 grid.
  await puzzle.selectOption("333oh");
  await page.getByText(/计时区间帧率达标/).waitFor();
  assert.match(await text(), /最低 30 fps/);
  await page.getByPlaceholder("粘贴完整打乱公式").fill(extra.moves);
  await button("使用输入的打乱").click();
  assert.match(await text(), /自动识别 100% · 全程核验通过/);
  assert.match(await stats.innerText(), /10 步 ·/);
  await puzzle.selectOption("222");
  await page.getByText(/计时区间帧率不足/).waitFor();
  assert.match(await text(), /最低 60 fps/);
  await puzzle.selectOption("555");
  await page.getByText(/计时区间帧率达标/).waitFor();
  assert.match(await text(), /最低 30 fps/);
  await puzzle.selectOption("333");
  await page.getByText(/计时区间帧率不足/).waitFor();
  const highRate = await makeClip(page, "cube", 120);
  await page.locator("input[type=file][accept*=video]").setInputFiles({
    name: "cube-120fps.webm",
    mimeType: "video/webm",
    buffer: highRate,
  });
  await page.getByText(/可读帧 \d+ \/ 512/).waitFor();
  assert.match(await text(), /计时区间帧率达标/);
  await button("下一帧").click();
  assert.ok(Math.abs(Number(await position.inputValue()) - 1 / 120) < 0.001);
  const dropped = await makeClip(page, "drop");
  await page.locator("input[type=file][accept*=video]").setInputFiles({
    name: "inspection-gap.webm",
    mimeType: "video/webm",
    buffer: dropped,
  });
  await page.getByText(/可读帧 \d+ \/ 252/).waitFor();
  assert.match(await text(), /计时区间帧率不足/);
  await page.getByPlaceholder("粘贴完整打乱公式").fill(extra.moves);
  await button("使用输入的打乱").click();
  assert.match(await text(), /自动识别 100% · 全程核验通过/);
  const start = page.getByRole("spinbutton", { name: "计时开始" });
  await start.fill("0");
  await start.blur();
  assert.match(await text(), /原片帧率不足/);
  assert.equal(await stats.count(), 0);
  await start.fill("1.5");
  await start.blur();
  assert.match(await text(), /自动识别 100% · 全程核验通过/);
  const incomplete = await makeClip(page, "single");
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
  await puzzle.selectOption("");
  const clockClip = await makeClip(page, "clock", 30);
  const input = page.locator("input[type=file][accept*=video]");
  await input.setInputFiles({ name: "clock.webm", mimeType: "video/webm", buffer: clockClip });
  await page.getByText(/可读表盘帧 [1-9]/).waitFor();
  assert.match(await text(), /自动识别项目 · 魔表/);
  await round.selectOption("f");
  await page.getByText("推荐 · A 组 · #3", { exact: true }).waitFor();
  await button("确认打乱").click();
  assert.match(await text(), /初态指针已匹配/);
  assert.match(await text(), /自动识别 0% · 无法识别/);
  assert.equal(await stats.count(), 0);
  await button("查看校准帧").click();
  const montage = await makeClip(page, "montage", 30);
  await input.setInputFiles({ name: "montage.webm", mimeType: "video/webm", buffer: montage });
  await page.getByText(/可读表盘帧 [1-9]/).waitFor();
  await round.selectOption("f");
  await page.getByText("合辑中的观察片段 (2)", { exact: true }).click();
  assert.equal(await button("确认打乱").count(), 0);
  await page.getByRole("button", { name: /A 组 · #3 .*\d+\.\d{2}秒$/ }).click();
  await page.getByText("推荐 · A 组 · #3", { exact: true }).waitFor();
  const split = Number(await stop.inputValue());
  assert.ok(split >= 7.5 && split <= 7.8);
  await page.getByRole("button", { name: /A 组 · #2 .*\d+\.\d{2}秒$/ }).click();
  await page.getByText("推荐 · A 组 · #2", { exact: true }).waitFor();
  assert.doesNotMatch(await text(), /已确认 ·/);
  assert.equal(Number(await page.getByRole("spinbutton", { name: "观察起点" }).inputValue()), split);
  assert.ok(Number(await stop.inputValue()) > 9);
  await button("确认打乱").click();
  assert.match(await text(), /已确认 · A 组 · #2/);
  assert.match(await text(), /自动识别 0% · 无法识别/);
  assert.equal(Number(await page.getByRole("spinbutton", { name: "观察起点" }).inputValue()), split);
  assert.equal(cvLoads, 1);
  // The cube path still works if the local WASM bundle cannot load. Clock
  // must report the missing dependency and allow the user to try again.
  await page.route(opencv, (route) => route.abort());
  await page.reload({ waitUntil: "domcontentloaded" });
  await button("选择本地视频").waitFor();
  await input.setInputFiles({ name: "fallback.webm", mimeType: "video/webm", buffer });
  await button("重新分析").waitFor();
  assert.match(await text(), /自动识别项目 · 三阶/);
  await puzzle.selectOption("clock");
  await page.getByText(/OpenCV 加载失败/).waitFor();
  await page.unroute(opencv);
  await input.setInputFiles({ name: "retry.webm", mimeType: "video/webm", buffer: clockClip });
  await page.getByText(/可读表盘帧 [1-9]/).waitFor();
  assert.equal(cvLoads, 2);
  // Packet metadata alone cannot certify an HTML video seek as a native frame.
  await page.addInitScript(() => Object.defineProperty(window, "VideoDecoder", { value: undefined }));
  await page.reload({ waitUntil: "domcontentloaded" });
  await button("选择本地视频").waitFor();
  await puzzle.selectOption("333");
  await input.setInputFiles({ name: "unverified.webm", mimeType: "video/webm", buffer });
  await page.getByText(/无法核实原帧时间/).waitFor();
  assert.match(await text(), /原片平均 [0-9.]+ fps/);
  await page.getByPlaceholder("粘贴完整打乱公式").fill(extra.moves);
  await button("使用输入的打乱").click();
  assert.match(await text(), /初态朝向已校准/);
  assert.match(await text(), /自动识别 0% · 无法识别/);
  assert.equal(await stats.count(), 0);
  assert.deepEqual(errors, []);
  console.log("Video review browser checks passed");
} catch (error) {
  console.error((await text()).slice(-2000), errors);
  throw error;
} finally {
  await browser.close();
}
