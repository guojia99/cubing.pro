import type { EventRecords, WCACompetition, WCAResult } from '@/services/cubing-pro/wca/types';
import { eventOrder, roundSortOrder } from '../utils/events';
import { DAY, eventConsistency, eventTrend } from './ratingTrends';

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
export const overallScale = 100;

// Only the presentation uses integer points. Never round up into an unearned grade.
export function displayOverallPoints({ points, score }: Pick<OverallRating, 'points' | 'score'>) {
  return Math.min(Math.round(points * overallScale), (score + 1) * overallScale - 1);
}

export function displayOverallBreakdown(overall: OverallRating) {
  const rows = overall.rows.map(({ key, score, points, weight }) => {
    const share = overall.score && points !== null ? weight / overall.weight : null;
    const exact = (points ?? 0) * (share ?? 0) * overallScale;
    return { key, score, share, points: points === null ? null : displayOverallPoints({ points, score }),
      weighted: share === null ? null : Math.floor(exact), remainder: exact % 1 };
  });
  // Allocate the last whole points by largest remainder so the visible rows add up to the visible total.
  const remaining = displayOverallPoints(overall) - rows.reduce((sum, row) => sum + (row.weighted ?? 0), 0);
  const byRemainder = [...rows].sort((a, b) => b.remainder - a.remainder);
  for (const row of byRemainder.slice(0, remaining)) {
    if (row.weighted !== null) row.weighted++;
  }
  return rows;
}

export const level = (score: number): (typeof levels)[number] | undefined => levels[maxScore - score];
export const groups = {
  cube3: ['333'], cube2: ['222'], big: ['444', '555', '666', '777'], oneHand: ['333oh'],
  blind: ['333bf', '444bf', '555bf', '333mbf'], fewest: ['333fm'],
  other: ['minx', 'pyram', 'skewb', 'clock', 'sq1'],
} as const;
export type Metric = 'single' | 'average';
export type RatingRanks = Record<string, Record<Metric, { rank: number; count: number }>>;
type PB = Pick<NonNullable<EventRecords['single']>, 'best' | 'world_rank' | 'world_count'>;
type Records = Record<string, Partial<Record<Metric, PB | null>>>;
type Result = Pick<WCAResult, 'id' | 'competition_id' | 'competition_time' | 'event_id' | 'round_type_id' |
  'best' | 'average' | 'pos' | 'attempts'> & {
  regional_single_record?: string | null;
  regional_average_record?: string | null;
};
type Competition = Pick<WCACompetition, 'id' | 'start_date' | 'championship_types'> & Partial<Pick<WCACompetition, 'name'>>;

export function rankScore(rank: number, count?: number): number {
  if (rank === 1) return maxScore;
  if (!Number.isSafeInteger(rank) || rank <= 0 || !count || !Number.isSafeInteger(count) || rank > count) return 0;
  return maxScore - levels.findIndex(({ limit }) => rank * 10000 <= limit * count);
}

function ratePB(event: string, metric: Metric, pb: PB | null | undefined, ranks?: RatingRanks) {
  if (!pb || !(pb.best > 0)) return null;
  const { best } = pb;
  // A PB missing from a scoped leaderboard must never inherit its world rank.
  const { rank, count } = ranks ? ranks[event]?.[metric] ?? { rank: 0, count: 0 }
    : { rank: pb.world_rank, count: pb.world_count };
  const score = rankScore(rank, count);
  const percentile = count && score && count >= rank ? 100 * rank / count : null;
  return { event, metric, best, rank, count, score, percentile };
}
export type RatedPB = NonNullable<ReturnType<typeof ratePB>>;

