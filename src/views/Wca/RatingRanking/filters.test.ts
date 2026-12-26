import assert from 'node:assert/strict';
import test from 'node:test';
import { ratingEventIds } from '../PlayerComponents/ratingScores';
import { parseFilters, ratingPresets, serializeFilters } from './filters';

test('quick picks use the rating groups in board order and only include available events', () => {
  assert.deepEqual(ratingPresets(ratingEventIds), [
    { key: 'regular', events: ['333', '222', '444', '555', '666', '777', '333oh'] },
    { key: 'other', events: ['clock', 'minx', 'pyram', 'skewb', 'sq1'] },
    { key: 'big', events: ['444', '555', '666', '777'] },
    { key: 'short', events: ['333', '222', 'clock', 'pyram', 'skewb'] },
    { key: 'blind', events: ['333bf', '444bf', '555bf', '333mbf'] },
  ]);
  assert.deepEqual(ratingPresets(['333', '222', '444', '333bf', '444bf']), [
    { key: 'regular', events: ['333', '222', '444'] },
  ]);
});

test('rating links preserve the search, country, page and canonical event order', () => {
  const filters = parseFilters('view=allEvents&scope=country&country=China&events=444,333,222&q=%E6%9D%8E&page=5&size=12');
  assert.deepEqual(filters, { view: 'allEvents', scope: 'country', country: 'China', events: ['333', '222', '444'], q: '李', page: 5, size: 12 });
  assert.deepEqual(parseFilters(serializeFilters(filters, 'list')), filters);
  assert.match(serializeFilters(filters, 'list'), /layout=list/);
  assert.equal(serializeFilters({ ...filters, view: 'groups' }).includes('events'), false);
});

test('invalid selections cannot create two-spoke charts or unbounded pages', () => {
  assert.equal(serializeFilters(parseFilters('view=oops&scope=country&page=-4&size=900')), '');
  for (const selection of ['333,222', '222,333,333', '333,222,unknown']) {
    assert.equal(parseFilters(`view=allEvents&events=${selection}`).events, undefined);
  }
  assert.equal(parseFilters('country=China&scope=world').country, undefined);
});
