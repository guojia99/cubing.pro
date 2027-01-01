import { read, withinWindow, type Frame, type Path, type Read } from "./projectedEvidence";
import { turnTable, type Turn } from "./turnEvidence";
import { alignWindow, motionPeaks, transitions } from "./windowSearch";

// A uniform face can be a grid fitted entirely inside another face. A
// multicolour row or column that persists as the hands pass is much harder
// to explain away. Keep all four rotations, even when a bad side grid
// suggests a unique pose. Only use physically filtered, visible stickers.
function strip(f: Frame, state: number[]) {
  const line = f.line;
  if (!line || line.read.weight < 0.6 || (line.face.gridQuality ?? 0) < 0.5) return;
  const { cells, occluded } = line.face;
  if (cells[4] < 0 || occluded?.includes(4)) return;
  const changed = cells.flatMap((c, i) => c >= 0 && c !== cells[4] && !occluded?.includes(i) ? [i] : []);
  if (new Set(changed.map((i) => cells[i])).size < 2 ||
      ![0, 2].some((k) => changed.every((i) => i % 3 === k) || changed.every((i) => Math.floor(i / 3) === k))) return;
  const patch = read([line.face], state, line.read.weight, false);
  if (patch && patch.colours.length >= 6) return patch;
}

function agrees(a: Read, b: Read) {
  return b.poses.some((pose) => {
    let overlap = 0;
    for (const [i, k] of pose.entries()) {
      const j = a.poses[0].indexOf(k);
      if (j < 0) continue;
      if (a.colours[j] !== b.colours[i]) return false;
      overlap++;
    }
    return overlap >= 6;
  });
}

type Mark = { at: number; patch: Read };
function repeatedBands(state: number[], frames: Frame[], from: number) {
  const marks: Mark[] = [];
  for (let i = from + 1; i < frames.length; i++) {
    const first = strip(frames[i], state);
    if (!first) continue;
    const group = [{ at: i, patch: first }];
    while (i + 1 < frames.length && frames[i + 1].time - frames[i].time <= 0.06) {
      const patch = strip(frames[i + 1], state);
      if (!patch || !group.every((m) => agrees(m.patch, patch))) break;
      group.push({ at: ++i, patch });
    }
    if (group.length < 2) continue;
    const best = group.sort((a, b) => b.patch.colours.length - a.patch.colours.length ||
      frames[b.at].line!.face.gridQuality! - frames[a.at].line!.face.gridQuality!)[0];
    if (best.patch.colours.length < 7) continue;
    marks.push(best);
    // The same disagreement penalty will apply to *all* proposals, not
    // just to the one found by the constrained search below.
    for (const { at, patch } of group) frames[at] = { ...frames[at], band: patch };
  }
  return marks;
}

// Bind a short run of compatible, unambiguous observations to cube sites.
// Unlike a cube state this patch contains NO predictions for hidden sites.
function nextSides(frames: Frame[], from: number) {
  const visible = (f: Frame) => f.reads.find((r) => r.projected && r.sides >= 2 &&
    r.weight >= 0.5 && r.colours.length >= 14 && r.poses.length === 1);
  for (let i = from + 1; i < frames.length && withinWindow(frames[from], frames[i]); i++) {
    const a = visible(frames[i]);
    if (!a) continue;
    const sites = new Map(a.poses[0].map((k, j) => [k, a.colours[j]]));
    let count = 1;
    for (let j = i + 1; j < frames.length && frames[j].time - frames[i].time <= 0.15 && withinWindow(frames[from], frames[j]); j++) {
      const b = visible(frames[j]);
      if (!b) continue;
      const pose = b.poses[0];
      if (pose.some((k, n) => sites.has(k) && sites.get(k) !== b.colours[n])) break;
      if (pose.filter((k) => sites.has(k)).length < 8) continue;
      pose.forEach((k, n) => sites.set(k, b.colours[n]));
      count++;
    }
    if (count >= 2) return { at: i, positions: [...sites.keys()], colours: [...sites.values()] };
  }
}

