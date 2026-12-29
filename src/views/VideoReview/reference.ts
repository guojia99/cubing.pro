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
