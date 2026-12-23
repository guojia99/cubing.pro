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
  // The overview can use a lone ranked result. Groups require a leaderboard for every PB.
  const strengthTenths = single?.score && average?.score ? 3 * single.score + 7 * average.score
    : 10 * (single?.score || average?.score || 0);
  const tenths = single?.score === 0 || average?.score === 0 ? null : strengthTenths;
  return { event, single, average, tenths, strengthTenths };
}

type Events = Map<string, ReturnType<typeof rateEvent>>;

function compositeScore(points: number) {
  return points > 0 ? Math.max(1, Math.floor(points)) : 0;
}

function weightedGrade(weighted: number, ceiling: number) {
  const score = compositeScore(weighted);
  const needsEvent = score > 0 && score < maxScore && score === compositeScore(ceiling);
  return { weighted, score, needsEvent };
}

function rateGroups(events: Events) {
  return Object.entries(groups).map(([key, ids]) => {
    const members = ids.map(id => events.get(id)!);
    const coverage = members.filter(item => item.single || item.average).length;
    const mean = members.some(item => item.tenths === null) ? null
      : members.reduce((sum, item) => sum + item.tenths!, 0) / (10 * members.length);
    const score = compositeScore(mean ?? 0);
    return { key: key as keyof typeof groups, members, coverage, mean, score };
  });
}

export const topWeights = [30, 20, 10] as const;
export const meanWeight = 100 - topWeights.reduce((sum, weight) => sum + weight, 0);
export const breadthWeight = 40;

function rateMetric(events: Events, key: Metric) {
  const pbs = [...events.values()].map(item => item[key]).filter(pb => pb !== null)
    .sort((a, b) => b.score - a.score || (a.percentile ?? Infinity) - (b.percentile ?? Infinity));
  const rated = pbs.filter(pb => pb.score > 0);
  const sum = rated.reduce((total, pb) => total + pb.score, 0);
  const count = rated.length;
  // Missing top slots stay empty. All ranked events, including the leaders, share the mean weight.
  const top = topWeights.reduce((total, weight, i) => total + weight * (rated[i]?.score ?? 0), 0);
  // Divide once so an exact grade boundary cannot be rounded down by floating-point addition.
  const weighted = count ? (top * count + meanWeight * sum) / (100 * count) : 0;
  const availableWeight = topWeights.slice(0, count).reduce((sum, weight) => sum + weight, meanWeight);
  return { key, pbs, count, mean: count ? sum / count : 0, ...weightedGrade(weighted, maxScore * availableWeight / 100) };
}

function allRound(events: Events) {
  const entries = [...events.values()];
  const covered = entries.filter(item => item.single || item.average).length;
  const ranked = entries.filter(item => item.strengthTenths > 0);
  const count = ranked.length;
  const sum = ranked.reduce((total, item) => total + item.strengthTenths, 0);
  // Award breadth for every valid PB, but never extrapolate a single leaderboard to unranked events.
  const mean = count ? sum / (10 * count) : 0;
  const breadth = breadthWeight * maxScore * 10 * covered;
  const pointsAt = (tenths: number) => (breadth + (100 - breadthWeight) * tenths) / (1000 * events.size);
  return { key: 'coverage' as const, entries, covered, total: events.size, count, mean,
    ...weightedGrade(count ? pointsAt(sum) : 0, pointsAt(count * maxScore * 10)) };
}

function ratioScore(value: number, target: number) {
  if (value >= target) return maxScore;
  return 1 + Math.floor((maxScore - 1) * Math.max(0, value) / target);
}

export const milestones = { activity: 24, experience: 100, honors: 100 } as const;
// A single competition or point can skip several grades at once.
function milestone<K extends keyof typeof milestones>(key: K, value: number, available: boolean) {
  const target = milestones[key];
  const scoreAt = (n: number) => ratioScore(Math.sqrt(n / target), 1);
  const score = available ? scoreAt(value) : 0;
  let next = value;
  while (score && next < target && scoreAt(next) === score) next++;
  return { key, value, score, gap: next - value, nextScore: available ? scoreAt(next) : 0 };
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

export const sampleSize = 20;

function stability(recent: readonly Result[]) {
  const samples = new Map(eventOrder.map(event => [event, { event, attempts: 0, successes: 0 }]));
  for (const row of recent) {
    const sample = samples.get(row.event_id);
    if (!sample || sample.attempts >= sampleSize) continue;
    const values = row.attempts ?? [];
    for (let i = values.length - 1; i >= 0 && sample.attempts < sampleSize; i--) {
      if (values[i] > 0) sample.successes++;
      if (values[i] > 0 || values[i] === -1) sample.attempts++;
    }
  }
  const breakdown = [...samples.values()].filter(sample => sample.attempts > 0);
  const successes = breakdown.reduce((sum, sample) => sum + sample.successes, 0);
  const attempts = breakdown.reduce((sum, sample) => sum + sample.attempts, 0);
  const score = attempts < sampleSize ? 0 : ratioScore(successes ** 2, attempts ** 2);
  return { key: 'stability' as const, successes, attempts, breakdown, score };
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
  // Until three events have enough history, give empty slots a neutral (tied) result.
  const total = 9 * trends.length;
  const neutral = 9 * Math.max(0, 3 - trends.length);
  const adjusted = points + neutral / 2;
  const rate = adjusted / (total + neutral);
  const score = total ? ratioScore(adjusted, total + neutral) : 0;
  const needsEvent = neutral > 0 && score === ratioScore(total + neutral / 2, total + neutral);
  return { key: 'improvement' as const, trends, points, total, rate, score, needsEvent };
}

export function playerRating(records: Records, comps: readonly Competition[], results: readonly Result[],
  competitionCount: number, now = new Date()) {
  const events = new Map(eventOrder.map(event => [event, rateEvent(event, records)]));
  const { dates, active, recent } = recentHistory(comps, results, now);
  const career = competitionCount || dates.size;
  const { medals, records: recordPoints } = honorPoints(results);
  const overview = [
    rateMetric(events, 'single'), rateMetric(events, 'average'), allRound(events),
    stability(recent), improvement(recent),
    milestone('activity', active, dates.size > 0), milestone('experience', career, career > 0),
    { ...milestone('honors', medals + recordPoints, results.length > 0), medals, recordPoints },
  ];
  return { overview, groups: rateGroups(events) };
}

export type RatingAxis = ReturnType<typeof playerRating>['overview' | 'groups'][number];
