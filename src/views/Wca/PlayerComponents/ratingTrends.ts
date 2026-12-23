import { get333MBFResult } from '../utils/wca_results';

export const DAY = 86400000;
export const curveLimits = { minimum: 5, tolerance: 0.05, cap: 0.35, competitionWeight: 0.7 } as const;
export const trendLimits = { days: 14, periods: 6, recentPeriods: 4, longWeight: 0.8, cap: 0.2 } as const;

// Only called with non-empty, disposable arrays.
function median(values: number[]) {
  values.sort((a, b) => a - b);
  const mid = Math.floor(values.length / 2);
  return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
}

// Time and move count are lower-is-better. Multi-blind is scored by net cubes,
// without interpreting the encoded time and tie-break digits as a duration.
function performance(event: string, value: number) {
  if (event !== '333mbf') return value;
  const { solved, attempted } = get333MBFResult(value);
  return 2 * solved - attempted;
}

function consistency(series: number[]) {
  if (series.length < curveLimits.minimum) return null;
  let loss = 0;
  for (let i = 0; i < series.length; i++) {
    // Exclude the point itself. The moving median follows gradual changes in pace,
    // while a single bad solve neither moves the baseline nor has unlimited cost.
    const neighbors = series.slice(Math.max(0, i - 4), i).concat(series.slice(i + 1, i + 5));
    const center = median(neighbors);
    const deviation = Math.abs(series[i] - center) / Math.max(1, center);
    const { tolerance, cap } = curveLimits;
    loss += Math.max(0, Math.min(1, (deviation - tolerance) / (cap - tolerance)));
  }
  return 1 - loss / series.length;
}

export function eventConsistency(event: string, competitions: Map<string, number[]>) {
  const solves = [];
  const centers = [];
  for (const values of competitions.values()) {
    const results = values.map(value => performance(event, value));
    solves.push(...results);
    centers.push(median(results));
  }
  const singles = consistency(solves);
  const across = consistency(centers);
  const weight = curveLimits.competitionWeight;
  const curve = across === null || singles === null ? singles : across * weight + singles * (1 - weight);
  return { successes: solves.length, singles, across, curve };
}

type Period = { date: number; value: number };

// Each event and metric has its own newest-first competition map. A period is
// anchored at its latest date, so weekly competitions cannot chain indefinitely.
function periodsFor(event: string, best: Map<string, number>, dates: Map<string, number>) {
  const periods: Period[] = [];
  let anchor = Infinity;
  let values: number[] = [];
  for (const [id, value] of best) {
    const date = dates.get(id)!;
    if (anchor - date > trendLimits.days * DAY) {
      if (values.length) periods.push({ date: anchor, value: median(values) });
      anchor = date;
      values = [];
    }
    values.push(performance(event, value));
  }
  if (values.length) periods.push({ date: anchor, value: median(values) });
  return periods;
}

function relativeChange(event: string, periods: Period[]) {
  // Theil–Sen slope per elapsed day. Scale by a typical result for this event,
  // measuring one year of change at most (never extrapolate a short history).
  const slopes: number[] = [];
  for (let i = 0; i < periods.length; i++) {
    const newer = periods[i];
    for (let j = i + 1; j < periods.length; j++) {
      const older = periods[j];
      slopes.push((older.value - newer.value) / ((newer.date - older.date) / DAY));
    }
  }
  const span = (periods[0].date - periods[periods.length - 1].date) / DAY;
  const center = Math.max(1, median(periods.map(p => p.value)));
  return (event === '333mbf' ? -1 : 1) * median(slopes) * Math.min(365, span) / center;
}

function changeRate(change: number) {
  return Math.max(0, Math.min(1, 0.5 + change / (2 * trendLimits.cap)));
}

export function eventTrend(event: string, sample: { single: Map<string, number>; average: Map<string, number> },
  dates: Map<string, number>, today: number) {
  const averages = periodsFor(event, sample.average, dates);
  const metric: 'average' | 'single' = averages.length >= trendLimits.periods ? 'average' : 'single';
  const periods = metric === 'average' ? averages : periodsFor(event, sample.single, dates);
  if (periods.length < trendLimits.periods) return null;
  const recent = periods.filter(p => today - p.date < 365 * DAY);
  const longChange = relativeChange(event, periods);
  const recentChange = recent.length >= trendLimits.recentPeriods ? relativeChange(event, recent) : null;
  const longRate = changeRate(longChange);
  // Bound each horizon separately so even a huge recent swing has a limited vote.
  const rate = recentChange === null ? longRate
    : longRate * trendLimits.longWeight + changeRate(recentChange) * (1 - trendLimits.longWeight);
  return { event, metric, periods: periods.length, recentPeriods: recent.length, longChange, recentChange, rate };
}
