import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";

const entry = process.env.WCA_SUMMARY_URL ?? "http://127.0.0.1:3000/wca/summary/";
const own = "2020TEST01", other = "2022CUBE02";
const hidden = atob("MjAxNlhVV0UwMg==");
const name = "Fixture User";
const players = [
  { wca_id: other, name: "Other Player (小马)" },
  { wca_id: own, name: "Test Player (小郭)" },
  { wca_id: hidden, name: "Hidden Player" },
];

async function setup(t, wcaId, width = 1440, period = {}) {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width, height: 850 }, reducedMotion: "reduce" });
  await page.addInitScript((loggedIn) => {
    localStorage.setItem("cubing_pro_locale", "zh-CN");
    if (loggedIn) localStorage.setItem("authToken_cubing_pro", JSON.stringify({ token: "offline-fixture" }));
  }, wcaId !== undefined);
  const requests = [];
  await page.route("**/v3/cube-api/**", (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.split("/v3/cube-api/")[1];
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const reply = (json) => route.fulfill({ headers, json });
    if (path === "auth/current") return reply({ data: { id: 1, Name: name, WcaID: wcaId } });
    if (path.startsWith("wca/players/")) {
      const query = decodeURIComponent(path.split("/")[2]);
      return reply(players.filter(player => player.name.includes(query) || player.wca_id === query));
    }
    if (path.endsWith("/summary")) {
      const id = path.split("/")[2];
      requests.push(id);
      const year = Number(url.searchParams.get("year"));
      const periods = [1, 3].map(years => ({
        years, start_year: year - years + 1, competitions: 0, solved: 0, pbs: 0, city_count: 0,
        cities: [], events: [], gains: [], ...period,
      }));
      const meets = period.first ? { [period.first.id]: period.first } : {};
      return reply({ wca_id: id, name: players.find(player => player.wca_id === id)?.name ?? id, year, first_year: 2022, periods, meets });
    }
    return route.fulfill({ status: 204, headers });
  });
  const avatar = page.getByRole("button", { name, exact: true });
  const personal = page.getByRole("menuitem", { name: "我的年度总结", exact: true });
  const report = (id) => page.locator(".recap-person span").filter({ hasText: id }).waitFor();
  const welcome = async () => {
    await page.locator(".recap-welcome").waitFor();
    assert.equal(await page.locator(".recap-person, .recap-solve").count(), 0);
    assert.equal(await page.locator(".recap-search input").inputValue(), "");
    assert.equal(await page.locator(".recap-search").innerText(), "输入 WCA ID 或姓名");
  };
  return { page, requests, avatar, personal, report, welcome };
}

test("the public entry requires a selection even after sign-in, while the account link opens the owner's year", async (t) => {
  const { page, requests, avatar, personal, report, welcome } = await setup(t, ` ${own.toLowerCase()} `);
  await page.goto(entry);
  await avatar.waitFor();
  await welcome();
  await page.getByText("近 3 年", { exact: true }).click();
  await page.waitForURL(/span=3/);
  assert.deepEqual(requests, []);
  await page.locator(".recap-search input").fill("Other");
  await page.locator(".ant-select-item-option-content").filter({ hasText: other }).click();
  await report(other);
  assert.equal(await page.locator(".recap-search").innerText(), `${other} · 小马`);
  assert.equal(new URL(page.url()).searchParams.get("span"), "3");
  await page.reload();
  await report(other);
  assert.equal(await page.locator(".recap-search").innerText(), `${other} · 小马`);
  await avatar.click();
  assert.equal(await personal.getAttribute("href"), `/wca/summary/?id=${own}`);
  await personal.click();
  await report(own);
  assert.equal(new URL(page.url()).search, `?id=${own}`);
  await page.getByRole("button", { name: "WCA", exact: true }).click();
  await page.getByRole("menuitem", { name: "年度总结", exact: true }).click();
  await welcome();
  assert.equal(new URL(page.url()).search, "");
  assert.deepEqual(requests, [other, other, own]);
});

