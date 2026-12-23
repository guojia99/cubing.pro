import assert from 'node:assert/strict';
import test from 'node:test';
import { eventOrder } from '../utils/events';
import { displayOverallBreakdown, displayOverallPoints, exScore, groups, level, maxScore, playerRating, rankScore, rateRecords, ratingHistory,
  ratingRadius, type RatingRecords } from './ratingScores';

type Row = Parameters<typeof playerRating>[2][number];
const pb = (world_rank: number, world_count = 10000, best = 800) => ({ world_rank, world_count, best });
const row = (day: number, options: Partial<Row> = {}): Row => ({
  id: day, competition_id: `comp${day}`, competition_time: `2025-1-${day}`, event_id: '333',
  best: 800, average: 900, pos: 4, round_type_id: 'f', attempts: [800], ...options,
});
const now = new Date('2025-12-31T18:00Z');
const history = (rows: Row[]) => playerRating({}, [], rows, 0, now).overview;
const ratings = (ranks: number[]) => playerRating(Object.fromEntries(ranks.map((rank, index) =>
  [eventOrder[index], { single: pb(rank), average: pb(rank) }])), [], [], 0, now).overview;

test('overall points display in hundredths without crossing a grade boundary', () => {
  assert.equal(displayOverallPoints({ points: 19.2468, score: 19 }), 1925);
  assert.equal(displayOverallPoints({ points: 18.8395, score: 18 }), 1884);
  assert.equal(displayOverallPoints({ points: 17.99999, score: 17 }), 1799);
  assert.equal(displayOverallPoints({ points: 18, score: 18 }), 1800);
  assert.equal(displayOverallPoints({ points: maxScore, score: maxScore }), 2700);
  assert.equal(displayOverallPoints({ points: 0, score: 0 }), 0);
});

test('percentile ceilings are inclusive before rounding and leaders earn full percentile credit', () => {
  const grades = 'SSS+ SSS SSS- SS+ SS SS- S+ S S- A+ A A- B+ B B- C+ C C- D+ D D- E+ E E- F+ F F-'.split(' ');
  [1, 3, 6, 12, 25, 50, 100, 200, 350, 500, 750, 1100, 1550, 2100, 2700, 3400, 4200, 5000,
    5800, 6550, 7250, 7900, 8500, 9000, 9500, 9800, 10000].forEach((limit, i) => {
    const score = rankScore(limit * 10, 100000);
    assert.equal(level(score)?.grade, grades[i]);
    assert.equal(rankScore(limit * 10 + 1, 100000), score - 1);
  });
  assert.equal(rankScore(1, 2), maxScore);
  assert.equal(rankScore(1), maxScore);
  assert.equal(rankScore(0, 10), 0);
  assert.equal(rankScore(2), 0);
  assert.equal(rankScore(4, 3), 0);
  assert.equal(level(0), undefined);
});

test('groups overlap but each active event appears once in the all-events score', () => {
  assert.deepEqual(groups.regular, ['222', '333', '444', '555', '666', '777', '333oh']);
  assert.deepEqual(groups.other, ['minx', 'pyram', 'skewb', 'clock', 'sq1']);
  assert.deepEqual(groups.short, ['222', '333', 'pyram', 'skewb', 'clock']);
  assert.deepEqual([...new Set(Object.values(groups).flat())].sort(), [...eventOrder].sort());
  const report = playerRating({
    '333': { single: pb(1), average: pb(10000) }, '222': { average: pb(2) },
    '444': { single: pb(1) }, '333ft': { average: pb(1) }, 'clock': { single: pb(1, 100, -1) },
  }, [], [], 0);
  assert.equal(report.groups.length, 9);
  const [regular, other, short, , , cube3, cube2, big, hand] = report.groups;
  assert.equal(cube3.mean, 8.8);
  assert.equal(cube3.score, 8);
  assert.equal(cube2.mean, 27);
  assert.equal(cube2.score, exScore);
  assert.equal(regular.mean, 62.8 / 7);
  assert.equal(regular.coverage, 3);
  assert.equal(short.mean, 35.8 / 5);
  assert.equal(other.coverage, 0);
  assert.equal(big.mean, 27 / 4);
  assert.equal(hand.score, 0);
  const groupMean = (62.8 / 7 + 35.8 / 5 + 8.8 + 27 + 27 / 4) / 9;
  assert.deepEqual(report.groupOverall, { points: groupMean, score: Math.floor(groupMean) });
  assert.equal(report.eventOverall.points, 62.8 / 17);
  assert.equal(report.eventOverall.count, 3);
});

test('competition history affects the overview independently of the nine event groups', () => {
  const records = { '333': { single: pb(1) } };
  const newPlayer = playerRating(records, [], [], 1, now);
  const veteran = playerRating(records, [], [], 100, now);
  assert.notEqual(veteran.overall.points, newPlayer.overall.points);
  assert.deepEqual(veteran.groupOverall, newPlayer.groupOverall);
  assert.equal(displayOverallPoints(veteran.groupOverall), 403);
  assert.deepEqual(playerRating({}, [], [], 100, now).groupOverall, { points: 0, score: 0 });
});

test('FTO retains the eighteenth spoke without affecting scores until a valid PB exists', () => {
  const records = Object.fromEntries(eventOrder.map(event => [event, { single: pb(1) }]));
  const empty = playerRating(records, [], [], 0);
  assert.deepEqual(empty.allEvents.map(row => row.event), [...eventOrder, 'fto']);
  assert.equal(empty.allEvents[17].score, 0);
  assert.deepEqual(empty.groupOverall, { points: 27, score: 27 });
  assert.deepEqual(empty.eventOverall, { count: 17, total: 17, points: 27, score: 27 });
  assert.deepEqual(playerRating({ ...records, fto: { single: pb(1, 5, -1) } }, [], [], 0).eventOverall, empty.eventOverall);
  for (const key of ['fto', 'FTO']) {
    const full = playerRating({ ...records, [key]: { average: pb(10000) } }, [], [], 0);
    assert.equal(full.allEvents[17].score, 1);
    assert.deepEqual(full.groupOverall, empty.groupOverall);
    assert.deepEqual(full.eventOverall, { count: 18, total: 18, points: 460 / 18, score: 25 });
    const coverage = full.overview[2];
    assert.ok('covered' in coverage && coverage.total === 18 && coverage.covered === 18);
  }
});

