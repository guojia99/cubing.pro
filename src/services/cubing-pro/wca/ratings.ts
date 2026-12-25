import { Request } from '@/services/cubing-pro/request';
import type { RatingView } from '@/views/Wca/PlayerComponents/PlayerRating';
import type { RatingReport, RatingTotal } from '@/views/Wca/PlayerComponents/ratingScores';

export type RatingFilters = {
  view: RatingView;
  scope: 'country' | 'world';
  country?: string;
  events?: string[];
  q?: string;
  page: number;
  size: number;
};

export type RatingStatus = {
  status: 'pending' | 'building' | 'ready' | 'failed';
  as_of: string;
  pending_as_of?: string;
  score_version: string;
  available_events: string[];
  row_count: number;
  built_at?: string;
};

type Axis<Key extends string> = RatingTotal & { key: Key };
export type RatingRow = RatingTotal & {
  rank: number;
  wca_id: string;
  name: string;
  country_id: string;
  country_iso2: string;
  grade: string;
  display_points: number;
  breakdown: {
    overview: Axis<RatingReport['overview'][number]['key']>[];
    groups: Axis<RatingReport['groups'][number]['key']>[];
    events: Axis<string>[];
  };
};
export type RatingPage = RatingStatus & RatingFilters & { total: number; data: RatingRow[] };

export async function getRatingRankings(filters: RatingFilters, signal: AbortSignal) {
  const params = { ...filters, events: filters.events?.join(',') };
  const response = await Request.get<RatingPage>('/wca/ranks/ratings', { params, signal });
  return response.data;
}