test("the public entry remembers Enter during search and keeps the selected player and period on mobile", async (t) => {
  const { page, requests, report } = await setup(t, undefined, 390);
  await page.goto(`${entry}?year=2025&span=3`);
  const input = page.locator(".recap-search input");
  await input.fill("小马");
  await input.press("Enter");
  await report(other);
  assert.equal(await page.locator(".recap-search").innerText(), `${other} · 小马`);
  const params = new URL(page.url()).searchParams;
  assert.equal(params.get("year"), "2025");
  assert.equal(params.get("span"), "3");
  await input.fill(own);
  await page.locator(".ant-select-item-option-content").filter({ hasText: own }).waitFor();
  await input.press("Enter");
  await report(own);
  assert.equal(await page.locator(".recap-search").innerText(), `${own} · 小郭`);
  assert.deepEqual(requests, [other, own]);
});

test("the public entry keeps unmatched and ambiguous searches editable and respects IME and arrow keys", async (t) => {
  const { page, requests, report } = await setup(t);
  await page.goto(entry);
  const input = page.locator(".recap-search input");
  await input.fill("无人匹配");
  await page.getByText("未找到选手", { exact: true }).waitFor();
  await input.press("Enter");
  await input.press("Backspace");
  assert.equal(await input.inputValue(), "无人匹");
  await input.fill("小");
  await input.press("Enter");
  await page.locator(".ant-select-item-option-content").filter({ hasText: own }).waitFor();
  await input.dispatchEvent("keydown", { key: "Enter", keyCode: 13, which: 13, isComposing: true });
  await input.press("ArrowDown");
  await page.locator(".ant-select-item-option-active").filter({ hasText: own }).waitFor();
  assert.equal(await input.inputValue(), "小");
  assert.deepEqual(requests, []);
  await input.press("Enter");
  await report(own);
  assert.deepEqual(requests, [own]);
});

test("an account without a WCA ID can return from another player's recap to search on mobile", async (t) => {
  const { page, requests, avatar, personal, report, welcome } = await setup(t, "", 390);
  await page.goto(`${entry}?id=${other}`);
  await report(other);
  await avatar.click();
  assert.equal(await personal.getAttribute("href"), "/wca/summary/");
  await personal.click();
  await welcome();
  assert.deepEqual(requests, [other]);
});

test("guests can follow a direct link and empty or malformed IDs trigger no summary requests", async (t) => {
  const { page, requests, personal, report, welcome } = await setup(t);
  for (const query of ["", "?id=%20", "?id=invalid"]) {
    await page.goto(entry + query);
    await welcome();
    assert.equal(await personal.count(), 0);
  }
  assert.deepEqual(requests, []);
  await page.goto(`${entry}?id=%20${other.toLowerCase()}%20`);
  await report(other);
  assert.deepEqual(requests, [other]);
});

test("hidden summaries go straight to the standard 404 from links and search", async (t) => {
  const { page, requests, avatar, personal } = await setup(t, hidden);
  const expect404 = async () => {
    await page.waitForURL(/\/404\/?$/);
    await page.getByRole("heading", { name: /404/ }).waitFor();
    assert.equal(await page.locator(".wca-recap").count(), 0);
    assert.deepEqual(requests, []);
  };
  await page.goto(`${entry}?id=%20${hidden.toLowerCase()}%20&year=2020&span=all`);
  await expect404();
  await page.goto(entry);
  await avatar.click();
  await personal.click();
  await expect404();
  await page.goto(entry);
  const input = page.locator(".recap-search input");
  await input.fill(hidden);
  await input.press("Enter");
  await expect404();
});

function oneCompetition() {
  const meet = { id: "Test2025", name: "Test Open", date: "2025-01-18" };
  const scrambles = [{ group: "A", moves: "R U F" }, { group: "B", moves: "L F" }];
  return {
    competitions: 1, solved: 1, rounds: 1, attempts: 1, event_count: 1, dnf: 0, dns: 0, success_rate: 100,
    single_pbs: 0, average_pbs: 0, first: meet, last: meet, peaks: [], debuts: [], placements: [],
    average_gains: [], consistency: [], near_pbs: [],
    trend: [{ label: "1", competitions: 1, pbs: 0, single_pbs: 0, average_pbs: 0 }],
    events: [{ event_id: "333", best: 1234, solved: 1, history: [], average_history: [],
      source: { ...meet, round: "f", attempt: 1, scrambles } }],
  };
}