test('a weaker blind average never takes points from a single, and multi-blind uses decoded singles alone', () => {
  const split = { single: pb(1), average: pb(10000) };
  const multi = { ...pb(100, 1000, 890180000), world_best: 790360000 };
  const { allEvents, groups } = playerRating({
    '333': split, '333bf': split, '444bf': split, '555bf': split, '333mbf': { single: multi, average: pb(1) },
    '333fm': { single: { ...pb(50, 1000, 20), world_best: 16 }, average: { ...pb(200, 1000, 2500), world_best: 2000 } },
  }, [], [], 0);
  assert.equal(allEvents[0].points, 8.8);
  const blind = groups.find(group => group.key === 'blind')!;
  const multiBlind = blind.members[3];
  assert.deepEqual(allEvents[0].weights, { single: 30, average: 70 });
  assert.deepEqual(blind.members[0].weights, { single: 100, average: 0 });
  assert.deepEqual(multiBlind.weights, { single: 100, average: 0 });
  assert.deepEqual(blind.members.slice(0, 3).map(item => item.points), [27, 27, 27]);
  assert.equal(multiBlind.single?.kinch, 10.5 / 20);
  assert.equal(multiBlind.average, null);
  assert.equal(multiBlind.points, multiBlind.single?.points);
  const fewest = allEvents.find(item => item.event === '333fm')!;
  assert.equal(fewest.single?.kinch, 0.8);
  assert.equal(fewest.average?.kinch, 0.8);
  assert.deepEqual(fewest.weights, { single: 30, average: 70 });
  assert.equal(fewest.points, (19 * 30 + 17 * 70) / 100);
});

const worldEvent = (event: string, record: RatingRecords[string]) =>
  playerRating({ [event]: record }, [], [], 0).allEvents.find(item => item.event === event)!;

test('blind completion uses distinct entrants and the respective single and average populations', () => {
  const single = { ...pb(100, 100, 6000), world_participants: 200 };
  const average = { ...pb(25, 25, 8000), world_participants: 200 };
  for (const event of ['333bf', '444bf', '555bf']) {
    const rated = worldEvent(event, { single, average });
    assert.deepEqual(rated.single?.completion, { participants: 200, floor: 10 });
    assert.equal(rated.single?.points, 10);
    assert.equal(rated.average?.points, 16);
    assert.deepEqual(rated.weights, { single: 70, average: 30 });
    assert.equal(rated.points, 11.8);
    assert.equal(worldEvent(event, { single: { ...single, world_participants: 100 } }).points, 2);
    assert.equal(worldEvent(event, { single: { ...single, world_participants: 400 } }).points, 14);
    assert.equal(worldEvent(event, { single: pb(0, 100) }).score, 0);
    assert.equal(worldEvent(event, { single: pb(1, 100, -1) }).single, null);
  }
  for (const world_participants of [undefined, 0, 99]) {
    const legacy = worldEvent('333bf', { single: { ...single, world_participants } });
    assert.deepEqual(legacy.single?.completion, { participants: null, floor: 8.4 });
  }
});

test('blind world grades separate the leaders, keep uncapped Kinch and ignore country rank', () => {
  const three = (rank: number, best: number, country_rank = 1) => worldEvent('333bf', {
    single: { ...pb(rank, 12522, best), world_participants: 20766, world_best: 1156, country_rank },
  });
  assert.deepEqual([three(4, 1279), three(10, 1381), three(100, 1756), three(500, 2887)]
    .map(item => level(item.score)?.grade), ['SSS', 'SS+', 'S', 'A']);
  assert.ok(three(10, 1381).points > three(10, 1400).points);
  assert.equal(three(100, 1756, 1).points, three(100, 1756, 97).points);
  assert.ok(three(12522, 155900).points > 8);
});

test('blind group rewards a specialist while all-events stays equally weighted', () => {
  const report = (n: number) => playerRating(Object.fromEntries(groups.blind.slice(0, n).map(id =>
    [id, { single: pb(1, 100, id === '333mbf' ? 790360000 : 3000) }])), [], [], 0);
  const group = (n: number) => report(n).groups.find(group => group.key === 'blind')!;
  assert.equal(group(0).score, 0);
  const one = group(1);
  assert.equal(one.strongest?.event, '333bf');
  assert.equal(one.mean, 27 / 4);
  assert.equal(one.points, 18.9);
  assert.equal(level(one.score)?.grade, 'A+');
  assert.equal(one.needsEvent, true);
  assert.ok(Math.abs(ratingRadius(one) - 70) < 1e-12);
  assert.equal(group(2).points, 21.6);
  assert.equal(group(4).points, maxScore);
  assert.equal(report(1).groupOverall.points, 18.9 / 9);
  assert.equal(report(1).eventOverall.points, 27 / eventOrder.length);
});

