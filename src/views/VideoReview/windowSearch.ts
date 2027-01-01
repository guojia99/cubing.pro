import { errors, fit, identity, withinWindow, type Frame, type Path } from "./projectedEvidence";
import { layerOf, turnTable, type Turn } from "./turnEvidence";

export const anchor = (f: Frame) => f.reads.some((r) => r.projected && r.sides >= 2 &&
  r.weight >= 0.42 && r.colours.length >= 9);

type Sequence = { turns: Turn[]; map: number[] };
const sequencesByMode: Sequence[][][] = [false, true].map(() => [[{ turns: [], map: identity }]]);
export function transitions(count: number, lifted = false) {
  const sequences = sequencesByMode[+lifted];
  while (sequences.length <= count) {
    const next: Sequence[] = [];
    for (const seq of sequences.at(-1)!) for (const turn of turnTable(3, lifted)) {
      // Without a measured intermediate alignment, two turns of the same
      // layer are indistinguishable from a single turn (or no change).
      if (seq.turns.length && layerOf(turn.move) === layerOf(seq.turns.at(-1)!.move)) continue;
      next.push({ turns: [...seq.turns, turn], map: turn.map.map((k) => seq.map[k]) });
    }
    sequences.push(next);
  }
  return sequences[count];
}

// Pick an actual pre-gap measurement in the established coordinates. Do not
// fill the reverse track with unobserved stickers from the simulated state.
function measured(state: number[], frame: Frame) {
  const patch = Array<number>(54).fill(-1);
  let best = 0;
  for (const r of frame.reads) {
    const wrong = errors(state, identity, r);
    if (r.values[wrong] <= best) continue;
    const poses = r.poses.filter((p) => p.reduce((n, k, i) => n + +(state[k] !== r.colours[i]), 0) === wrong);
    if (poses.length !== 1) continue;
    best = r.values[wrong];
    patch.fill(-1);
    poses[0].forEach((k, i) => { patch[k] = r.colours[i]; });
  }
  return patch;
}

// Pull right-hand *observations* through a candidate permutation to the
// earlier image. map[dst] is the source of dst, not the reverse move name.
// Check the overlap of the two measured patches in addition to the forward
// fit. Unseen stickers are neutral. No terminal/solved state is involved.
function backward(left: number[], map: number[], right: Frame) {
  let best = -Infinity;
  for (const r of right.reads) {
    if (!r.sides || r.weight < 0.25) continue;
    for (const pose of r.poses) {
      let same = 0, different = 0;
      for (let i = 0; i < pose.length; i++) {
        const c = left[map[pose[i]]];
        if (c < 0) continue;
        if (c === r.colours[i]) same++; else different++;
      }
      if (same + different >= 3) best = Math.max(best, (same - 2 * different) * r.weight);
    }
  }
  return best === -Infinity ? 0 : best;
}

export function motionPeaks(frames: Frame[]) {
  const peaks: Frame[] = [];
  for (const f of frames.filter((f) => f.pulse >= 0.19).sort((a,b) => b.pulse - a.pulse)) {
    if (peaks.every((p) => Math.abs(p.time - f.time) >= 0.049)) peaks.push(f);
  }
  return new Set(peaks);
}

type Costs = {
  prior: (state: number[], map: number[]) => number;
  moveCost: number;
  layerCost: number;
  minSpacing: number;
  sameLayer: number;
  lifted?: boolean;
};

// Given a hypothesis from both boundaries, align its transitions to source
// PTS in order. Reconsider all intermediate images, including ones that
// originally favoured staying still. No transition on an empty frame unless
// there was independent finger/contact or layer motion there.
export function alignWindow(path: Path, turns: Turn[], gap: Frame[], peaks: Set<Frame>, costs: Costs) {
  const states = [path.state];
  for (const t of turns) {
    const before = states.at(-1)!;
    states.push(t.map.map((k) => before[k]));
  }
  const scores = states.map((_, i) => i ? -Infinity : path.score);
  const histories = states.map(() => path.moves);
  for (const f of gap) {
    for (let i = turns.length; i >= 0; i--) {
      if (i && (peaks.has(f) || f.reads.length)) {
        const previous = histories[i-1].at(-1), move = turns[i-1].move;
        const dt = f.time - (previous?.time ?? -Infinity);
        const layer = layerOf(move);
        const recent = histories[i-1].slice(-4).some((m) => layerOf(m.move) === layer);
        const value = scores[i-1] - costs.moveCost - (recent ? 0 : costs.layerCost) - (move.endsWith("2") ? 0.45 : 0)
          - (turns[i-1].turn.skip ? 1 : 0) + (costs.lifted ? 0.65 : 0.55) * f.pulse;
        if (dt >= (previous && layerOf(previous.move) === layer ? costs.sameLayer - 1e-6 : costs.minSpacing) && value > scores[i]) {
          scores[i] = value;
          histories[i] = [...histories[i-1], { time: f.time, move }];
        }
      }
      if (scores[i] > -Infinity && f.reads.length) scores[i] += fit(states[i], identity, f) + costs.prior(states[i], identity);
    }
  }
  return { state: states.at(-1)!, moves: histories.at(-1)!, score: scores.at(-1)!, tied: path.tied };
}

// Reopen the saved pre-gap beam rather than forcing every hidden turn to
// survive pruning at a PTS with no grid. Rank 18 + 270 + 4050 permutations
// by both ends before doing the more expensive temporal alignment.
export function bridge(pool: Path[], frames: Frame[], from: number, to: number, costs: Costs) {
  const left = frames[from], right = frames[to];
  const result: Path[] = [];
  if (!withinWindow(left, right) || to - from < 3) return result;
  const gap = frames.slice(from + 1, to + 1);
  if (gap.some((f, j) => f.time - frames[from + j].time > 0.09)) return result;
  const peaks = motionPeaks(gap);
  const weak = gap.slice(0, -1).filter((f) => f.reads.some((r) => r.values[0] > 0.75));
  const depth = Math.min(3, peaks.size + (weak.length ? 1 : 0), Math.floor((right.time-left.time+1e-6)/0.05));
  if (depth < 2) return result;
  const future = [right];
  for (let j = to + 1; j < frames.length && withinWindow(left, frames[j]); j++) {
    const f = frames[j];
    if (f.time - frames[j-1].time > 0.09 || f.pulse > 0.5 || f.time - right.time > 0.12) break;
    if (anchor(f)) future.push(f);
    if (future.length >= 3) break;
  }
  for (const path of pool.slice(0, 8)) {
    const patch = measured(path.state, left);
    for (let n = 1; n <= depth; n++) {
      const shortlist: { seq: Sequence; rank: number; agreement: number }[] = [];
      for (const seq of transitions(n, costs.lifted)) {
        let rank = 0;
        for (const f of future) rank += fit(path.state, seq.map, f);
        if (rank < 1) continue;
        const agreement = backward(patch, seq.map, right);
        rank += 0.32 * agreement;
        if (shortlist.length >= 16 && shortlist[15].rank > rank) continue;
        shortlist.push({ seq, rank, agreement });
        shortlist.sort((a, b) => b.rank-a.rank);
        if (shortlist.length > 16) shortlist.pop();
      }
      for (const { seq, agreement } of shortlist) {
        const option = alignWindow(path, seq.turns, gap, peaks, costs);
        if (option.score === -Infinity) continue;
        option.score += 0.12 * agreement;
        result.push(option);
      }
    }
  }
  return result;
}