test("a missing period offers retry and another period works without refetching", async (t) => {
  const { page, requests, report } = await setup(t);
  await page.goto(`${entry}?id=${other}&year=2025&span=all`);
  await page.getByRole("button", { name: "重试" }).waitFor({ timeout: 5000 });
  await page.getByText("近 3 年", { exact: true }).click();
  await report(other);
  assert.deepEqual(requests, [other]);
});

test("a mismatched response is recoverable by retrying", async (t) => {
  const { page, report } = await setup(t);
  await page.route("**/wca/player/*/summary?*", route => route.fulfill({
    headers: { "access-control-allow-origin": "*" },
    json: { wca_id: own, year: 2025, periods: [] },
  }), { times: 1 });
  await page.goto(`${entry}?id=${other}&year=2025`);
  await page.getByRole("button", { name: "重试" }).click({ timeout: 5000 });
  await report(other);
});

test("incomplete averages and scramble lists offer retry without crashing the report", async (t) => {
  const period = oneCompetition();
  const { page, report } = await setup(t, undefined, 390, period);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  for (const omit of [() => delete period.events[0].average_history, () => delete period.events[0].source.scrambles,
    () => delete period.average_gains]) {
    omit();
    await page.goto(`${entry}?id=${other}&year=2025`);
    const retry = page.getByRole("button", { name: "重试" });
    await retry.waitFor({ timeout: 5000 });
    Object.assign(period, oneCompetition());
    await retry.click();
    await report(other);
  }
  assert.deepEqual(errors, []);
});

test("a malformed optional map layer does not break the report", async (t) => {
  const { page, report } = await setup(t, undefined, 390, oneCompetition());
  await page.route("**/geo/bound/world.json", route => route.fulfill({ json: {} }));
  await page.goto(`${entry}?id=${other}&year=2025`);
  await Promise.race([report(other), page.waitForEvent("pageerror", { timeout: 5000 }).then(e => { throw e; })]);
});

test("a silent preview pauses when the tab is hidden", async (t) => {
  const { page } = await setup(t, undefined, 390, oneCompetition());
  await page.goto(`${entry}?id=${other}&year=2025`);
  await page.getByRole("button", { name: "播放回顾", exact: true }).click();
  const preview = page.locator(".recap-preview");
  await preview.getByRole("button", { name: "暂停", exact: true }).waitFor();
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await preview.getByRole("button", { name: "播放回顾", exact: true }).waitFor({ timeout: 3000 });
});

test("a pending poster download survives a change of peer background", async (t) => {
  const { page } = await setup(t, undefined, 390, {
    ...oneCompetition(), peer_count: 1, new_peers: 1, returning_peers: 0, repeat_peers: 0,
    peers: [{ ...players[1], competitions: 1, meet_ids: ["Test2025"] }],
  });
  await page.addInitScript(() => {
    const encode = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
      if (this.width !== 1080) return encode.call(this, callback, ...args);
      encode.call(this, blob => { window.savePoster = () => callback(blob); }, ...args);
    };
  });
  await page.goto(`${entry}?id=${other}&year=2025`);
  await page.getByRole("button", { name: "保存长图" }).click();
  await page.waitForFunction(() => window.savePoster !== undefined, null, { timeout: 6000 });
  const chart = page.locator(".recap-peers");
  await chart.locator("summary").click();
  await chart.getByRole("radio", { name: "星空" }).check();
  const pending = page.waitForEvent("download", { timeout: 4000 });
  await page.evaluate(() => window.savePoster());
  const file = await pending;
  assert.match(file.suggestedFilename(), /\.png$/);
  await file.delete();
});