test('fewest moves rewards each third of a move between 22 and 20, independent of country rank', () => {
  const mean = (best: number, country_rank = 1, rank = 100) => worldEvent('333fm', {
    average: { ...pb(rank, 6205, best), country_rank, world_best: 1900 },
  });
  const top = [2000, 2033, 2067, 2100, 2133, 2167, 2200].map(best => mean(best));
  assert.deepEqual(top.map(item => item.points), [26, 25, 24, 23, 22, 21, 20]);
  assert.deepEqual(top.map(item => level(item.score)?.grade), ['SSS', 'SSS-', 'SS+', 'SS', 'SS-', 'S+', 'S']);
  assert.equal(mean(2167, 60).points, mean(2167).points);
  assert.equal(mean(2500).points, 17);
  assert.equal(mean(4500).points, 10);
  assert.equal(mean(4600).points, 9.9);
  assert.equal(mean(1933, 1, 2).score, exScore);
  assert.equal(ratingRadius(mean(1933, 1, 2)), 108);
  assert.ok(ratingRadius(mean(4600)) > ratingRadius(mean(4700)));
  let previous = Infinity;
  for (let total = 57; total <= 198; total++) {
    const current = mean(Math.round(total * 100 / 3)).points;
    assert.ok(current < previous, `total of ${total} moves`);
    previous = current;
  }
  const single = (best: number) => worldEvent('333fm', { single: pb(100, 12600, best) }).points;
  assert.deepEqual([16, 17, 18, 19, 22, 25, 30, 40, 41].map(single), [27, 26, 23, 20, 17, 14, 12, 10, 9.9]);
});

const performance = (single: NonNullable<RatingRecords[string]['single']>) =>
  playerRating({ '333': { single } }, [], [], 0).allEvents[0];

test('without time targets, Kinch, world place and percentile carry 60/35/5 independent of national rank', () => {
  const record = { ...pb(100), country_rank: 10, world_best: 320 };
  assert.equal(performance(record).points, 14.5 * 0.6 + 22 * 0.35 + 21 * 0.05);
  assert.ok(performance({ ...record, best: 700 }).points > performance(record).points);
  for (const country_rank of [1, 100, undefined]) {
    assert.deepEqual(performance({ ...record, country_rank }), performance(record));
  }
  const three = { ...pb(500, 265658, 697), world_best: 384, country_rank: 50 };
  const seven = { ...pb(500, 9362, 16169), world_best: 9686, country_rank: 50 };
  assert.ok(performance(three).points - performance({ ...three, world_count: 9362 }).points < 0.4);
  assert.ok(performance(seven).points > performance(three).points);
});

const averageTimes = { top3: 407, top10: 443, top50: 549, top200: 624, top1000: 733 };
const singleTimes = { top3: 276, top10: 332, top50: 405, top200: 469, top1000: 570 };
const speedAverage = (best: number, rank = 100, times = averageTimes, record = 351) =>
  playerRating({ '333': { average: { ...pb(rank, 288445, best), world_best: record, world_top_times: times, country_rank: 10 } } }, [], [], 0).allEvents[0].average!;

test('world positions anchor the same Kinch scale for every region, with no early cap', () => {
  const ranks = [3, 10, 50, 200, 1000];
  const entries = Object.values(averageTimes).map((time, i) => speedAverage(time, ranks[i]));
  assert.deepEqual(entries.map(item => item.points), [27, 26, 25, 23, 22]);
  assert.equal(entries[0].score, exScore);
  const fourth = speedAverage(410, 4);
  assert.ok(fourth.kinch! > 0.8 && fourth.points < maxScore && fourth.points > entries[1].points);
  assert.equal(speedAverage(549, 48).points, 25); // A tie crossing the top-50 boundary.
  const between = speedAverage(583);
  assert.equal(between.kinch, 351 / 583);
  assert.ok(Math.abs(between.points - (23 + 2 * (351 / 583 - 351 / 624) / (351 / 549 - 351 / 624))) < 1e-12);
  assert.equal(speedAverage(583, 100, averageTimes, 321).points, between.points);
  assert.equal(worldEvent('333', { average: { ...pb(100, 288445, 583), world_best: 351,
    world_top_times: averageTimes, country_rank: 1 } }).points, between.points);
  assert.ok(speedAverage(582).points - between.points > speedAverage(1582).points - speedAverage(1583).points);
});

test('speed scores increase continuously with Kinch through both world and training targets', () => {
  for (const times of [averageTimes, { ...averageTimes, top1000: 1040 }]) {
    let prev = 27;
    for (let time = times.top3 + 1; time <= 3000; time++) {
      const points = speedAverage(time, 100, times).points;
      assert.ok(points < prev && prev - points < 0.1, `unexpected change at ${time}: ${prev} to ${points}`);
      prev = points;
    }
    assert.equal(speedAverage(1000, 100, times).points, 20);
    assert.equal(speedAverage(1200, 100, times).points, 18);
    assert.equal(speedAverage(3000, 100, times).points, 10);
  }
  assert.equal(speedAverage(900, 100, { ...averageTimes, top1000: 1040 }).speed?.times.top1000, undefined);
  assert.equal(speedAverage(4500, 288445).points, 1);
});

const speedCube = (single: number, average: number) => worldEvent('333', {
  single: { ...pb(21000, 293851, single), world_best: 251, world_top_times: singleTimes },
  average: { ...pb(21000, 288445, average), world_best: 351, world_top_times: averageTimes },
});

