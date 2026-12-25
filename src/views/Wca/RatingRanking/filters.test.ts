import assert from 'node:assert/strict';
import test from 'node:test';
import { parseFilters, serializeFilters } from './filters';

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