test("radar hides sparse metrics, shows every eligible event and lets the viewer isolate the period best", async (t) => {
  const period = oneCompetition();
  const points = (values) => values.map((best, i) => ({ meet_id: `M${i}`, date: `2025-0${i + 1}-01`, best }));
  const events = ["333", "222", "444", "555", "666", "777", "pyram", "skewb"].map((event_id, i) => ({
    event_id, solved: 3, best: 1119, average: 1441, source: null, average_meet_id: "M1",
    history: points([1319, 1119, 1487]), average_history: points(i === 4 ? [1441] : [1449, 1441, 1593]),
  }));
  const { page, report } = await setup(t, undefined, 390, period);
  const chart = page.locator(".recap-radar"), canvas = chart.locator("canvas[data-settled]");
  const open = async (count) => {
    period.events = events.slice(0, count);
    await page.goto(`${entry}?id=${other}&year=2025`);
    await report(other);
    await page.locator(".recap-actions").waitFor();
  };
  await open(4);
  assert.equal(await chart.count(), 0);
  await open(5);
  await canvas.waitFor();
  assert.equal(await chart.locator("tbody tr").count(), 5);
  assert.equal(await chart.locator(".ant-segmented").count(), 0);
  await open(8);
  await canvas.waitFor();
  assert.equal(await chart.locator("tbody tr").count(), 8);
  await chart.locator(".ant-segmented-item").last().click();
  await canvas.waitFor();
  assert.equal(await chart.locator("tbody tr").count(), 7);
  const row = chart.locator("tbody tr").first();
  assert.deepEqual(await row.locator("td").allTextContents(), ["14.492025-01-01", "15.932025-03-01", "14.412025-02-01"]);
  const best = chart.locator(".recap-radar-legend button").last();
  const image = () => canvas.evaluate(el => el.toDataURL());
  const combined = await image();
  await best.click();
  assert.equal(await best.getAttribute("aria-pressed"), "true");
  await page.waitForFunction(before => document.querySelector(".recap-radar canvas[data-settled]")?.toDataURL() !== before, combined);
  assert.notEqual(await image(), combined);
  await best.click();
  await page.waitForFunction(before => document.querySelector(".recap-radar canvas[data-settled]")?.toDataURL() === before, combined);
  await chart.getByRole("slider").press("Home");
  assert.deepEqual(await row.locator("td").allTextContents(), ["14.492025-01-01", "14.492025-01-01", "14.412025-02-01"]);
  assert.ok(await chart.evaluate(el => el.scrollWidth <= el.clientWidth));
});

test("older responses cannot show hidden peers or leave an empty chart", async (t) => {
  const peers = players.slice(1).map(player => ({ ...player, competitions: 1, meet_ids: ["Test2025"] }));
  const period = { ...oneCompetition(), peer_count: 2, peers };
  const { page, report } = await setup(t, undefined, 390, period);
  await page.goto(`${entry}?id=${other}&year=2025`);
  await report(other);
  const chart = page.locator(".recap-peers");
  await chart.locator(".recap-peer").waitFor();
  assert.equal(await chart.locator(".recap-bubbles button").count(), 1);
  assert.ok((await chart.locator(".recap-peer").textContent()).includes(own));
  period.peers = peers.slice(1);
  period.peer_count = 1;
  await page.reload();
  await report(other);
  assert.equal(await chart.count(), 0);
});