test('the top speed grades follow the average world rank without flattening the Kinch curve', () => {
  const at = (rank: number, best: number, singleRank = 25, singleBest = 360) => playerRating({ '333': {
    single: { ...pb(singleRank, 293964, singleBest), world_best: 251, world_top_times: { ...singleTimes, top25: 360 } },
    average: { ...pb(rank, 288557, best), world_best: 351, world_top_times: { ...averageTimes, top25: 520 } },
  } }, [], [], 0);
  for (const [rank, time, grade] of [
    [3, 407, 'Ex'], [4, 417, 'SSS+'], [10, 443, 'SSS+'], [11, 449, 'SSS'],
    [24, 520, 'SSS'], [25, 520, 'SSS'], [26, 521, 'SSS-'], [50, 549, 'SSS-'],
  ] as const) {
    const report = at(rank, time);
    const item = report.allEvents[0];
    assert.equal(level(item.average!.score)?.grade, grade);
    assert.equal(level(item.score)?.grade, grade);
    assert.equal(level(report.groups.find(g => g.key === 'cube3')!.score)?.grade, grade);
    assert.equal(item.points, (30 * item.single!.points + 70 * item.average!.points) / 100);
    assert.equal(item.average!.points, speedAverage(time, rank).points); // top25 is display-only.
  }
  const fourth = at(4, 417).allEvents[0], tenth = at(10, 443).allEvents[0];
  assert.ok(fourth.points > tenth.points && fourth.points < 27);
  assert.ok(ratingRadius(fourth) > ratingRadius(tenth));
  assert.equal(level(at(11, 449, 1, 251).allEvents[0].score)?.grade, 'SSS');
  assert.equal(level(at(51, 550, 1, 251).allEvents[0].score)?.grade, 'SS+');
  assert.equal(level(at(10, 443, 200, 469).allEvents[0].score)?.grade, 'SSS+');
});

test('single-only speed grades stop at SSS+ and board positions cannot earn world tiers', () => {
  for (const [rank, best, grade] of [[1, 251, 'SSS+'], [9, 332, 'SSS+'], [11, 334, 'SSS'], [26, 362, 'SSS-']] as const) {
    const single = { ...pb(rank, 293964, best), world_best: 251, world_top_times: singleTimes };
    const item = performance(single);
    assert.equal(level(item.single?.score ?? 0)?.grade, grade);
    assert.equal(item.score, item.single?.score);
    assert.equal(item.single?.speed?.times.top3, undefined);
    assert.equal(item.single?.speed?.times.top25, undefined);
  }
  const legacy = worldEvent('333', { average: pb(11, 288557, 449) });
  assert.equal(legacy.average?.speed, null);
  assert.equal(level(legacy.score)?.grade, 'SSS');
  const local = { rank: 4, count: 50, best: 351 };
  const board = rateRecords({ '333': { average: pb(10, 288557, 443) } }, ratingHistory([], [], 0, now),
    { '333': { single: local, average: local } }).allEvents[0];
  assert.equal(board.average?.speedRank, null);
  assert.ok(board.score < 25);
});

test('3×3 progress from B to S uses actual PB scores, with A+ at 10 single and 12 average', () => {
  for (const [s, a, points] of [[1650, 2000, 14], [1150, 1400, 17], [1000, 1200, 18], [900, 1100, 19], [800, 1000, 20]]) {
    const cube = speedCube(s, a);
    assert.equal(cube.single?.points, points);
    assert.equal(cube.average?.points, points);
    assert.equal(cube.points, points);
    assert.equal(cube.score, points);
    assert.equal(cube.cappedSingle, null);
    assert.equal(speedCube(s + 1, a).score, points - 1);
    assert.equal(speedCube(s, a + 1).score, points - 1);
  }
  assert.equal(speedCube(1000, -1).score, 18);
  assert.equal(speedCube(-1, 1000).score, 20);
  assert.equal(speedCube(990, 1250).score, 17);
  assert.equal(speedCube(750, 1500).score, 16);
});

test('a fast single cannot skip the A+, S− or S average gates, even by one hundredth', () => {
  for (const [average, gate] of [[1200, 18], [1100, 19], [1000, 20]]) {
    const short = speedCube(500, average + 1);
    assert.equal(short.score, gate - 1);
    assert.equal(short.cappedSingle, gate);
    assert.equal(short.points, (30 * gate + 70 * short.average!.points) / 100);
    assert.ok(speedCube(500, average).score >= gate);
  }
  for (let a = 1201; a <= 1999; a++) assert.ok(speedCube(300, a).points < 18);
  assert.equal(speedCube(500, 1000).cappedSingle, null);
});

test('all twelve speed events have distinct single and average training targets in order', () => {
  for (const event of [...groups.regular, ...groups.other]) {
    const record = { ...pb(6000, 40000, 600), world_best: 25,
      world_top_times: { top3: 30, top10: 40, top50: 60, top200: 80, top1000: 100 } };
    const cube = worldEvent(event, { single: record, average: record });
    const s = cube.single!.speed!.times, a = cube.average!.speed!.times;
    for (const [key, score] of [['s', 20], ['sMinus', 19], ['aPlus', 18], ['a', 17], ['b', 14]] as const) {
      assert.ok(s[key]! < a[key]!);
      assert.equal(worldEvent(event, { single: { ...record, best: s[key]! }, average: { ...record, best: a[key]! } }).points, score);
    }
  }
});

test('world tiers retain 30/70 weighting, exclude blind and FMC, and degrade safely for old snapshots', () => {
  const single = { ...pb(50, 293851, 405), world_best: 251, world_top_times: singleTimes };
  const average = { ...pb(200, 288445, 624), world_best: 351, world_top_times: averageTimes };
  const { allEvents } = playerRating({ '333': { single, average }, '333bf': { single }, '333fm': { single }, FTO: { single } }, [], [], 0);
  const cube = allEvents[0];
  assert.equal(cube.single?.points, 25);
  assert.equal(cube.average?.points, 23);
  assert.equal(cube.points, (30 * cube.single!.points + 70 * cube.average!.points) / 100);
  assert.equal(allEvents.find(item => item.event === '333bf')?.single?.speed, null);
  assert.equal(allEvents.find(item => item.event === '333fm')?.single?.speed, null);
  const fto = allEvents.find(item => item.event === 'fto')!.single!;
  assert.equal(fto.speed?.points, 25);
  assert.equal(fto.speed?.times.s, undefined);
  for (const top1000 of [0, 468, 469, NaN]) {
    const fallback = performance({ ...single, world_top_times: { ...singleTimes, top1000 } });
    assert.equal(fallback.single?.speed, null);
    assert.equal(fallback.points, performance({ ...pb(50, 293851, 405), world_best: 251 }).points);
  }
});

