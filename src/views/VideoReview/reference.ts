import type { Cube } from "../Wca/Summary/cube";
import { agrees, facelets, orientations, unfolded, usable } from "./pose";
import { isRotation } from "./project";
import { verifySolution, type Range, type TimedMove } from "./recognition";
import type { Observation } from "./vision";

// Compare measurements to a supplied timeline. This is deliberately separate
// from recognition: a match among nearby reference states cannot identify
// the intervening turns or rule out alternative solutions.
export type ReferenceMatch = { index: number; time: number; faces: number; stickers: number };
export function compareReference(model: Cube, moves: TimedMove[], samples: Observation[], range: Range) {
  const found = new Map<number, ReferenceMatch>();
  if (!samples.length || !moves.length) return found;
  const offset = model.turns.length - moves.length;
  const views = orientations(model.size);
  // A regrip is already covered by the 24 poses of the preceding state.
  const steps = [{ time: range.inspection, index: 0 }];
  moves.forEach(({ move, time }, i) => {
    if (!isRotation(move)) steps.push({ time, index: i + 1 });
  });
  const states = steps.map(({ index }) => facelets(model, offset + index));
  const tolerance = 0.15;
  let first = 0;
  frame: for (const { time, faces } of samples) {
    if (time < range.start || time > range.end || !usable(model.size, faces)) continue;
    // An entered timestamp can mark the beginning or the end of a turn.
    // Include the state held just before the window and test every visible
    // sticker under a single pose. Any second match vetoes this frame.
    while (first + 1 < steps.length && steps[first + 1].time < time - tolerance) first++;
    let index: number | undefined;
    for (let j = first; j < steps.length && steps[j].time <= time + tolerance; j++) {
      for (const view of views) {
        if (!agrees(states[j], faces, view)) continue;
        if (index !== undefined) continue frame;
        index = steps[j].index;
      }
    }
    if (!index) continue;
    const visible = faces.filter((f) => f.cells.some((c) => c >= 0));
    const stickers = visible.reduce((sum, f) => sum + f.cells.filter((c) => c >= 0).length, 0);
    const best = found.get(index);
    if (!best || visible.length > best.faces || (visible.length === best.faces && stickers > best.stickers))
      found.set(index, { index, time, faces: visible.length, stickers });
  }
  return found;
}

