import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";

// Run against a running app or static export. The WCA data is supplied by the fixtures below.
const url = process.env.WCA_DIY_RANKING_URL ?? "http://127.0.0.1:3000/wca/diy-ranking/";
const players = Array.from({ length: 125 }, (_, index) => {
  const rank = index + 1;
  const prefix = rank <= 99 ? "2020TEST" : "2020CUBE";
  return {
    id: rank,
    rank,
    wca_id: prefix + String(rank <= 99 ? rank : rank - 99).padStart(2, "0"),
    name: rank === 118 ? "Fixture Player（定位选手）" : `Player ${rank}`,
    score: 500 + rank,
  };
});

const boardPlace = rank => rank === 6 || rank === 21 ? rank - 1 : rank;

function profile(id) {
  const member = players.find(player => player.wca_id === id);
  const best = 500 + 25 * boardPlace(member.rank);
  const pb = { best, world_rank: member.rank === 42 ? 1 : 123, world_count: 10000, country_rank: 8, world_best: best * 0.4 };
  return {
    // Extra experience puts player 8 ahead of player 7 only in the overview.
    wcaId: id, name: member.name, competition_count: member.rank === 8 ? 4 : 1,
    personal_records: { "333": { single: pb, average: { ...pb, best: best + 100, world_best: (best + 100) * 0.4 } } },
  };
}

