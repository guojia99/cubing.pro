import type { RatingPB } from '@/services/cubing-pro/wca/types';
import type { Metric } from './ratingScores';

// Fixed training targets in centiseconds, independent of the current record.
// S− sits halfway between A+ and S in time. See docs/features/detail/wca-player-rating.md.
type Targets = readonly [s: number, aPlus: number, a: number, b: number];
const training: Record<string, Record<Metric, Targets>> = {
  '333':   { single: [800, 1000, 1150, 1650], average: [1000, 1200, 1400, 2000] },
  '222':   { single: [170, 250, 300, 450], average: [310, 400, 500, 650] },
  '444':   { single: [3000, 3600, 4200, 5500], average: [3300, 4000, 4600, 6000] },
  '555':   { single: [5500, 6500, 7500, 9500], average: [6000, 7000, 8000, 10500] },
  '666':   { single: [10800, 11800, 14000, 17500], average: [11500, 12500, 15000, 18500] },
  '777':   { single: [17000, 18000, 21000, 25500], average: [18000, 19000, 22500, 27000] },
  '333oh': { single: [1200, 1500, 1800, 2500], average: [1500, 1800, 2100, 3000] },
  minx:    { single: [4600, 5400, 6300, 8500], average: [5200, 6000, 7000, 9500] },
  pyram:   { single: [300, 450, 550, 750], average: [500, 700, 850, 1100] },
  skewb:   { single: [250, 380, 480, 700], average: [450, 600, 750, 1050] },
  clock:   { single: [480, 650, 800, 1100], average: [600, 800, 950, 1300] },
  sq1:     { single: [950, 1200, 1500, 2100], average: [1250, 1500, 1800, 2600] },
};

// These ranks decide the grade. Only the original time anchors affect Kinch points.
export const speedRankTiers = [
  { key: 'top10', rank: 10, score: 27, points: 26 },
  { key: 'top25', rank: 25, score: 26, points: null },
  { key: 'top50', rank: 50, score: 25, points: 25 },
] as const;
const worldTiers = [
  ...speedRankTiers,
  { key: 'top200', rank: 200, points: 23 },
  { key: 'top1000', rank: 1000, points: 22 },
] as const;
export const competitiveGate = { key: 's', points: 20 } as const;
const gates = [{ key: 'aPlus', points: 18 }, { key: 'sMinus', points: 19 }, competitiveGate] as const;
export const speedTiers = [
  { key: 'top3', rank: 3, points: 27 },
  ...worldTiers, ...[...gates].reverse(),
  { key: 'a', points: 17 }, { key: 'b', points: 14 },
] as const;
const pointTiers = speedTiers.filter(tier => tier.key !== 'top3' && tier.key !== 'top25');
type Cutoffs = Partial<Record<typeof speedTiers[number]['key'], number>>;

export function speedGrade(rank: number, regularScore: number) {
  const tier = speedRankTiers.find(tier => rank <= tier.rank);
  return tier?.score ?? Math.min(regularScore, 24);
}

export function trainingCutoffs(event: string, metric: Metric): Cutoffs {
  const targets = training[event]?.[metric];
  if (!targets) return {};
  const [s, aPlus, a, b] = targets;
  return { s, sMinus: (s + aPlus) / 2, aPlus, a, b };
}

export function speedCutoffs(event: string, metric: Metric, pb: Pick<RatingPB, 'world_best' | 'world_top_times'>): Cutoffs | null {
  const { world_best: record, world_top_times: times } = pb;
  if (!times || !record || !Number.isSafeInteger(times.top3) || times.top3 < record) return null;
  const result = trainingCutoffs(event, metric);
  if (result.s && times.top3 >= result.s) return null;
  // Ex is an average-only target. A top-three single still earns 27 raw points.
  if (metric === 'average') result.top3 = times.top3;
  let previous = times.top3;
  for (const { key } of worldTiers) {
    // Older snapshots have no top-25 target. A missing display time must not change points.
    if (key === 'top25') {
      const time = times.top25;
      if (time && Number.isSafeInteger(time) && time > times.top10 && time < times.top50 && (!result.s || time < result.s)) {
        result.top25 = time;
      }
      continue;
    }
    const time = times[key];
    if (!Number.isSafeInteger(time) || time <= previous) return null;
    // On smaller leaderboards a world cutoff may be slower than the fixed S target.
    if (!result.s || time < result.s) result[key] = time;
    previous = time;
  }
  return result;
}

export function speedScore(event: string, metric: Metric, pb: RatingPB) {
  const times = speedCutoffs(event, metric, pb);
  if (!times || !pb.world_top_times) return null;
  const { best } = pb;
  let fast = pb.world_top_times.top3, high = 27;
  if (best <= fast) return { times, points: high };
  for (const tier of pointTiers) {
    const slow = times[tier.key];
    if (!slow) continue;
    if (best <= slow) {
      // (K - Kslow) / (Kfast - Kslow), with the common WR cancelled.
      const progress = fast * (slow - best) / (best * (slow - fast));
      return { times, points: tier.points + (high - tier.points) * progress };
    }
    fast = slow;
    high = tier.points;
  }
  // Beyond the last target, K / Klast = last time / personal time.
  return { times, points: 2 + (high - 2) * fast / best };
}

// A fast single can help approach each gate, but the average must reach it too.
export function nextAverageGate(averagePoints: number) {
  return gates.find(gate => averagePoints < gate.points);
}