test('Ex requires a world top-three average, except for multi-blind singles', () => {
  for (const place of [1, 2, 3]) {
    const event = performance(pb(place, 0));
    assert.equal(event.points, maxScore);
    assert.equal(level(event.score)?.grade, 'SSS+');
    assert.equal(event.single?.score, maxScore);
    const { allEvents } = playerRating({
      '333': { single: pb(10000), average: pb(place) },
      '333bf': { single: pb(place), average: pb(4) },
      '444bf': { single: pb(place) },
      '555bf': { average: pb(place) },
      '333mbf': { single: pb(place, 1000, 790360000) },
    }, [], [], 0);
    const combined = allEvents[0];
    assert.equal(combined.average?.score, exScore);
    assert.equal(combined.score, exScore);
    assert.equal(combined.points, 19.2);
    assert.deepEqual(allEvents.filter(item => item.score === exScore).map(item => item.event),
      ['333', '555bf', '333mbf']);
    assert.equal(allEvents.find(item => item.event === '333mbf')?.single?.score, exScore);
  }
  const fourth = playerRating({
    '333': { single: pb(1), average: pb(4) },
    '333mbf': { single: pb(4, 1000, 790360000), average: pb(1) },
  }, [], [], 0);
  assert.ok(fourth.allEvents.every(item => item.score !== exScore));
});

test('F- starts strictly beyond 98%', () => {
  assert.equal(performance({ ...pb(4, 100000), country_rank: 1, world_best: 700 }).score, maxScore);
  assert.ok(performance(pb(9800)).score > 1);
  assert.equal(performance({ ...pb(9801), world_best: 700, country_rank: 1 }).score, 1);
  assert.equal(performance(pb(10000)).points, 1);
});

// Legacy inputs only carry the two ranking fields. Re-normalize their 35:5 weights.
const legacy750 = (35 * (27 - 5 * Math.log10(75)) + 5 * 17) / 40;

test('single and average reward the three leaders but keep every ranked result in the mean', () => {
  for (const metric of [0, 1]) {
    const balanced = ratings([750, 750, 750, 750])[metric];
    const specialist = ratings([1, 750, 750, 750])[metric];
    const weaker = ratings([1, 750, 750, 10000])[metric];
    assert.ok('pbs' in specialist && 'pbs' in weaker && 'pbs' in balanced);
    assert.ok(Math.abs(balanced.mean - legacy750) < 1e-12);
    assert.ok(Math.abs(specialist.mean - (27 + 3 * legacy750) / 4) < 1e-12);
    assert.ok(Math.abs(specialist.weighted - (27 * 0.4 + 0.6 * legacy750)) < 1e-12);
    assert.ok(Math.abs(weaker.weighted - (27 * 0.4 + 0.5 * legacy750 + 0.1)) < 1e-12);
    assert.ok(specialist.weighted > specialist.mean && specialist.score < maxScore);
    assert.equal(ratings([10000, 750, 1, 750])[metric].score, weaker.score);
    assert.equal(ratings([1, 1, 1, 10000])[metric].score, 24);
    assert.equal(ratings([1, 1, 1])[metric].score, maxScore);
  }
});

test('one outstanding event stays outstanding as a PB and leaves room for other specialties', () => {
  const [one] = ratings([1]);
  const [two] = ratings([1, 1]);
  assert.ok('pbs' in one && 'pbs' in two);
  assert.equal(one.pbs[0].score, maxScore);
  assert.equal(one.score, 18);
  assert.equal(two.score, 24);
  assert.ok(one.needsEvent && two.needsEvent);
  assert.equal(ratings([10000])[0].score, 1);
  assert.equal(ratings([1, 10000, 10000])[0].score, 12);
  const [single, average] = playerRating({
    '333fm': { single: pb(59, 12592, 19), average: pb(461, 6202, 2833) },
    '222': { single: pb(10307, 192110), average: pb(6887, 187058) },
    '333mbf': { single: pb(3321, 4383), average: pb(1) },
    'magic': { single: pb(1) }, '555': { average: pb(1, 10000, -1) },
  }, [], [], 0).overview;
  assert.ok('pbs' in single && 'pbs' in average);
  assert.deepEqual(single.pbs.map(pb => pb.event), ['333fm', '222', '333mbf']);
  assert.deepEqual(average.pbs.map(pb => pb.event), ['333fm', '222']);
});

test('all-round rewards both breadth and proficiency without rounding intermediate scores', () => {
  const weak = playerRating(Object.fromEntries(eventOrder.map(id => [id, {
    single: pb(10000, 10000, id === '333fm' ? 60 : 60000),
    average: pb(10000, 10000, id === '333fm' ? 6300 : 65000),
  }])), [], [], 0).overview[2];
  const strong = ratings(eventOrder.map(() => 1))[2];
  const partial = ratings([1, 1, 1])[2];
  assert.ok('covered' in weak && weak.covered === eventOrder.length);
  assert.ok(Math.abs(weak.weighted - (0.4 * maxScore + 0.6 * weak.mean)) < 1e-12);
  assert.equal(weak.score, Math.floor(weak.weighted));
  assert.equal(strong.score, maxScore);
  assert.equal(partial.score, 4);
  assert.ok('covered' in partial && partial.needsEvent);
  const split = playerRating({ '333': { single: pb(1), average: pb(10000) },
    '333mbf': { single: pb(1) }, '555': { single: pb(7, 0) } }, [], [], 0).overview[2];
  assert.ok('covered' in split);
  assert.equal(split.covered, 3);
  assert.equal(split.count, 2);
  assert.equal(split.mean, 17.9);
  assert.equal(split.weighted, 53.88 / 17);
  assert.equal(ratings([1, ...Array(16).fill(0)])[2].score, 11);
  assert.equal(ratings([0, 0])[2].score, 0);
});

