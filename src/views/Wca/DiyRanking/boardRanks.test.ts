import assert from "node:assert/strict";
import test from "node:test";
import { displayOverallPoints, exScore, maxScore, playerRating, rankScore, rateRecords, ratingHistory } from "../PlayerComponents/ratingScores";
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

const pb = { best: 721, world_rank: 123, world_count: 10000, country_rank: 18, world_best: 320 };
const records = { "333": { single: pb, average: { ...pb, best: 860 } } };

const ranksFor = indexBoardRanks([
  { member: { wca_id: "D" }, records: { "333": { single: { ...pb, best: 905 } } } },
  { member: { wca_id: "A" }, records: { ...records, "222": { single: pb } } },
  { member: { wca_id: "C" }, records: { "333": { single: { ...pb, best: 900 }, average: { ...pb, best: 805 } } } },
  { member: { wca_id: "B" }, records: { "333": { single: pb, average: { ...pb, best: -1 } } } },
  { member: { wca_id: "missing" }, records: {} },
]);

test("FTO uses the board leader's PB even when the event key differs in case", () => {
  const ranks = indexBoardRanks([
    { member: { wca_id: "A" }, records: { FTO: { single: pb } } },
    { member: { wca_id: "B" }, records: { fto: { single: { ...pb, best: 900 } } } },
    { member: { wca_id: "C" }, records: { fto: { single: { ...pb, best: 905 } } } },
  ])("B");
  const report = rateRecords({ fto: { single: { ...pb, best: 900 } } }, ratingHistory([], [], 0), ranks);
  assert.equal(report.eventOverall.total, 18);
  assert.equal(report.allEvents[17].single?.kinch, pb.best / 900);
});

test("single and average ranks use separate populations including ties but excluding invalid and missing PBs", () => {
  const ranks = ranksFor("A");
  assert.deepEqual(ranks["333"], { single: { rank: 1, count: 4, best: 721 }, average: { rank: 2, count: 2, best: 805 } });
  assert.deepEqual(ranks["222"].average, { rank: 0, count: 0, best: undefined });
  assert.deepEqual(ranks["444"].single, { rank: 0, count: 0, best: undefined });
  assert.deepEqual(ranksFor("B")["333"].average, { rank: 0, count: 2, best: 805 });
  assert.deepEqual(ranksFor("C")["333"].single, { rank: 3, count: 4, best: 721 });
});

test("board ranks change performance grades without changing PBs, history or the world report", () => {
  const now = new Date("2026-01-10T00:00Z");
  const competitions = [{ id: "Open2025", start_date: "2025-12-01", championship_types: [] }];
  const world = playerRating(records, competitions, [], 1, now);
  const local = rateRecords(records, ratingHistory(competitions, [], 1, now), ranksFor("A"));
  const cube = local.allEvents[0];
  assert.equal(cube.single?.best, pb.best);
  assert.equal(cube.single?.score, maxScore);
  assert.equal(cube.average?.score, rankScore(2, 2));
  assert.equal(cube.single?.countryRank, 0);
  assert.equal(cube.average?.kinch, 805 / 860);
  assert.equal(world.allEvents[0].single?.kinch, 320 / 721);
  assert.equal(world.allEvents[0].single?.countryRank, 18);
  assert.notEqual(local.allEvents[0].score, world.allEvents[0].score);
  assert.notEqual(local.overall.score, world.overall.score);
  // A single covered event can round to the same all-round grade in both scopes.
  for (let i = 0; i < 3; i++) assert.notEqual(local.overall.rows[i].points, world.overall.rows[i].points);
  assert.deepEqual(local.overview.slice(3), world.overview.slice(3));
  assert.deepEqual(playerRating(records, competitions, [], 1, now), world);
});

test("missing board events and ranks never inherit a world rank", () => {
  for (const ranks of [{}, ranksFor("absent")]) {
    const report = rateRecords(records, ratingHistory([], [], 0), ranks);
    const cube = report.allEvents[0];
    assert.equal(cube.single?.rank, 0);
    assert.equal(cube.single?.percentile, null);
    assert.equal(cube.average?.score, 0);
    assert.equal(report.groups[0].mean, null);
    assert.equal(report.overall.score, 0);
  }
});

test("a missing board leader does not turn the percentile alone into a performance score", () => {
  const ranks = ranksFor("C");
  ranks["333"].single.best = undefined;
  const history = ratingHistory([], [], 0);
  const report = () => rateRecords(records, history, ranks);
  const pending = report().allEvents[0];
  assert.equal(pending.single?.rank, 3);
  assert.equal(pending.single?.points, 0);
  assert.deepEqual(pending.weights, { single: 0, average: 100 });
  ranks["333"].single.best = pb.best;
  const recovered = report().allEvents[0];
  assert.ok(recovered.single!.points > 0);
  assert.deepEqual(recovered.weights, { single: 30, average: 70 });
});

test("only the board's leaders and ranks affect local points, including for a world medallist", () => {
  const local = (world_rank: number) => rateRecords({ "333": { single: {
    ...pb, best: 900, world_rank, country_rank: world_rank, world_best: world_rank === 2 ? 899 : 450,
  } } }, ratingHistory([], [], 0), ranksFor("C")).allEvents[0];
  assert.equal(local(2).score, exScore);
  assert.notEqual(local(123).score, exScore);
  assert.equal(local(2).points, local(123).points);
  assert.equal(local(2).points, (95 * (2 + 25 * (721 / 900)) + 5 * rankScore(3, 4)) / 100);
});

test("multi-blind uses the encoded tie-break and never ranks an average", () => {
  const players = [800200004, 800200003, 800200003].map((best, i) => ({
    member: { wca_id: String(i) }, records: { "333mbf": { single: { ...pb, best }, average: pb } },
  }));
  const ranks = indexBoardRanks(players);
  assert.deepEqual(ranks("0")["333mbf"], {
    single: { rank: 3, count: 3, best: 800200003 }, average: { rank: 0, count: 0, best: undefined },
  });
  assert.equal(ranks("1")["333mbf"].single.rank, 1);
  assert.equal(ranks("2")["333mbf"].single.rank, 1);
});
