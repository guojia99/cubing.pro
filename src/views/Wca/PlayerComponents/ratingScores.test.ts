import assert from 'node:assert/strict';
import test from 'node:test';
import { eventOrder } from '../utils/events';
import { groups, level, maxScore, nextRank, playerRating, rankScore } from './ratingScores';

type Row = Parameters<typeof playerRating>[2][number];
const pb = (world_rank: number, world_count = 10000, best = 800) => ({ world_rank, world_count, best });
const row = (day: number, options: Partial<Row> = {}): Row => ({
  id: day, competition_id: `comp${day}`, competition_time: `2025-1-${day}`, event_id: '333',
  best: 800, average: 900, pos: 4, round_type_id: 'f', attempts: [800], ...options,
});
const now = new Date('2025-12-31T18:00Z');
const history = (rows: Row[]) => playerRating({}, [], rows, 0, now).overview;

test('all percentile ceilings are inclusive before rounding, world #1 is always SSS+', () => {
  const grades = 'SSS+ SSS SSS- SS+ SS SS- S+ S S- A+ A A- B+ B B- C+ C C- D+ D D- E+ E E- F+ F F-'.split(' ');
  [1, 3, 5, 10, 20, 50, 100, 200, 300, 500, 750, 1000, 1500, 2000, 2500, 3000, 4000, 5000,
    5500, 6000, 6500, 7000, 7500, 8000, 9000, 9500, 10000].forEach((limit, i) => {
    const score = rankScore(limit * 10, 100000);
    assert.equal(level(score)?.grade, grades[i]);
    assert.equal(rankScore(limit * 10 + 1, 100000), score - 1);
    if (score > 1) assert.equal(nextRank(score - 1, 100000), limit * 10);
  });
  assert.equal(rankScore(1, 2), maxScore);
  assert.equal(rankScore(1), maxScore);
  assert.equal(nextRank(26, 15), 1);
  assert.equal(rankScore(0, 10), 0);
  assert.equal(rankScore(2), 0);
  assert.equal(rankScore(4, 3), 0);
  assert.equal(level(0), undefined);
});

test('the seven groups cover each official event once, preserve tenths and include missing events', () => {
  assert.deepEqual(Object.values(groups).flat().sort(), [...eventOrder].sort());
  const report = playerRating({
    '333': { single: pb(1), average: pb(10000) }, '222': { average: pb(20) },
    '444': { single: pb(1) }, '555': { single: pb(20) }, '666': { single: pb(750) },
    '333mbf': { single: pb(10000), average: pb(1) }, '333ft': { average: pb(1) },
    'clock': { single: pb(1, 100, -1) },
  }, [], [], 0);
  const [cube3, cube2, big, hand, blind] = report.groups;
  assert.equal(cube3.mean, 8.8);
  assert.equal(cube3.score, 8);
  assert.equal(cube2.score, 23);
  assert.equal(big.mean, 16.75);
  assert.equal(level(big.score)?.grade, 'A-');
  assert.equal(big.coverage, 3);
  assert.equal(hand.score, 0);
  assert.equal(blind.mean, 0.25);
  assert.equal(blind.score, 1);
  assert.equal(report.overview[1].score, 23);
  assert.equal(report.overview[2].score, 1 + Math.floor(26 * 6 / 17));
  const split = playerRating({ '444': { single: pb(1), average: pb(10000) },
    '555': { single: pb(10000), average: pb(1) } }, [], [], 0);
  assert.equal(split.groups[2].score, 7);
});

test('unavailable counts are not missing PBs, and equal grades use the better percentile', () => {
  const report = playerRating({ '333': { single: pb(19), average: pb(5, 0) }, '222': { single: pb(12) } }, [], [], 0);
  const [single, average, coverage] = report.overview;
  assert.ok('best' in single && single.best?.event === '222');
  assert.equal(average.score, 0);
  assert.ok('covered' in coverage && coverage.covered === 2);
  assert.equal(report.groups[0].coverage, 1);
  assert.equal(report.groups[0].mean, null);
  assert.equal(report.groups[0].score, 0);
  assert.ok(history([]).every(axis => !axis.score));
});

test('stability uses the latest 100 real attempts, skips DNS, and requires 20', () => {
  assert.equal(history([row(1, { attempts: Array(19).fill(1) })])[3].score, 0);
  const recent = row(2, { attempts: [...Array(85).fill(800), 0, -2, ...Array(15).fill(-1)] });
  const axis = history([recent, row(1, { attempts: [-1] }), row(2, { round_type_id: '1', attempts: [-1] })])[3];
  assert.deepEqual(axis, { key: 'stability', attempts: 100, successes: 85, score: 14 });
  assert.equal(history([row(1, { attempts: Array(20).fill(-1) })])[3].score, 1);
  assert.equal(history([row(1, { attempts: [-1, ...Array(100).fill(1)] })])[3].score, 27);
});

test('improvement chooses the best round per competition, uses averages first, and weights events equally', () => {
  const rows = [7, 1, 5, 2, 6, 3, 4].map(day => row(day, { best: 700 + day, average: day === 1 ? 5 : 1000 - day }));
  rows.push(row(7, { average: 2000, round_type_id: '1' }));
  assert.equal(history(rows)[4].score, 27);
  const another = [1, 2, 3, 4, 5, 6].map(day => row(day, { event_id: '333bf', best: 100 + day, average: day === 1 ? -1 : 500 }));
  const axis = history([...rows, ...another])[4];
  assert.ok('trends' in axis);
  assert.deepEqual(axis.trends.map(item => [item.metric, item.wins]), [['average', 9], ['single', 0]]);
  assert.equal(axis.score, 14);
  assert.equal(history([1, 2, 3, 4, 5, 6].map(day => row(day)))[4].score, 14);
  assert.equal(history([1, 2, 3, 4, 5, 5].map(day => row(day)))[4].score, 0);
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

test('the next whole event, competition or honor point can jump multiple grades', () => {
  const partial = playerRating({ '333': { single: pb(1) } }, [], [row(1)], 1, now);
  const full = playerRating(Object.fromEntries(eventOrder.map(id => [id, { single: pb(1) }])), [], [], 100, now);
  const coverage = partial.overview[2];
  assert.ok('gap' in coverage && coverage.gap === 1 && coverage.nextScore === 4);
  assert.equal(full.overview[2].score, maxScore);
  for (const axis of partial.overview.slice(5)) {
    assert.ok('gap' in axis && axis.gap === 1 && axis.nextScore > axis.score + 1);
  }
  const experience = playerRating({}, [], [], 99, now).overview[6];
  assert.ok('gap' in experience && experience.gap === 1 && experience.nextScore === maxScore);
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
