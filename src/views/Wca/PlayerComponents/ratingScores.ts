import type { RatingPB, WCACompetition, WCAResult } from '@/services/cubing-pro/wca/types';
import { eventOrder, roundSortOrder } from '../utils/events';
import { get333MBFResult } from '../utils/wca_results';
import { nextAverageGate, speedGrade, speedScore } from './speedScores';
import { DAY, eventConsistency, eventTrend } from './ratingTrends';

// Percentile ceilings in basis points. Compare integers before rounding for display.
export const gradeBands = [
  ['SSS', 1, 3, 6], ['SS', 12, 25, 50], ['S', 100, 200, 350],
  ['A', 500, 750, 1100], ['B', 1550, 2100, 2700], ['C', 3400, 4200, 5000],
  ['D', 5800, 6550, 7250], ['E', 7900, 8500, 9000], ['F', 9500, 9800, 10000],
] as const;
const levels = gradeBands.flatMap(([band, plus, middle, minus]) => [
  { grade: `${band}+`, band, limit: plus }, { grade: band, band, limit: middle },
  { grade: `${band}-`, band, limit: minus },
]);
export const maxScore = levels.length;
export const overallScale = 100;
export type RatingTotal = { points: number; score: number };

// Only the presentation uses integer points. Never round up into an unearned grade.
export function displayOverallPoints({ points, score }: RatingTotal) {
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

// Ex is an event distinction. Aggregates always use the regular 1..27 point scale.
export const exScore = maxScore + 1;
const ex = { grade: 'Ex', band: 'Ex' } as const;
export const level = (score: number): (typeof levels)[number] | typeof ex | undefined =>
  score === exScore ? ex : levels[maxScore - score];
export const ratingEventIds = [...new Set([...eventOrder, 'fto'])];
export const groups = {
  regular: ['222', '333', '444', '555', '666', '777', '333oh'],
  other: ['minx', 'pyram', 'skewb', 'clock', 'sq1'],
  short: ['222', '333', 'pyram', 'skewb', 'clock'],
  blind: ['333bf', '444bf', '555bf', '333mbf'], fewest: ['333fm'],
  cube3: ['333'], cube2: ['222'], big: ['444', '555', '666', '777'], oneHand: ['333oh'],
} as const;
export type Metric = 'single' | 'average';
export type RatingRanks = Record<string, Record<Metric, { rank: number; count: number; best?: number }>>;
export type RatingRecords = Record<string, Partial<Record<Metric, RatingPB | null>>>;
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

// Multi-blind PBs are encoded as DDTTTTTMM. Use net cubes plus the unused
// fraction of an hour, never a ratio of the raw encoded integers.
function multiBlindValue(best: number) {
  const { solved, attempted, seconds } = get333MBFResult(best);
  return 2 * solved - attempted + Math.max(0, 1 - seconds / 3600);
}

function kinchRatio(event: string, best: number, benchmark?: number) {
  if (!benchmark || benchmark <= 0) return null;
  const ratio = event === '333mbf' ? multiBlindValue(best) / multiBlindValue(benchmark) : benchmark / best;
  return Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : null;
}

export const worldWeights = { kinch: 60, rank: 35, percentile: 5 } as const;
export const fallbackKinchTarget = 0.8;

function fallbackKinchPoints(kinch: number) {
  return 2 + (maxScore - 2) * Math.min(1, kinch / fallbackKinchTarget);
}

// A tenfold change costs five points before weighting, independent of event population.
const placePoints = (place: number) => Math.max(2, maxScore - 5 * Math.log10(Math.max(1, place)));

// Comparable world placements in the Dec 2026 export anchor the two FMC scales.
// Between 20 and 22 mean moves, saving one move across three solves earns one point.
export const fewestMoveScale = [
  { average: 19, single: 16, points: 27 },
  { average: 20, single: 17, points: 26 },
  { average: 22, single: 19, points: 20 },
  { average: 25, single: 22, points: 17 },
  { average: 30, single: 25, points: 14 },
  { average: 35, single: 30, points: 12 },
  { average: 45, single: 40, points: 10 },
] as const;

export function fewestMovePoints(metric: Metric, best: number) {
  // WCA stores singles in moves and means in hundredths. Recover the integer
  // total first so e.g. 21.67 lands exactly at 21 points, even before flooring.
  const unit = metric === 'average' ? 3 : 1;
  const moves = metric === 'average' ? Math.round(best * 3 / 100) : best;
  if (moves <= fewestMoveScale[0][metric] * unit) return maxScore;
  for (let i = 1; i < fewestMoveScale.length; i++) {
    const start = fewestMoveScale[i - 1], end = fewestMoveScale[i];
    if (moves <= end[metric] * unit) {
      const distance = moves - start[metric] * unit;
      return start.points - distance * (start.points - end.points) / ((end[metric] - start[metric]) * unit);
    }
  }
  const last = fewestMoveScale[fewestMoveScale.length - 1];
  return Math.max(1, last.points - (moves - last[metric] * unit) / (10 * unit));
}

type BlindEvent = typeof groups.blind[number];
export const isBlind = (event: string): event is BlindEvent => groups.blind.some(id => id === event);

// Rounded shares of unique entrants with a PB (2026-12-23 WCA snapshot).
// Only used for exports without a usable distinct entrant count.
const blindShares: Record<BlindEvent, Record<Metric, number>> = {
  '333bf': { single: 0.60, average: 0.18 }, '444bf': { single: 0.59, average: 0.15 },
  '555bf': { single: 0.52, average: 0.10 }, '333mbf': { single: 0.63, average: 0 },
};

function blindCompletion(event: BlindEvent, metric: Metric, pb: RatingPB) {
  const { world_count: count, world_participants: total } = pb;
  const participants = count && Number.isSafeInteger(count) && count >= pb.world_rank &&
    total && Number.isSafeInteger(total) && total >= count ? total : null;
  const share = count && participants ? count / participants : blindShares[event][metric];
  // Even a very rare finish can only earn A+ on its own. Reserve S and above for performance.
  return { participants, floor: 2 + 16 * (1 - share) };
}

function blindPoints(rank: number, count: number | undefined, kinch: number | null, floor: number) {
  if (rank <= 3) return maxScore;
  // Absolute rank separates the leaders. The share of the field behind the
  // competitor tapers that credit to zero even for very small leaderboards.
  const relative = count && count >= rank ? (count - rank) / (count - 3) : 1;
  const placement = Math.max(0, 1 - Math.log10(rank / 3) / 5) * relative;
  const strength = kinch === null ? placement : 0.6 * placement + 0.4 * kinch;
  return floor + (maxScore - floor) * strength;
}

function performancePoints(onBoard: boolean, rank: number, percentileScore: number, kinchPoints: number | null) {
  if (rank === 1 || (!onBoard && rank <= 3)) return maxScore;
  // The percentile alone cannot replace a missing board benchmark.
  if (onBoard && kinchPoints === null) return 0;
  // Only the standard and board scales put the bottom 2% in F-.
  if (percentileScore === 1) return 1;
  if (kinchPoints === null && !percentileScore) return 0;
  const w = worldWeights;
  const percentileWeight = percentileScore ? w.percentile : 0;
  let sum = percentileWeight * percentileScore;
  let weight = percentileWeight;
  if (kinchPoints !== null) {
    const kinchWeight = onBoard ? 100 - w.percentile : w.kinch;
    sum += kinchWeight * kinchPoints;
    weight += kinchWeight;
  }
  if (!onBoard) {
    sum += w.rank * placePoints(rank / 10);
    weight += w.rank;
  }
  // Older API snapshots may lack one or more inputs. Normalize only available terms.
  return weight ? sum / weight : 0;
}

function ratePB(event: string, metric: Metric, pb: RatingPB | null | undefined, ranks?: RatingRanks) {
  if (!pb || !(pb.best > 0)) return null;
  const { best } = pb;
  const scoped = ranks?.[event]?.[metric];
  const rank = ranks ? scoped?.rank ?? 0 : pb.world_rank;
  const count = ranks ? scoped?.count ?? 0 : pb.world_count;
  const benchmark = rank === 1 ? best : ranks ? scoped?.best : pb.world_best;
  const kinch = kinchRatio(event, best, benchmark);
  const percentileScore = rankScore(rank, count);
  const percentile = count && percentileScore && count >= rank ? 100 * rank / count : null;
  const ranked = Number.isSafeInteger(rank) && rank > 0;
  const completion = ranked && !ranks && isBlind(event) ? blindCompletion(event, metric, pb) : null;
  const worldSpeed = ranked && !ranks && !isBlind(event) && event !== '333fm';
  const speed = worldSpeed && kinch !== null ? speedScore(event, metric, pb) : null;
  // A legacy snapshot can supply a world rank even when target times are missing.
  const speedRank = worldSpeed && (speed || (count ?? 0) >= 5000) ? rank : null;
  let points = 0;
  if (ranked) {
    if (completion) points = blindPoints(rank, count, kinch, completion.floor);
    else if (!ranks && event === '333fm') points = metric === 'single' && rank <= 3 ? maxScore : fewestMovePoints(metric, best);
    else if (speed) points = rank <= 3 ? maxScore : percentileScore === 1 ? 1 : speed.points;
    else {
      const kinchPoints = kinch === null ? null : ranks ? 2 + (maxScore - 2) * kinch : fallbackKinchPoints(kinch);
      points = performancePoints(!!ranks, rank, percentileScore, kinchPoints);
    }
  }
  const worldTop = points && Number.isSafeInteger(pb.world_rank) && pb.world_rank >= 1 && pb.world_rank <= 3 ? pb.world_rank : null;
  const exMetric = event === '333mbf' ? 'single' : 'average';
  const score = worldTop && metric === exMetric ? exScore
    : speedRank ? speedGrade(speedRank, compositeScore(points)) : compositeScore(points);
  return { event, metric, best, rank, count, benchmark, kinch, points, worldTop, score, percentile, completion, speed, speedRank };
}
export type RatedPB = NonNullable<ReturnType<typeof ratePB>>;

export function ratingRecord(records: RatingRecords | undefined, event: string) {
  return records?.[event] ?? (event === 'fto' ? records?.FTO : undefined);
}

function rateEvent(event: string, records: RatingRecords, ranks?: RatingRanks) {
  const record = ratingRecord(records, event);
  const single = ratePB(event, 'single', record?.single, ranks);
  const average = event === '333mbf' ? null : ratePB(event, 'average', record?.average, ranks);
  const both = single?.points && average?.points;
  // A first blind mean should never reduce the event score earned by the single.
  const protectSingle = !ranks && isBlind(event) && single && average && single.points > average.points;
  const singleWeight = isBlind(event) ? 70 : 30;
  const weights = protectSingle ? { single: 100, average: 0 }
    : both ? { single: singleWeight, average: 100 - singleWeight }
    : { single: single?.points ? 100 : 0, average: average?.points ? 100 : 0 };
  const limit = both && average.speed?.times.s ? nextAverageGate(average.points)?.points : undefined;
  const cappedSingle = limit && single && single.points > limit ? limit : null;
  const points = both && !protectSingle ? (weights.single * (cappedSingle ?? single.points) + weights.average * average.points) / 100
    : single?.points || average?.points || 0;
  // With both PBs the average alone decides the top speed grades, including ties.
  // Keep the 30/70 score intact for the radius, group means and overall rating.
  const primary = average?.points ? average : single;
  const score = primary?.score === exScore ? exScore
    : primary?.speedRank ? speedGrade(primary.speedRank, compositeScore(points)) : compositeScore(points);
  return { event, world: !ranks, single, average, weights, cappedSingle, points, score };
}

type Events = Map<string, ReturnType<typeof rateEvent>>;

function compositeScore(points: number) {
  return points > 0 ? Math.max(1, Math.floor(points)) : 0;
}

// Keep every axis in the denominator. Use raw points even for groups with an Ex grade.
function meanRating(axes: readonly { points: number | null }[]): RatingTotal {
  const points = axes.reduce((sum, axis) => sum + (axis.points ?? 0), 0) / axes.length;
  return { points, score: compositeScore(points) };
}

function weightedGrade(weighted: number, ceiling: number) {
  const score = compositeScore(weighted);
  const needsEvent = score > 0 && score < maxScore && score === compositeScore(ceiling);
  return { weighted, score, needsEvent };
}

export const blindBestWeight = 60;

function blindGroupPoints(best: number, mean: number) {
  return (blindBestWeight * best + (100 - blindBestWeight) * mean) / 100;
}

function rateGroups(events: Events, onBoard: boolean) {
  return Object.entries(groups).map(([key, ids]) => {
    const members = ids.map(id => events.get(id)!);
    const coverage = members.filter(item => item.single || item.average).length;
    const mean = members.some(item => (item.single || item.average) && !item.points) ? null
      : members.reduce((sum, item) => sum + item.points, 0) / members.length;
    // A perfect specialist can reach A+ (18.9). Filling another slot can only
    // add points, and reaching S requires a second blind event.
    const strongest = !onBoard && key === 'blind' && mean
      ? members.reduce((best, item) => item.points > best.points ? item : best) : null;
    const points = strongest && mean !== null ? blindGroupPoints(strongest.points, mean) : mean;
    const score = members.length === 1 ? members[0].score : compositeScore(points ?? 0);
    const needsEvent = !!strongest && coverage < members.length &&
      score === compositeScore(blindGroupPoints(maxScore, maxScore * coverage / members.length));
    return { key: key as keyof typeof groups, members, coverage, mean, strongest, points, score, needsEvent };
  });
}

export const topWeights = [30, 20, 10] as const;
export const meanWeight = 100 - topWeights.reduce((sum, weight) => sum + weight, 0);
export const breadthWeight = 40;

function rateMetric(events: Events, key: Metric) {
  const pbs = [...events.values()].map(item => item[key]).filter(pb => pb !== null)
    .sort((a, b) => b.points - a.points || (a.percentile ?? Infinity) - (b.percentile ?? Infinity));
  const rated = pbs.filter(pb => pb.points > 0);
  const sum = rated.reduce((total, pb) => total + pb.points, 0);
  const count = rated.length;
  // Missing top slots stay empty. All ranked events, including the leaders, share the mean weight.
  const top = topWeights.reduce((total, weight, i) => total + weight * (rated[i]?.points ?? 0), 0);
  // Divide once so an exact grade boundary cannot be rounded down by floating-point addition.
  const weighted = count ? (top * count + meanWeight * sum) / (100 * count) : 0;
  const availableWeight = topWeights.slice(0, count).reduce((sum, weight) => sum + weight, meanWeight);
  return { key, pbs, count, mean: count ? sum / count : 0, ...weightedGrade(weighted, maxScore * availableWeight / 100) };
}

function allRound(events: Events) {
  const entries = [...events.values()];
  const covered = entries.filter(item => item.single || item.average).length;
  const ranked = entries.filter(item => item.points > 0);
  const count = ranked.length;
  const sum = ranked.reduce((total, item) => total + item.points, 0);
  // Award breadth for every valid PB, but never extrapolate a single leaderboard to unranked events.
  const mean = count ? sum / count : 0;
  const breadth = breadthWeight * maxScore * covered;
  const pointsAt = (points: number) => (breadth + (100 - breadthWeight) * points) / (100 * events.size);
  return { key: 'coverage' as const, entries, covered, total: events.size, count, mean,
    ...weightedGrade(count ? pointsAt(sum) : 0, pointsAt(count * maxScore)) };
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
  const samples = new Map(ratingEventIds.map(event => [event, { attempts: 0, competitions: new Map<string, number[]>() }]));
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
  const samples = new Map(ratingEventIds.map(event => [event, {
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

// Anchor rolling activity and trend windows to the UTC date of the WCA export.
export function ratingDate(asOf?: string, fallback = new Date()) {
  if (asOf && /^\d{4}-\d{2}-\d{2}$/.test(asOf)) {
    const date = new Date(`${asOf}T00:00:00Z`);
    if (Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === asOf) return date;
  }
  return new Date(Date.UTC(fallback.getUTCFullYear(), fallback.getUTCMonth(), fallback.getUTCDate()));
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
export function rateRecords(records: RatingRecords, history: ReturnType<typeof ratingHistory>, ranks?: RatingRanks) {
  // Groups may overlap. The all-events score counts each event exactly once,
  // keeping an empty FTO spoke without reducing anyone's current score.
  const allEvents = ratingEventIds.map(event => ({ ...rateEvent(event, records, ranks), key: `event-${event}` as const }));
  const events = new Map(allEvents.filter(item => item.event !== 'fto' || item.single || item.average)
    .map(item => [item.event, item]));
  const coverage = allRound(events);
  const overview = [rateMetric(events, 'single'), rateMetric(events, 'average'), coverage, ...history];
  const groupRatings = rateGroups(events, !!ranks);
  return {
    overview, overall: rateOverall(overview),
    groups: groupRatings, groupOverall: meanRating(groupRatings),
    allEvents, eventOverall: { ...meanRating(coverage.entries), count: coverage.count, total: coverage.total },
  };
}

export function playerRating(records: RatingRecords, comps: readonly Competition[], results: readonly Result[],
  competitionCount: number, now = new Date()) {
  return rateRecords(records, ratingHistory(comps, results, competitionCount, now));
}

export type RatingReport = ReturnType<typeof playerRating>;
export type OverallRating = ReturnType<typeof rateOverall>;
export type RatingAxis = ReturnType<typeof playerRating>['overview' | 'groups' | 'allEvents'][number];

// Keep fractional progress visible between grade thresholds on the plot and bars.
export function plotRadius(score: number, points: number) {
  if (!score) return 0;
  return score === exScore ? 108 : 100 * points / maxScore;
}

export function ratingRadius(axis: RatingAxis) {
  const points = 'event' in axis || 'members' in axis ? axis.points ?? 0
    : 'weighted' in axis ? axis.weighted : axis.score;
  return plotRadius(axis.score, points);
}
