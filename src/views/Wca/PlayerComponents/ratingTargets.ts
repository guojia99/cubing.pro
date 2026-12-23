import type { RatingTargets } from '@/services/cubing-pro/wca/types';
import { get333MBFResult } from '../utils/wca_results';
import { exScore, fewestMovePoints, fewestMoveScale, isBlind, maxScore, type Metric, type RatingReport } from './ratingScores';
import { competitiveGate, speedCutoffs, speedTiers, trainingCutoffs } from './speedScores';

export type TargetEvent = Pick<RatingReport['allEvents'][number], 'event' | 'single' | 'average'>;
type PointTargets = Partial<Record<number, number>>;
type TargetRow = {
  score: number;
  points: number | null;
  rank?: 3 | 10 | 25 | 50 | 200 | 1000;
  single?: number | 'valid';
  average?: number | 'valid';
};

// A dated reference for player APIs predating rating_targets. Never mix two
// exports within one event or feed these display values back into scoring.
const referenceTargets: Record<string, Partial<Record<Metric, PointTargets>>> = {
  '333fm': { single: { 27: 16 }, average: { 28: 1967 } },
  '333bf': {
    single: {
      8: 155900, 9: 36647, 10: 22292, 11: 15624, 12: 11383, 13: 8423, 14: 6298,
      15: 4842, 16: 3807, 17: 3070, 18: 2544, 19: 2197, 20: 1959, 21: 1749,
      22: 1613, 23: 1525, 24: 1415, 25: 1329, 26: 1279, 27: 1271,
    },
    average: {
      15: 78400, 16: 19493, 17: 12687, 18: 8828, 19: 6175, 20: 4403, 21: 3234,
      22: 2587, 23: 2190, 24: 1915, 25: 1704, 26: 1571, 28: 1505,
    },
  },
  '333mbf': {
    single: {
      7: 990360603, 8: 990241403, 9: 980071501, 10: 970059300, 11: 950328401, 12: 940138000, 13: 920170000,
      14: 890353702, 15: 870294701, 16: 840309702, 17: 800349601, 18: 760360007, 19: 730317703, 20: 680354800,
      21: 640351402, 22: 600334505, 23: 550355501, 24: 510358800, 25: 460360002, 26: 390359003, 28: 390356702,
    },
  },
  '444bf': {
    single: {
      8: 481600, 9: 148500, 10: 92000, 11: 67100, 12: 52211, 13: 42228, 14: 34356,
      15: 27842, 16: 22716, 17: 18821, 18: 15516, 19: 13208, 20: 11486, 21: 10007,
      22: 9020, 23: 8034, 24: 7245, 25: 6748, 27: 6101,
    },
    average: {
      15: 376300, 16: 111600, 17: 59011, 18: 44142, 19: 34348, 20: 26519, 21: 20094,
      22: 15513, 23: 12505, 24: 10426, 25: 8675, 28: 7360,
    },
  },
  '555bf': {
    single: {
      9: 1170300, 10: 312000, 11: 175200, 12: 133200, 13: 108900, 14: 89500, 15: 74000,
      16: 60400, 17: 49937, 18: 41103, 19: 34790, 20: 29523, 21: 25322, 22: 22023,
      23: 19028, 24: 16907, 27: 14853,
    },
    average: {
      16: 249000, 17: 158800, 18: 105900, 19: 87200, 20: 69600, 21: 52977, 22: 40431,
      23: 33227, 24: 26546, 25: 21744, 26: 17401, 28: 16917,
    },
  },
};

// Walk attainable results, including exact thirds for means. A single can
// jump several grades in one move. Show each result only at its highest grade.
function moveTargets(metric: Metric, first: number, top?: PointTargets) {
  const targets: PointTargets = {};
  const unit = metric === 'average' ? 3 : 1;
  for (let total = 1; ; total++) {
    const best = metric === 'average' ? Math.round(total * 100 / unit) : total;
    const points = Math.floor(fewestMovePoints(metric, best));
    if (points < Math.max(first, 2)) break; // One point has no upper move limit.
    const score = best <= (top?.[exScore] ?? 0) ? exScore : best <= (top?.[maxScore] ?? 0) ? maxScore : points;
    targets[score] = best;
  }
  return targets;
}

function pointRows(single: PointTargets, average: PointTargets): TargetRow[] {
  const scores = new Set([...Object.keys(single).map(Number), ...Object.keys(average).map(Number), competitiveGate.points]);
  return [...scores].filter(score => Number.isInteger(score) && score > 0 && score <= exScore).sort((a, b) => a - b).map(score => ({
    score, points: Math.min(score, maxScore), single: single[score], average: average[score],
    rank: score === exScore ? 3 : undefined,
  }));
}

