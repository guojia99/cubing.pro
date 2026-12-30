import assert from "node:assert/strict";
import { test } from "node:test";
import { summaryLabels } from "@/i18n/messages/wca-summary";
import type { Story } from "./charts";
import { gridStats } from "./grid";
import { isOriginal, themeTracks } from "./themeMusic";
import { artUrl, palettes, parseTheme, summaryLink, themes } from "./themes";

function fixture() {
  return {
    report: { wca_id: "2022CUBE02", year: 2025 }, theme: "ink", locale: "zh-CN", label: summaryLabels("zh-CN"),
    p: { years: 1, competitions: 11, rounds: 40, pbs: 36, solved: 113, city_count: 5, event_count: 11, peer_count: 886,
      attempts: 139, success_rate: 81.29496 },
  } as Story;
}

test("theme links fall back to classic, with distinct cover art, type and music per theme", () => {
  for (const input of [null, undefined, "", "invalid", "constructor"]) assert.equal(parseTheme(input), "plain");
  assert.equal(themes.length, 8);
  assert.equal(new Set(themes.map(artUrl)).size, 8);
  assert.equal(new Set(themes.map(key => palettes[key].display)).size, 8);
  assert.equal(new Set(themes.map(key => themeTracks[key])).size, 8);
  for (const key of themes) {
    assert.equal(parseTheme(key), key);
    if (key !== "plain") assert.ok(isOriginal(themeTracks[key]));
  }
});

test("QR targets the selected player, period and theme and only includes an explicitly selected group", () => {
  const story = fixture();
  const target = new URL(summaryLink(story));
  assert.equal(target.origin + target.pathname, "https://cubing.pro/wca/summary/");
  assert.deepEqual(Object.fromEntries(target.searchParams), { id: "2022CUBE02", year: "2025", span: "1", theme: "ink" });
  story.p.years = 3;
  story.opening = { event: { event_id: "333" }, group: "B", selected: false } as Story["opening"];
  assert.deepEqual(Object.fromEntries(new URL(summaryLink(story)).searchParams), {
    id: "2022CUBE02", year: "2025", span: "3", theme: "ink", event: "333",
  });
  story.opening!.selected = true;
  story.p.career = true;
  const career = new URL(summaryLink(story));
  assert.equal(career.searchParams.get("span"), "all");
  assert.equal(career.searchParams.get("group"), "B");
});

test("the share grid keeps the player at the center, with eight real metrics and a missing rate when there are no attempts", () => {
  const story = fixture();
  assert.deepEqual(gridStats(story).map(item => item && item.value), ["11", "11", "36", "40", null, "113", "5", "81.3%", "886"]);
  story.p.attempts = 0;
  assert.equal(gridStats(story)[7]?.value, "—");
});

test("only the eighth share tile switches from success rate to podiums", () => {
  const story = fixture();
  story.p.podiums = 0;
  const expected = gridStats(story);
  assert.deepEqual(expected[7], { key: "rate", name: "复原成功率", value: "81.3%" });
  story.p.podiums = 1;
  expected[7] = { key: "podiums", name: "登上领奖台", value: "1" };
  assert.deepEqual(gridStats(story), expected);
});
