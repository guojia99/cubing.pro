import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { ALL_FORMATS, BufferSource, EncodedPacketSink, Input } from "mediabunny";
import { chromium } from "playwright";

// Render fixed, independent grid readings as a silent VP9 clip. A second
// clip has a single visible face so the same scramble can still be matched,
// but the turn sequence cannot be certified.
async function makeClip(page, kind = "cube", fps = 60) {
  await page.addScriptTag({ path: "node_modules/mediabunny/dist/bundles/mediabunny.min.cjs" });
  const options = { kind, fps };
  return Buffer.from(
    await page.evaluate(async ({ kind, fps }) => {
      const single = kind === "single" || kind === "six";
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
      const faces = kind === "six"
        ? ["103515424", "000031120", "212525541", "335400533", "412452125", "430341342"]
        : single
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
        const hold = Math.round(((index ? 8 : 48) * fps) / 30);
        for (let j = 0; j < hold; j++) {
          // The same four-frame gap, on opposite sides of the first turn.
          const gap = kind === "drop" ? 30 : kind === "solve-drop" ? 130 : Infinity;
          if (frame < gap || frame >= gap + 4) await source.add(frame / fps, 1 / fps);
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
let failFinal = false, duplicateFinal = false;
const opencv = "**/vendor/opencv/4.11.0/opencv.js";
const modelPath = "vendor/mediapipe/1.5.0/hand_landmarker.task";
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
    if (round === "f" && failFinal) return route.fulfill({ headers, status: 503 });
    const final = duplicateFinal ? { ...normal, moves: extra.moves + " U U' y" } : normal;
    const scrambles =
      round === "1" ? [normal, extra] : round === "f" ? [final] : [];
    return route.fulfill({ headers, json: { competition, event, round, rounds: round ? [] : ["1", "f"], scrambles } });
  }
  return route.fulfill({ headers, status: 204 });
});
const button = (name) => page.getByRole("button", { name, exact: true });
const text = () => page.locator("fieldset").innerText();
const query = page.getByPlaceholder("搜索比赛名、城市或 WCA 比赛 ID");
const modal = page.getByRole("dialog", { name: "选择比赛打乱" });
const openCompetition = async () => {
  await button("选择比赛打乱").click();
  await modal.waitFor();
};
const round = (id) => modal.locator(`button[data-round="${id}"]`);
const currentStep = () => page.getByRole("navigation", { name: "复盘步骤" }).locator("[aria-current]").getAttribute("aria-label");
async function analyzeVideo(event) {
  assert.equal(await button("开始分析").isDisabled(), true);
  await button("直接分析视频").click();
  if (event) await page.getByLabel("项目", { exact: true }).selectOption(event);
  await button("开始分析").click();
  assert.equal(await currentStep(), "分析与复盘");
}
const debug = page.getByRole("region", { name: "画面调试" });
const log = debug.getByRole("region", { name: "分析日志" });
async function downloadLog() {
  const pending = page.waitForEvent("download");
  await button("下载日志 · JSON").click();
  const file = await pending;
  assert.equal(file.suggestedFilename(), "analysis-log.json");
  return JSON.parse(await readFile(await file.path(), "utf8"));
}
const url = new URL("/tools/video-review/", process.env.VIDEO_REVIEW_TEST_URL || "http://127.0.0.1:3000");
try {
  await page.goto(url.href, { waitUntil: "domcontentloaded" });
  await button("选择本地视频").waitFor();
  assert.equal(cvLoads, 0);
  assert.equal(await currentStep(), "上传视频");
  assert.ok(await button("选择方式").isDisabled());
  assert.equal(await page.getByLabel("项目", { exact: true }).count(), 0);
  assert.equal(await button("导出复盘视频").count(), 0);
  const buffer = await makeClip(page);
  // Reproduce a static deployment: the runtime is available but the user
  // must supply their own local model. Failed import leaves the scan intact.
  await page.route(`**/${modelPath}`, (route) => route.fulfill({ status: 404 }));
  await page
    .locator("input[type=file][accept*=video]")
    .setInputFiles({ name: "inspection.webm", mimeType: "video/webm", buffer });
  await button("提供打乱公式").waitFor();
  assert.equal(await currentStep(), "选择方式");
  assert.ok(await button("分析与复盘").isDisabled());
  assert.ok(await button("导出视频").isDisabled());
  assert.equal(await debug.count(), 0);
  assert.equal(await query.isVisible(), false);
  const desktop = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  for (const method of ["提供打乱公式", "直接分析视频"]) {
    const card = await button(method).boundingBox();
    assert.ok(card.y >= 0 && card.y + card.height <= 844);
  }
  await page.setViewportSize(desktop);
  assert.equal(cvLoads, 0);
  await analyzeVideo();
  await button("重新分析").waitFor();
  assert.match(await text(), /自动识别项目 · 三阶/);
  assert.match(await text(), /可读帧 \d+ \/ 256/);
  assert.match(await text(), /最低 60 fps/);
  assert.match(await text(), /计时区间帧率达标/);
  const position = page.getByLabel("播放进度");
  const timeline = page.getByRole("region", { name: "视频动作" });
  const tracks = page.getByRole("checkbox", { name: /手部轨迹/ });
  await tracks.check();
  await button("识别校正").click();
  await page.getByText(/手部模型未加载或中断/).waitFor();
  const skeleton = debug.getByRole("checkbox", { name: "手部骨骼" });
  await skeleton.check();
  assert.match(await debug.innerText(), /手部模型不可用/);
  assert.equal(await button("定位手部").count(), 0);
  await skeleton.uncheck();
  assert.ok(await tracks.isChecked());
  assert.match(await timeline.innerText(), /未提供打乱/);
  await button("去导出").click();
  assert.equal(await currentStep(), "导出视频");
  assert.equal(await debug.count(), 0);
  await button("3D 复盘").click();
  assert.ok(await button("导出复盘视频").isDisabled());
  assert.equal(await button("预览片头").count(), 0);
  await button("简洁叠加").click();
  await button("返回复盘").click();
  assert.equal(await tracks.isChecked(), true);
  assert.ok(await button("重新分析").isVisible());
  const snapshot = async () =>
    timeline.locator("button[aria-current], button:has(b)").evaluateAll((nodes) => nodes.map((node) => node.title));
  const raw = await snapshot();
  assert.equal(raw.length, 5);
  const handFile = page.getByLabel("手部模型文件");
  await handFile.setInputFiles({ name: "wrong.task", mimeType: "application/octet-stream", buffer: Buffer.alloc(7819105) });
  await page.getByText(/模型校验失败/).waitFor();
  await button("分析日志").click();
  const unavailable = await downloadLog();
  assert.equal(unavailable.status, "waiting-for-scramble");
  assert.equal(unavailable.scan.hands.measured, 0);
  assert.deepEqual(unavailable.scan.occlusions, []);
  assert.equal(await page.getByRole("button", { name: /遮挡/ }).count(), 0);
  assert.ok(unavailable.events.some((e) => e.code === "hand-unavailable"));
  assert.equal(unavailable.events.at(-1).code, "model-rejected");
  assert.doesNotMatch(JSON.stringify(unavailable), /inspection\.webm|wrong\.task|blob:/);
  await button("分析日志").click();
  assert.deepEqual(await snapshot(), raw);
  const local = await readFile(`public/${modelPath}`).catch((error) => {
    if (error.code !== "ENOENT") throw error;
  });
  if (local) {
    await handFile.setInputFiles(`public/${modelPath}`);
    await page.getByRole("checkbox", { name: /手部轨迹 · 0/ }).waitFor();
    await button("重新分析").waitFor();
    assert.match(await debug.innerText(), /当前帧未检出手/);
    assert.equal(await handFile.count(), 0);
    assert.deepEqual(await snapshot(), raw);
  }
  await tracks.uncheck();
  await page.unroute(`**/${modelPath}`);
  await page.setViewportSize({ width: 385, height: 850 });
  const title = timeline.locator("strong");
  assert.ok(await title.evaluate((el) => el.scrollWidth <= el.clientWidth));
  const heading = await title.boundingBox();
  const upload = await timeline.getByRole("button", { name: "导入对齐证据" }).boundingBox();
  assert.ok(heading.y + heading.height <= upload.y);
  await page.setViewportSize(desktop);
  await timeline.getByTitle("下一动作").click();
  const at = Number(await position.inputValue());
  assert.ok(at > 0);
  await timeline.getByTitle("下一动作").click();
  assert.ok(Number(await position.inputValue()) > at);
  await timeline.getByTitle("上一动作").click();
  assert.equal(Number(await position.inputValue()), at);
  await position.press("Home");
  const evidence = page.getByLabel("对齐证据文件");
  const importSignal = (sha256) =>
    evidence.setInputFiles({
      name: "signal.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({
          schema: "cube-alignment/1",
          sha256,
          frames: Array.from({ length: 256 }, (_, i) => [i / 60, i >= 15 && i <= 18 ? 0.01 : 0.99]),
        }),
      ),
    });
  await importSignal("0".repeat(64));
  await timeline.getByRole("alert").waitFor();
  assert.deepEqual(await snapshot(), raw);
  await importSignal(createHash("sha256").update(buffer).digest("hex"));
  await timeline.getByTitle("移除对齐证据").waitFor();
  assert.match(await timeline.innerText(), /待定/);
  await timeline.getByTitle("移除对齐证据").click();
  assert.deepEqual(await snapshot(), raw);
  const calibration = page.getByRole("region", { name: "三阶视觉校准" });
  const importCamera = (sha256) =>
    calibration.getByLabel("视觉证据文件").setInputFiles({
      name: "camera.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({
          schema: "cube-camera/1",
          sha256,
          width: 420,
          height: 360,
          region: null,
          frames: Array.from({ length: 256 }, (_, i) => [i / 60, 1, []]),
        }),
      ),
    });
  await importCamera("0".repeat(64));
  await calibration.getByText(/证据无效/).waitFor();
  assert.deepEqual(await snapshot(), raw);
  await importCamera(createHash("sha256").update(buffer).digest("hex"));
  await calibration.getByText(/在画率低于 98%/).waitFor();
  assert.match(await calibration.innerText(), /在画 0(?:\.0)?% · 清晰帧 0 \/ 256/);
  assert.equal(await timeline.count(), 0);
  await button("分析日志").click();
  await log.getByRole("button", { name: /需核对/ }).click();
  assert.match(await log.innerText(), /视觉证据校验未通过/);
  assert.match(await log.innerText(), /首次未确认在画/);
  const rejected = await downloadLog();
  assert.equal(rejected.status, "failed");
  assert.equal(rejected.review.failure, "visibility");
  assert.equal(rejected.review.firstMissing, 0);
  assert.equal(rejected.events.at(-1).code, "camera-imported");
  await button("分析日志").click();
  await button("移除视觉证据").click();
  assert.deepEqual(await snapshot(), raw);
  await button("下一帧").click();
  assert.ok(Math.abs(Number(await position.inputValue()) - 1 / 60) < 0.001);
  await button("上一帧").click();
  assert.equal(Number(await position.inputValue()), 0);
  await button("项目与打乱").click();
  await openCompetition();
  await query.fill(competition);
  await page.getByText("全部轮次打乱 · 3", { exact: true }).waitFor();
  assert.equal(await round("").getAttribute("aria-pressed"), "true");
  assert.match(await text(), /推荐 · .+ \(1\) · B 组 · 备用 #1/);
  const scores = await modal.locator("[data-confidence]").evaluateAll((buttons) => buttons.map((b) => Number(b.dataset.confidence)));
  assert.equal(scores.length, 3);
  assert.ok(scores[0] > scores[1] && scores[1] === scores[2]);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await modal.evaluate((d) => d.scrollWidth <= d.clientWidth));
  assert.ok(await modal.locator("[data-confidence]").evaluateAll((rows) => rows.every((r) => r.scrollHeight <= r.clientHeight + 1)));
  await page.setViewportSize(desktop);
  for (const r of ["1", "f"]) assert.match(await text(), new RegExp(`\\(${r}\\) · A 组 · #1`));
  await round("1").click();
  await page.getByText("全轮打乱 · 2", { exact: true }).waitFor();
  assert.match(await text(), /推荐 · B 组 · 备用 #1/);
  await button("确认打乱").click();
  assert.match(await text(), /已确认 · B 组 · 备用 #1/);
  assert.match(await timeline.innerText(), /打乱交叉验证/);
  assert.match(await timeline.innerText(), /起手前唯一吻合 [1-9]\d* \/ \d+ · 覆盖色格 \d+ \/ 54/);
  await timeline.getByRole("button", { name: /初态吻合/ }).click();
  assert.ok(Number(await position.inputValue()) > 0);
  await position.press("Home");
  assert.deepEqual(await snapshot(), raw);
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
  await button("分析日志").click();
  await log.getByRole("button", { name: "转动 10" }).click();
  assert.equal(await log.getByRole("listitem").count(), expected.length);
  const verified = await downloadLog();
  assert.equal(verified.status, "verified");
  assert.deepEqual(verified.review.steps.map((s) => s.move), expected);
  assert.equal(verified.review.quality, undefined);
  assert.ok(!JSON.stringify(verified).includes(extra.moves));
  await log.getByRole("listitem").first().getByRole("button").click();
  assert.ok(Math.abs(Number(await position.inputValue()) - verified.review.steps[0].time) < 0.001);
  await button("分析日志").click();
  await position.press("Home");
  assert.deepEqual(
    result.states.map((s) => s.move),
    [null, ...expected],
  );
  assert.equal(new Set(Object.values(result.states.at(-1).faces)).size, 6);
  assert.ok(Object.values(result.states.at(-1).faces).every((face) => new Set([...face]).size === 1));
  await button("下一步").click();
  await button("上一步").click();
  await button("时间轴").click();
  await page.getByPlaceholder("在当前帧添加字幕，持续 3 秒").fill("检查时间轴");
  await button("添加字幕").click();
  await button("去导出").click();
  assert.equal(await button("添加字幕").count(), 0);
  const download = page.waitForEvent("download");
  await button("下载字幕 · SRT").click();
  const subtitles = await readFile(await (await download).path(), "utf8");
  assert.match(subtitles, /检查时间轴/);
  assert.deepEqual(
    [...subtitles.matchAll(/· ([RUFLDB]2?'?)(?= ·|\n)/g)].map((m) => m[1]).filter((v, i, a) => v !== a[i - 1]),
    expected,
  );
  await button("3D 复盘").click();
  const rail = page.getByLabel("复盘栏位置");
  assert.equal(await rail.inputValue(), "auto");
  await rail.selectOption("bottom");
  await button("预览片头").click();
  const intro = page.getByRole("dialog", { name: "打乱片头" });
  await intro.locator("canvas").waitFor();
  await page.waitForFunction(() => {
    const canvas = document.querySelector("dialog[open] canvas");
    if (!canvas) return false;
    const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
    return pixels.data.some((v, i) => i % 4 === 0 && v > 200);
  });
  await page.keyboard.press("Escape");
  await intro.waitFor({ state: "hidden" });
  await rail.selectOption("right");
  const replayProject = page.waitForEvent("download");
  await button("保存复盘").click();
  const replay = JSON.parse(await readFile(await (await replayProject).path(), "utf8"));
  assert.equal(replay.view.replayPosition, "right");
  assert.deepEqual(replay.moves.map((m) => m.move), expected);
  const replayCaptions = page.waitForEvent("download");
  await button("下载字幕 · SRT").click();
  const captions = await readFile(await (await replayCaptions).path(), "utf8");
  assert.ok(captions.startsWith("1\n00:00:00,000 --> 00:00:03,000\n打乱\n"));
  assert.equal(captions.split("\n\n")[0].split("\n").slice(3).join(" "), extra.moves);
  assert.match(captions, /2\n00:00:03,000 --> /);
  assert.match(captions, /检查时间轴/);
  const movie = page.waitForEvent("download", { timeout: 90000 });
  await button("导出复盘视频").click();
  const file = await movie;
  assert.match(file.suggestedFilename(), /-replay-3d\.(mp4|webm)$/);
  const film = new Input({ formats: ALL_FORMATS, source: new BufferSource(await readFile(await file.path())) });
  try {
    const sink = new EncodedPacketSink(await film.getPrimaryVideoTrack());
    const times = [];
    for await (const packet of sink.packets(undefined, undefined, { metadataOnly: true })) times.push(packet.timestamp);
    times.sort((a, b) => a - b);
    assert.equal(times.length, 257);
    assert.deepEqual(times.slice(0, 2), [0, 3]);
    assert.ok(Math.abs((await film.computeDuration()) - (3 + 256 / 60)) < 0.002);
  } finally {
    film.dispose();
  }
  await button("简洁叠加").click();
  assert.equal(await rail.count(), 0);
  await button("返回复盘").click();
  await page.getByText("批量校正转动", { exact: true }).click();
  await button("载入当前记录").click();
  const bulk = page.locator("details textarea");
  const original = (await bulk.inputValue()).split("\n");
  await bulk.fill(original.slice(0, 2).join("\n"));
  await button("应用").click();
  assert.match(await stats.innerText(), /2 步 ·/);
  await button("分析日志").click();
  const enteredLog = await downloadLog();
  assert.equal(enteredLog.status, "manual");
  assert.deepEqual(enteredLog.review.steps, []);
  await button("分析日志").click();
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
  // Navigation only changes tools, keeping the edited sequence and playback position.
  const editedAt = await position.inputValue();
  await button("选择方式").click();
  assert.equal(await currentStep(), "选择方式");
  await button("直接分析视频").click();
  assert.match(await text(), /继续将清除已确认的打乱/);
  assert.ok(await button("分析与复盘").isDisabled());
  assert.ok(await button("导出视频").isDisabled());
  await button("提供打乱公式").click();
  await button("返回复盘").click();
  assert.equal(await button("时间轴").getAttribute("aria-pressed"), "true");
  assert.equal(await position.inputValue(), editedAt);
  assert.match(await stats.innerText(), /10 步 ·/);
  assert.ok(await button("重新分析").isVisible());
  await button("按画面顺序找核对点").click();
  assert.match(await text(), /全段唯一匹配 · [1-9]\d* \/ 10 · 其中多面 [1-9]/);
  await button("收起顺序核对").click();
  const enteredStates = page.waitForEvent("download");
  await button("下载六面状态 · JSON").click();
  const entered = JSON.parse(await readFile(await (await enteredStates).path(), "utf8"));
  assert.equal(entered.source, "manual");
  assert.equal(entered.states[1].referenceMatch.faces, 3);
  await button("识别校正").click();
  await button("框选识别区域").click();
  await button("取消框选").waitFor();
  await button("时间轴").click();
  await button("识别校正").click();
  await button("框选识别区域").click();
  const preview = page.getByLabel("复盘画面");
  const bounds = await preview.boundingBox();
  for (const edge of [0.05, 0.95])
    await preview.click({ position: { x: bounds.width * edge, y: bounds.height * edge } });
  await button("恢复全画面").waitFor();
  await button("重新分析").waitFor();
  await button("项目与打乱").click();
  assert.match(await text(), /已确认 · B 组/);
  assert.match(await stats.innerText(), /10 步 ·/);
  const saved = page.waitForEvent("download");
  await button("保存复盘").click();
  const cropped = JSON.parse(await readFile(await (await saved).path(), "utf8"));
  assert.equal(cropped.moves.length, 10);
  assert.ok(Math.abs(cropped.view.region.w - 0.9) < 0.01);
  assert.ok(Math.abs(cropped.view.region.h - 0.9) < 0.01);
  await button("识别校正").click();
  await button("恢复全画面").click();
  await page.getByText(/录入解法与多面画面吻合的步骤 · 10 \/ 10/).waitFor();
  await button("重新分析").waitFor();
  await button("项目与打乱").click();
  assert.match(await text(), /已确认 · B 组/);
  await openCompetition();
  await round("f").click();
  await page.getByText("全轮打乱 · 1", { exact: true }).waitFor();
  await round("").click();
  await page.getByText("全部轮次打乱 · 3", { exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await modal.waitFor({ state: "hidden" });
  assert.match(await text(), /已确认 · B 组/);
  assert.match(await stats.innerText(), /10 步 ·/);
  await button("清除").click();
  assert.deepEqual(queries.toSorted(), [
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
  await page.getByLabel("复盘工程文件").setInputFiles({
    name: "stats.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await stats.getByText("全程 TPS").waitFor();
  // Compare the composited model only, not video pixels, text or the timer.
  // The normal overlay must animate between states and be seek-independent.
  const animation = await preview.evaluate(async (canvas) => {
    const video = document.querySelector("video");
    const ctx = canvas.getContext("2d"), draw = ctx.drawImage;
    let model;
    ctx.drawImage = function (source, ...args) {
      if (source instanceof HTMLCanvasElement && source.width === 512 && source.height === 512) model = source;
      return draw.call(this, source, ...args);
    };
    try {
      const poses = [];
      for (const time of [1.35, 1.39, 1.43, 1.47, 1.5, 1.43]) {
        model = undefined;
        await new Promise((resolve) => {
          video.addEventListener("seeked", () => requestAnimationFrame(resolve), { once: true });
          video.currentTime = time;
        });
        if (!model) throw Error("No 3D cube in overlay");
        poses.push(model.toDataURL());
      }
      return { distinct: new Set(poses).size, sameOnRewind: poses[2] === poses[5] };
    } finally {
      delete ctx.drawImage;
    }
  });
  assert.deepEqual(animation, { distinct: 5, sameOnRewind: true });
  await button("识别校正").click();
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
  await button("时间轴").click();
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
  await analyzeVideo();
  await button("重新分析").waitFor();
  await openCompetition();
  await query.fill(competition);
  await round("1").click();
  await page.getByText("推荐 · B 组 · 备用 #1", { exact: true }).waitFor();
  await button("确认打乱").click();
  assert.match(await text(), /全程核验未通过/);
  assert.match(await text(), /原片帧率不足/);
  assert.match(await text(), /画面检查/);
  assert.match(await text(), /初态朝向已校准/);
  assert.equal(await stats.count(), 0);
  await button("时间轴").click();
  await page.getByText("批量校正转动", { exact: true }).click();
  await bulk.fill(original.slice(0, 2).join("\n"));
  await button("应用").click();
  assert.match(await stats.innerText(), /2 步 ·/);
  assert.match(await stats.innerText(), /TPS/);
  assert.equal(await resume.count(), 0);
  await button("恢复自动识别").click();
  assert.match(await text(), /全程核验未通过/);
  assert.equal(await stats.count(), 0);

  // The same 30 fps video can be verified for OH. Switching events must
  // recompute the gate even when both events use a 3×3 grid.
  await button("项目与打乱").click();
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
  await analyzeVideo("333");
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
  await analyzeVideo("333");
  await page.getByText(/可读帧 \d+ \/ 252/).waitFor();
  // The first measured layer turn now sets the boundary even without a
  // scramble. A gap confined to inspection must not fail the solve rate.
  assert.match(await text(), /首次转层（估计） · 1\.583秒/);
  assert.match(await text(), /计时区间帧率达标 · 60\.00 fps/);
  await page.getByPlaceholder("粘贴完整打乱公式").fill(extra.moves);
  await button("使用输入的打乱").click();
  assert.match(await text(), /自动识别 100% · 全程核验通过/);
  await button("时间轴").click();
  const start = page.getByRole("spinbutton", { name: "计时开始" });
  await start.fill("0");
  await start.blur();
  assert.match(await text(), /原片帧率不足/);
  assert.equal(await stats.count(), 0);
  await start.fill("1.5");
  await start.blur();
  assert.match(await text(), /自动识别 100% · 全程核验通过/);
  await page.locator("input[type=file][accept*=video]").setInputFiles({
    name: "solve-gap.webm", mimeType: "video/webm", buffer: await makeClip(page, "solve-drop"),
  });
  await analyzeVideo("333");
  await page.getByText(/可读帧 \d+ \/ 252/).waitFor();
  assert.match(await text(), /首次转层（估计） · 1\.583秒/);
  assert.match(await text(), /计时区间帧率不足/);
  await page.getByPlaceholder("粘贴完整打乱公式").fill(extra.moves);
  await button("使用输入的打乱").click();
  assert.match(await text(), /原片帧率不足/);
  assert.equal(await stats.count(), 0);
  const incomplete = await makeClip(page, "single");
  await page
    .locator("input[type=file][accept*=video]")
    .setInputFiles({ name: "single.webm", mimeType: "video/webm", buffer: incomplete });
  await analyzeVideo("333");
  await button("重新分析").waitFor();
  await page.getByPlaceholder("粘贴完整打乱公式").fill(extra.moves);
  await button("使用输入的打乱").click();
  assert.match(await text(), /初态朝向已校准/);
  assert.match(await text(), /全程核验未通过/);
  assert.equal(await stats.count(), 0);
  await button("时间轴").click();
  assert.equal(await start.getAttribute("placeholder"), "待确认");
  assert.equal(await start.inputValue(), "");
  await stop.fill("3.2");
  await stop.blur();
  assert.equal(await stop.inputValue(), "3.200");
  assert.equal(await start.inputValue(), "");
  await button("项目与打乱").click();
  assert.match(await text(), /尚未确认首次转层/);
  await page.getByRole("button", { name: /查看原片/ }).click();
  await button("去导出").click();
  const failedDownload = page.waitForEvent("download");
  await button("下载字幕 · SRT").click();
  const failedSrt = await readFile(await (await failedDownload).path(), "utf8");
  assert.match(failedSrt, /观察 · 起手待定 · 无法识别/);
  assert.doesNotMatch(failedSrt, /≈|TPS|· [RUFLDB]/);
  await button("返回复盘").click();
  await openCompetition();
  assert.equal(await query.inputValue(), "");
  await page.keyboard.press("Escape");
  await page.getByPlaceholder("粘贴完整打乱公式").fill("");
  const six = await makeClip(page, "six");
  await page.locator("input[type=file][accept*=video]").setInputFiles({ name: "six.webm", mimeType: "video/webm", buffer: six });
  await analyzeVideo("333");
  await button("重新分析").waitFor();
  await button("时间轴").click();
  await start.fill("2.8");
  await start.blur();
  await button("项目与打乱").click();
  await page.getByText("起手前配色 · 六面唯一", { exact: true }).waitFor({ timeout: 5000 });
  assert.match(await text(), /实测 54 \/ 54 · 推断 0/);
  const setup = page.getByLabel("等价打乱 · 逐格回放一致");
  await setup.waitFor();
  assert.ok((await setup.inputValue()).trim());
  const net = page.getByLabel("起手前配色", { exact: true });
  assert.equal(await net.locator("span").count(), 54);
  assert.equal(await net.locator("span").evaluateAll((tiles) => new Set(tiles.map((t) => getComputedStyle(t).backgroundColor)).size), 6);
  for (const width of [1180, 390]) {
    await page.setViewportSize({ width, height: 860 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    assert.ok(await net.evaluate((el) => el.scrollWidth <= el.clientWidth && el.clientHeight > 80));
    assert.ok(await preview.evaluate((canvas) => {
      const ctx = canvas.getContext("2d");
      const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      return rgba.some((v, i) => i % 4 === 0 && v > 180 && rgba[i + 1] < 100);
    }));
    if (process.env.VIDEO_REVIEW_SCREENSHOTS) {
      await setup.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${process.env.VIDEO_REVIEW_SCREENSHOTS}/six-${width}.png` });
    }
  }
  await page.setViewportSize(desktop);
  await button("使用等价打乱").click();
  assert.match(await text(), /已确认 · 视频等价打乱/);
  assert.equal(await stats.count(), 0);
  failFinal = true;
  await openCompetition();
  await query.fill(competition);
  await page.getByText(/轮次数据不完整/).waitFor();
  assert.equal(await button("确认打乱").count(), 0);
  await round("1").click();
  await page.getByText("起手前六面配色完全一致。", { exact: true }).waitFor();
  await round("").click();
  failFinal = false;
  duplicateFinal = true;
  await button("重试").click();
  await page.getByText(/相同初态的候选 · 2 · 无法唯一区分/).waitFor();
  assert.equal(await button("确认打乱").count(), 0);
  duplicateFinal = false;
  await button("更换").click();
  await query.fill(competition);
  await page.getByText("起手前六面配色完全一致。", { exact: true }).waitFor();
  assert.match(await text(), /推荐 · .+ \(1\) · B 组 · 备用 #1/);
  await page.keyboard.press("Escape");
  await button("时间轴").click();
  await start.fill("1.4");
  await start.blur();
  await button("项目与打乱").click();
  assert.equal(await setup.count(), 0);
  await openCompetition();
  assert.doesNotMatch(await modal.innerText(), /起手前六面配色完全一致/);
  await page.keyboard.press("Escape");
  await puzzle.selectOption("");
  assert.deepEqual(await puzzle.locator("option").evaluateAll((options) => options.map((o) => o.value)),
    ["", "222", "333", "444", "555", "666", "777", "333oh", "333bf", "444bf", "555bf"]);
  await page.getByLabel("复盘工程文件").setInputFiles({
    name: "old-project.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ ...project, event: "skewb" })),
  });
  await page.getByText(/无法读取复盘文件/).waitFor();
  assert.equal(cvLoads, 1);
  const input = page.locator("input[type=file][accept*=video]");
  // The competition-first path works before any frame or model is scanned.
  await input.setInputFiles({ name: "competition.webm", mimeType: "video/webm", buffer });
  await button("提供打乱公式").click();
  await openCompetition();
  await query.fill(competition);
  await round("1").click();
  const candidate = page.getByRole("button", { name: /B 组 · 备用 #1/ });
  await candidate.click();
  assert.match(await text(), /已确认 · B 组 · 备用 #1/);
  await button("清除").click();
  assert.ok(await button("开始分析").isDisabled());
  await openCompetition();
  await candidate.click();
  assert.equal(await currentStep(), "选择方式");
  assert.equal(cvLoads, 1);
  await button("开始分析").click();
  await button("重新分析").waitFor();
  assert.match(await text(), /自动识别 100% · 全程核验通过/);
  await button("选择方式").click();
  await button("直接分析视频").click();
  await button("开始分析").click();
  assert.doesNotMatch(await text(), /已确认 · B 组/);
  assert.equal(await stats.count(), 0);
  // Let the video compare the whole pool before committing to a scramble.
  await input.setInputFiles({ name: "auto.webm", mimeType: "video/webm", buffer });
  await button("提供打乱公式").click();
  await openCompetition();
  await query.fill(competition);
  await button("用视频匹配打乱").click();
  await button("确认打乱").waitFor();
  assert.equal(await modal.locator("[data-confidence]").count(), 3);
  await button("确认打乱").click();
  assert.equal(await modal.isVisible(), false);
  assert.equal(await currentStep(), "分析与复盘");
  assert.match(await text(), /自动识别 100% · 全程核验通过/);
  // The cube path still works if the local WASM bundle cannot load.
  await page.route(opencv, (route) => route.abort());
  await page.reload({ waitUntil: "domcontentloaded" });
  await button("选择本地视频").waitFor();
  await input.setInputFiles({ name: "fallback.webm", mimeType: "video/webm", buffer });
  await analyzeVideo();
  await button("重新分析").waitFor();
  assert.match(await text(), /自动识别项目 · 三阶/);
  // Leave both imports pending until their original scan has been discarded.
  for (const label of ["视觉证据文件", "对齐证据文件"]) {
    await page.getByLabel(label).evaluate((el) => {
      const data = new DataTransfer();
      data.items.add(new File(["{"], "late.json", { type: "application/json" }));
      el.files = data.files;
      el.files[0].text = () => new Promise((resolve) => (window.finishImports ??= []).push(() => resolve("{")));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }
  assert.equal(await page.evaluate(() => window.finishImports.length), 2);
  await puzzle.selectOption("444");
  await button("重新分析").waitFor();
  await page.evaluate(() => window.finishImports.forEach((finish) => finish()));
  await button("分析日志").click();
  const fallbackLog = await downloadLog();
  assert.equal(fallbackLog.event, "444");
  assert.ok(!fallbackLog.events.some((e) => e.code.endsWith("-rejected")));
  await button("分析日志").click();
  await page.unroute(opencv);
  // Packet metadata alone cannot certify an HTML video seek as a native frame.
  await page.addInitScript(() => Object.defineProperty(window, "VideoDecoder", { value: undefined }));
  await page.reload({ waitUntil: "domcontentloaded" });
  await button("选择本地视频").waitFor();
  await input.setInputFiles({ name: "unverified.webm", mimeType: "video/webm", buffer });
  await button("提供打乱公式").click();
  assert.equal(await puzzle.inputValue(), "333");
  const formula = page.getByPlaceholder("粘贴完整打乱公式");
  await formula.fill("INVALID");
  await button("开始分析").click();
  await page.getByText(/打乱无效/).waitFor();
  assert.equal(await currentStep(), "选择方式");
  await formula.fill(extra.moves);
  await button("开始分析").click();
  await page.getByText(/无法核实原帧时间/).waitFor();
  assert.match(await text(), /原片平均 [0-9.]+ fps/);
  assert.match(await text(), /初态朝向已校准/);
  assert.match(await text(), /全程核验未通过/);
  assert.equal(await stats.count(), 0);
  await button("分析日志").click();
  assert.match(await log.innerText(), /回退至跳转采样/);
  await button("重新分析").click();
  await button("停止").click();
  await log.getByText("扫描已停止", { exact: false }).waitFor();
  const cancelled = await downloadLog();
  assert.equal(cancelled.status, "cancelled");
  assert.equal(cancelled.review, undefined);
  assert.equal(cancelled.events.filter((e) => e.code === "start").length, 1);
  assert.ok(!cancelled.events.some((e) => e.code === "complete"));
  assert.deepEqual(errors, []);
  console.log("Video review browser checks passed");
} catch (error) {
  console.error((await page.locator("body").innerText({ timeout: 2000 }).catch(() => "")).slice(-2000), errors);
  throw error;
} finally {
  await browser.close();
}
