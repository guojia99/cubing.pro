import type { EventRecords, WCACompetition, WCAResult } from '@/services/cubing-pro/wca/types';
import { eventOrder, roundSortOrder } from '../utils/events';

// Percentile ceilings in basis points. Compare integers before rounding for display.
export const gradeBands = [
  ['SSS', 1, 3, 5], ['SS', 10, 20, 50], ['S', 100, 200, 300],
  ['A', 500, 750, 1000], ['B', 1500, 2000, 2500], ['C', 3000, 4000, 5000],
  ['D', 5500, 6000, 6500], ['E', 7000, 7500, 8000], ['F', 9000, 9500, 10000],
] as const;
const levels = gradeBands.flatMap(([band, plus, middle, minus]) => [
  { grade: `${band}+`, band, limit: plus }, { grade: band, band, limit: middle },
  { grade: `${band}-`, band, limit: minus },
]);
export const maxScore = levels.length;
export const level = (score: number): (typeof levels)[number] | undefined => levels[maxScore - score];
export const groups = {
  cube3: ['333'], cube2: ['222'], big: ['444', '555', '666', '777'], oneHand: ['333oh'],
  blind: ['333bf', '444bf', '555bf', '333mbf'], fewest: ['333fm'],
  other: ['minx', 'pyram', 'skewb', 'clock', 'sq1'],
} as const;
export type Metric = 'single' | 'average';
type PB = Pick<NonNullable<EventRecords['single']>, 'best' | 'world_rank' | 'world_count'>;
type Records = Record<string, Partial<Record<Metric, PB | null>>>;
type Result = Pick<WCAResult, 'id' | 'competition_id' | 'competition_time' | 'event_id' | 'round_type_id' |
  'best' | 'average' | 'pos' | 'attempts'> & {
  regional_single_record?: string | null;
  regional_average_record?: string | null;
};
type Competition = Pick<WCACompetition, 'id' | 'start_date'>;

export function rankScore(rank: number, count?: number): number {
  if (rank === 1) return maxScore;
  if (!Number.isSafeInteger(rank) || rank <= 0 || !count || !Number.isSafeInteger(count) || rank > count) return 0;
  return maxScore - levels.findIndex(({ limit }) => rank * 10000 <= limit * count);
}

export function nextRank(score: number, count: number) {
  if (score >= maxScore) return 1;
  return Math.max(1, Math.floor(level(score + 1)!.limit * count / 10000));
}

function ratePB(event: string, metric: Metric, pb?: PB | null) {
  if (!pb || !(pb.best > 0)) return null;
  const { best, world_rank: rank, world_count: count } = pb;
  const score = rankScore(rank, count);
  const percentile = count && score && count >= rank ? 100 * rank / count : null;
  return { event, metric, best, rank, count, score, percentile };
}
export type RatedPB = NonNullable<ReturnType<typeof ratePB>>;

function rateEvent(event: string, records: Records) {
  const single = ratePB(event, 'single', records[event]?.single);
  const average = event === '333mbf' ? null : ratePB(event, 'average', records[event]?.average);
  // A PB without a usable leaderboard must not be treated as a missing event.
  // Keep integer tenths through the group sum, then round only the final grade.
  const tenths = single?.score === 0 || average?.score === 0 ? null
    : single && average ? 3 * single.score + 7 * average.score
    : 10 * (single?.score ?? average?.score ?? 0);
  return { event, single, average, tenths };
}

function rateGroups(events: Map<string, ReturnType<typeof rateEvent>>) {
  return Object.entries(groups).map(([key, ids]) => {
    const members = ids.map(id => events.get(id)!);
    const coverage = members.filter(item => item.single || item.average).length;
    const mean = members.some(item => item.tenths === null) ? null
      : members.reduce((sum, item) => sum + item.tenths!, 0) / (10 * members.length);
    const score = mean ? Math.max(1, Math.floor(mean)) : 0;
    return { key: key as keyof typeof groups, members, coverage, mean, score };
  });
}

function bestMetric(events: Map<string, ReturnType<typeof rateEvent>>, key: Metric) {
  let best: RatedPB | null = null;
  for (const item of events.values()) {
    const pb = item[key];
    if (pb && (!best || pb.score > best.score || (pb.score === best.score &&
      (pb.percentile ?? Infinity) < (best.percentile ?? Infinity)))) best = pb;
  }
  return { key, best, score: best?.score ?? 0 };
}

function ratioScore(value: number, target: number) {
  if (value >= target) return maxScore;
  return 1 + Math.floor((maxScore - 1) * Math.max(0, value) / target);
}

export const milestones = { activity: 24, experience: 100, honors: 100 } as const;
// A single new event, competition or point can skip several grades at once.
function wholeSteps(value: number, target: number, available: boolean, scale: (n: number) => number) {
  const scoreAt = (n: number) => ratioScore(scale(n), scale(target));
  const score = available ? scoreAt(value) : 0;
  let next = value;
  while (score && next < target && scoreAt(next) === score) next++;
  return { score, gap: next - value, nextScore: available ? scoreAt(next) : 0 };
}