test("DIY rankings, group records, podiums, monthly trends and pagination", { timeout: 180_000 }, async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1600, height: 980 } });
  page.setDefaultNavigationTimeout(90_000);
  await page.addInitScript(() => localStorage.setItem("cubing_pro_locale", "zh-CN"));
  const requests = [];
  const playerRequests = [];
  const boardRequests = [];
  let failNextRoster = false;
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));

  let boardSize = players.length;
  await page.route("**/v3/cube-api/**", (route) => {
    const request = route.request();
    const api = new URL(request.url());
    const path = api.pathname.split("/v3/cube-api/")[1];
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "content-type",
      "access-control-allow-methods": "GET, POST, OPTIONS",
    };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const json = (data) => route.fulfill({ headers, json: { data } });
    if (path === "diy_static/diy_rankings") {
      return json([{ id: "large", Description: "大榜单" }, { id: "small", Description: "小榜单" }]);
    }

    if (path.startsWith("wca/player/")) {
      const [, , id, part] = path.split("/");
      playerRequests.push(path);
      if (part) return route.fulfill({ headers, json: [] });
      return route.fulfill({ headers, json: profile(id) });
    }
    const [, , board, endpoint] = path.split("/");
    const roster = players.slice(0, board === "small" ? 42 : boardSize);
    if (path.startsWith("diy_static/diy_rankings/")) boardRequests.push(`${request.method()} ${board}/${endpoint ?? ""}`);
    if (endpoint === "members" || endpoint === "rating_inputs") {
      // Deliberately put lower-scoring competitors first, including two in the same grade.
      const order = [...roster.slice(0, 3).reverse(), ...roster.slice(3)];
      const members = order.map(player => player.rank === 41 ? { ...player, sub_id: 0, name: "" } : { ...player, sub_id: 1 });
      if (endpoint === "members") return json(members);
      if (failNextRoster) {
        failNextRoster = false;
        return route.fulfill({ status: 503, headers });
      }
      return json(members.map(member => ({
        member, input: member.sub_id ? { ...profile(member.wca_id), competitions: [], results: [] } : null,
      })));
    }
    if (endpoint === "stats") {
      return json({
        member_count: roster.length,
        single: { count: 2, median: 750.5, best: 701, distribution: [{ from: 701, to: 800, count: 2 }] },
        average: { count: 1, median: 1100, best: 1100, distribution: [{ from: 1100, to: 1100, count: 1 }] },
      });
    }
    if (endpoint === "record_summary") {
      return json([
        { event_id: "333", single: [players[0], players[117]].map((player) => ({ ...player, score: 500, competition_id: "Test2020", competition_name: "Test Open", competition_date: "2020-01-01" })), average: [{ ...players[0], score: 800 }] },
        { event_id: "333mbf", single: [{ ...players[2], score: 800200004 }], average: [] },
      ]);
    }
    if (!["results", "kinch", "sor", "coverage", "record_history", "podium_standings", "podiums", "monthly_trend"].includes(endpoint)) return json([]);

    const params = request.method() === "GET" ? Object.fromEntries(api.searchParams) : request.postDataJSON();
    const size = Number(params.size ?? 100);
    const current = Number(params.page ?? 1);
    requests.push({ endpoint, size, page: current, player: params.wca_id, scope: params.scope, event: params.event, average: params.average, medal: params.medal });
    if (endpoint === "monthly_trend") {
      const means = params.event === "333fm" ? [2450, 2550] : params.event === "333mbf" ? [19.5, 21] : [1100, 1000];
      return json(means.map((mean, i) => ({ year: 2020, month: i + 1, mean, count: 120 + i })));
    }
    let source = roster;
    if (endpoint === "record_history") {
      source = params.event === "222" ? [] : [players[117], players[0], players[117]].map((player, i) => ({
        ...player, id: 1000 + i, score: 500 + i * 100, competition_id: "Test2020", competition_name: "Test Open", competition_date: "2020-01-01", round_type_id: "f",
      }));
    }
    if (endpoint === "podiums") {
      source = [1, 2, 3].map((pos) => ({
        ...players[117], id: 2000 + pos, pos, event_id: "333", best: 600, average: 800,
        competition_id: "Test2020", competition_name: "Test Open", competition_date: "2020-01-01",
      })).filter((row) => !params.medal || row.pos === Number(params.medal));
    }
    const matching = params.wca_id ? source.filter((player) => player.wca_id === params.wca_id) : source;
    const items = matching.slice((current - 1) * size, current * size).map((player) => {
      const combined = { wca_id: player.wca_id, Rank: player.rank, WcaName: player.name, Results: [] };
      if (endpoint === "kinch") return { ...combined, Result: 80 };
      if (endpoint === "sor") return { ...combined, Sor: player.rank };
      if (endpoint === "coverage") return { ...player, events: ["333", "222"] };
      if (endpoint === "podium_standings") return { ...player, gold: 1, silver: 1, bronze: 1, points: 6 };
      return player;
    });
    return json({ items, total: matching.length });
  });

  const rows = page.locator(".ant-table-tbody tr[data-row-key]");
  async function waitRows(count, firstId) {
    await page.waitForFunction(({ expectedCount, expectedId }) => {
      const rows = document.querySelectorAll(".ant-table-tbody tr[data-row-key]");
      return rows.length === expectedCount && (!expectedId || rows[0]?.querySelector("a")?.textContent === expectedId);
    }, { expectedCount: count, expectedId: firstId });
  }
  async function selectOption(label, optionText) {
    await page.getByRole("combobox", { name: label, exact: true }).click();
    await page.locator(".ant-select-dropdown:visible .ant-select-item-option").filter({ hasText: optionText }).click();
  }

  await page.goto(url, { waitUntil: "domcontentloaded" });
  await waitRows(100, players[0].wca_id);
  assert.equal(requests.at(-1).size, 100);
  await page.locator(".ant-pagination-item-2").click();
  await waitRows(25, players[100].wca_id);
  await selectOption("页码", "50 条/页");
  await waitRows(50, players[0].wca_id);
  assert.equal(requests.at(-1).page, 1);
  assert.equal(requests.at(-1).size, 50);

  const player = players[117];
  await page.getByRole("combobox", { name: "快查选手姓名或 WCA ID" }).fill("定位选手");
  await page.locator(".ant-select-dropdown:visible .ant-select-item-option").filter({ hasText: player.wca_id }).click();
  await waitRows(1, player.wca_id);
  assert.equal(await rows.first().locator("td").first().textContent(), "118");
  assert.equal(requests.at(-1).player, player.wca_id);

  const primaryTabNames = ["最佳成绩排名", "选手名单", "群纪录", "领奖台", "群统计", "月度走势", "更多排行"];
  assert.deepEqual(await page.locator(".wca-diy-ranking").getByRole("tablist").first().getByRole("tab").allTextContents(), primaryTabNames);
  await page.getByRole("tab", { name: "更多排行", exact: true }).click();
  await waitRows(1, player.wca_id);
  assert.equal(requests.at(-1).endpoint, "kinch");
  assert.equal(requests.at(-1).player, player.wca_id);
  await page.getByRole("tab", { name: "全项目 SoR" }).click();
  await waitRows(1, player.wca_id);
  assert.equal(requests.at(-1).endpoint, "sor");
  assert.equal(requests.at(-1).player, player.wca_id);

  await page.getByRole("tab", { name: "项目覆盖榜" }).click();
  await waitRows(1, player.wca_id);
  assert.equal(requests.at(-1).endpoint, "coverage");
  assert.equal(requests.at(-1).size, 50);
  assert.equal(await rows.first().locator("td").first().textContent(), "118");
  await rows.first().getByText("2 / 17", { exact: true }).waitFor();

  await page.getByRole("tab", { name: "群统计" }).click();
  await page.getByText("7.505", { exact: true }).waitFor();
  await page.getByText("2 / 125", { exact: true }).waitFor();
  await page.getByText("个人最佳成绩分布", { exact: true }).waitFor();
  await selectOption("成绩类型", /^平均$/);
  await page.getByText("1 / 125", { exact: true }).waitFor();

  await page.getByRole("tab", { name: "群纪录", exact: true }).click();
  await waitRows(1, player.wca_id);
  await page.getByText("5.00", { exact: true }).waitFor();
  await page.getByRole("tab", { name: "历史纪录", exact: true }).click();
  await waitRows(2, player.wca_id);
  assert.equal(requests.at(-1).endpoint, "record_history");
  assert.equal(requests.at(-1).size, 50);
  await selectOption("成绩类型", /^平均$/);
  await waitRows(2, player.wca_id);
  await page.waitForFunction(() => !document.querySelector(".ant-table-wrapper .ant-spin-spinning"));
  assert.equal(requests.at(-1).average, "true");
  await selectOption("项目", /^二阶$/);
  await page.getByText("该选手在当前筛选条件下暂无成绩", { exact: true }).waitFor();

  await page.getByRole("tab", { name: "领奖台", exact: true }).click();
  await waitRows(1, player.wca_id);
  assert.equal(requests.at(-1).endpoint, "podium_standings");
  assert.equal(await rows.first().locator("td").first().textContent(), "118");
  await page.getByRole("button", { name: "查看记录", exact: true }).click();
  await waitRows(3, player.wca_id);
  assert.equal(requests.at(-1).endpoint, "podiums");
  await selectOption("奖牌", /金牌$/);
  await waitRows(1, player.wca_id);
  assert.equal(requests.at(-1).medal, "1");
  await page.getByRole("tab", { name: /银牌$/ }).click();
  await waitRows(1, player.wca_id);
  assert.equal(requests.at(-1).endpoint, "podium_standings");
  assert.equal(requests.at(-1).medal, "2");

  await page.getByRole("tab", { name: "月度走势", exact: true }).click();
  await page.getByRole("img", { name: "月度走势", exact: true }).locator("canvas").waitFor();
  assert.equal(requests.at(-1).endpoint, "monthly_trend");
  assert.equal(requests.at(-1).average, "true");
  await page.getByText("月度数据", { exact: true }).click();
  await waitRows(2);
  await page.getByText("2020-02", { exact: true }).waitFor();
  await page.getByText("10.000", { exact: true }).waitFor();
  await page.getByText("121", { exact: true }).waitFor();
  await selectOption("项目", /^最少步$/);
  await page.getByText("月度数据", { exact: true }).click();
  await page.getByText("25.5", { exact: true }).waitFor();
  await selectOption("项目", /^多盲$/);
  await page.getByRole("img", { name: "月度走势", exact: true }).locator("canvas").waitFor();
  assert.equal(requests.at(-1).average, "false");
  await page.getByText("月度数据", { exact: true }).click();
  await page.getByText("19.5", { exact: true }).waitFor();
  await selectOption("项目", /^三阶$/);

  await page.getByRole("tab", { name: "最佳成绩排名" }).click();
  await selectOption("榜单", /^小榜单$/);
  await waitRows(42, players[0].wca_id);
  assert.equal(requests.at(-1).player, undefined);
  await selectOption("页码", "20 条/页");
  await waitRows(20, players[0].wca_id);
  boardRequests.length = 0;
  await page.getByRole("tab", { name: "选手名单", exact: true }).click();
  const cards = page.locator(".diy-roster-cards .player-rating-compact");
  const toolbar = page.locator(".diy-roster > .diy-roster-toolbar");
  const dialog = page.locator(".diy-roster-dialog");
  const points = index => cards.nth(index).locator(".rating-shape").getAttribute("points");
  await cards.first().locator(".rating-shape").waitFor();
  await cards.nth(1).locator(".rating-shape").waitFor();
  assert.equal(await cards.count(), 20);
  assert.equal(await dialog.count(), 0);
  assert.equal(await cards.first().locator(".rating-axis").count(), 8);
  assert.equal(await cards.nth(1).locator(".rating-axis").count(), 8);
  const [first, second] = await Promise.all([points(0), points(1)]);
  assert.notEqual(first, second, "each competitor has their own radar before any card is clicked");
  assert.deepEqual(boardRequests, ["GET small/rating_inputs"], "one request covers the entire roster before pagination");
  assert.equal(playerRequests.length, 0);
  const ids = async () => (await cards.locator(".diy-roster-meta").allTextContents()).map(label => label.slice(0, 10));
  const ranks = () => cards.locator(".diy-roster-rank").allTextContents();
  const scores = async () => (await cards.locator(".rating-points").allTextContents()).map(Number);
  const grades = await cards.locator(".rating-overall-value .rating-grade").allTextContents();
  assert.equal(await cards.locator("button").count(), 0, "each compact card is a single button");
  const colors = await cards.locator(".rating-overall-value").evaluateAll(values => values.map(value => [
    getComputedStyle(value.querySelector(".rating-points")).color, getComputedStyle(value.querySelector(".rating-grade")).color,
  ]));
  assert.ok(colors.every(([score, grade]) => score === grade));
  assert.notEqual(colors[0][0], colors[1][0], "different grade bands have different score colors");
  assert.deepEqual((await ids()).slice(0, 3), players.slice(0, 3).map(player => player.wca_id));
  assert.deepEqual((await ranks()).slice(0, 7), ["#1", "#2", "#3", "#4", "#5", "#5", "#7"]);
  assert.equal(grades[2], grades[3]);
  const boardScores = await scores();
  assert.equal(boardScores.length, 20);
  assert.deepEqual(boardScores.slice(0, 3), [1300, 1235, 1191]);
  assert.ok((await cards.locator(".rating-points").allTextContents()).every(score => /^\d+$/.test(score)));
  assert.ok(boardScores[2] > boardScores[3], "actual points decide the order within a grade");
  assert.deepEqual(boardScores, [...boardScores].sort((a, b) => b - a));
  await toolbar.getByText("全世界", { exact: true }).click();
  assert.equal((await ids())[0], players[41].wca_id, "a competitor from the final page can become the new leader");
  assert.deepEqual((await ranks()).slice(0, 4), ["#1", "#2", "#3", "#3"]);
  assert.notEqual(await cards.filter({ hasText: players[0].wca_id }).locator(".rating-shape").getAttribute("points"), first);
  assert.notEqual(await cards.filter({ hasText: players[1].wca_id }).locator(".rating-shape").getAttribute("points"), second);
  await toolbar.getByText("当前榜单", { exact: true }).click();
  assert.equal(await points(0), first);
  assert.equal(await points(1), second);
  assert.deepEqual(await scores(), boardScores);
  assert.equal(boardRequests.length, 1, "scope changes reuse profiles and history");

  assert.deepEqual((await ids()).slice(6, 8), [players[7].wca_id, players[6].wca_id]);
  await toolbar.getByText("项目分组", { exact: true }).click();
  assert.equal(await cards.locator(".rating-axis").count(), 20 * 9);
  assert.equal(await cards.first().locator(".rating-overall-label > span").first().textContent(), "项目分组评分");
  assert.deepEqual((await scores()).slice(0, 3), [403, 382, 368]);
  assert.deepEqual((await ids()).slice(6, 8), [players[6].wca_id, players[7].wca_id]);
  assert.deepEqual((await ranks()).slice(4, 8), ["#5", "#5", "#7", "#8"]);
  assert.equal(await cards.first().locator(".rating-overall-value .rating-grade").textContent(), "E-");
  await cards.first().click();
  await dialog.locator('.player-rating-layout[data-view="groups"]').waitFor();
  assert.equal(await dialog.locator(".rating-points").textContent(), "403");
  await dialog.locator(".rating-overall").click();
  const groupTable = page.locator('.player-rating-modal table[aria-label="项目分组评分"]');
  await groupTable.waitFor();
  assert.equal(await groupTable.locator("tbody tr").count(), 9);
  await page.keyboard.press("Escape");
  await groupTable.waitFor({ state: "hidden" });
  await dialog.locator(".ant-modal-close").click();
  await dialog.waitFor({ state: "hidden" });
  await toolbar.getByText("全项目", { exact: true }).click();
  assert.equal(await cards.locator(".rating-axis").count(), 20 * 18);
  assert.deepEqual((await scores()).slice(0, 3), [159, 151, 145]);
  await cards.first().click();
  await dialog.locator('.player-rating-layout[data-view="allEvents"]').waitFor();
  assert.equal(await dialog.locator(".rating-row").count(), 18);
  assert.equal(await dialog.locator(".rating-points").textContent(), "159");
  await dialog.getByText("全世界", { exact: true }).click();
  assert.equal((await ids())[0], players[41].wca_id);
  assert.equal(await cards.first().locator(".rating-ex-point").count(), 1);
  await dialog.getByText("当前榜单", { exact: true }).click();
  await dialog.getByText("综合能力", { exact: true }).click();
  await dialog.locator(".ant-modal-close").click();
  await dialog.waitFor({ state: "hidden" });
  assert.deepEqual(await scores(), boardScores);
  assert.equal(boardRequests.length, 1, "views share the same roster and PBs");

  const ranksForPreviousPage = (await ranks()).at(-1);
  await page.locator(".ant-pagination-item-2").click();
  await cards.first().filter({ hasText: players[20].wca_id }).locator(".rating-shape").waitFor();
  assert.equal(await cards.count(), 20);
  await toolbar.getByText("项目分组", { exact: true }).click();
  assert.equal((await ranks())[0], "#1", "switching scores starts at the top of the new standings");
  assert.equal((await scores())[0], 403);
  await toolbar.getByText("综合能力", { exact: true }).click();
  assert.deepEqual(await scores(), boardScores);
  await page.locator(".ant-pagination-item-2").click();
  await cards.first().filter({ hasText: players[20].wca_id }).locator(".rating-shape").waitFor();
  const pageTwoRank = (await ranks())[0];
  assert.equal(pageTwoRank, ranksForPreviousPage, "ties span page boundaries");
  const search = toolbar.getByRole("textbox");
  await search.fill(players[20].wca_id.toLowerCase());
  assert.equal(await cards.count(), 1);
  assert.deepEqual(await ranks(), [pageTwoRank], "search preserves the roster rank");
  assert.deepEqual(await scores(), [772]);
  await cards.first().click();
  await dialog.getByRole("link", { name: players[20].wca_id, exact: true }).waitFor();
  assert.equal(await dialog.locator(".diy-roster-rank").textContent(), pageTwoRank);
  const overall = dialog.locator(".rating-overall");
  assert.equal(await overall.locator(".rating-points").textContent(), "772");
  await overall.click();
  const summary = page.locator(".player-rating-modal .rating-summary");
  assert.match(await summary.innerText(), /加权分 772 \/ 2700/);
  await page.keyboard.press("Escape");
  await summary.waitFor({ state: "hidden" });
  const single = dialog.locator('.rating-row[data-axis="single"]');
  await single.click();
  const rank = page.locator(".player-rating-modal .rating-event-rank");
  await rank.waitFor();
  assert.match(await rank.textContent(), /榜内排名 #20 \/ 41/, "only members with a valid PB count, independent of search and pagination");
  await page.keyboard.press("Escape");
  await rank.waitFor({ state: "hidden" });
  await dialog.getByText("全世界", { exact: true }).click();
  assert.equal(await dialog.locator(".diy-roster-rank").textContent(), "#3");
  assert.equal(await dialog.getByRole("link", { name: players[20].wca_id, exact: true }).count(), 1);
  const singleWorldPoints = await dialog.locator(".rating-shape").getAttribute("points");
  const worldScore = await overall.locator(".rating-points").textContent();
  assert.notEqual(worldScore, "772");
  await single.click();
  await rank.waitFor();
  assert.match(await rank.textContent(), /世界排名 #123 \/ 10,000/);
  await page.keyboard.press("Escape");
  await rank.waitFor({ state: "hidden" });
  await dialog.locator(".ant-modal-close").click();
  await dialog.waitFor({ state: "hidden" });
  assert.equal(await points(0), singleWorldPoints, "the scope chosen in details also updates the card");
  assert.equal(await cards.first().locator(".rating-points").textContent(), worldScore);
  assert.deepEqual(await ranks(), ["#3"]);
  await search.clear();
  await selectOption("页码", "100 条/页");
  await cards.first().locator(".rating-shape").waitFor();
  assert.equal(await cards.count(), 42);
  assert.equal(boardRequests.length, 1, "returning to page one uses cached rating data");
  assert.equal((await ids()).at(-1), players[40].wca_id);
  assert.equal(await cards.last().locator(".diy-roster-rank, .rating-points").count(), 0);
  await search.fill(players[40].wca_id);
  const missing = cards.filter({ hasText: "未找到选手" });
  await missing.locator(".rating-radar").waitFor();
  assert.deepEqual(await missing.locator(".rating-axis .rating-grade").allTextContents(), Array(8).fill("—"));
  assert.equal(playerRequests.length, 0, "unmatched IDs keep an empty radar without requesting a missing profile");
  await missing.click();
  await dialog.locator(".diy-roster-identity").filter({ hasText: players[40].wca_id }).waitFor();
  assert.equal(await dialog.getByRole("link").count(), 0);
  await dialog.locator(".ant-modal-close").click();
  await dialog.waitFor({ state: "hidden" });

  boardRequests.length = 0;
  failNextRoster = true;
  await page.goto(`${url}?board=small&tab=persons`, { waitUntil: "domcontentloaded" });
  const warning = page.locator(".wca-diy-ranking .ant-alert");
  await warning.waitFor();
  assert.equal(await cards.count(), 0, "a failed request does not show partial standings");
  assert.deepEqual(boardRequests, ["GET small/rating_inputs"]);
  assert.equal(playerRequests.length, 0);
  await warning.getByRole("button").click();
  await warning.waitFor({ state: "hidden" });
  await cards.first().filter({ hasText: players[0].wca_id }).locator(".rating-shape").waitFor();
  assert.deepEqual(boardRequests, ["GET small/rating_inputs", "GET small/rating_inputs"], "retry sends one request");
  await selectOption("榜单", /^大榜单$/);
  await toolbar.getByText("125 人", { exact: true }).waitFor();
  assert.equal(await cards.count(), 100);
  assert.deepEqual(boardRequests.slice(2), ["GET large/rating_inputs"], "switching boards loads just that roster");
  await page.getByRole("tab", { name: "最佳成绩排名" }).click();
  await waitRows(100, players[0].wca_id);
  boardSize = 42;
  await page.locator(".ant-pagination-item-2").click();
  await waitRows(42, players[0].wca_id);
  assert.equal(requests.at(-1).page, 1);
  await page.setViewportSize({ width: 390, height: 844 });
  await selectOption("页码", "20 条/页");
  await waitRows(20, players[0].wca_id);
  boardSize = 58;
  boardRequests.length = 0;
  await page.goto(`${url}?board=large&tab=persons`, { waitUntil: "domcontentloaded" });
  await cards.first().locator(".rating-shape").waitFor();
  assert.equal(await page.getByRole("tab", { name: "选手名单" }).getAttribute("aria-selected"), "true");
  assert.equal(await cards.count(), 58);
  assert.deepEqual(boardRequests, ["GET large/rating_inputs"]);
  assert.deepEqual(playerRequests, []);
  const lastScored = cards.filter({ has: page.locator(".diy-roster-rank") }).last();
  await lastScored.scrollIntoViewIfNeeded();
  assert.equal(await lastScored.locator(".rating-axis").count(), 8);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390), "mobile cards fit the page");
  await lastScored.locator(".rating-radar").click();
  await dialog.getByRole("link", { name: players[boardSize - 1].wca_id, exact: true }).waitFor();
  await dialog.locator(".ant-modal-close").click();
  await dialog.waitFor({ state: "hidden" });
  boardSize = 42;
  await page.goto(`${url}?board=large&tab=monthly`, { waitUntil: "domcontentloaded" });
  await page.getByRole("img", { name: "月度走势", exact: true }).locator("canvas").waitFor();
  const chart = await page.getByRole("img", { name: "月度走势", exact: true }).boundingBox();
  assert.ok(chart.width <= 390, `mobile chart width ${chart.width}`);
  const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(pageWidth <= 390, `mobile page width ${pageWidth}`);
  await page.goto(`${url}?board=large&tab=sor`, { waitUntil: "domcontentloaded" });
  await waitRows(42, players[0].wca_id);
  assert.equal(await page.getByRole("tab", { name: "更多排行", exact: true }).getAttribute("aria-selected"), "true");
  assert.deepEqual(errors, []);
});
