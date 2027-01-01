import { usable } from "./pose";
import { transitions, corroborateTurns, type CrossCheck } from "./turnEvidence";
export { frontView, sameGrid } from "./turnEvidence";
import { alignmentWindows } from "./alignment";
import { fingerPeaks } from "./fingerPeaks";
import type { Observation } from "./vision";

export type VideoAction = {
  start: number;
  time: number;
  end: number;
  // Camera-relative hypotheses in descending evidence order, not solution notation.
  candidates: string[];
  // The grid that supplied the motion can differ from the clearer flank.
  basis?: Observation;
  evidence: "flow" | "stickers" | "both" | "alignment" | "motion" | "gesture";
  cross?: CrossCheck;
  stroke?: Observation["stroke"];
  alignedWindow?: boolean;
  finger?: { hand: number; tip: number };
  before: Observation;
  after: Observation;
};

function contact(s: Observation, next: Observation) {
  if (s.contactTime !== next.time) return;
  const fingers = s.contacts?.filter((c) => c.hand != null && c.tip != null) ?? [];
  const f = fingers[0];
  if (!f || fingers.some((c) => c.hand !== f.hand || c.tip !== f.tip)) return;
  return { hand: f.hand!, tip: f.tip! };
}

function flank(samples: Observation[], i: number, step: 1 | -1, n: number) {
  let best = samples[i],
    score = 0;
  for (let j = i; samples[j]; j += step) {
    const s = samples[j],
      dt = Math.abs(s.time - samples[i].time);
    if (dt > 0.085 || (j !== i && Math.abs(s.time - samples[j - step].time) > 0.05)) break;
    if (!usable(n, s.faces)) continue;
    const value = s.faces.reduce((v, f) => v + f.quality, 0) - dt * 3 - Math.min(0.5, (s.flow?.strength ?? 0) * 5);
    if (value > score) {
      score = value;
      best = s;
    }
  }
  return best;
}