function milestone<K extends keyof typeof milestones>(key: K, value: number, available: boolean) {
  return { key, value, ...wholeSteps(value, milestones[key], available, Math.log1p) };
}

function honorPoints(results: readonly Result[]) {
  let medals = 0, records = 0;
  for (const row of results) {
    if (['f', 'c', 'b'].includes(row.round_type_id) && row.best > 0 && row.pos >= 1 && row.pos <= 3) {
      medals += 4 - row.pos;
    }
    for (const code of [row.regional_single_record, row.regional_average_record]) {
      if (code === 'WR') records += 100;
      else if (code === 'NR') records += 5;
      else if (code && ['AsR', 'ER', 'NAR', 'OcR', 'SAR', 'AfR', 'CR'].includes(code)) records += 20;
    }
  }
  return { medals, records };
}

const DAY = 86400000;
function dateValue(date?: string) {
  const parts = date?.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  return parts ? Date.UTC(+parts[1], +parts[2] - 1, +parts[3]) : NaN;
}

function recentHistory(comps: readonly Competition[], results: readonly Result[], now: Date) {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const dates = new Map<string, number>();
  for (const { id, start_date } of comps) {
    const date = dateValue(start_date);
    if (date <= today) dates.set(id, date);
  }
  for (const row of results) {
    if (!dates.has(row.competition_id)) {
      const date = dateValue(row.competition_time);
      if (date <= today) dates.set(row.competition_id, date);
    }
  }
  const active = [...dates.values()].filter(date => today - date < 365 * DAY).length;
  const recent = results.filter(row => dates.has(row.competition_id)).sort((a, b) =>
    dates.get(b.competition_id)! - dates.get(a.competition_id)! ||
    b.competition_id.localeCompare(a.competition_id) ||
    (roundSortOrder[a.round_type_id] ?? 10) - (roundSortOrder[b.round_type_id] ?? 10) || b.id - a.id);
  return { dates, active, recent };
}

function stability(recent: readonly Result[]) {
  let successes = 0, attempts = 0;
  for (const row of recent) {
    const values = row.attempts ?? [];
    for (let i = values.length - 1; i >= 0 && attempts < 100; i--) {
      if (values[i] > 0) successes++;
      if (values[i] > 0 || values[i] === -1) attempts++;
    }
    if (attempts === 100) break;
  }
  const score = attempts < 20 ? 0 : ratioScore(10 * successes - 7 * attempts, 3 * attempts);
  return { key: 'stability' as const, successes, attempts, score };
}

function improvement(recent: readonly Result[]) {
  // Maps retain newest-first competition order, even when several rounds contribute.
  const samples = new Map(eventOrder.map(event => [event, {
    single: new Map<string, number>(), average: new Map<string, number>(),
  }]));
  for (const row of recent) {
    const sample = samples.get(row.event_id);
    if (!sample) continue;
    for (const key of ['single', 'average'] as const) {
      if (key === 'average' && row.event_id === '333mbf') continue;
      const value = key === 'single' ? row.best : row.average;
      const previous = sample[key].get(row.competition_id) ?? Infinity;
      if (value > 0 && value < previous) sample[key].set(row.competition_id, value);
    }
  }
  const trends = [];
  let points = 0;
  for (const [event, sample] of samples) {
    const metric: Metric = sample.average.size >= 6 ? 'average' : 'single';
    if (sample[metric].size < 6) continue;
    const values = [...sample[metric].values()].slice(0, 6);
    let wins = 0;
    for (const current of values.slice(0, 3)) {
      for (const previous of values.slice(3)) wins += current < previous ? 1 : current === previous ? 0.5 : 0;
    }
    trends.push({ event, metric, wins });
    points += wins;
  }
  const total = 9 * trends.length;
  return { key: 'improvement' as const, trends, points, total, score: total ? ratioScore(points, total) : 0 };
}

export function playerRating(records: Records, comps: readonly Competition[], results: readonly Result[],
  competitionCount: number, now = new Date()) {
  const events = new Map(eventOrder.map(event => [event, rateEvent(event, records)]));
  const covered = [...events.values()].filter(item => item.single || item.average).length;
  const { dates, active, recent } = recentHistory(comps, results, now);
  const career = competitionCount || dates.size;
  const { medals, records: recordPoints } = honorPoints(results);
  const overview = [
    bestMetric(events, 'single'), bestMetric(events, 'average'),
    { key: 'coverage' as const, covered, total: events.size, ...wholeSteps(covered, events.size, covered > 0, n => n) },
    stability(recent), improvement(recent),
    milestone('activity', active, dates.size > 0), milestone('experience', career, career > 0),
    { ...milestone('honors', medals + recordPoints, results.length > 0), medals, recordPoints },
  ];
  return { overview, groups: rateGroups(events) };
}

export type RatingAxis = ReturnType<typeof playerRating>['overview' | 'groups'][number];