test("peer labels stay together on phones and reduced motion keeps every person in place", async (t) => {
  const peers = Array.from({ length: 12 }, (_, i) => ({
    wca_id: `2019TEST${String(i + 1).padStart(2, "0")}`, name: `Player ${i + 1}`, competitions: 1, meet_ids: ["Test2025"],
  }));
  const { page } = await setup(t, undefined, 390, {
    ...oneCompetition(), peer_count: 2245, new_peers: 1423, returning_peers: 822, repeat_peers: 0, peers,
  });
  await page.goto(`${entry}?id=${other}&year=2025`);
  const chart = page.locator(".recap-peers");
  await chart.locator("canvas[data-settled]").waitFor();
  await chart.scrollIntoViewIfNeeded();
  const labels = chart.locator(".recap-peer-stats > span");
  assert.equal(await labels.count(), 2);
  assert.ok(await labels.evaluateAll(items => items.every(el => el.offsetHeight <= Math.ceil(parseFloat(getComputedStyle(el).lineHeight)))));
  const people = chart.locator(".recap-bubbles button");
  assert.equal(await people.count(), peers.length);
  const positions = () => people.evaluateAll(items => items.map(el => [el.style.left, el.style.top]));
  const original = await positions();
  await people.nth(4).click();
  assert.equal(await people.nth(4).getAttribute("aria-pressed"), "true");
  await page.keyboard.press("Tab");
  assert.equal(await people.nth(5).getAttribute("aria-pressed"), "true");
  assert.deepEqual(await positions(), original);
  assert.equal(await chart.locator(".recap-bubble-action").isVisible(), false);
  await chart.locator("summary").click();
  const background = chart.getByRole("radiogroup", { name: "背景" });
  assert.equal(await background.getByRole("radio", { name: "魔方" }).isChecked(), true);
  await background.getByRole("radio", { name: "星空" }).check();
  await page.waitForFunction(() => {
    const pixel = document.querySelector(".recap-bubbles canvas").getContext("2d").getImageData(48, 100, 1, 1).data;
    return pixel[3] === 255 && pixel[0] < 100;
  });
  await page.keyboard.press("ArrowRight");
  assert.equal(await background.getByRole("radio", { name: "留白" }).isChecked(), true);
  assert.deepEqual(await positions(), original);
  assert.equal(await people.nth(5).getAttribute("aria-pressed"), "true");
  assert.equal(await chart.locator("li").isVisible(), true);
  assert.match(await chart.locator("li").textContent(), /2025-01-18.*Test Open/);
});

test("the cover gently moves without starting the solve, and changing groups clears playback", async (t) => {
  const { page, requests } = await setup(t, undefined, 390, oneCompetition());
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(`${entry}?id=${other}&year=2025`);
  const control = (name) => page.getByRole("button", { name, exact: true });
  const play = control("播放还原演示"), pause = control("暂停还原演示");
  const picture = page.locator(".recap-art canvas");
  const progress = () => page.locator(".recap-solve circle").evaluate(el => el.style.strokeDashoffset);
  const checkSway = async () => {
    const before = await picture.screenshot();
    await page.waitForTimeout(400);
    assert.ok(!before.equals(await picture.screenshot()));
  };
  await play.waitFor();
  await checkSway();
  assert.equal(await play.isVisible(), true);
  await play.click();
  await page.waitForFunction(() => Number(document.querySelector(".recap-solve circle")?.style.strokeDashoffset) < 1);
  await pause.click();
  const paused = await progress();
  await checkSway();
  assert.equal(await progress(), paused);
  await control("继续还原演示").press("Enter");
  await control("重播还原演示").click();
  await pause.waitFor();
  await page.locator(".recap-options .ant-select").last().click();
  await page.getByText("打乱组 B", { exact: true }).click();
  await page.waitForURL(/group=B/);
  await play.waitFor();
  assert.equal(await page.locator(".recap-solve circle").count(), 0);
  assert.deepEqual(requests, [other]);
});

// Mono, signed 16-bit silence at 8 kHz exercises both resampling and channel conversion.
function silentWav(name, seconds) {
  const size = Math.round(8000 * seconds) * 2, buffer = Buffer.alloc(44 + size);
  buffer.write("RIFF"); buffer.writeUInt32LE(size + 36, 4);
  buffer.write("WAVEfmt ", 8); buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(8000, 24); buffer.writeUInt32LE(16000, 28);
  buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36); buffer.writeUInt32LE(size, 40);
  return { name, mimeType: "audio/wav", buffer };
}