test('ungraded PBs still count for coverage, and raw points break grade ties', () => {
  const report = playerRating({ '333': { single: pb(19), average: pb(5, 0) }, '222': { single: pb(12) },
    '555': { single: pb(9, 0) } }, [], [], 0);
  const [single, average, coverage] = report.overview;
  assert.ok('pbs' in single && single.pbs[0].event === '222');
  assert.equal(single.count, 2);
  assert.ok(single.pbs[0].points > single.pbs[1].points);
  assert.equal(single.pbs[2].score, 0);
  assert.equal(average.score, 0);
  assert.ok('covered' in coverage && coverage.covered === 3 && coverage.count === 2);
  assert.equal(report.groups[0].coverage, 3);
  assert.equal(report.groups[0].mean, null);
  assert.equal(report.groups[0].score, 0);
  assert.ok(history([]).every(axis => !axis.score));
});

function stability(rows: Row[]) {
  const axis = history(rows)[3];
  assert.ok(axis.key === 'stability');
  return axis;
}

function progress(rows: Row[], today = now) {
  const axis = playerRating({}, [], rows, 0, today).overview[4];
  assert.ok(axis.key === 'improvement');
  return axis;
}

function series(values: number[], days = 35) {
  return values.map((average, i) => row(i + 1, {
    competition_time: new Date(+now - (values.length - i - 1) * days * 86400000).toISOString(),
    average, best: 700 + i, attempts: Array(5).fill(average),
  }));
}

test('the overall grade weights all eight unrounded scores once, including an earned F-', () => {
  const records = { '333': { single: pb(1), average: pb(750) } };
  const { overall, overview } = playerRating(records, [], series(Array(6).fill(900)), 25, now);
  assert.deepEqual(overall.rows.map(r => r.key), overview.map(axis => axis.key));
  assert.deepEqual(overall.rows.map(r => r.weight), [20, 25, 15, 10, 10, 5, 10, 5]);
  assert.equal(overall.weight, 100);
  // One event, a flat curve, six competitions in the last year and no podiums.
  const coverage = (27 * 0.4 + (27 * 0.3 + legacy750 * 0.7) * 0.6) / eventOrder.length;
  const expected = (18.9 * 20 + legacy750 * 0.7 * 25 + coverage * 15 + 27 * 10 + 14 * 10 + 14 * 5 + 14 * 10 + 1 * 5) / 100;
  assert.ok(Math.abs(overall.points - expected) < 1e-12);
  assert.equal(overall.score, Math.floor(expected));
  assert.equal(overall.rows[7].points, 1);
});

test('integer contributions sum to the displayed overall score even with missing dimensions', () => {
  for (const rank of [1, 3, 25, 220, 750, 4000, 10000]) {
    const single = { single: pb(rank) };
    const full = { ...single, average: pb(750) };
    for (const overall of [playerRating({ '333': single }, [], [], 0, now).overall,
      playerRating({ '333': full }, [], series(Array(6).fill(900)), 25, now).overall]) {
      const rows = displayOverallBreakdown(overall);
      assert.deepEqual(rows.map(r => r.key), overall.rows.map(r => r.key));
      assert.equal(rows.reduce((sum, r) => sum + (r.weighted ?? 0), 0), displayOverallPoints(overall));
      rows.forEach((row, i) => {
        const { points, weight } = overall.rows[i];
        if (points === null) assert.equal(row.weighted, null);
        else assert.ok(row.weighted !== null && Math.abs(row.weighted - points * weight * 100 / overall.weight) < 1);
      });
    }
  }
  const unrated = playerRating({}, [], [], 20, now).overall;
  assert.ok(displayOverallBreakdown(unrated).every(row => row.weighted === null && row.share === null));
});

test('ungraded dimensions give up their weight and a player needs a ranked single or average', () => {
  const single = playerRating({ '333': { single: pb(1) } }, [], [], 0, now).overall;
  assert.equal(single.weight, 35);
  assert.equal(single.points, (18.9 * 20 + 27 / eventOrder.length * 15) / 35);
  assert.deepEqual(single.rows.filter(r => r.points !== null).map(r => r.key), ['single', 'coverage']);
  const average = playerRating({ '333': { average: pb(1) } }, [], [], 0, now).overall;
  assert.equal(average.weight, 40);
  assert.ok(average.score > 0);
  const missing = playerRating({ '333': { single: pb(4, 0) } }, [], [row(1, { regional_single_record: 'WR' })], 100, now);
  assert.equal(missing.overview[7].score, maxScore);
  assert.equal(missing.overall.score, 0);
  assert.equal(playerRating({}, [], [], 0, now).overall.points, 0);
});

test('a perfect overall grade is possible and surplus activity and honors cannot exceed the cap', () => {
  const records = Object.fromEntries(eventOrder.map(id => [id, { single: pb(1), average: pb(1) }]));
  const results = series(Array.from({ length: 25 }, (_, i) => 1400 - i * 15), 15);
  const rows = ['333', '222', '444'].flatMap(event_id => results.map(r => ({ ...r, pos: 1, event_id })));
  const { overall } = playerRating(records, [], rows, 200, now);
  assert.ok(overall.rows.every(r => r.points === maxScore));
  assert.equal(overall.points, maxScore);
  assert.equal(level(overall.score)?.grade, 'SSS+');
});

