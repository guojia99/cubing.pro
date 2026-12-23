import assert from 'node:assert/strict';
import test from 'node:test';
import type { RatingTargets } from '@/services/cubing-pro/wca/types';
import { exScore, playerRating, type RatingRecords } from './ratingScores';
import { eventTargets, resultGap } from './ratingTargets';

const single = { world_best: 73, world_top_times: { top3: 80, top10: 86, top25: 96, top50: 104, top200: 133, top1000: 196 } };
const average = { world_best: 137, world_top_times: { top3: 151, top10: 157, top25: 180, top50: 206, top200: 266, top1000: 374 } };
function ladder(event: string, records: RatingRecords[string], targets?: RatingTargets) {
  const member = playerRating({ [event]: records }, [], [], 0).allEvents.find(item => item.event === event)!;
  return eventTargets(member, targets);
}

test('all events have a single S gate even without a PB, with no highlight or gap', () => {
  const { allEvents } = playerRating({}, [], [], 0);
  assert.equal(allEvents.length, 18);
  for (const member of allEvents) {
    const { current, rows } = eventTargets(member);
    assert.equal(rows.filter(row => row.score === 20).length, 1, member.event);
    assert.equal(current, undefined, member.event);
    assert.ok(rows.every(row => !row.single?.next && !row.average?.next), member.event);
    assert.ok(rows.length > 1, member.event);
  }
});

test('highlight the highest reached target in either column, including exact cutoffs', () => {
  const { current, rows } = ladder('skewb', {
    single: { ...single, best: 217, world_rank: 1390, world_count: 75320 },
    average: { ...average, best: 360, world_rank: 842, world_count: 72223 },
  });
  assert.equal(current?.score, 22);
  assert.deepEqual(current?.single, { cutoff: 196, met: false, next: true });
  assert.deepEqual(current?.average, { cutoff: 374, met: true, next: false });
  assert.deepEqual(rows.filter(row => row.average?.next).map(row => row.score), [23]);
  const exact = ladder('skewb', { single: { best: 250, world_rank: 5000 } }, { skewb: { single, average } });
  assert.equal(exact.current?.score, 20);
  assert.equal(exact.rows.find(row => row.score === 22)?.average?.cutoff, 374);
  assert.ok(exact.rows.every(row => !row.average?.next));
  const below = ladder('skewb', { single: { best: 701, world_rank: 50000 } });
  assert.equal(below.current, undefined);
  assert.deepEqual(below.rows.filter(row => row.single?.next).map(row => row.score), [14]);
});

test('top-25 rank can qualify without a target time and only average earns speed Ex', () => {
  const legacy = { ...single, world_top_times: { ...single.world_top_times, top25: undefined } };
  const missing = ladder('skewb', { single: { ...legacy, best: 96, world_rank: 25 } });
  assert.equal(missing.current?.score, 26);
  assert.equal(missing.current?.single?.cutoff, 'rank');
  const record = { ...single, best: 80, world_rank: 3 };
  assert.equal(ladder('skewb', { single: record }).current?.score, 27);
  assert.equal(ladder('skewb', { single: record, average: { ...average, best: 151, world_rank: 3 } }).current?.score, exScore);
});

test('blind cutoffs use one export for the event, including the column without a PB', () => {
  const record = { single: { best: 1959, world_rank: 200 } };
  const reference = ladder('333bf', record);
  assert.equal(reference.reference, true);
  assert.equal(reference.current?.score, 20);
  const daily = ladder('333bf', record, { '333bf': {
    single: { by_points: { 19: 2197, 20: 1958 } }, average: { by_points: { 20: 4402 } },
  } });
  assert.equal(daily.reference, false);
  assert.deepEqual(daily.rows.map(row => row.score), [19, 20]);
  assert.equal(daily.current?.score, 19);
  assert.deepEqual(daily.rows[1].average, { cutoff: 4402, met: false, next: false });
  assert.equal(daily.rows[1].single?.next, true);
});

test('multi-blind uses a single and compares net points, then time and misses', () => {
  const { current, rows } = ladder('333mbf', { single: { best: 680354800, world_rank: 66 } });
  assert.equal(current?.score, 20);
  assert.ok(rows.every(row => row.average === null));
  assert.equal(ladder('333mbf', { single: { best: 390356702, world_rank: 3 } }).current?.score, exScore);
  assert.deepEqual(resultGap('333mbf', 'single', 680354800, 640351402), { unit: 'netCubes', value: 4 });
  assert.deepEqual(resultGap('333mbf', 'single', 680354800, 680350902), { unit: 'time', value: 3900 });
  assert.deepEqual(resultGap('333mbf', 'single', 680354803, 680354801), { unit: 'fewerMisses', value: 2 });
});

test('fewest moves respects integer singles, exact thirds and scores below the last anchor', () => {
  const { current, rows } = ladder('333fm', { single: { best: 19, world_rank: 80 }, average: { best: 2167, world_rank: 36 } });
  const gate = rows.find(row => row.score === 20)!;
  assert.equal(gate.single?.cutoff, 19);
  assert.equal(gate.average?.cutoff, 2200);
  assert.equal(current?.score, 21);
  assert.equal(current?.single, null);
  assert.deepEqual(resultGap('333fm', 'average', 2167, 2133), { unit: 'moves', value: 33 });
  assert.equal(ladder('333fm', { single: { best: 41, world_rank: 9000 } }).current?.score, 9);
  assert.equal(ladder('333fm', { single: { best: 150, world_rank: 12000 } }).current?.score, 1);
});

test('FTO switches from a points ladder to its own world scale when available', () => {
  const pending = ladder('fto', {});
  assert.ok(pending.pointsOnly);
  const ranked = ladder('fto', {}, { FTO: { single, average } });
  assert.ok(!ranked.pointsOnly);
  const gate = ranked.rows.find(row => row.score === 20)!;
  assert.equal(gate.single?.cutoff, Math.floor(196 * 20 / 18));
  assert.equal(gate.average?.cutoff, Math.floor(374 * 20 / 18));
});