test("local audio survives period changes, cancelled or invalid replacements and is removed on request", async (t) => {
  const { page } = await setup(t, undefined, 320, oneCompetition());
  await page.goto(`${entry}?id=${other}&year=2025`);
  const button = name => page.getByRole("button", { name, exact: true });
  const picker = page.getByRole("combobox", { name: "视频配乐" });
  const local = picker.locator('option[value="local"]');
  const input = page.locator('.recap-music input[type="file"]');
  const error = page.locator('.recap-music [role="alert"]');
  const requests = [];
  page.on("request", r => {
    if (r.method() === "POST" || r.method() === "PUT" || r.url().includes("/audio/summary/")) requests.push(r.url());
  });
  const chooseFile = async (buttonName, files) => {
    const dialog = page.waitForEvent("filechooser");
    await button(buttonName).click();
    await (await dialog).setFiles(files);
  };
  const track = silentWav("一段文件名很长的本地音乐-2025-1234567890.wav", 0.225);
  await chooseFile("上传音乐", track);
  assert.equal(await local.textContent(), track.name);
  assert.equal(await picker.inputValue(), "local");
  assert.equal(await input.inputValue(), "");
  assert.ok(await page.locator(".recap-music").evaluate(el => el.scrollWidth <= el.clientWidth));
  await page.getByText("近 3 年", { exact: true }).click();
  await page.waitForURL(/span=3/);
  assert.equal(await picker.inputValue(), "local");
  await chooseFile("更换音乐", []);
  assert.equal(await local.textContent(), track.name);
  await input.setInputFiles({ ...track, buffer: Buffer.from("broken") });
  await error.filter({ hasText: "无法读取音频" }).waitFor();
  await input.setInputFiles(silentWav("too-long.wav", 601));
  await error.filter({ hasText: "10 分钟" }).waitFor();
  assert.equal(await local.textContent(), track.name);
  assert.equal(await picker.inputValue(), "local");
  await picker.selectOption("joy");
  await error.waitFor({ state: "hidden" });
  await picker.selectOption("local");
  await input.setInputFiles(silentWav("replacement.wav", 0.5));
  await local.filter({ hasText: "replacement.wav" }).waitFor({ state: "attached" });
  await button("移除本地音乐").click();
  assert.equal(await picker.inputValue(), "noMusic");
  assert.equal(await local.count(), 0);
  await chooseFile("上传音乐", track);
  await button("更换音乐").waitFor();
  assert.deepEqual(requests, []);
  assert.ok(!decodeURIComponent(page.url()).includes(track.name));
  await page.reload();
  assert.equal(await picker.inputValue(), "noMusic");
  assert.equal(await local.count(), 0);
});

test("only the latest file selection can finish loading and enable video actions", async (t) => {
  const { page } = await setup(t, undefined, 390, oneCompetition());
  await page.addInitScript(() => {
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function () {
      const data = await read.call(this);
      if (this.name === "first.wav") await new Promise(resolve => { window.finishFirst = resolve; });
      return data;
    };
  });
  await page.goto(`${entry}?id=${other}&year=2025`);
  const input = page.locator('.recap-music input[type="file"]');
  const button = name => page.getByRole("button", { name, exact: true });
  await input.setInputFiles(silentWav("first.wav", 0.1));
  await page.waitForFunction(() => typeof window.finishFirst === "function");
  assert.ok(await button("播放回顾").isDisabled());
  assert.ok(await button("导出视频").isDisabled());
  assert.ok(await button("保存长图").isEnabled());
  await input.setInputFiles(silentWav("second.wav", 0.25));
  await button("更换音乐").waitFor();
  assert.ok(await button("导出视频").isEnabled());
  await page.evaluate(() => window.finishFirst());
  await button("播放回顾").click();
  await page.locator(".recap-preview .ant-modal-close").click();
  assert.equal(await page.locator('.recap-music option[value="local"]').textContent(), "second.wav");
  assert.equal(await page.locator('.recap-music [role="alert"]').count(), 0);
});