// A time-domain peak detector, not a frame-count window. Integrate a run
// of weaker consistent displacements on high-fps footage. Contact boosts a
// motion peak but cannot name a layer or create a turn on its own.
export function videoActions(n: number, samples: Observation[], alignment?: number[], corroborations = corroborateTurns(n, samples)): VideoAction[] {
  if (!Number.isInteger(n) || n < 2 || n > 7) return [];
  const peaks: { action: VideoAction; score: number }[] = [];
  for (let i = 0; i + 1 < samples.length; i++) {
    const a = samples[i],
      b = samples[i + 1],
      dt = b.time - a.time;
    if (dt <= 0 || dt > 0.09) continue;
    if (a.stroke && a.contactTime === b.time && dt <= 0.05) {
      const { hand, tip, strength } = a.stroke;
      peaks.push({
        score: Math.min(0.12, strength),
        action: {
          before: a, after: b, start: a.time, end: b.time, time: (a.time + b.time) / 2,
          candidates: [], finger: { hand, tip }, stroke: a.stroke, evidence: "motion",
        },
      });
    }
    if (!a.faces.length) continue;
    const flow = a.contactTime === b.time ? a.flow : undefined;
    const finger = contact(a, b);
    const direct = transitions(n, a, b);
    let strength = flow?.strength ?? 0;
    let left = i,
      right = i;
    if (flow) {
      for (const step of [-1, 1]) {
        for (let j = i + step; samples[j] && samples[j + 1]; j += step) {
          const s = samples[j];
          if (Math.abs(s.time - a.time) > 0.042 || s.flow?.move !== flow.move || s.contactTime !== samples[j + 1].time)
            break;
          strength += s.flow.strength * 0.65;
          left = Math.min(left, j);
          right = Math.max(right, j);
        }
      }
    }
    if (!direct.length && (!flow || strength < (finger ? 0.022 : 0.036))) continue;
    const before = direct.length ? a : flank(samples, left, -1, n);
    const after = direct.length ? b : flank(samples, right + 1, 1, n);
    const matched = direct.length ? direct : transitions(n, before, after);
    const layer = flow?.move.replace(/'$/, "");
    const agrees = !!flow && matched.some((m) => m === flow.move || m === layer + "2");
    const candidates = matched.length
      ? matched
      : [flow!.move, layer + "2", flow!.move === layer ? layer + "'" : layer!];
    if (agrees) candidates.sort((x, y) => Number(y === flow!.move) - Number(x === flow!.move));
    const action: VideoAction = {
      start: samples[left].time,
      end: samples[right + 1].time,
      time: (a.time + b.time) / 2,
      evidence: matched.length ? (agrees ? "both" : "stickers") : "flow",
      finger,
      candidates,
      basis: matched.length ? before : a,
      before,
      after,
    };
    const score = Math.min(0.22, strength) + (finger ? 0.025 : 0) + (matched.length ? 0.25 : 0) + (agrees ? 0.1 : 0);
    peaks.push({ action, score });
  }
  for (const cross of corroborations) {
    const { before, after, move, hand, tip, stickers } = cross;
    const layer = move.replace(/'$/, "");
    peaks.push({
      // A measured permutation outranks ordinary flow. A stroke with only
      // optical support must not displace a direct colour reading.
      score: stickers ? 0.6 : 0.248,
      action: {
        start: before.time, end: after.time, time: (before.time + after.time) / 2,
        before, after, basis: before, finger: { hand, tip }, evidence: "gesture", cross,
        candidates: stickers ? [move] : [move, layer + "2", move === layer ? layer + "'" : layer],
      },
    });
  }
  peaks.sort((a, b) => a.action.time - b.action.time);
  let reliable = false;
  if (n === 3 && alignment) {
    const windows = alignmentWindows(samples, alignment);
    // A reliable alignment classifier gives an independent time boundary.
    // It cannot identify a layer. Fuse the best nearby displacement just
    // once, and retain a bare time marker if the cube was occluded.
    const fused: typeof peaks = [];
    let index = 0;
    for (const { left, right } of windows) {
      const start = samples[left].time,
        end = samples[right].time;
      while (index < peaks.length && peaks[index].action.time < start - 0.035) index++;
      let best: (typeof peaks)[number] | undefined;
      while (index < peaks.length && peaks[index].action.time < end) {
        const candidate = peaks[index++];
        if (!best || best.score < candidate.score) best = { ...candidate };
        candidate.score = 0;
      }
      const before = flank(samples, left - 1, -1, n),
        after = flank(samples, right, 1, n);
      const turns = transitions(n, before, after);
      const observed = best?.action;
      const action: VideoAction = {
        start,
        end,
        time: start,
        alignedWindow: true,
        candidates: turns,
        evidence: turns.length ? "stickers" : "alignment",
        before,
        after,
      };
      if (observed?.finger && observed.time >= start && !observed.stroke) action.finger = observed.finger;
      if (observed?.cross && (!turns.length || (observed.cross.stickers && turns.includes(observed.cross.move)))) {
        Object.assign(action, observed, { start, end, time: start, alignedWindow: true });
      } else if (observed && !turns.length) {
        if (observed.stroke) {
          action.stroke = observed.stroke;
          action.finger = observed.finger;
        }
        action.candidates = observed.candidates;
        action.basis = observed.basis ?? observed.before;
        action.evidence = observed.evidence;
      }
      fused.push({ action, score: 0.5 + (turns.length ? 0.25 : 0) + (observed ? 0.1 : 0) });
    }
    // Suppress isolated flow jitter on persistently aligned frames only
    // for a well-exposed close-up. Do not gate on a weak wide-shot model.
    reliable = windows.length >= 3 && alignment.filter((p) => p >= 0.9).length > samples.length * 0.35;
    if (reliable) {
      for (const peak of peaks)
        if (!peak.action.alignedWindow && peak.action.evidence === "flow" && !peak.action.finger) peak.score = 0;
    }
    peaks.push(...fused);
  }
  if (!reliable)
    for (const i of fingerPeaks(samples)) {
      const before = samples[i - 1],
        after = samples[i];
      peaks.push({
        score: 0.01,
        action: {
          start: before.time,
          end: after.time,
          time: (before.time + after.time) / 2,
          candidates: [],
          evidence: "motion",
          before,
          after,
        },
      });
    }
  peaks.sort((a, b) => a.action.time - b.action.time);
  const actions: VideoAction[] = [];
  let lastScore = 0;
  for (const { action, score } of peaks) {
    if (!score) continue;
    const last = actions.at(-1);
    if (last && (action.time - last.time < 0.072 || action.start < last.end)) {
      if (score <= lastScore) continue;
      if (actions.length > 1 && action.start < actions[actions.length - 2].end) continue;
      actions.pop();
    }
    actions.push(action);
    lastScore = score;
  }
  return actions;
}
