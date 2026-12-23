import assert from "node:assert/strict";
import test from "node:test";
import type { StaticAPI } from "@/services/cubing-pro/statistics/typings";
import { displayOverallPoints, maxScore, playerRating, rankScore, rateRecords, ratingHistory } from "../PlayerComponents/ratingScores";
import { indexBoardRanks, rankByPoints } from "./boardRanks";

test("overall rankings compare raw points before rounding, keep ties and skip unrated players", () => {
  const rows = [0, 12.34561, 12.34562, 11, 12.34562, 0].map((points, id) => ({ id, points }));
  const ranked = rankByPoints(rows);
  assert.deepEqual(ranked.slice(0, 3).map(({ points }) => displayOverallPoints({ points, score: 12 })), [1235, 1235, 1235]);
  assert.deepEqual(ranked.map(({ id, rank }) => [id, rank]), [
    [2, 1], [4, 1], [1, 3], [3, 4], [0, null], [5, null],
  ]);
  assert.deepEqual(rows.map(row => row.id), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(rankByPoints([]), []);
});

function row(BestPersonWCAID: string, BestRank: number, AvgPersonWCAID = "", AvgRank = 0): StaticAPI.DiyRankWCAResult {
  return { BestPersonWCAID, BestRank, AvgPersonWCAID, AvgRank, BestStr: "", AvgStr: "", BestPersonName: "", AvgPersonName: "" };
}

const board = {
  "333": [row("A", 1, "C", 1), row("B", 1, "A", 2), row("C", 3), row("D", 4)],
  "222": [row("A", 1), row("B", 2)],
  "444": [],
};
const ranksFor = indexBoardRanks(board);
const pb = { best: 721, world_rank: 123, world_count: 10000 };
const records = { "333": { single: pb, average: { ...pb, best: 860 } } };

test("single and average ranks use separate populations including ties but not padding", () => {
  const ranks = ranksFor("A");
  assert.deepEqual(ranks["333"], { single: { rank: 1, count: 4 }, average: { rank: 2, count: 2 } });
  assert.deepEqual(ranks["222"].average, { rank: 0, count: 0 });
  assert.deepEqual(ranks["444"].single, { rank: 0, count: 0 });
  assert.deepEqual(ranksFor("B")["333"].average, { rank: 0, count: 2 });
  assert.deepEqual(ranksFor("C")["333"].single, { rank: 3, count: 4 });
});

test("board ranks change performance grades without changing PBs, history or the world report", () => {
  const now = new Date("2026-01-10T00:00Z");
  const competitions = [{ id: "Open2025", start_date: "2025-12-01", championship_types: [] }];
  const world = playerRating(records, competitions, [], 1, now);
  const local = rateRecords(records, ratingHistory(competitions, [], 1, now), ranksFor("A"));
  const cube = local.groups[0].members[0];
  assert.equal(cube.single?.best, pb.best);
  assert.equal(cube.single?.score, maxScore);
  assert.equal(cube.average?.score, rankScore(2, 2));
  assert.equal(world.groups[0].members[0].single?.score, rankScore(pb.world_rank, pb.world_count));
  assert.notEqual(local.groups[0].score, world.groups[0].score);
  assert.notEqual(local.overall.score, world.overall.score);
  // A single covered event can round to the same all-round grade in both scopes.
  for (let i = 0; i < 3; i++) assert.notEqual(local.overall.rows[i].points, world.overall.rows[i].points);
  assert.deepEqual(local.overview.slice(3), world.overview.slice(3));
  assert.deepEqual(playerRating(records, competitions, [], 1, now), world);
});

test("missing board events and ranks never inherit a world rank", () => {
  for (const ranks of [{}, ranksFor("absent")]) {
    const report = rateRecords(records, ratingHistory([], [], 0), ranks);
    const cube = report.groups[0].members[0];
    assert.equal(cube.single?.rank, 0);
    assert.equal(cube.single?.percentile, null);
    assert.equal(cube.average?.score, 0);
    assert.equal(report.groups[0].mean, null);
    assert.equal(report.overall.score, 0);
  }
});