// Derive the source and reverse check from this timeline. A saved reference
// cannot promote a manual solution to a video result by setting a flag.
export function stateRecord(
  model: Cube,
  moves: TimedMove[],
  inspection: number,
  auto: boolean,
  reference?: Map<number, ReferenceMatch>,
) {
  const offset = model.turns.length - moves.length;
  const reverseVerified = verifySolution(model, moves);
  if (auto && moves.length && !reverseVerified) throw Error("Incomplete automatic timeline");
  const states = Array.from({ length: moves.length + 1 }, (_, index) => ({
    index,
    time: index ? moves[index - 1].time : inspection,
    move: index ? moves[index - 1].move : null,
    referenceMatch: !auto ? reference?.get(index) : undefined,
    faces: Object.fromEntries(
      unfolded(model, offset + index).map((f) => [f.label, f.cells.map((c) => "RWGOYB"[c]).join("")]),
    ),
  }));
  return {
    size: model.size,
    source: !moves.length ? "scramble" : auto ? "video" : "manual",
    reverseVerified,
    colors: { R: "red", W: "white", G: "green", O: "orange", Y: "yellow", B: "blue" },
    states,
  };
}
// Untimed reconstructions are useful even when timestamps are absent or
// refer to a different edit of the video. Require global uniqueness over
// *all* states and poses, including the scramble. Neither the expected
// speed nor the submitted times can break a tie.
export function alignReference(
  model: Cube,
  moves: { move: string }[],
  samples: Observation[],
  range: Pick<Range, "start" | "end">,
) {
  const offset = model.turns.length - moves.length,
    n = model.size;
  if (offset < 0 || !samples.length || !moves.length) return [];
  const positions = [0];
  moves.forEach(({ move }, i) => {
    if (!isRotation(move)) positions.push(i + 1);
  });
  const views = orientations(n);
  const states = positions.map((index) => facelets(model, offset + index));
  // Inverted index of the (step, pose) pairs satisfying each single cell.
  // Intersect only measured cells, so an occlusion never gains a colour.
  const words = Math.ceil((states.length * views.length) / 32);
  const masks = new Uint32Array(5 * n * n * 6 * words);
  for (const [step, state] of states.entries())
    for (const [p, pose] of views.entries()) {
      const id = step * views.length + p;
      for (const [side, grid] of pose.grids.entries())
        for (let i = 0; i < grid.length; i++) {
          const cell = (side * n * n + i) * 6 + state[grid[i]];
          masks[cell * words + (id >>> 5)] |= 1 << (id & 31);
        }
    }
  type Node = { match: ReferenceMatch; count: number; multi: number; stickers: number; prev?: Node };
  // Prefix maxima give a longest strictly increasing subsequence. Prefer
  // multiple visible faces and then coverage for equally long sequences.
  const tree = new Array<Node | undefined>(moves.length + 1);
  function better(a?: Node, b?: Node) {
    if (!a || !b) return a ?? b;
    return (a.count - b.count || a.multi - b.multi || a.stickers - b.stickers) >= 0 ? a : b;
  }
  function best(i: number) {
    let result: Node | undefined;
    for (; i > 0; i -= i & -i) result = better(result, tree[i]);
    return result;
  }
  function resolve(time: number, faces: Observation["faces"]) {
    if (!usable(n, faces)) return;
    const offsets: number[] = [],
      colours = new Set<number>();
    let visible = 0;
    for (const face of faces) {
      const side = (face.edge ?? -1) + 1;
      let known = 0;
      for (const [i, c] of face.cells.entries())
        if (c >= 0) {
          if (!Number.isInteger(c) || c >= 6) return undefined;
          offsets.push(((side * n * n + i) * 6 + c) * words);
          colours.add(c);
          known++;
        }
      if (known >= Math.max(2, Math.ceil((n * n) / 4))) visible++;
    }
    if (!visible || offsets.length < Math.max(6, Math.ceil(n * n * 0.75)) || colours.size < 3) return;
    let id = -1;
    for (let word = 0; word < words; word++) {
      let bits = masks[offsets[0] + word];
      for (let k = 1; bits && k < offsets.length; k++) bits &= masks[offsets[k] + word];
      if (!bits) continue;
      if (id >= 0 || bits & (bits - 1)) return null;
      id = 32 * word + 31 - Math.clz32(bits);
    }
    if (id < 0) return;
    const index = positions[Math.floor(id / views.length)];
    return { index, time, faces: visible, stickers: offsets.length };
  }
  let last = -Infinity;
  frame: for (const { time, faces, alternates } of samples) {
    if (time < range.start || time > range.end || time <= last) continue;
    last = time;
    let match = resolve(time, faces);
    if (match === null) continue;
    for (const alt of alternates ?? []) {
      const other = resolve(time, alt);
      if (other === null) continue frame;
      if (!other) continue;
      if (match && other.index !== match.index) continue frame;
      if (!match || other.faces > match.faces || (other.faces === match.faces && other.stickers > match.stickers))
        match = other;
    }
    if (!match?.index) continue;
    const { index, faces: visible, stickers } = match;
    const prev = best(index - 1);
    const node: Node = {
      match,
      prev,
      count: (prev?.count ?? 0) + 1,
      multi: (prev?.multi ?? 0) + Number(visible > 1),
      stickers: (prev?.stickers ?? 0) + stickers,
    };
    for (let i = index; i < tree.length; i += i & -i) tree[i] = better(tree[i], node);
  }
  const found: ReferenceMatch[] = [];
  for (let node = best(moves.length); node; node = node.prev) found.push(node.match);
  return found.reverse();
}