test('stability tolerates small deviations and gradual progress, clips isolated peaks and detects repeated swings', () => {
  const compare = (values: number[]) => stability([row(1, { attempts: values })]);
  const steady = Array(40).fill(1000);
  assert.equal(compare(steady).score, maxScore);
  assert.equal(compare(steady.map((x, i) => x + (i % 2 ? 20 : -20))).score, maxScore);
  assert.equal(compare(steady.map((x, i) => x - 4 * i)).score, maxScore);
  const onePeak = compare(steady.with(8, 1500));
  assert.equal(onePeak.rate, compare(steady.with(8, 50000)).rate);
  assert.equal(onePeak.rate, 39 / 40);
  const uneven = compare(steady.map((x, i) => x + (i % 2 ? 350 : -350)));
  assert.equal(uneven.completion, 1);
  assert.ok(uneven.score < onePeak.score);
  assert.ok(compare([...steady.map((x, i) => i % 2 ? x : 500), ...steady]).score < maxScore);
  const volatileMeets = stability(series([600, 1200, 600, 1200, 600, 1200, 600, 1200]));
  assert.ok(volatileMeets.breakdown[0].across! < volatileMeets.breakdown[0].singles!);
  assert.ok(volatileMeets.score < stability(series(Array(8).fill(900))).score);
});

test('stability uses the full history, caps event weight, skips DNS, unused and retired attempts', () => {
  assert.equal(stability([row(1, { attempts: Array(19).fill(1) })]).score, 0);
  const rows = [row(2, { attempts: [...Array(80).fill(800), 0, -2, ...Array(20).fill(-1)] }),
    row(1, { event_id: '333bf', attempts: Array(20).fill(-1) }), row(3, { event_id: 'magic', attempts: [1] }),
    row(4, { competition_time: '2026-01-01', attempts: [1] })];
  const axis = stability(rows);
  assert.equal(axis.attempts, 120);
  assert.equal(axis.successes, 80);
  assert.equal(axis.completion, 0.4);
  assert.equal(axis.curve, 1);
  assert.equal(axis.score, 11);
  assert.equal(axis.breakdown[1].curve, null);
  assert.equal(stability([row(1, { attempts: Array(20).fill(-1) })]).score, 1);
  assert.equal(stability([row(1, { attempts: [1, ...Array(20).fill(-1)] })]).score, 0);
  assert.deepEqual(stability(rows.toReversed()), axis);
});

test('progress merges inclusive 14-day windows without chaining, then chooses the best round and period median', () => {
  assert.equal(progress(series(Array(30).fill(900), 1)).score, 0);
  assert.equal(progress(series(Array(11).fill(900), 7)).score, 0);
  const weekly = progress(series(Array(16).fill(900), 7));
  assert.equal(weekly.trends[0].periods, 6);
  assert.equal(weekly.score, 14);
  assert.equal(progress(series(Array(6).fill(900), 14)).score, 0);
  assert.equal(progress(series(Array(6).fill(900), 15)).trends[0].periods, 6);
  const rows = series([1100, 1050, 1000, 950, 900, 850]);
  const baseline = progress(rows);
  const expanded = rows.flatMap(r => [r, { ...r, round_type_id: '1', average: 3000 },
    { ...r, competition_id: `${r.id}extra`, average: 2500 }, { ...r, competition_id: `${r.id}extra2`, average: 500 }]);
  assert.deepEqual(progress(expanded.toReversed()), baseline);
  assert.equal(baseline.trends[0].metric, 'average');
  assert.equal(baseline.score, 18);
  assert.ok(baseline.needsEvent);
});

test('progress weighs a robust career slope above a conflicting recent year and reports missing recent data', () => {
  const rows = series([1600, 1500, 1400, 1300, 1200, 1100, 1000, 900, 800, 810, 820, 830], 110);
  const trend = progress(rows).trends[0];
  assert.equal(trend.recentPeriods, 4);
  assert.ok(trend.longChange > 0 && trend.recentChange !== null && trend.recentChange < 0);
  assert.ok(trend.rate > 0.5 && trend.rate < 1);
  assert.equal(trend.rate, 0.8 + (0.5 + trend.recentChange / 0.4) * (1 - 0.8));
  const inactive = progress(rows, new Date('2027-02-01')).trends[0];
  assert.equal(inactive.recentChange, null);
  assert.equal(inactive.longChange, trend.longChange);
  assert.equal(inactive.rate, 1);
  const flat = series(Array(10).fill(900));
  assert.equal(progress(flat.with(4, { ...flat[4], average: 9000 })).trends[0].longChange, 0);
  assert.equal(progress(flat).score, 14);
});

test('progress uses elapsed time, avoids short-span extrapolation, is scale independent and weights events equally', () => {
  const values = [1100, 1080, 1060, 1040, 1020, 1000];
  const rows = series(values, 20);
  const short = progress(rows).trends[0];
  assert.equal(short.longChange, 100 / 1050);
  assert.equal(short.longChange, progress(series(values.map(v => v * 20), 20)).trends[0].longChange);
  assert.equal(progress(series(values, 146)).trends[0].longChange, 50 / 1050);
  const other = rows.map((r, i) => ({ ...r, average: i === 0 ? -1 : 900, best: 1000 + i * 20, event_id: '444bf' }));
  const mixed = progress([...rows, ...other]);
  assert.deepEqual(mixed.trends.map(t => t.metric), ['average', 'single']);
  assert.equal(mixed.score, 14);
  const fast = series([1500, 1400, 1300, 1200, 1100, 1000]);
  assert.equal(progress(['333', '222', '444'].flatMap(id => fast.map(r => ({ ...r, event_id: id })))).score, maxScore);
});