// Between landmarks, do not manufacture cancellations or a split turn
// without a change of axis. Opposite layers alone may still occur in either
// order: the intervening frames must distinguish them at final validation.
function redundant(seq: Turn[], t: Turn) {
  const prev = seq.at(-1);
  return prev && (prev.move[0] === t.move[0] ||
    (prev.turn.axis === t.turn.axis && seq.at(-2)?.move[0] === t.move[0]));
}

function matches(state: number[], map: number[], { poses, colours }: Read) {
  outer: for (const pose of poses) {
    for (let i = 0; i < colours.length; i++) if (state[map[pose[i]]] !== colours[i]) continue outer;
    return true;
  }
  return false;
}

// Meet in the last observed strip. Project the later side stickers back
// through short permutations, while advancing the earlier state through
// each intervening strip. No cube solver or target pattern is involved.
export function bandPaths(base: Path, frames: Frame[], from: number) {
  const marks = repeatedBands(base.state, frames, from);
  if (!marks.length) return [];
  const right = nextSides(frames, marks.at(-1)!.at);
  if (!right) return [];
  const windows = [...marks, right].map(({ at }, i) => {
    const left = i ? marks[i - 1].at : from;
    const gap = frames.slice(left + 1, at + 1), peaks = motionPeaks(gap);
    const duration = frames[at].time - frames[left].time;
    // Reserve the deeper expansion for the initial loss of lock. Later
    // changes have short, observed anchors at both ends.
    const limit = Math.min(i ? 3 : 5, peaks.size + 1, Math.floor((duration + 1e-6) / 0.05));
    if (!withinWindow(frames[left], frames[at]) || !peaks.size || limit < 1 ||
        gap.some((f, j) => f.time - frames[left + j].time > 0.09)) return;
    return { gap, peaks, limit };
  });
  if (windows.some((w) => !w)) return [];
  const reverse: { turns: Turn[]; sites: number[] }[] = [];
  for (let n = 1; n <= windows.at(-1)!.limit; n++) {
    for (const { turns, map } of transitions(n)) {
      reverse.push({ turns, sites: right.positions.map((k) => map[k]) });
    }
  }
  const table = turnTable(3), turns: Turn[] = [], cuts: number[] = [];
  const scratch = Array.from({ length: 5 + 3 * marks.length }, () => new Array<number>(54));
  const results: Path[] = [];
  const costs = { prior: () => 0, moveCost: 0, layerCost: 0, minSpacing: 0.025, sameLayer: 0.12 };
  // Exhaust the bounded search or discard it altogether. Never resolve a
  // tie on enumeration order when sparse data admits too many histories.
  let budget = 20_000_000;
  function join(state: number[]) {
    budget -= reverse.length;
    outer: for (const { turns: tail, sites } of reverse) {
      for (let i = 0; i < sites.length; i++) if (state[sites[i]] !== right!.colours[i]) continue outer;
      const seq = [...turns, ...tail];
      for (let i = turns.length; i < seq.length; i++) if (redundant(seq.slice(0, i), seq[i])) continue outer;
      let path = base, start = 0;
      for (const [i, end] of [...cuts, seq.length].entries()) {
        const { gap, peaks } = windows[i]!;
        path = alignWindow(path, seq.slice(start, end), gap, peaks, costs);
        if (path.score === -Infinity) continue outer;
        start = end;
      }
      results.push(path);
      if (results.length > 64) { budget = -1; return; }
    }
  }
  function advance(state: number[], band: number, depth: number) {
    const deeper = depth + 1 < windows[band]!.limit;
    for (const t of table) {
      if (--budget < 0) return;
      if (redundant(turns, t)) continue;
      const hit = matches(state, t.map, marks[band].patch);
      if (!hit && !deeper) continue;
      const next = scratch[turns.length];
      for (let i = 0; i < 54; i++) next[i] = state[t.map[i]];
      turns.push(t);
      if (hit) {
        cuts.push(turns.length);
        if (band + 1 < marks.length) advance(next, band + 1, 0);
        else join(next);
        cuts.pop();
      }
      if (deeper) advance(next, band, depth + 1);
      turns.pop();
    }
  }
  advance(base.state, 0, 0);
  return budget < 0 ? [] : results;
}
