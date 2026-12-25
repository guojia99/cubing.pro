import assert from 'node:assert/strict';
import test from 'node:test';
import examples from './rating-v1.json';
import { playerRating, ratingDate } from './ratingScores';

test('rating windows use the UTC export day with a UTC fallback for missing or invalid dates', () => {
  const fallback = new Date('2026-01-01T06:00:00+08:00');
  assert.equal(ratingDate('2024-02-29', fallback).toISOString(), '2024-02-29T00:00:00.000Z');
  for (const invalid of [undefined, '', '2026-02-29', '2026-13-01', '2026-1-2']) {
    assert.equal(ratingDate(invalid, fallback).toISOString(), '2025-12-31T00:00:00.000Z');
  }
});

// These same vectors run in cubing-pro/src/wca/rating/rating_test.go.
for (const { name, input, as_of, axes, totals } of examples) {
  test(`rating-v1 parity for ${name}`, () => {
    const report = playerRating(input.personal_records as Parameters<typeof playerRating>[0], input.competitions, input.results, input.competition_count, ratingDate(as_of));
    assert.deepEqual([report.overall.points, report.groupOverall.points, report.eventOverall.points], totals);
    const actual = [
      ...report.overview.map(({ key, score }, i) => ({ key, score, points: report.overall.rows[i].points ?? 0 })),
      ...report.groups.map(({ key, score, points }) => ({ key, score, points: points ?? 0 })),
      ...report.allEvents.map(({ event, score, points }) => ({ key: event, score, points: points ?? 0 })),
    ];
    assert.equal(actual.length, 35);
    assert.deepEqual(actual.filter(axis => axis.score || axis.points), axes);
  });
}
