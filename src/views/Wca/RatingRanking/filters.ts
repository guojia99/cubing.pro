import type { RatingFilters } from '@/services/cubing-pro/wca/ratings';
import { groups, ratingEventIds } from '../PlayerComponents/ratingScores';

export const pageSizes = [12, 24, 48];
export type Layout = 'cards' | 'list';
export const minRatingEvents = 3;

const presetKeys = ['regular', 'other', 'big', 'short', 'blind'] as const;

export function ratingPresets(available: string[]) {
  // Match the picker's order even when the scoring group lists its members differently.
  return presetKeys.map(key => ({
    key,
    events: available.filter(event => groups[key].some(member => member === event)),
  })).filter(({ events }) => events.length >= minRatingEvents);
}

export function parseFilters(search: string): RatingFilters {
  const params = new URLSearchParams(search);
  const view = params.get('view');
  const country = params.get('scope') === 'country' ? params.get('country')?.trim() : undefined;
  const page = Number(params.get('page'));
  const size = Number(params.get('size'));
  const selected = new Set(params.get('events')?.split(','));
  const events = ratingEventIds.filter(event => selected.has(event));
  return {
    view: view === 'allEvents' || view === 'groups' ? view : 'overview',
    scope: country ? 'country' : 'world',
    country: country || undefined,
    events: view === 'allEvents' && events.length >= minRatingEvents ? events : undefined,
    q: params.get('q')?.trim().slice(0, 32) || undefined,
    page: Number.isInteger(page) && page >= 1 && page <= 1_000_000 ? page : 1,
    size: pageSizes.includes(size) ? size : 24,
  };
}

export function serializeFilters(filters: RatingFilters, layout: Layout = 'cards') {
  const params = new URLSearchParams();
  if (filters.view !== 'overview') params.set('view', filters.view);
  if (filters.scope === 'country' && filters.country) {
    params.set('scope', filters.scope);
    params.set('country', filters.country);
  }
  if (filters.view === 'allEvents' && filters.events?.length) params.set('events', filters.events.join(','));
  if (filters.q) params.set('q', filters.q);
  if (filters.page > 1) params.set('page', String(filters.page));
  if (filters.size !== 24) params.set('size', String(filters.size));
  if (layout === 'list') params.set('layout', layout);
  return params.toString();
}