function rateEvent(event: string, records: Records, ranks?: RatingRanks) {
  const single = ratePB(event, 'single', records[event]?.single, ranks);
  const average = event === '333mbf' ? null : ratePB(event, 'average', records[event]?.average, ranks);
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

function ratioPoints(rate: number) {
  return 1 + (maxScore - 1) * Math.min(1, Math.max(0, rate));
}

const ratioScore = (rate: number) => Math.floor(ratioPoints(rate));

export const milestones = { activity: 24, honors: 100 } as const;
// A single competition or point can skip several grades at once.
function milestone<K extends keyof typeof milestones>(key: K, value: number, available: boolean) {
  const target = milestones[key];
  const rateAt = (n: number) => Math.min(1, Math.sqrt(n / target));
  const scoreAt = (n: number) => ratioScore(rateAt(n));
  const score = available ? scoreAt(value) : 0;
  let next = value;
  while (score && next < target && scoreAt(next) === score) next++;
  return { key, value, rate: rateAt(value), score, gap: next - value, nextScore: available ? scoreAt(next) : 0 };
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
  return { dates, active, recent, today };
}

export const sampleSize = 20;

function stability(recent: readonly Result[]) {
  const samples = new Map(eventOrder.map(event => [event, { attempts: 0, competitions: new Map<string, number[]>() }]));
  for (const row of recent) {
    const sample = samples.get(row.event_id);
    if (!sample) continue;
    const values = row.attempts ?? [];
    for (let i = values.length - 1; i >= 0; i--) {
      if (values[i] > 0) {
        const solves = sample.competitions.get(row.competition_id) ?? [];
        solves.push(values[i]);
        sample.competitions.set(row.competition_id, solves);
      }
      if (values[i] > 0 || values[i] === -1) sample.attempts++;
    }
  }
  // Use the complete series, but limit each event's influence on both means.
  const breakdown = [];
  let attempts = 0, successes = 0, completionSum = 0, completionWeight = 0, curveSum = 0, curveWeight = 0;
  for (const [event, sample] of samples) {
    if (!sample.attempts) continue;
    const stats = eventConsistency(event, sample.competitions);
    breakdown.push({ event, attempts: sample.attempts, ...stats });
    attempts += sample.attempts;
    successes += stats.successes;
    const weight = Math.min(sampleSize, sample.attempts);
    completionSum += weight * stats.successes / sample.attempts;
    completionWeight += weight;
    if (stats.curve !== null) {
      const solvedWeight = Math.min(sampleSize, stats.successes);
      curveSum += solvedWeight * stats.curve;
      curveWeight += solvedWeight;
    }
  }
  const completion = completionWeight ? completionSum / completionWeight : 0;
  const curve = curveWeight ? curveSum / curveWeight : null;
  const rate = (curve ?? 0) * completion;
  const score = attempts >= sampleSize && (curve !== null || !successes) ? ratioScore(rate) : 0;
  return { key: 'stability' as const, successes, attempts, breakdown, completion, curve, rate, score };
}

function improvement(recent: readonly Result[], dates: Map<string, number>, today: number) {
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
  for (const [event, sample] of samples) {
    const trend = eventTrend(event, sample, dates, today);
    if (trend) trends.push(trend);
  }
  // Until three events have enough history, give empty slots a neutral trend.
  const neutral = Math.max(0, 3 - trends.length);
  const total = trends.length + neutral;
  const rate = (trends.reduce((sum, trend) => sum + trend.rate, 0) + neutral / 2) / total;
  const score = trends.length ? ratioScore(rate) : 0;
  const needsEvent = neutral > 0 && score === ratioScore((trends.length + neutral / 2) / total);
  return { key: 'improvement' as const, trends, rate, score, needsEvent };
}

export const experienceTargets = { career: 100, majors: 20, careerWeight: 0.8 } as const;
export const championshipPoints = { world: 4, continent: 2, country: 1 } as const;
type Tier = keyof typeof championshipPoints;

function experience(comps: readonly Competition[], dates: Map<string, number>, value: number) {
  const majors = new Map<string, { name: string; tier: Tier }>();
  let hasData = false;
  for (const { id, name, championship_types: types } of comps) {
    if (!dates.has(id) || !types) continue;
    hasData = true;
    for (const type of types) {
      if (!type) continue;
      // Same WCA categories as the Grand Slam ranking, including greater_china.
      const tier = type === 'world' ? 'world' : type.startsWith('_') ? 'continent' : 'country';
      const previous = majors.get(id);
      if (!previous || championshipPoints[tier] > championshipPoints[previous.tier]) {
        majors.set(id, { name: name || id, tier });
      }
    }
  }
  const championships = [...majors].map(([id, item]) => ({ id, ...item }))
    .sort((a, b) => dates.get(b.id)! - dates.get(a.id)!);
  const points = championships.reduce((sum, item) => sum + championshipPoints[item.tier], 0);
  const { career, majors: target, careerWeight } = experienceTargets;
  const attendance = Math.min(1, Math.sqrt(value / career));
  const majorRate = Math.min(1, Math.sqrt(points / target));
  // Older API responses lack this information. Preserve the attendance-only grade
  // in that case, rather than claiming the player has attended zero championships.
  const rate = hasData ? attendance * careerWeight + majorRate * (1 - careerWeight) : attendance;
  return { key: 'experience' as const, value, championships, hasData, points, rate, score: value ? ratioScore(rate) : 0 };
}

export const overallWeights = {
  single: 20, average: 25, coverage: 15, stability: 10, improvement: 10, activity: 5, experience: 10, honors: 5,
} as const;

type OverallInput = { key: keyof typeof overallWeights; score: number } & ({ weighted: number } | { rate: number });

function rateOverall(overview: readonly OverallInput[]) {
  // Keep fractional points until the final grade. A missing grade carries no weight, but F- still counts.
  const rows = overview.map(axis => ({
    key: axis.key, score: axis.score, weight: overallWeights[axis.key],
    points: !axis.score ? null : 'weighted' in axis ? axis.weighted : ratioPoints(axis.rate),
  }));
  const hasPB = rows.some(row => (row.key === 'single' || row.key === 'average') && row.score);
  const weight = rows.reduce((sum, row) => sum + (row.score ? row.weight : 0), 0);
  const sum = rows.reduce((total, row) => total + (row.points ?? 0) * row.weight, 0);
  const points = hasPB ? sum / weight : 0;
  return { rows, weight, points, score: compositeScore(points) };
}

export function ratingHistory(comps: readonly Competition[], results: readonly Result[], competitionCount: number, now = new Date()) {
  const { dates, active, recent, today } = recentHistory(comps, results, now);
  const career = competitionCount || dates.size;
  const { medals, records: recordPoints } = honorPoints(results);
  return [
    stability(recent), improvement(recent, dates, today),
    milestone('activity', active, dates.size > 0), experience(comps, dates, career),
    { ...milestone('honors', medals + recordPoints, results.length > 0), medals, recordPoints },
  ];
}

// Reuse the five history axes across comparison scopes, without retaining raw results for every card.
export function rateRecords(records: Records, history: ReturnType<typeof ratingHistory>, ranks?: RatingRanks) {
  const events = new Map(eventOrder.map(event => [event, rateEvent(event, records, ranks)]));
  const overview = [rateMetric(events, 'single'), rateMetric(events, 'average'), allRound(events), ...history];
  return { overall: rateOverall(overview), overview, groups: rateGroups(events) };
}

export function playerRating(records: Records, comps: readonly Competition[], results: readonly Result[],
  competitionCount: number, now = new Date()) {
  return rateRecords(records, ratingHistory(comps, results, competitionCount, now));
}

export type RatingReport = ReturnType<typeof playerRating>;
export type OverallRating = ReturnType<typeof rateOverall>;
export type RatingAxis = ReturnType<typeof playerRating>['overview' | 'groups'][number];