test('multi-blind tracks net points and ignores encoded time and tie-break fields', () => {
  const multi = series([2, 4, 6, 8, 10, 12]).map((r, i) => ({ ...r, event_id: '333mbf',
    best: (99 - r.average) * 1e7 + 300000, attempts: Array(5).fill(890100000 + i * 10000 + i) }));
  const trend = progress(multi).trends[0];
  assert.equal(trend.metric, 'single');
  assert.ok(trend.longChange > 0);
  assert.equal(stability(multi).curve, 1);
});

test('2017GARR05 dense 3x3 schedule groups same-fortnight results, including the December 5–19 cluster', () => {
  const sample = [
    ['2026-05-08', 537], ['2026-06-05', 557], ['2026-06-20', 524], ['2026-06-27', 584],
    ['2026-07-02', 510], ['2026-07-16', 521], ['2026-07-26', 501], ['2026-08-14', 527],
    ['2026-08-29', 535], ['2026-09-11', 508], ['2026-10-03', 582], ['2026-10-17', 530],
    ['2026-11-07', 517], ['2026-11-14', 581], ['2026-12-05', 565], ['2026-12-06', 554], ['2026-12-19', 495],
  ] as const;
  const rows = sample.map(([competition_time, average], i) => row(i, { competition_time, average }));
  const asOf = new Date('2026-12-23');
  const trend = progress(rows, asOf).trends[0];
  assert.equal(trend.periods, 9);
  assert.equal(trend.recentPeriods, trend.periods);
  assert.equal(trend.longChange, progress([...rows.slice(0, -3), { ...rows[16], average: 554 }], asOf).trends[0].longChange);
});

function experience(types: (string[] | null)[], career = 50) {
  const comps = types.map((championship_types, i) => ({ id: `c${i}`, start_date: '2024-01-01', championship_types }));
  const axis = playerRating({}, comps, [], career, now).overview[6];
  assert.ok(axis.key === 'experience');
  return axis;
}

test('only official championship markers count, once at the highest tier per competition', () => {
  const axis = playerRating({}, [
    { id: 'world', start_date: '2024-07-01', championship_types: ['AU', 'world'] },
    { id: 'world', start_date: '2024-07-01', championship_types: ['AU'] },
    { id: 'asia', start_date: '2025-02-01', championship_types: ['_Asia', 'greater_china'] },
    { id: 'future', start_date: '2026-01-01', championship_types: ['world'] },
    { id: 'regional', name: 'Great Lakes Championship', start_date: '2025-01-01', championship_types: [] },
  ], [], 3, now).overview[6];
  assert.ok(axis.key === 'experience');
  assert.equal(axis.points, 6);
  assert.deepEqual(axis.championships.map(c => c.tier), ['continent', 'world']);
  assert.ok(experience([['world']]).rate > experience([['_Europe']]).rate);
  assert.ok(experience([['_Asia']]).rate > experience([['VN']]).rate);
  assert.ok(experience([['VN']]).rate > experience([[]]).rate);
  assert.equal(experience([[]], 326).score, 21);
  assert.equal(experience([null], 326).hasData, false);
  assert.equal(experience([null], 326).score, 27);
  assert.equal(experience([['VN'], ['AU']]).score, 17); // 2018GUOZ01
  const luke = experience([['US'], ['world', 'AU'], ['US'], ['_North America'], ['US'], ['world'],
    ['_North America', 'US'], ['world'], ['US'], ['US', '_North America'], ['_Europe']], 326);
  assert.equal(luke.points, 24);
  assert.equal(luke.score, 27);
  assert.ok(experience(Array(5).fill(['world']), 99).score < maxScore);
});

test('365 calendar days include today once, dates override result order, milestones cap exactly', () => {
  const competitions = ['2024-12-31', '2025-01-01', '2025-12-31', '2026-01-01', '2025-12-31']
    .map(start_date => ({ id: start_date, start_date }));
  const report = playerRating({}, competitions, [], 101, now);
  const activity = report.overview[5];
  assert.ok('value' in activity && activity.value === 2);
  assert.equal(report.overview[6].score, 27);
  assert.equal(history(Array.from({ length: 24 }, (_, i) => row(i + 1)))[5].score, 27);
  assert.equal(playerRating({}, [competitions[0]], [], 1, now).overview[5].score, 1);
});

test('the next competition or honor point can jump multiple grades and milestones grow sublinearly', () => {
  const partial = playerRating({ '333': { single: pb(1) } }, [], [row(1)], 1, now);
  const full = playerRating(Object.fromEntries(eventOrder.map(id => [id, { single: pb(1) }])), [], [], 100, now);
  const coverage = partial.overview[2];
  assert.ok('covered' in coverage && coverage.needsEvent && coverage.score === 1);
  assert.equal(full.overview[2].score, maxScore);
  assert.deepEqual(partial.overview.slice(5).filter(axis => 'gap' in axis).map(axis => [axis.score, axis.gap, axis.nextScore]),
    [[6, 1, 8], [1, 1, 3]]);
  assert.equal(playerRating({}, [], [], 25, now).overview[6].score, 14);
  assert.equal(playerRating({}, [], [], 50, now).overview[6].score, 19);
});

test('honors count only valid final podiums and each record marker', () => {
  const honors = history([
    row(1, { pos: 1, regional_single_record: 'NR', regional_average_record: 'ER' }),
    row(2, { pos: 2, round_type_id: 'c', regional_single_record: 'OcR' }),
    row(3, { pos: 3, round_type_id: 'b' }), row(4, { pos: 1, best: -1 }), row(5, { pos: 1, round_type_id: '1' }),
  ])[7];
  assert.ok('medals' in honors && honors.medals === 6 && honors.recordPoints === 45 && honors.value === 51);
  assert.equal(history([row(1, { regional_average_record: 'WR' })])[7].score, 27);
  assert.equal(history([row(1)])[7].score, 1);
});