test("short local audio uses the recap clock for loops, seeking, aspect changes and replay", async (t) => {
  const { page } = await setup(t, undefined, 390, oneCompetition());
  await page.addInitScript(() => {
    window.audioStarts = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.context instanceof AudioContext) window.audioStarts.push({
        loop: this.loop, channels: this.buffer.numberOfChannels, rate: this.buffer.sampleRate,
        offset: args[1], duration: args[2], context: this.context,
      });
      return start.apply(this, args);
    };
  });
  await page.goto(`${entry}?id=${other}&year=2025`);
  const input = page.locator('.recap-music input[type="file"]');
  await input.setInputFiles(silentWav("local.wav", 0.25));
  await page.getByRole("button", { name: "更换音乐" }).waitFor();
  assert.equal(await page.evaluate(() => window.audioStarts.length), 0);
  await page.getByRole("button", { name: "播放回顾", exact: true }).click();
  const preview = page.locator(".recap-preview"), slider = preview.getByRole("slider");
  const toggle = name => preview.getByRole("button", { name, exact: true }).click();
  await page.waitForFunction(() => Number(document.querySelector('.recap-preview input[type="range"]')?.value) > 0.6);
  await toggle("暂停");
  await page.waitForFunction(() => window.audioStarts[0].context.state === "closed");
  const total = Number(await slider.getAttribute("max"));
  assert.deepEqual(await page.evaluate(() => {
    const { loop, channels, rate, offset, duration } = window.audioStarts[0];
    return [loop, channels, rate, offset, duration];
  }), [true, 2, 48000, 0, total]);
  await slider.press("End");
  await slider.press("ArrowLeft");
  await preview.getByText("横屏 16:9", { exact: true }).click();
  assert.equal(Number(await slider.inputValue()), total - 0.01);
  await toggle("播放回顾");
  await preview.getByRole("button", { name: "播放回顾", exact: true }).waitFor();
  assert.equal(Number(await slider.inputValue()), total);
  assert.ok(Math.abs(await page.evaluate(() => window.audioStarts[1].offset) - 0.24) < 0.001);
  await toggle("播放回顾");
  await page.waitForFunction(() => window.audioStarts.at(-1).offset === 0);
  await slider.press("Home");
  await preview.locator(".ant-modal-close").click();
  await page.waitForFunction(() => window.audioStarts.every(a => a.context.state === "closed"));
});

test("music is opt-in, with source links behind the help button and playback synced to the recap", async (t) => {
  const { page } = await setup(t, undefined, 390, oneCompetition());
  const audioRequests = [];
  page.on("request", (r) => { if (r.url().includes("/audio/summary/")) audioRequests.push(r.url()); });
  await page.goto(`${entry}?id=${other}&year=2025`);
  const picker = page.getByRole("combobox", { name: "视频配乐" });
  const info = page.getByRole("dialog", { name: "音乐来源与免责声明" });
  assert.equal(await picker.inputValue(), "noMusic");
  assert.equal(await picker.locator("option").nth(1).textContent(), "欢乐颂 · 竞速版");
  assert.doesNotMatch(await picker.textContent(), /卡农/);
  assert.equal(await info.isVisible(), false);
  await page.getByRole("button", { name: "音乐来源与免责声明" }).press("Enter");
  await info.waitFor();
  assert.equal(await info.locator('a[href^="https://freemusicarchive.org/music/"]').count(), 3);
  const sprint = info.getByRole("link", { name: /欢乐颂 · 竞速版.*150 BPM.*Ondrosik/ });
  assert.match(await sprint.getAttribute("href"), /ode-to-joy-electronic-cover/);
  assert.equal(await info.getByRole("link", { name: "CC0 1.0 Universal" }).getAttribute("href"), "https://creativecommons.org/publicdomain/zero/1.0/");
  assert.match(await info.innerText(), /仅适用于以上录音/);
  await page.keyboard.press("Escape");
  await info.waitFor({ state: "hidden" });
  await picker.selectOption("sprint");
  await page.getByText("近 3 年", { exact: true }).click();
  await page.waitForURL(/span=3/);
  assert.equal(await picker.inputValue(), "sprint");
  assert.deepEqual(audioRequests, []);
  await page.getByRole("button", { name: "播放回顾", exact: true }).click();
  const preview = page.locator(".recap-preview");
  const player = await preview.locator("audio").elementHandle();
  await page.waitForFunction(el => !el.paused && el.currentTime > 0.1, player);
  assert.ok(audioRequests.length > 0 && audioRequests.every(url => url.endsWith("/sprint.mp3")));
  assert.ok(await player.evaluate(el => el.duration >= 96));
  await preview.getByRole("button", { name: "暂停", exact: true }).click();
  await page.waitForFunction(el => el.paused, player);
  await preview.getByRole("slider").press("End");
  await preview.getByRole("slider").press("ArrowLeft");
  const position = Number(await preview.getByRole("slider").inputValue());
  await preview.getByText("横屏 16:9", { exact: true }).click();
  assert.ok(await player.evaluate((el, seconds) => el.paused && el.volume < 0.01 && Math.abs(el.currentTime - seconds) < 0.02, position));
  await preview.getByRole("slider").press("Home");
  await preview.getByRole("button", { name: "播放回顾", exact: true }).click();
  await page.waitForFunction(el => !el.paused && el.volume === 1 && el.currentTime > 0, player);
  await preview.locator(".ant-modal-close").click();
  await page.waitForFunction(el => el.paused && !el.isConnected, player);
});

