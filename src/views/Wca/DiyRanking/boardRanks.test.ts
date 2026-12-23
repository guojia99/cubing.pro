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

test("world speed targets affect world grades only, leaving board Kinch and ties alone", () => {
  const withTimes = { "333": { single: { ...pb, world_top_times: { top3: 351, top10: 410, top50: 530, top200: 750, top1000: 900 } } } };
  const history = ratingHistory([], [], 0);
  const world = rateRecords(withTimes, history).allEvents[0].single!;
  assert.ok(world.speed && world.points > 23 && world.points < 25);
  const ranks = ranksFor("C");
  const onBoard = rateRecords(withTimes, history, ranks).allEvents[0].single!;
  assert.equal(onBoard.speed, null);
  assert.deepEqual(onBoard, rateRecords({ "333": { single: pb } }, history, ranks).allEvents[0].single);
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
  assert.equal(cube.single?.rank, 1);
  assert.equal(cube.average?.kinch, 805 / 860);
  assert.equal(world.allEvents[0].single?.kinch, 320 / 721);
  assert.equal(world.allEvents[0].single?.rank, pb.world_rank);
  assert.notEqual(local.allEvents[0].score, world.allEvents[0].score);
  assert.notEqual(local.overall.score, world.overall.score);
  assert.notEqual(local.groupOverall.points, world.groupOverall.points);
  // A single covered event can round to the same all-round grade in both scopes.
  for (let i = 0; i < 3; i++) assert.notEqual(local.overall.rows[i].points, world.overall.rows[i].points);
  assert.deepEqual(local.overview.slice(3), world.overview.slice(3));
  assert.deepEqual(playerRating(records, competitions, [], 1, now), world);
});

test("world blind floors, best-event bonuses and FMC scales stay out of local rankings", () => {
  const entrant = (id: string, best: number, moves: number) => ({
    member: { wca_id: id }, records: {
      "333bf": { single: { ...pb, best, world_participants: 20000 } },
      "333fm": { average: { ...pb, best: moves } },
    },
  });
  const players = [entrant("A", 1700, 2100), entrant("B", 1800, 2200)];
  const local = rateRecords(players[1].records, ratingHistory([], [], 0), indexBoardRanks(players)("B"));
  const blind = local.groups.find(group => group.key === "blind")!;
  assert.equal(blind.members[0].single?.completion, null);
  assert.equal(blind.members[0].points, 1);
  assert.equal(blind.strongest, null);
  assert.equal(blind.points, 1 / 4);
  assert.equal(local.groups.find(group => group.key === "fewest")?.points, 1);
});

test("missing board events and ranks never inherit a world rank", () => {
  for (const ranks of [{}, ranksFor("absent")]) {
    const report = rateRecords(records, ratingHistory([], [], 0), ranks);
    const cube = report.allEvents[0];
    assert.equal(cube.single?.rank, 0);
    assert.equal(cube.single?.percentile, null);
    assert.equal(cube.average?.score, 0);
    assert.equal(report.groups[0].mean, null);
    assert.deepEqual(report.groupOverall, { points: 0, score: 0 });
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
  assert.notEqual(local(2).score, exScore);
  assert.equal(local(2).score, local(123).score);
  assert.equal(local(2).points, local(123).points);
  assert.equal(local(2).points, (95 * (2 + 25 * (721 / 900)) + 5 * rankScore(3, 4)) / 100);
});

test("Ex on the board follows world average rank independently of board points and single rank", () => {
  const local = (world_rank: number) => rateRecords({ "333": {
    single: { ...pb, world_rank: 1 }, average: { ...records["333"].average, world_rank },
  } }, ratingHistory([], [], 0), ranksFor("A")).allEvents[0];
  assert.equal(local(3).score, exScore);
  assert.equal(local(3).average?.score, exScore);
  assert.equal(local(3).single?.score, maxScore);
  assert.notEqual(local(4).score, exScore);
  assert.equal(local(3).points, local(4).points);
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
  const multi = (world_rank: number) => rateRecords({ "333mbf": {
    single: { ...players[1].records["333mbf"].single, world_rank },
  } }, ratingHistory([], [], 0), ranks("1")).allEvents.find(item => item.event === "333mbf");
  assert.equal(multi(3)?.score, exScore);
  assert.equal(multi(4)?.score, maxScore);
});