function speedRows(member: TargetEvent, snapshot?: RatingTargets[string]): TargetRow[] {
  function times(metric: Metric) {
    const { event } = member;
    const cutoffs = member[metric]?.speed?.times ?? speedCutoffs(event, metric, snapshot?.[metric] ?? {});
    if (!cutoffs) return trainingCutoffs(event, metric);
    if (event !== 'fto' || !cutoffs.top1000) return cutoffs;
    // FTO has no fixed times. Invert the existing Kinch curve below top 1,000.
    const result = { ...cutoffs };
    const top1000Points = speedTiers.find(tier => tier.key === 'top1000')!.points;
    for (const tier of speedTiers) {
      if (!('rank' in tier)) result[tier.key] = Math.floor((top1000Points - 2) * cutoffs.top1000 / (tier.points - 2));
    }
    return result;
  }
  const single = times('single'), average = times('average');
  return speedTiers.filter(({ key }) => single[key] || average[key] ||
    (key === 'top25' && (single.top50 || average.top50))).reverse().map(tier => ({
    score: tier.key === 'top3' ? exScore : 'score' in tier ? tier.score : tier.points,
    rank: 'rank' in tier ? tier.rank : undefined, points: tier.points,
    single: single[tier.key], average: average[tier.key],
  }));
}

export function eventTargets(member: TargetEvent, targets?: RatingTargets) {
  const { event } = member;
  const snapshot = targets?.[event] ?? (event === 'fto' ? targets?.FTO : undefined);
  const reference = (isBlind(event) || event === '333fm') && !snapshot;
  const cutoffs = (metric: Metric) => reference ? referenceTargets[event]?.[metric] : snapshot?.[metric]?.by_points;
  const speed = !isBlind(event) && event !== '333fm';
  let rows: TargetRow[];
  if (speed) {
    rows = speedRows(member, snapshot);
  } else if (event === '333fm') {
    // Extend the scale below its last anchor for slower PBs.
    const first = Math.min(fewestMoveScale[fewestMoveScale.length - 1].points, member.single?.score || maxScore, member.average?.score || maxScore);
    rows = pointRows(moveTargets('single', first, cutoffs('single')), moveTargets('average', first, cutoffs('average')));
    if (first === 1) rows.unshift({ score: 1, points: 1, single: 'valid', average: 'valid' });
  } else {
    rows = pointRows(cutoffs('single') ?? {}, cutoffs('average') ?? {});
  }
  // Before FTO has sufficient ranked results, only point thresholds are known.
  const pointsOnly = rows.length === 0;
  if (pointsOnly) {
    rows = Array.from({ length: maxScore - 13 }, (_, i) => ({ score: i + 14, points: i + 14 }));
    if (member.average) rows.push({ score: exScore, points: maxScore, rank: 3 });
  }
  function cell(row: TargetRow, metric: Metric) {
    const pb = member[metric];
    if (pointsOnly && row.score === exScore && metric === 'single') return null;
    const cutoff = pointsOnly ? row.score : row[metric];
    // Older APIs may supply a top-25 rank without the corresponding time.
    if (!cutoff && row.rank === 25 && pb?.speedRank && pb.speedRank <= row.rank) {
      return { cutoff: 'rank' as const, met: true, next: false };
    }
    if (cutoff === 'valid') return { cutoff: 'valid' as const, met: !!pb, next: false };
    if (!cutoff || !Number.isSafeInteger(cutoff) || cutoff < 0) return null;
    const met = !!pb && (pointsOnly ? pb.score >= cutoff : row.score === exScore ? pb.score === exScore : pb.best <= cutoff);
    return { cutoff, met, next: false };
  }
  const levels = rows.map(row => ({ ...row, single: cell(row, 'single'), average: cell(row, 'average') }));
  for (const metric of ['single', 'average'] as const) {
    if (!member[metric]) continue;
    const next = levels.find(row => row[metric]?.met === false)?.[metric];
    if (next) next.next = true;
  }
  const current = levels.findLast(row => row.single?.met || row.average?.met);
  return { rows: levels, current, speed, reference, pointsOnly };
}

export function resultGap(event: string, metric: Metric, best: number, cutoff: number) {
  if (event === '333mbf') {
    const a = get333MBFResult(best), b = get333MBFResult(cutoff);
    const net = (2 * b.solved - b.attempted) - (2 * a.solved - a.attempted);
    if (net) return { unit: 'netCubes', value: net } as const;
    if (a.seconds === b.seconds) return { unit: 'fewerMisses', value: (a.attempted - a.solved) - (b.attempted - b.solved) } as const;
    return { unit: 'time', value: (a.seconds - b.seconds) * 100 } as const;
  }
  if (event === '333fm' && metric === 'average') {
    const thirds = Math.round(best * 3 / 100) - Math.round(cutoff * 3 / 100);
    return { unit: 'moves', value: Math.round(thirds * 100 / 3) } as const;
  }
  return { unit: event === '333fm' ? 'moves' : 'time', value: best - cutoff } as const;
}