test("unavailable music lets the preview continue and never silently exports without the chosen track", async (t) => {
  const { page } = await setup(t, undefined, 390, oneCompetition());
  await page.route("**/audio/summary/*.mp3", route => route.fulfill({ status: 404 }));
  await page.goto(`${entry}?id=${other}&year=2025`);
  const picker = page.getByRole("combobox", { name: "视频配乐" });
  await picker.selectOption("joy");
  await page.getByRole("button", { name: "播放回顾", exact: true }).click();
  const preview = page.locator(".recap-preview");
  await preview.getByText(/配乐不可用/).waitFor();
  await page.waitForFunction(() => Number(document.querySelector('.recap-preview input[type="range"]').value) > 0.1);
  await preview.locator(".ant-modal-close").click();
  await page.getByRole("button", { name: "导出视频", exact: true }).click();
  await page.locator(".recap-video-menu").getByRole("menuitem").first().click();
  const error = page.locator(".recap-actions").getByText(/配乐不可用/);
  await error.waitFor();
  await picker.selectOption("noMusic");
  await error.waitFor({ state: "hidden" });
});

for (const [width, initial, next] of [[1440, "横屏 16:9", "竖屏 9:16"], [390, "竖屏 9:16", "横屏 16:9"]]) {
  test(`video at ${width}px preserves a paused frame and uses the selected aspect ratio for all periods`, async (t) => {
    const { page, requests } = await setup(t, undefined, width, oneCompetition());
    await page.goto(`${entry}?id=${other}&year=2025`);
    const preview = page.locator(".recap-preview");
    const progress = preview.getByRole("slider");
    const dimensions = async () => preview.locator("canvas").evaluate(el => [el.width, el.height]);
    const play = page.getByRole("button", { name: "播放回顾", exact: true });
    await play.click();
    await preview.getByRole("button", { name: "暂停", exact: true }).click();
    assert.equal(await preview.locator(".ant-segmented-item-selected").textContent(), initial);
    const [w, h] = await dimensions();
    assert.equal(w / h, width === 390 ? 9 / 16 : 16 / 9);
    await progress.press("End");
    await progress.press("ArrowLeft");
    const paused = await progress.inputValue();
    await preview.getByText(next, { exact: true }).click();
    assert.deepEqual(await dimensions(), [h, w]);
    await page.waitForFunction(() => {
      const canvas = document.querySelector(".recap-preview canvas");
      return canvas.getContext("2d").getImageData(0, 0, 1, 1).data[3] === 255;
    });
    assert.equal(await progress.inputValue(), paused);
    await preview.locator(".ant-modal-close").click();
    await page.getByText("近 3 年", { exact: true }).click();
    await page.waitForURL(/span=3/);
    await page.getByRole("button", { name: "导出视频", exact: true }).click();
    const menu = page.locator(".recap-video-menu");
    await menu.locator(".ant-dropdown-menu-item-selected").filter({ hasText: next }).waitFor();
    assert.deepEqual(await menu.locator("small").allTextContents(), ["1920 × 1080", "1080 × 1920"]);
    for (const option of await menu.getByRole("menuitem").all()) {
      const box = await option.boundingBox();
      assert.ok(box && box.y >= 0 && box.y + box.height <= 850 && box.x >= 0 && box.x + box.width <= width);
    }
    assert.deepEqual(requests, [other]);
  });
}
