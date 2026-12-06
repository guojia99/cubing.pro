import assert from "node:assert/strict";
import test from "node:test";
import type { WcaProfilePerson } from "@/services/cubing-pro/wca/types";
import { extractWcaIds, formatRankingResult, getRankingEvents, rankProfiles } from "./ranking";

function profile(
  wcaId: string,
  records: Record<string, { single?: { best: number }; average?: { best: number } }>,
): WcaProfilePerson {
  return {
    person: { wca_id: wcaId, name: wcaId, country_iso2: "CN" },
    personal_records: records,
  } as WcaProfilePerson;
}

test("extracts distinct WCA IDs from Markdown, profile links and adjacent punctuation", () => {
  const input = [
    "“| 2017LIAO01 | 3fm |",
    "| 10 | Weijie Jian<br>(简维杰) | China | 2011JIAN07 | 3fm |",
    "| 15 | Yiwei Liu<br>(刘伊玮) | China | 2012liuy03 | 3fm |”",
    "https://www.worldcubeassociation.org/persons/2018GUOZ01，重复 2017liao01",
    "A2022SOAL01 2023CHIN177 2026LONG19B 12026BOKL01",
  ].join("\n");
  assert.deepEqual(extractWcaIds(input), ["2017LIAO01", "2011JIAN07", "2012LIUY03", "2018GUOZ01"]);
});

test("ranks valid personal bests by event and metric, with shared ranks", () => {
  const profiles = [
    profile("2018GUOZ01", { "333fm": { single: { best: 19 }, average: { best: 2833 } }, "333": { single: { best: 460 } } }),
    profile("2011JIAN07", { "333fm": { single: { best: 17 }, average: { best: 2100 } } }),
    profile("2012LIUY03", { "333fm": { single: { best: 17 } }, "333mbf": { single: { best: 840342200 } } }),
    profile("2026LONG19", { "333fm": { single: { best: -1 }, average: { best: 0 } }, "222": { single: { best: -2 } } }),
    profile("2004MAOT02", { "333mbo": { single: { best: 1980200340 } } }),
  ];
  assert.deepEqual(getRankingEvents(profiles), ["333", "333fm", "333mbf", "333mbo"]);
  assert.deepEqual(rankProfiles(profiles, "333fm", "single").map(({ rank, wcaId, result }) => [rank, wcaId, result]), [
    [1, "2011JIAN07", 17],
    [1, "2012LIUY03", 17],
    [3, "2018GUOZ01", 19],
  ]);
  assert.deepEqual(rankProfiles(profiles, "333fm", "average").map(({ result }) => result), [2100, 2833]);
  assert.deepEqual(rankProfiles(profiles, "333mbf", "average"), []);
});

test("uses encoded multi-blind tiebreaks and formats special WCA results", () => {
  const profiles = [
    profile("2011JIAN07", { "333mbf": { single: { best: 950144501 } } }),
    profile("2012LIUY03", { "333mbf": { single: { best: 950144500 } } }),
    profile("2018GUOZ01", { "333mbf": { single: { best: 940215000 } } }),
  ];
  assert.deepEqual(rankProfiles(profiles, "333mbf", "single").map(({ wcaId }) => wcaId), [
    "2018GUOZ01", "2012LIUY03", "2011JIAN07",
  ]);
  assert.equal(formatRankingResult(950144501, "333mbf", "single"), "5/6 24:05");
  assert.equal(formatRankingResult(1980200340, "333mbo", "single"), "1/2 5:40");
  assert.equal(formatRankingResult(940403500, "333mbo", "single"), "5/5 1:07:15");
  assert.equal(formatRankingResult(17, "333fm", "single"), "17");
  assert.equal(formatRankingResult(2667, "333fm", "average"), "26.67");
  assert.equal(formatRankingResult(6034, "333", "single"), "1:00.34");
});
