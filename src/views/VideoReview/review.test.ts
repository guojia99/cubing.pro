import assert from "node:assert/strict";
import test from "node:test";
import { Vector3 } from "three/src/math/Vector3.js";
import { SUPPORTED_LOCALES } from "../../i18n/locales";
import { reviewFormats } from "./measurements";
import { pictureBand, stableBand } from "./contentBand";
import { prepareCube } from "../Wca/Summary/cube";
import { camera, turnAt } from "../Wca/Summary/puzzle3d";
import {
  gridTracker,
  parkedGrids,
  detect,
  consensusSize,
  estimateFrameSize,
  readCorners,
  type Observation,
  type Pixels,
} from "./vision";
import {
  events,
  cubeSize,
  verifySolution,
  facelets,
  recognize,
  resumeMoves,
  rankScrambles,
  inspectionEnd,
  indexScrambles,
  recommendation,
  suggestRange,
  nearest,
} from "./recognition";
import { alignedFaces, calibrate, orientations, unfolded } from "./pose";
import { cameraAxes, inspectionView, interpolateViews, replayView, rotationOf } from "./inspectionView";
import { trackViews } from "./heldView";
import { corroborateTurn, corroborateTurns, layerOf, turnTable } from "./turnEvidence";
import { fingerStrokes, handDirection, handMotion, markOcclusion, strokeDirection } from "./motion";
import { fingerDistance, handDetector, handTracker, handsAtCube } from "./hands";
import { handUsage, solveHandUsage, turnHandUsage } from "./handUsage";
import { firstLayerTurn } from "./turnStart";
import { stickerTracker } from "./stickerTrack";
import { evidence } from "./projectedEvidence";
import { liftTracker } from "./liftTrack";
import { liftEvidence } from "./liftEvidence";
import { faceTrack } from "./faceTrack";
import { physicalGrid, pieceGroup, possible } from "./pieceConstraints";
import { cubeLayout } from "./cubeLayout";
import { reconstructInitial } from "./initialState";
import { equivalentScramble } from "./solveInitial";
import { faceFlow, layerFlow, stickerStroke } from "./flow";
import {
  actionTurns,
  gridToHand,
  gripChanges,
  handTurns,
  heldReplay,
  readGrip,
  reviewHolding,
  stableHolds,
} from "./holding";
import { frontView, videoActions } from "./videoActions";
import { absoluteTurn, actionCheckRange, checkActions, crossCheck } from "./actionCheck";
import { checkInspection, stableInspection } from "./inspectionCheck";
import { fingerPeaks } from "./fingerPeaks";
import { alignmentWindows, readAlignment } from "./alignment";
import { cameraQuality, readCamera, type CameraFrame, type CameraEvidence } from "./cameraEvidence";
import { recognizeCamera } from "./cameraSearch";
import { analysisLog, handStats, occludedCells, occlusionAlerts, occlusionEvidence, occlusionWindows, previewSample, type DiagnosticInput } from "./diagnostics";
import { occlusionCrop, occlusionPages } from "./occlusionFrames";
import { cubeStage, prepareModel, modelMarkers } from "./stages";
import { readProject, packViews, unpackViews, turnCount, parseMoves, type Project } from "./project";
import { calibrateTiming, parseSolveTime } from "./solveTiming";
import { presentationTimes, sourceBox } from "./media";
import { activity, motionBounds, overheadPickup, placement, videoAttempts, videoPickup } from "./solveMotion";
import { uprightGrid } from "./uprightGrid";
import { alignReference, compareReference, stateRecord } from "./reference";
import { atTime, framing, panelPosition, prepareFinish, scanFrame, srt, type Scene } from "./overlay";
import { cubeProgress, prepareReplay, replayLayout, replayStep, scramblePages } from "./replay";
import { finishFrames, finishPageAt, layoutFinish } from "./finish";
import { analyzeSolve, longGaps, phaseAt, selectSteps, share, statisticsCsv } from "./statistics";
import { adjacentFrame, averageFps, checkFrameRate, frameIndex, minimumFps, type RateCheck } from "./frameRate";

test("packet navigation excludes edit-list preroll without shifting visible frames", () => {
  assert.deepEqual(presentationTimes([-0.32, 0.043, -0.11, 0.01, 0.01, NaN, 0.077]), [0.01, 0.043, 0.077]);
  assert.deepEqual(presentationTimes([2.25, 2, 2.5]), [0, 0.25, 0.5]);
  assert.deepEqual(presentationTimes([-0.01, -0.04]), []);
  assert.deepEqual(presentationTimes([]), []);
});

test("review measurements follow the selected locale and preserve timing precision", () => {
  for (const { key } of SUPPORTED_LOCALES) {
    const format = reviewFormats(key);
    const point = key === "fr" || key === "es" ? "," : ".";
    assert.equal(format.decimal(59.937), `59${point}94`, key);
    assert.equal(format.timestamp(1001.25), `1001${point}250`, key);
    assert.ok(format.seconds(1.5).startsWith(`1${point}50`), key);
    assert.ok(format.preciseSeconds(1.501).startsWith(`1${point}501`), key);
    assert.ok(format.milliseconds(250.8).startsWith("251"), key);
    assert.ok(format.percent(0.125).startsWith(`12${point}5`), key);
  }
  assert.equal(reviewFormats("zh-CN").preciseSeconds(1.25), "1.250秒");
  assert.equal(reviewFormats("en-US").seconds(1.5), "1.50s");
  assert.equal(reviewFormats("ko").seconds(1.5), "1.50초");
});

// Public WCA 5x5 scramble. The inspection faces are independent image readings,
// not generated by the matching engine. No footage is required for the test.
const scramble =
  "Fw' Dw' Uw U' Rw Fw2 D2 Bw R2 Uw2 B' Rw' Uw F2 Dw R Uw' Dw2 Bw' D U' Fw' U2 Rw Lw' Bw' F' Uw Dw D R2 Uw2 R2 Dw Fw2 Lw Uw' Lw' U2 Dw R' D' Fw2 R2 Bw' Fw2 U B2 F' Bw Lw2 Fw2 D' F' U' Dw2 Uw' R2 Lw2 U'";
const observations = [
  "GBWWO OYGBO OOGYY GGBYR BBRGY",
  "GYWRR WWROO WRYRO ROYRG WOGGO",
  "OGBBB BRORY BBROG WGGBO WYROY",
].map((grid, i) => ({
  time: 0.4 * i,
  faces: [{ cells: [...grid.replaceAll(" ", "")].map((c) => "RWGOYB".indexOf(c)), quality: 0.93, corners: [] }],
}));
const target = { group: "A", number: 3, extra: false, moves: scramble };
const other = { group: "B", number: 2, extra: true, moves: "L U2 Bw' Uw2 D2 U Lw' L Rw R U' B' R2" };
const estimateSize = (frames: Pixels[]) => consensusSize(frames.map(estimateFrameSize));
const syntheticPalette = [
  [235, 30, 24],
  [252, 253, 251],
  [5, 214, 66],
  [252, 132, 12],
  [252, 223, 0],
  [8, 60, 243],
];
function syntheticGrid(n: number, cells: number[], scale = 30): Pixels {
  const width = 240,
    height = 200,
    offsetX = 45,
    offsetY = 25,
    data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < n * scale; y++)
    for (let x = 0; x < n * scale; x++)
      if (y % scale && x % scale) {
        const i = ((offsetY + y) * width + offsetX + x) * 4,
          [r, g, b] =
            syntheticPalette[cells[Math.floor(y / scale) * n + Math.floor(x / scale)] % syntheticPalette.length];
        data[i] = r;
        data[i + 1] = g;
        data[i + 2] = b;
        data[i + 3] = 255;
      }
  return { width, height, data };
}
function hideSyntheticCells(image: Pixels, n: number, cells: number[], scale = 30) {
  const offsetX = 45,
    offsetY = 25,
    data = new Uint8ClampedArray(image.data);
  for (const cell of cells) {
    const row = Math.floor(cell / n),
      col = cell % n;
    for (let y = 1; y < scale; y++)
      for (let x = 1; x < scale; x++) {
        const i = ((offsetY + row * scale + y) * image.width + offsetX + col * scale + x) * 4;
        data[i] = 0;
        data[i + 1] = 0;
        data[i + 2] = 0;
        data[i + 3] = 255;
      }
  }
  return { ...image, data };
}

test("inspection rotations identify the scramble irrespective of group, order and extra flag", () => {
  for (const extra of [true, false]) {
    const matches = rankScrambles(5, [other, { ...target, extra }], observations, 0, 1);
    assert.deepEqual(recommendation(matches)?.candidate, { ...target, extra });
    assert.equal(matches[0].consistent, true);
    assert.equal(matches[0].frames, 3);
  }
  assert.equal(suggestRange(observations, 10, 5, scramble).start, 0.8);
});

test("score all rounds and extras from inspection only; a weak or tied score cannot select a scramble", () => {
  const entries = [{ ...other, round: "f" }, { ...target, round: "1" }];
  const indexed = indexScrambles(5, entries, observations);
  const ranked = indexed.rank(0, 1);
  assert.deepEqual(ranked.map((m) => m.candidate), entries.toReversed());
  assert.ok(ranked.every((m) => m.confidence != null && m.confidence >= 0 && m.confidence < 100));
  assert.ok(ranked[0].confidence! > ranked[1].confidence!);
  const brief = indexed.rank(0, 0.05);
  assert.ok(brief[0].confidence! < ranked[0].confidence!);
  assert.equal(recommendation(brief), undefined);
  assert.ok(indexed.rank(1, 3).every((m) => m.confidence === undefined));
  const tied = rankScrambles(5, [target, { ...target, extra: true }], observations, 0, 1);
  assert.equal(tied[0].confidence, tied[1].confidence);
  assert.equal(recommendation(tied), undefined);
  const masked = observations.map(({ time, faces: [face] }) => ({ time, faces: [{ ...face, occluded: [0] }] }));
  const changed = masked.map(({ time, faces: [f] }) => ({ time, faces: [{ ...f, cells: [(f.cells[0] + 1) % 6, ...f.cells.slice(1)] }] }));
  assert.deepEqual(rankScrambles(5, entries, changed, 0, 1), rankScrambles(5, entries, masked, 0, 1));
  const partial = observations.map(({ time, faces: [f] }) => ({ time,
    faces: [{ ...f, gridQuality: 0.9, occluded: [0, 1, 2, 3, 4, 5, 6, 7] }] }));
  const partialScores = rankScrambles(5, entries, partial, 0, 1);
  assert.ok(partialScores.every((m) => m.confidence != null));
  assert.ok(partialScores[0].confidence! > partialScores[1].confidence!);
  assert.equal(partialScores[0].partial, true);
  assert.equal(rankScrambles(5, [{ ...target, moves: "INVALID" }], observations, 0, 1)[0].confidence, undefined);
});

test("a brief additional face breaks a tie between scrambles with the same parked face", () => {
  const state = facelets(prepareCube(5, scramble));
  const sample = (side: number, time: number) => ({
    time,
    faces: [{ cells: state.slice(side * 25, side * 25 + 25), quality: 1, corners: [] }],
  });
  const parked = Array.from({ length: 12 }, (_, i) => sample(1, i * 0.2));
  const candidates = [{ ...other, moves: scramble + " Uw" }, target];
  assert.equal(recommendation(rankScrambles(5, candidates, parked, 0, 4)), undefined);
  const more = [...parked, sample(2, 3), sample(0, 3.2)];
  assert.deepEqual(recommendation(rankScrambles(5, candidates, more, 0, 4))?.candidate, target);
});

test("a matched inspection face reorients all six faces without mutating the solve", () => {
  const model = prepareCube(5, scramble + " U");
  const initial = model.turns.length - 1;
  const before = facelets(model, initial);
  for (const {
    faces: [sample],
  } of observations) {
    const face = {
      ...sample,
      corners: [
        { x: 0, y: 0 },
        { x: 80, y: 0 },
        { x: 80, y: 80 },
        { x: 0, y: 80 },
      ],
    };
    const projected = alignedFaces(model, initial, [face]);
    assert.deepEqual(projected?.[0].cells, sample.cells);
    assert.equal(alignedFaces(model, initial, [{ ...face, quality: 0 }]), undefined);
  }
  assert.deepEqual(facelets(model, initial), before);
});

test("never recommend missing, ambiguous, weak or temporally isolated matches", () => {
  for (const candidates of [
    [target, other],
    [target, { ...target, extra: true }],
  ]) {
    for (const data of [
      [],
      observations.slice(0, 1),
      observations.map((s) => ({ ...s, faces: s.faces.map((f) => ({ ...f, quality: 0.2 })) })),
    ]) {
      assert.equal(recommendation(rankScrambles(5, candidates, data, 0, 1)), undefined);
    }
  }
  assert.equal(recommendation(rankScrambles(5, [target, { ...target, extra: true }], observations, 0, 1)), undefined);
  assert.equal(rankScrambles(5, [target], observations, 1, 2)[0].frames, 0);
  assert.equal(rankScrambles(5, [{ ...target, moves: "wrong" }], observations, 0, 1)[0].frames, 0);
  assert.equal(rankScrambles(0, [other], observations, 0, 1)[0].frames, 0);
});

test("six observed facelets alone cannot select a 3×3 scramble", () => {
  const cells = [3, 3, 5, 0, 0, 4, -1, -1, -1];
  const samples = [0, 0.3].map((time) => ({ time, faces: [{ cells, quality: 1, corners: [] }] }));
  const c = { ...target, moves: "R U F' L B2 R2 D' U2 F B'" };
  assert.equal(recommendation(rankScrambles(3, [c], samples, 0, 1)), undefined);
  cells[6] = 5;
  assert.deepEqual(recommendation(rankScrambles(3, [c], samples, 0, 1))?.candidate, c);
});

test("estimate size rejects local-grid and harmonic ambiguity, while stable evidence wins", () => {
  const blank: Pixels = { width: 240, height: 200, data: new Uint8ClampedArray(240 * 200 * 4) };
  assert.equal(estimateSize([blank, blank]), 0);

  const three = syntheticGrid(3, [0, 1, 3, 2, 3, 2, 4, 2, 0]);
  assert.equal(estimateSize([three, three, three]), 3);

  const repeatedTwo = syntheticGrid(2, [0, 1, 2, 3], 75);
  assert.equal(estimateSize([repeatedTwo, repeatedTwo, repeatedTwo]), 2);
  assert.equal(estimateSize([three, blank]), 0);
  assert.equal(estimateSize([three, three, repeatedTwo, repeatedTwo]), 0);

  const four = syntheticGrid(
    4,
    Array.from({ length: 16 }, (_, i) => (i + Math.floor(i / 4)) % 6),
  );
  assert.equal(estimateSize([four, four, four]), 4);

  const close = hideSyntheticCells(four, 4, [0, 1]);
  assert.equal(estimateSize([close, close, close]), 0);
});

test("detect a colored grid, accept four manually selected corners, and reject a blank frame", () => {
  const width = 240,
    height = 200,
    data = new Uint8ClampedArray(width * height * 4),
    image = { width, height, data };
  assert.equal(estimateSize([image, image]), 0);
  assert.equal(detect(image, 5, 0).faces.length, 0);
  const colours = [
    [235, 30, 24],
    [252, 253, 251],
    [5, 214, 66],
    [252, 132, 12],
    [252, 223, 0],
    [8, 60, 243],
  ];
  const cells = observations[0].faces[0].cells;
  for (let y = 0; y < 150; y++)
    for (let x = 0; x < 150; x++) {
      const cell = Math.floor(x / 30) + 5 * Math.floor(y / 30);
      if (y % 30 && x % 30) data.set([...colours[cells[cell]], 255], ((25 + y) * width + 45 + x) * 4);
    }
  assert.deepEqual(
    readCorners(image, 5, [
      { x: 45, y: 25 },
      { x: 195, y: 25 },
      { x: 195, y: 175 },
      { x: 45, y: 175 },
    ])[0].cells,
    cells,
  );
  const detected = detect(image, 5, 1);
  assert.ok(detected.box && detected.faces[0].quality > 0.8);
  assert.ok(rankScrambles(5, [target], [detected], 0, 1)[0].consistent);
  assert.equal(estimateSize([image, image, image]), 5);

  // A small visible patch near the original centre must not replace the
  // whole face. No colour is carried from the previously visible grid.
  const patch = { width, height, data: new Uint8ClampedArray(data.length) };
  for (let y = 0; y < 75; y++)
    for (let x = 0; x < 75; x++) {
      const from = ((25 + y * 2) * width + 45 + x * 2) * 4;
      patch.data.set(data.subarray(from, from + 4), ((60 + y) * width + 80 + x) * 4);
    }
  assert.ok(detect(patch, 5, 1.04).faces[0]?.quality > 0.8);
  assert.equal(detect(patch, 5, 1.04, detected).faces.length, 0);
  assert.deepEqual(detect(patch, 5, 1.4, detected), detect(patch, 5, 1.4));
});

const base = "R U F' L B2 R2 D' U2 F B'";
const inverse = ["B", "F'", "U2", "D", "R2", "B2", "L'", "F", "U'", "R'"];
const windowRange = { inspection: 0, start: 0, end: 1.3 };
const passingRate: RateCheck = { minimum: 60, fps: 60 };
function frameTimes(fps: number, seconds = 2) {
  return Array.from({ length: Math.floor(seconds * fps) + 1 }, (_, i) => i / fps);
}
function sample(n: number, time: number, alg: string, view = 0): Observation {
  const state = facelets(prepareCube(n, alg));
  return {
    time,
    faces: [0, 2, 3].map((k) => ({
      quality: 1,
      corners: [
        { x: 0, y: 0 },
        { x: 90, y: 0 },
        { x: 90, y: 90 },
        { x: 0, y: 90 },
      ],
      edge: k ? k - 1 : undefined,
      cells: orientations(n)[view].grids[k].map((i) => state[i]),
    })),
  };
}
function projected(time: number, alg: string, view: number): Observation {
  const { faces } = sample(3, time, alg, view);
  return {
    time, faces: [], box: { x: 10, y: 10, w: 90, h: 90 },
    projection: { faces, score: 9, camera: [55, 55, 30, 0, 0, 0] },
  };
}

test("a lift needs repeated surface measurements and never reuses old colours across missing frames", () => {
  const cells = [0, 1, 2, 3, 4, 5, 2, 3, 4];
  const frame = syntheticGrid(3, cells);
  const blank = hideSyntheticCells(frame, 3, cells.map((_, i) => i));
  const start = (count: number) => {
    const track = liftTracker();
    for (let i = 0; i < count; i++) track(frame, i / 60, { score: 9, camera: [90, 70, 30, 0, 0, 0], faces: [] });
    return track;
  };
  assert.equal(start(2)(frame, 2 / 60), undefined);
  const track = start(3);
  assert.deepEqual(track(frame, 3 / 60)?.projection.faces[0].cells, cells);
  assert.equal(track(blank, 4 / 60), undefined);
  const changed = [5, ...cells.slice(1)];
  assert.deepEqual(track(syntheticGrid(3, changed), 5 / 60)?.projection.faces[0].cells, changed);
  for (let i = 6; i < 18; i++) assert.equal(track(blank, i / 60), undefined);
  assert.equal(track(frame, 18 / 60), undefined);
  assert.equal(start(3)(frame, 1), undefined);
});

test("lifted grids resolve a regrip in either direction from later frames without inventing hidden centres", () => {
  const views = orientations(3), front = frontView(3);
  const side = views.find((p) => p.down.every((v, i) => v === front.down[i]) && p.right.every((v, i) => v === -front.normal[i]))!;
  const initial = facelets(prepareCube(3, base));
  const samples = Array.from({ length: 17 }, (_, i) => {
    const turned = i >= 5 && i < 11;
    const s = projected(i / 60, base, views.indexOf(turned ? side : front));
    s.surface = i < 3;
    s.lifted = !s.surface;
    s.projection!.camera[3] = turned ? -0.72 : 0.72;
    if (i === 5 || i === 11) for (const face of s.projection!.faces) face.occluded = [4];
    return s;
  });
  const read = (frames: Observation[]) => liftEvidence(initial, frames, frames.map((_, i) => evidence(frames, i, initial)));
  assert.equal(read(samples.slice(0, 8)), undefined);
  assert.equal(read(samples.slice(3)), undefined);
  const aligned = read(samples)!;
  for (const [i, frame] of aligned.entries()) {
    const pose = i >= 5 && i < 11 ? side : front;
    const visible = [0, 2, 3].flatMap((k) => pose.grids[k].filter((_, j) => j !== 4 || (i !== 5 && i !== 11)));
    assert.deepEqual(frame.reads[0].poses, [visible]);
    assert.deepEqual(frame.reads[0].colours, visible.map((k) => initial[k]));
  }
});

test("a middle slice after lift moves the centres, not the camera, and needs a measured finish", () => {
  const view = orientations(3).indexOf(frontView(3));
  const moves = ["2R", "2F'", "D", "R'"];
  const setup = "R D' 2F 2R'";
  const samples = frameTimes(60, 0.8).map((time, i) => {
    const s = projected(time, [setup, ...moves.slice(0, Math.floor(i / 10))].join(" "), view);
    s.surface = i < 7;
    s.lifted = !s.surface;
    if (i >= 18 && i < 22) s.projection = undefined;
    return s;
  });
  const run = (frames: Observation[]) => recognize(3, setup, frames, { inspection: 0, start: 0, end: 0.8 }, passingRate);
  const result = run(samples);
  assert.equal(result.failure, undefined);
  assert.deepEqual(result.moves.map((m) => m.move), moves);
  assert.deepEqual(run(samples.slice(0, 40)).moves, []);
});

test("embedded video requires persistent letterbox edges, not captions or an isolated dark frame", () => {
  const width = 64, height = 160, data = new Uint8ClampedArray(width * height * 4);
  for (const [a, b] of [[10, 17], [44, 117], [135, 140]]) data.fill(190, a * width * 4, b * width * 4);
  const band = pictureBand({ width, height, data });
  assert.deepEqual(band, { top: 44, bottom: 117 });
  assert.deepEqual(stableBand([band, band, undefined, band, band], height), { x: 0, y: 44 / height, w: 1, h: 72 / height });
  assert.equal(stableBand([band, band, band, { top: 31, bottom: 99 }, undefined], height), undefined);
  assert.equal(pictureBand({ width, height, data: data.fill(75) }), undefined);
});

test("a held monochrome face can replace a fragmented mask, but the previous colours cannot fill an empty frame", () => {
  const hand = { id: 1, span: 46, points: Array.from({ length: 21 }, () => ({ x: 85, y: 55 })) };
  const track = gridTracker(3, true);
  assert.ok(track(syntheticGrid(3, [0, 2, 3, 4, 5, 0, 2, 3, 4], 18), 0, [hand]).box);
  const orange = syntheticGrid(3, Array(9).fill(3), 18);
  const next = track(orange, 1 / 30, [hand]);
  assert.ok(next.box && next.box.w > 40 && next.box.h > 40);
  assert.ok(next.projection && next.projection.faces[0].cells.filter(c => c === 3).length >= 6);
  const empty = track({ ...orange, data: new Uint8ClampedArray(orange.data.length) }, 2 / 30, [hand]);
  assert.equal(empty.projection, undefined);
  assert.deepEqual(empty.faces, []);
});

test("rigid tracking samples fresh pixels while the hand detector blinks", () => {
  const cells = [0, 2, 3, 4, 5, 0, 2, 3, 4];
  const hand = { id: 1, span: 25, points: Array.from({ length: 21 }, () => ({ x: 72, y: 42 })) };
  const track = gridTracker(3, true);
  const image = syntheticGrid(3, cells, 10);
  assert.deepEqual(track(image, 0, [hand]).projection?.faces[0].cells, cells);
  const changed = cells.slice().reverse();
  assert.deepEqual(track(syntheticGrid(3, changed, 10), 1 / 30, []).projection?.faces[0].cells, changed);
  assert.equal(track({ ...image, data: new Uint8ClampedArray(image.data.length) }, 2 / 30, []).projection, undefined);
  assert.equal(gridTracker(2, true)(image, 0).projection, undefined);
});

function warmTop(order = 3): Pixels {
  const width = 320, height = 240, data = new Uint8ClampedArray(4 * width * height);
  function fill(x: number, y: number, w: number, h: number, rgb: number[]) {
    for (let v = y; v < y + h; v++) for (let u = x; u < x + w; u++) data.set(rgb, 4 * (v * width + u));
  }
  fill(90, 42, 90, 60, [224, 207, 188]);
  fill(90, 102, 90, 60, [236, 101, 15]);
  fill(120, 102, 30, 20, [208, 35, 32]);
  for (let i = 1; i < order; i++) for (let j = 1; j < order; j++)
    fill(88 + 90 * i / order, 40 + 60 * j / order, 4, 4, [42, 26, 17]);
  if (order === 3) fill(131, 69, 8, 6, [44, 89, 199]); // centre logo
  return { width, height, data };
}

test("a warm white 3x3 face with a logo anchors both visible sides, not just the saturated strip", () => {
  const image = warmTop();
  assert.equal(estimateFrameSize(image), 3);
  const s = gridTracker(3, true)(image, 0);
  assert.equal(s.faces.length, 2);
  assert.deepEqual(s.faces[0].cells, Array(9).fill(1));
  assert.deepEqual(s.faces[1].cells, [3, 0, 3, 3, 3, 3, 3, 3, 3]);
  assert.equal(s.faces[1].edge, 2);
  assert.deepEqual(s.faces[0].corners.slice(2).reverse(), s.faces[1].corners.slice(0, 2));
  assert.ok(s.box && s.box.y <= 44 && s.box.y + s.box.h >= 159 && s.box.w >= 86);
  for (const order of [1, 6]) {
    const other = warmTop(order);
    assert.notEqual(estimateFrameSize(other), 3);
    assert.equal(gridTracker(3, true)(other, 0).closeSide, undefined);
  }
});

test("a clipped row can maintain bounds but cannot shrink the face, invent colours or bridge a lost track", () => {
  const track = gridTracker(3, true);
  const image = warmTop();
  const { box } = track(image, 0);
  image.data.fill(0, 4 * 61 * image.width);
  const strip = track(image, 0.03);
  assert.ok(strip.closeSide && box && strip.box && strip.box.h >= box.h && strip.box.w >= box.w);
  assert.deepEqual(strip.faces, []);
  assert.equal(strip.projection, undefined);
  const blank = { ...image, data: new Uint8ClampedArray(image.data.length) };
  assert.equal(track(blank, 0.05).box, undefined);
  blank.data.fill(230);
  assert.equal(track(blank, 0.08).closeSide, undefined);
  assert.equal(track(image, 0.17).closeSide, undefined);
});

test("occluded motion needs a continuous fingertip and local colour flow distinct from palm and cube motion", () => {
  function view(time: number, shift = 0, flick = 0, id = 1): Observation {
    const points = Array.from({ length: 21 }, (_, i) => ({ x: 100 + shift + (i === 8 ? flick : 0), y: i === 0 ? 200 : 100 }));
    return { time, closeSide: 100, faces: [], hands: [{ id, span: 100, points }] };
  }
  const a = view(0), b = view(0.02, 3, 10);
  const patches = (motion: number, colour = 2) => Array.from({ length: 18 }, (_, i) => ({
    x: (i < 6 ? 1 : 1.7) + (i % 3) * 0.1, y: 1 + Math.floor(i / 3) * 0.1,
    u: 0.03 + (i < 6 ? motion : 0), v: 0, colour,
  }));
  const tracks = patches(0.1);
  const stroke = stickerStroke(a, b, tracks);
  assert.ok(stroke && stroke.tip === 8 && stroke.dx === 10 && stroke.dy === 0);
  const actions = videoActions(3, [{ ...a, stroke, contactTime: b.time }, b]);
  assert.equal(actions.length, 1);
  assert.equal(actions[0].evidence, "motion");
  assert.deepEqual(actions[0].candidates, []);
  assert.deepEqual(actions[0].finger, { hand: 1, tip: 8 });
  assert.equal(stickerStroke(a, view(0.02, 13), tracks), undefined); // rigid palm
  assert.equal(stickerStroke(a, b, patches(0)), undefined); // moving finger over stationary stickers
  assert.equal(stickerStroke(a, b, patches(-0.1)), undefined);
  assert.equal(stickerStroke(a, b, patches(0.1, 1)), undefined); // warm reflections on skin
  assert.equal(stickerStroke(a, view(0.02, 3, 10, 2), tracks), undefined);
  assert.equal(stickerStroke(a, view(0.1, 3, 10), tracks), undefined);
  assert.equal(stickerStroke(a, b, tracks.slice(0, 8)), undefined);
});

test("3x3 inspection votes use distinct pre-pickup images, not grids, repeats or the solve", () => {
  const frames = Array.from({ length: 6 }, (_, i) =>
    [0, 1, 2, 3].map((k) => projected(i * 0.2 + k / 30, base, 4 * i + (i % 4)))).flat();
  const cell = frames[1].projection!.faces[0].cells;
  cell[0] = (cell[0] + 1) % 6;
  const after = frames.map((s, i) => projected(1.2 + s.time, "R U", i));
  const result = reconstructInitial(3, [...frames, ...after], 0, 1.2);
  assert.equal(result.status, "unique");
  assert.deepEqual(result.state, facelets(prepareCube(3, base)));
  const single = frames[0];
  assert.equal(reconstructInitial(3, [single, single, ...after], 0, 1.2).status, "insufficient");
  assert.notEqual(reconstructInitial(3, frames.map((s) => ({ ...s, time: 0 })), 0, 1.2).status, "unique");
});

test("an ambiguous inspection needs repeated, ordered opening images, not a single frame or the finish", () => {
  const hidden = new Set(cubeLayout(3).edges.slice(0, 2).flat());
  const inspection = Array.from({ length: 24 }, (_, i) => {
    const s = projected(i / 30, base, i);
    for (const face of s.projection!.faces) {
      const grid = orientations(3)[i].grids[(face.edge ?? -1) + 1];
      face.cells = face.cells.map((c, k) => hidden.has(grid[k]) ? -1 : c);
    }
    return s;
  });
  const rest = [0, 1, 2, 3].map((k) => projected(1 + k / 30, base, 13));
  const turned = [0, 1, 2, 3].map((k) => projected(1.3 + k / 30, `${base} R`, 13));
  const recover = (frames: Observation[], end?: number) => reconstructInitial(3, [...inspection, ...frames], 0, 1, end);
  assert.equal(recover([...rest, ...turned]).status, "ambiguous");
  assert.equal(recover(turned, 2).status, "ambiguous");
  assert.equal(recover([...rest, turned[0], turned[0], turned[0]], 2).status, "ambiguous");
  assert.equal(recover([...rest, ...turned.map((s) => ({ ...s, time: s.time + 1 }))], 3).status, "ambiguous");
  const result = recover([...rest, ...turned], 2);
  assert.equal(result.status, "unique");
  assert.equal(result.opening, true);
  assert.deepEqual(result.state, facelets(prepareCube(3, base)));
});

test("a sustained pickup precedes a late layer read; a flash cannot start or end a projected solve", () => {
  const frames = frameTimes(30, 6).map((time) => ({
    ...projected(time, time < 4 ? base : "", 0),
    activity: { upper: time === 0.5 || (time >= 1.5 && time < 4) ? 0.06 : 0,
      lower: time >= 4.2 && time < 4.5 ? 0.09 : 0 },
  }));
  const range = suggestRange(frames, 6, 3, base, 3.5);
  assert.equal(range.start, 1.5);
  assert.ok(range.end >= 4.2 && range.end <= 4.5);
  assert.equal(videoPickup(frames.slice(0, 44), 3, 0, 1.45), undefined);
  const both = [...frames.slice(0, -1), ...frames.map((s) => ({ ...s, time: s.time + 6 }))];
  const attempts = videoAttempts(both, 3, 12);
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0].start, 1.5);
  assert.ok(attempts[0].end < attempts[1].inspection);
  assert.ok(Math.abs(attempts[1].start - 7.5) < 1e-6);
  assert.ok(attempts[1].end >= 10.2 && attempts[1].end <= 10.5);
  assert.deepEqual(videoAttempts(both, 4, 12), []);
});

test("a late blindfolded pickup includes memorisation on the clock, but not in action tracking", () => {
  function attempt(height: number, lostId = false, oneView = false) {
    const frames = frameTimes(30, 30).map((time, i) => {
      const raised = time >= 25 && time < 25.5;
      return {
        ...projected(time, time < 28 ? base : "", oneView ? 0 : i % 24),
        hands: [1, 2].map(id => ({
          id: lostId && id === 1 && time >= 25.3 ? 3 : id, span: 52,
          points: Array.from({ length: 21 }, () => ({ x: 60, y: raised && id === 1 ? height : 55 })),
        })),
        activity: { upper: time >= 21 && time < 28 ? 0.06 : 0, lower: time >= 28.2 && time < 28.5 ? 0.09 : 0 },
      };
    });
    const attempts = videoAttempts(frames, 3, 30);
    assert.equal(attempts.length, 1);
    return attempts[0];
  }
  const range = attempt(-90);
  assert.equal(range.start, 21);
  assert.equal(range.inspection, 21);
  assert.equal(range.execution, 25.5);
  assert.equal(inspectionEnd(3, range), 25.5);
  assert.equal(actionCheckRange(range, undefined, 0, 30).range.start, 25.5);
  assert.equal(attempt(-40).execution, undefined);
  assert.equal(attempt(-90, true).execution, undefined);
  assert.equal(attempt(-90, false, true).execution, undefined);
});

test("a sustained change of face keeps four independent rolls but never fills missing centres or long gaps", () => {
  const initial = cubeLayout(3).solved;
  const held = { cells: Array(9).fill(0), quality: 0.99, corners: [] };
  const turned = { ...held, cells: [1, 0, 5, 1, 1, 0, 4, 2, 2] };
  const frames = Array.from({ length: 92 }, (_, index) => ({ index, time: index / 30, pulse: 0, reads: [] }));
  const samples: Observation[] = frames.map(({ time }) => ({ time, faces: [held] }));
  assert.equal(faceTrack(initial, samples, frames), undefined);
  samples[20].faces = [turned];
  samples[20].hypotheses = Array.from({ length: 30 }, () => ({ faces: [turned], score: 9, camera: [0, 0, 1, 0, 0, 0] }));
  assert.equal(faceTrack(initial, samples, frames), undefined);
  for (let i = 21; i < frames.length; i++) samples[i].faces = i >= 60 && i < 91 ? [] : [turned];
  samples[24].faces = [{ ...turned, occluded: [4] }];
  const track = faceTrack(initial, samples, frames);
  assert.ok(track && track.from < 20);
  const rolls = track.rotations.map(map => {
    const read = map.get(frames[21])![0];
    assert.equal(read.poses.length, 1);
    assert.deepEqual(read.poses, map.get(frames[59])![0].poses);
    assert.ok(!map.has(frames[24]) && !map.has(frames[91]));
    return read.poses[0][0];
  });
  assert.equal(new Set(rolls).size, 4);
});

test("projected tracking separates regrips from turns at 30 fps and never fills a missing solution", () => {
  const alg = "R U F' L";
  // The extra B/B' is deliberate: applying the inverse setup would miss it.
  const moves = ["L'", "B", "B'", "F", "U'", "R'"];
  const range = { inspection: 0, start: 0.3, end: 2.4 };
  const frames = frameTimes(30, range.end).map((time, i) => {
    const step = Math.max(0, Math.floor((i - 6) / 9));
    const s = projected(time, [alg, ...moves.slice(0, step)].join(" "), Math.floor(i / 5) % 24);
    if (i === 33) return { time, faces: [] };
    if (i % 7 === 0) s.projection!.faces[1].cells[2] = -1;
    if (i === 20) s.projection!.faces[0].cells[1] = (s.projection!.faces[0].cells[1] + 1) % 6;
    return s;
  });
  const check = (observations: Observation[], scramble = alg) =>
    recognize(3, scramble, observations, range, checkFrameRate("333", frameTimes(30, range.end), range));
  const run = check(frames);
  assert.equal(run.failure, undefined);
  assert.deepEqual(run.moves.map((m) => m.move), moves);
  assert.ok(run.moves.every((m) => frames.some((s) => s.time === m.time && s.projection)));
  assert.deepEqual(check(frames, base).moves, []);
  assert.equal(check(frames.filter((s) => s.time < 0.8 || s.time > 1.5)).failure, "gap");
  const oneFace = frames.map((s) => s.time < 1.8 || !s.projection ? s :
    { ...s, projection: { ...s.projection, faces: s.projection.faces.slice(0, 1) } });
  assert.deepEqual(check(oneFace).moves, []);
  const unfinished = frames.map((s) => s.time < 2 ? s : projected(s.time, "R", 3));
  assert.deepEqual(check(unfinished).moves, []);
  assert.deepEqual(recognize(3, alg, frames, range, { minimum: 30, fps: null, failure: "unknown-fps" }).moves, []);
});

// The setup is only an initial state. The camera sees neither a turn label
// nor the intermediate alignments; hand positions are in analysis pixels.
test("a partially turned row follows the cylinder of rotation and never borrows its previous pixels", () => {
  const width = 240, height = 200, angle = 0.59;
  const frame = { width, height, data: new Uint8ClampedArray(width * height * 4) };
  const labels = new Int8Array(width * height).fill(-1);
  const colours = [0, 1, 2, 3, 4, 5, 0, 1, 2];
  // Orthographic view: rotate the top stickers at depth 1.5 pitches about
  // the vertical axis. The trailing two rows are still aligned.
  const offset = 1.5 * Math.sin(angle);
  for (const [i, colour] of colours.entries()) {
    const column = i % 3 - 1, half = i < 3 ? 9 : 11;
    const x = Math.round(120 + 25 * (i < 3 ? column * Math.cos(angle) + offset : column));
    const y = 75 + Math.floor(i / 3) * 25;
    for (let row = y - 11; row <= y + 11; row++) labels.fill(colour, row * width + x - half, row * width + x + half + 1);
  }
  const tracker = stickerTracker();
  const scan = (time: number) => tracker(frame, time, { x: 82, y: 62, w: 76, h: 76 }, labels, [[120, 100, 25, 0, 0, 0]], 75);
  const match = scan(0)?.find(({ layer }) => layer?.axis === 1 && layer.sign === -1);
  assert.ok(match?.layer && Math.abs(match.layer.angle - angle) < 0.1);
  const face = match.faces[0];
  assert.deepEqual(face.cells, colours);
  assert.ok(face.sites && Math.abs(face.sites[1].x - 120 - 25 * offset) < 4 && Math.abs(face.sites[4].x - 120) < 4);
  labels.fill(-1);
  assert.equal(scan(1 / 30), undefined);
});

test("piece filtering preserves legal scrambled stickers in every camera orientation", () => {
  for (let pose = 0; pose < 24; pose++) {
    const { faces } = sample(3, 0, "U R2 B F2 D L", pose);
    assert.equal(physicalGrid(faces), faces);
  }
});

function hiddenTurns(count: number, distance = 14, fps = 30, corrupt = false) {
  const setup = "R L2 U F", moves = ["F'", "U'", "L2", "R'"];
  const left = Math.floor(fps * 0.45), right = left + distance;
  const pulses = [left + 3, left + 7, left + 11].slice(0, count);
  const range = { inspection: 0, start: 0.3, end: 2.4 };
  const times = frameTimes(fps, range.end);
  const frames = times.map((time, i) => {
    const turns = i < right ? 0 : count + Math.floor((i - right) / (fps * 0.3));
    const view = Math.floor(i / 6) % 24;
    const s = projected(time, [setup, ...moves.slice(0, turns)].join(" "), view);
    if (i > left && i < right) {
      s.projection = corrupt && i === left + 6 ? projected(time, "D2 B L", view).projection : undefined;
    }
    const dx = pulses.filter((p) => i >= p).length * 11;
    s.hands = [{ id: 1, span: 65, points: Array.from({ length: 21 }, (_, k) => ({ x: 45 + (k === 8 ? dx : 0), y: 50 })) }];
    return s;
  });
  return { frames, moves, pulses, check: () => recognize(3, setup, frames, range, checkFrameRate("333", times, range)) };
}

test("two and three missing turns are realigned bidirectionally to palm-relative finger motion", () => {
  for (const count of [2, 3]) {
    const { check, moves, pulses, frames } = hiddenTurns(count);
    const result = check();
    assert.equal(result.failure, undefined);
    assert.deepEqual(result.moves.map((m) => m.move), moves);
    assert.deepEqual(result.moves.slice(0, count).map((m) => m.time), pulses.map((i) => frames[i].time));
  }
});

test("one isolated incorrect alignment does not split the recovery window", () => {
  const { check, moves } = hiddenTurns(3, 14, 30, true);
  assert.deepEqual(check().moves.map((m) => m.move), moves);
});

test("lookahead counts all source frames at 60 Hz, not just detections", () => {
  const boundary = hiddenTurns(2, 30, 60);
  assert.deepEqual(boundary.check().moves.map((m) => m.move), boundary.moves);
  const past = hiddenTurns(2, 31, 60);
  assert.deepEqual(past.check().moves, []);
});

test("continuous finger tracks can bridge a missing box, never a handoff or a cut", () => {
  const { check, frames, moves, pulses } = hiddenTurns(3, 24, 30);
  for (const s of frames) if (!s.projection) delete s.box;
  const result = check();
  assert.deepEqual(result.moves.map((m) => m.move), moves);
  assert.deepEqual(result.moves.slice(0, 3).map((m) => m.time), pulses.map((i) => frames[i].time));
  const initial = facelets(prepareCube(3, "R L2 U F"));
  const pulse = () => evidence(frames, pulses[0], initial).pulse;
  assert.ok(pulse() > 0.19);
  const interrupted = frames[pulses[1]].hands![0];
  interrupted.id = 2;
  assert.equal(pulse(), 0);
  interrupted.id = 1;
  frames.splice(pulses[1], 4);
  assert.equal(pulse(), 0);
  assert.equal(check().failure, "gap");
});

test("a moving hand cannot manufacture a change in sticker state", () => {
  const { frames, check } = hiddenTurns(3);
  for (const [i, s] of frames.entries()) if (s.projection) s.projection = projected(s.time, "R L2 U F", i % 24).projection;
  assert.deepEqual(check().moves, []);
});

test("a lower scoring grid can outvote an inconsistent first choice across time", () => {
  const setup = "R F U", moves = ["U'", "F'", "R'"];
  const range = { inspection: 0, start: 0.3, end: 1.7 };
  const frames = frameTimes(30, range.end).map((time, i) => {
    const s = projected(time, [setup, ...moves.slice(0, Math.floor(i / 12))].join(" "), i % 24);
    const actual = { ...s.projection!, score: 7 };
    s.projection = projected(time, ["D B2", "F L", "R2 F2 B"][i % 3], i % 24).projection;
    s.hypotheses = [actual];
    return s;
  });
  assert.deepEqual(recognize(3, setup, frames, range, { minimum: 30, fps: 30 }).moves.map((m) => m.move), moves);
});

test("reject same/opposite, mirrored and duplicate pieces without discarding other stickers", () => {
  const { corners, edges, solved } = cubeLayout(3);
  const groups = [pieceGroup(corners, solved, 3), pieceGroup(edges, solved, 2)];
  const [e, other] = edges, [corner] = corners;
  for (const colours of [[0, 0], [1, 4]]) {
    const state = solved.map(() => -1);
    e.forEach((k, i) => { state[k] = colours[i]; });
    assert.equal(possible(groups, state), false);
  }
  const reflected = solved.slice();
  [reflected[corner[0]], reflected[corner[1]]] = [reflected[corner[1]], reflected[corner[0]]];
  assert.equal(possible(groups, reflected), false);
  const duplicate = solved.slice(), reject = new Set<number>();
  other.forEach((k, i) => { duplicate[k] = solved[e[i]]; });
  assert.equal(possible(groups, duplicate, reject), false);
  assert.deepEqual(reject, new Set([...e, ...other]));
  const grids = sample(3, 0, "").faces;
  assert.equal(physicalGrid(grids), grids);
  grids[1].cells[1] = grids[0].cells[5];
  const filtered = physicalGrid(grids);
  assert.equal(filtered[0].cells[5], -1);
  assert.equal(filtered[1].cells[1], -1);
  assert.equal(filtered[1].cells[4], grids[1].cells[4]);
});

test("a solved endpoint and a preferred block cannot decide the order of opposite layers", () => {
  const setup = "R U L R'", moves = ["R", "L'", "U'", "R'"];
  const range = { inspection: 0, start: 0.2, end: 1.8 };
  const times = frameTimes(30, range.end);
  const track = (hideOrder: boolean) => {
    const frames = times.map((time, i) => {
      const step = Math.max(0, Math.floor((i - 3) / 9)), view = Math.floor(i / 4);
      const s = projected(time, [setup, ...moves.slice(0, step)].join(" "), view);
      if (hideOrder && step === 1) {
        // Only the stickers shared by both possible intermediate states
        // are in view. The rest of the video is identical, including EOF.
        const other = sample(3, time, `${setup} L'`, view);
        s.projection!.faces.forEach((f, j) => {
          f.cells = f.cells.map((c, k) => c === other.faces[j].cells[k] ? c : -1);
        });
      }
      return s;
    });
    return recognize(3, setup, frames, range, checkFrameRate("333", times, range));
  };
  assert.deepEqual(track(false).moves.map((m) => m.move), moves);
  const hidden = track(true);
  assert.equal(hidden.failure, "ambiguous");
  assert.deepEqual(hidden.moves, []);
});

function sequence(n: number) {
  return [
    sample(n, 0, base),
    ...inverse.map((_, i) => sample(n, (i + 1) * 0.12, [base, ...inverse.slice(0, i + 1)].join(" "))),
  ];
}

function inspectionViews(n: number, alg: string, single = true) {
  return Array.from({ length: 6 }, (_, j) => {
    const still = sample(n, j * 0.3, alg, 4 * j + (j % 4));
    if (single) still.faces.length = 1;
    return [still, { ...still, time: still.time + 0.03 }];
  }).flat();
}

test("the inspection cube follows supported rigid poses without warping, spinning through gaps or mutating evidence", () => {
  const range = { inspection: 0, start: 1, end: 2 };
  for (const n of [3, 5]) {
    const model = prepareCube(n, base);
    const frame = (time: number, pose: number) => {
      const s = sample(n, time, base, pose);
      s.faces.length = 2;
      s.faces[0].corners = [{ x: 0, y: 0 }, { x: 80, y: 0 }, { x: 80, y: 100 }, { x: 0, y: 100 }];
      s.faces[1].corners = [{ x: 80, y: 100 }, { x: 80, y: 0 }, { x: 140, y: 0 }, { x: 140, y: 100 }];
      return s;
    };
    const frames = [frame(0.1, 0), frame(0.14, 0), frame(0.4, 9), frame(0.84, 1), frame(0.88, 1)];
    const original = structuredClone(frames);
    const view = inspectionView(model, frames, range)!;
    const first = view(0.1), last = view(0.88);
    const { normal, down } = orientations(n)[0];
    const projected = new Vector3(...normal).applyQuaternion(first);
    assert.ok(projected.distanceTo(new Vector3(-0.6, 0, 0.8)) < 1e-6);
    // The software 3D fallback sees the same face and screen up direction.
    const fallback = camera(n, 0, "right", cameraAxes(first));
    assert.ok(fallback.visible(normal) && fallback.project(normal)[0] < 0 && fallback.project(down)[1] > 0);
    assert.ok(first.angleTo(view(0.4)) < 1e-6); // no support for the outlier
    assert.ok(Math.abs(first.angleTo(last) - Math.PI / 2) < 1e-6);
    const halfway = view(0.69);
    assert.ok(Math.abs(first.angleTo(halfway) - Math.PI / 4) < 1e-6);
    assert.ok(Math.abs(last.angleTo(halfway) - Math.PI / 4) < 1e-6);
    assert.ok(last.angleTo(view(1)) < 1e-6);
    assert.ok(halfway.equals(view(0.69)));
    assert.deepEqual(frames, original);
    assert.equal(inspectionView(model, frames.slice(0, 1), range), undefined);
    assert.equal(inspectionView(model, inspectionViews(n, base), range), undefined);
    assert.equal(inspectionView(prepareCube(n, "U"), frames, range), undefined);
  }
});

test("separate a trailing monochrome cube only across a genuine break in inspection", () => {
  const prefix = [sample(3, 0, ""), sample(3, 0.03, "")];
  const next = inspectionViews(3, base).map((s) => ({ ...s, time: s.time + 1 }));
  const result = reconstructInitial(3, [...prefix, ...next], 0, 3);
  assert.deepEqual(result.state, reconstructInitial(3, next, 0, 3).state);
  assert.equal(result.status, "unique");
  assert.equal(result.filtered, 1);
  const continuous = [...prefix, sample(3, 0.5, ""), ...next];
  assert.equal(reconstructInitial(3, continuous, 0, 3).status, "conflict");
  const mixed = [sample(3, 0, "R"), sample(3, 0.03, "R"), ...next];
  assert.equal(reconstructInitial(3, mixed, 0, 3).status, "conflict");
});

test("reconstruct a unique pre-solve state from separate faces and multi-face views, without any candidates", () => {
  for (let n = 2; n <= 7; n++) {
    const alg = base + (n > 3 ? " Rw2 2F 2U Lw" : "");
    const expected = cubeLayout(n).canonical(facelets(prepareCube(n, alg)));
    for (const single of [true, false]) {
      const frames = inspectionViews(n, alg, single);
      frames.push(sample(n, 2, "U"), sample(n, 2.03, "U"));
      const result = reconstructInitial(n, frames, 0, 2);
      assert.equal(result.status, "unique", `${n} / ${single}`);
      assert.equal(result.measured, n * n * 6);
      assert.deepEqual(result.state, expected);
    }
  }
});

test("repeated three-face views reject background patches but never hide conflicting sides or marked faces", () => {
  const frames = inspectionViews(2, base, false).flatMap((s) => [s, { ...s, time: s.time + 0.14 }]);
  frames.sort((a, b) => a.time - b.time);
  const background = sample(2, 1.8, "");
  background.faces.length = 1;
  frames.push(background, { ...background, time: 1.83 });
  const result = reconstructInitial(2, frames, 0, 2);
  assert.equal(result.status, "unique");
  assert.equal(result.filtered, 1);
  assert.deepEqual(result.state, cubeLayout(2).canonical(facelets(prepareCube(2, base))));
  const marked = { ...background, time: 1.9, marked: true };
  assert.equal(reconstructInitial(2, [...frames, marked], 0, 2).status, "conflict");
  const wrong = sample(2, 1.9, base);
  wrong.faces[1].cells[0] = (wrong.faces[1].cells[0] + 1) % 6;
  for (const time of [1.96, 1.99, 2.1, 2.13]) frames.push({ ...wrong, time });
  assert.equal(reconstructInitial(2, frames, 0, 2.2).status, "conflict");
});

test("manually marked faces work without adjacent frames and one occluded sticker is inferred, never counted as measured", () => {
  const marked = inspectionViews(3, base).filter((_, i) => i % 2 === 0).map((s) => ({ ...s, marked: true }));
  marked[0].faces[0].cells[0] = -1;
  const result = reconstructInitial(3, marked, 0, 2);
  assert.equal(result.marked, 6);
  assert.equal(result.measured, 53);
  assert.deepEqual(result.state, facelets(prepareCube(3, base)));
  assert.equal(marked[0].faces[0].cells[0], -1);
});

test("no state for an unknown pickup, sparse or ambiguous observations, or a single flipped edge", () => {
  const views = inspectionViews(3, base);
  assert.equal(reconstructInitial(3, views, 0).status, "no-start");
  assert.equal(reconstructInitial(3, views, 0, 0.9).status, "insufficient");
  const four = reconstructInitial(3, views, 0, 1.2);
  assert.equal(four.status, "ambiguous");
  assert.equal(four.state, undefined);
  const [a, b] = cubeLayout(3).edges[0];
  const illegal = facelets(prepareCube(3, base));
  [illegal[a], illegal[b]] = [illegal[b], illegal[a]];
  views.forEach((frame, i) => {
    const j = Math.floor(i / 2);
    frame.faces[0].cells = orientations(3)[4 * j + (j % 4)].grids[0].map((k) => illegal[k]);
  });
  assert.equal(reconstructInitial(3, views, 0, 2).status, "conflict");
});

test("match across rounds by state modulo rotation, rejecting ties and vetoing local matches to a different state", () => {
  for (let n = 2; n <= 7; n++) {
    const first = { ...target, round: "1", moves: base };
    const final = { ...first, round: "f", moves: base + " L L' x y2" };
    const other = { ...first, round: "2", moves: base + " U" };
    const state = facelets(prepareCube(n, base));
    const frames = inspectionViews(n, other.moves, false);
    const rank = (candidates: typeof first[]) => indexScrambles(n, candidates, frames).rank(0, 2, state);
    assert.equal(recommendation(rank([other, final]))?.candidate, final);
    assert.equal(recommendation(rank([other])), undefined);
    const tied = rank([other, final, first]);
    assert.equal(tied.filter((m) => m.exact).length, 2);
    assert.deepEqual(tied.map((m) => m.confidence), [100, 100, 0]);
    assert.equal(recommendation(tied), undefined);
  }
});

test("real cubing.js solver produces a replayable setup on 2–7, including inner slices and odd wing permutations", async () => {
  const search = await import("cubing/search");
  search.setSearchDebug({ logPerf: false });
  for (let n = 2; n <= 7; n++) {
    const alg = base + (n >= 4 ? " 2R 2U 2F 2D 2R2 2L" : "") + (n >= 6 ? " 3R 3L 3R 3F 3U" : "");
    const state = cubeLayout(n).canonical(facelets(prepareCube(n, alg)))!;
    const moves = await equivalentScramble(n, state, search);
    assert.deepEqual(facelets(prepareCube(n, moves)), state);
    assert.doesNotThrow(() => prepareModel(String(n).repeat(3), moves, []));
  }
  const invalid = facelets(prepareCube(3, base));
  const [a, b, c] = cubeLayout(3).corners[0];
  [invalid[a], invalid[b], invalid[c]] = [invalid[c], invalid[a], invalid[b]];
  await assert.rejects(equivalentScramble(3, invalid, search));
});

function solveHands(second: (t: number) => number | undefined): Observation[] {
  const palm = (id: number, x: number) => ({ id, span: 50, points: Array.from({ length: 21 }, () => ({ x, y: 60 })) });
  return frameTimes(30, 6).map((time) => {
    const x = second(time);
    const hands = [palm(1, 70 + 18 * Math.cos(time * 10))];
    if (x !== undefined) hands.push(palm(2, x));
    return { time, hands, faces: [], box: { x: 40, y: 40, w: 80, h: 80 } };
  });
}

test("OH votes use the solve interval and nearby tracked hands, not timer touches or another hand in frame", () => {
  const frames = solveHands((t) => (t < 1.4 || t > 4.6 || Math.abs(t - 3) < 0.25 ? 120 : 250));
  const pickup = { start: 1.4, end: 4.6 };
  assert.equal(solveHandUsage(frames, 0, 6, pickup)?.event, "333oh");
  assert.equal(solveHandUsage(frames, 0, 6, pickup, true)?.event, "333");
  assert.equal(handUsage(solveHands(() => undefined), 0, 6)?.event, "333oh");
  assert.equal(handUsage(solveHands(() => 220), 0, 6)?.event, "333oh");
  assert.equal(solveHandUsage(solveHands(() => undefined), 0, 100), undefined);
});

test("a bystander, an inspection rest and two short supporting grips are different hand evidence", () => {
  const { box, hands } = solveHands(() => 115)[0];
  const bystander = solveHands(() => 250)[0].hands![1];
  assert.deepEqual(handsAtCube([{ ...bystander, id: 3 }, ...hands!], box), hands);
  const pair = solveHands((t) => Math.abs(t - 2) <= 0.13 || Math.abs(t - 4) <= 0.13 ? 130 : undefined);
  assert.equal(handUsage(pair, 0, 6)?.event, "333");
  const touch = solveHands((t) => Math.abs(t - 3) <= 0.25 ? 130 : undefined);
  assert.equal(handUsage(touch, 0, 6)?.event, "333oh");
  const pickup = { start: 3.8, end: 5.9 };
  const usage = solveHandUsage(solveHands((t) => t < 4 ? 220 : 115), 0, 6, pickup);
  assert.equal(usage?.start, pickup.start);
  assert.equal(usage?.end, pickup.end);
  assert.equal(usage?.event, "333");
});

test("a steady hand supporting the cube is not the same as a parked hand away from the puzzle", () => {
  const support = solveHands(() => 115);
  assert.equal(handUsage(support, 0, 6)?.ratio, 0);
  assert.equal(solveHandUsage(support, 0, 6)?.event, "333");
  const parked = solveHands(() => 130);
  for (const s of parked) if (s.time < 2) s.box!.w = 60;
  assert.equal(handUsage(parked, 0, 6)?.event, "333oh");
  for (const s of support) s.hands![0] = support[0].hands![0];
  assert.equal(handUsage(support, 0, 6)?.event, "333");
});

test("a missing model, isolated frames or changing tracker ids are not one-handed evidence", () => {
  const single = solveHands(() => undefined);
  for (const frames of [single.filter((_, i) => i % 3 === 0), single.map((s) => ({ ...s, hands: undefined })),
    single.map((s, i) => ({ ...s, hands: [{ ...s.hands![0], id: i }] }))]) {
    const result = handUsage(frames, 0, 6);
    assert.equal(result?.event, "333");
    assert.equal(result?.reliable, false);
  }
});

test("start at the first sustained layer permutation, not a pickup, regrip or whole-cube rotation", () => {
  for (let n = 2; n <= 7; n++) {
    const pose = orientations(n).indexOf(frontView(n));
    const frames = (move: string) => frameTimes(30, 1).map((t, i) => ({
      ...sample(n, t, i < 18 ? base : `${base} ${move}`, pose),
      box: { x: i, y: i, w: 80, h: 80 }, activity: { upper: 0.9, lower: 0.9 },
    }));
    for (const move of ["", "x", "y", "z2"]) assert.equal(firstLayerTurn(frames(move), n), undefined, `${n} ${move}`);
    const turn = frames("F");
    assert.equal(firstLayerTurn(turn.slice(0, 19), n), undefined);
    assert.equal(firstLayerTurn(turn, n), turn[17].time, `${n} F`);
    assert.equal(suggestRange(turn, 1, n, base).start, turn[17].time);
  }
});

test("partial first turns require a changed grid plus repeated relative finger and layer motion", () => {
  const frames = (move: string, n = 3) => solveHands(() => undefined).slice(0, 36).map((s, i) => {
    const pose = orientations(n).indexOf(frontView(n));
    const face = sample(n, s.time, i < 18 ? base : `${base} ${move}`, pose).faces[0];
    s.hands![0].points[8].x += i % 2 * 5;
    return {
      ...s, faces: [face], activity: { upper: 0, lower: 0 },
      flow: { move: "U", support: 5, strength: 0.07, residual: 0.01 },
    };
  });
  assert.equal(firstLayerTurn(frames(""), 3), undefined);
  assert.equal(firstLayerTurn(frames("z"), 3), undefined);
  for (const n of [2, 3, 4, 5, 6, 7]) assert.equal(firstLayerTurn(frames("y", n), n), undefined);
  const turn = frames("U");
  assert.equal(firstLayerTurn(turn, 3), turn[18].time);
  const masked = turn.map((s) => ({ ...s, faces: [{ ...s.faces[0], occluded: [4] }] }));
  assert.equal(firstLayerTurn(masked, 3), undefined);
  assert.equal(firstLayerTurn(turn.map((s) => ({ ...s, flow: undefined })), 3), undefined);
  assert.equal(firstLayerTurn(turn.map((s) => ({ ...s, hands: undefined })), 3), undefined);
  const flash = frames("");
  flash[18] = turn[18];
  assert.equal(firstLayerTurn(flash, 3), undefined);
});

test("hand usage excludes both inspection and a long timer shot after the last tracked cube", () => {
  const frames = solveHands((t) => t < 1 || t > 3 ? 110 : undefined);
  for (const s of frames) if (s.time <= 3) s.faces = sample(3, s.time, base).faces;
  assert.equal(turnHandUsage(frames, 1, 6)?.event, "333oh");
  assert.equal(turnHandUsage(frames, 1, 6)?.end, 3.2);
});

test("camera-relative observations work without a scramble; a reference cannot add or overwrite moves", () => {
  for (let n = 2; n <= 7; n++) {
    const view = orientations(n).indexOf(frontView(n));
    const turns = ["F", "R", ...(n >= 3 ? ["F2", "R'"] : []), ...(n >= 4 ? ["2R", "Uw"] : [])];
    const frames = Array.from({ length: turns.length + 1 }, (_, i) =>
      sample(n, i * 0.08, [base, ...turns.slice(0, i)].join(" "), view),
    );
    const events = videoActions(n, frames);
    assert.deepEqual(
      events.map((a) => a.candidates[0]),
      turns,
    );
    const original = structuredClone(events);
    assert.equal(crossCheck(n, events, "", windowRange).size, 0);
    const checked = crossCheck(n, events, base, windowRange);
    assert.deepEqual(
      events.map((a) => checked.get(a)?.move),
      turns,
    );
    assert.equal(crossCheck(n, events, "F U", windowRange).get(events[0])?.status, "conflict");
    assert.deepEqual(events, original);
    assert.deepEqual(videoActions(n, [frames[0], { ...frames[0], time: 0.05 }]), []);
    assert.deepEqual(videoActions(n, [frames[0], { ...frames[1], time: 0.5 }]), []);
    assert.deepEqual(videoActions(n, [frames[0], { time: 0.05, faces: [] }]), []);
    const rotations = orientations(n).map((_, i) => sample(n, i / 30, base, i));
    assert.deepEqual(videoActions(n, rotations), []);
  }
});

// A and C are projected onto the same grid. B has no readable face, just
// the tracked finger. The bottom right sticker stays hidden at C.
const gripScramble = "F R U R' U' B2 D R' U'";
function gestureFrames(n: number, move = "U", alg = gripScramble, row = 0, dx = -4): Observation[] {
  const size = n * 30, x = 45, y = row * 30 + 15;
  const corners = [
    [[0, 0], [size, 0], [size, size], [0, size]],
    [[size, 0], [0, 0], [20, -20], [size + 20, -20]],
    [[size, size], [size, 0], [size + 20, -20], [size + 20, size - 20]],
  ];
  return [0, 1, 2].map((i) => {
    const state = facelets(prepareCube(n, i === 2 ? `${alg} ${move}` : alg));
    const points = Array.from({ length: 21 }, () => ({ x, y: y + 50 }));
    points[0].y += 50;
    points[7] = { x, y: y + 4 };
    points[8] = { x: x + dx * i, y };
    const faces: Observation["faces"] = i === 1 ? [] : corners.map((arr, k) => ({
      quality: 1,
      corners: arr.map(([x, y]) => ({ x, y })),
      edge: k ? k - 1 : undefined,
      cells: frontView(n).grids[k].map((j) => state[j]),
    }));
    if (i === 2) {
      faces[0].cells[n * n - 1] = -1;
      faces[0].occluded = [n * n - 1];
    }
    return { time: i * 0.03, faces, hands: [{ points, id: 1, span: 50 }] };
  });
}

test("finger and exposed stickers identify outer, wide and internal turns across a missing grid on 2–7", () => {
  for (let n = 2; n <= 7; n++) {
    const turns: [string, number][] = [["U", 0]];
    if (n >= 4) turns.push(["Uw", 1], ["2U", 1]);
    if (n >= 5) turns.push(["2-3Uw", 2]);
    for (const [move, row] of turns) {
      const frames = gestureFrames(n, move, gripScramble, row);
      const checks = corroborateTurns(n, frames);
      assert.equal(checks.length, 1);
      const [check] = checks;
      assert.deepEqual([check.move, check.hand, check.tip, check.frames, check.occluded], [move, 1, 8, 3, 1]);
      assert.ok(check.stickers && check.stickers.explained >= 2 && check.stickers.fixed >= 2);
      const [action] = videoActions(n, frames);
      assert.equal(action.evidence, "gesture");
      assert.deepEqual(action.candidates, [move]);
    }
  }
});

test("a single-face endpoint needs a unique path, continuous finger and measured sources, even with a scramble", () => {
  for (let n = 3; n <= 7; n++) {
    const alg = "R' U'";
    const frames = gestureFrames(n, "U", alg);
    frames[2].faces.length = 1;
    frames.push({ ...gestureFrames(n, "U", "")[0], time: 0.14, hands: [] });
    const run = () => recognize(n, alg, frames, { inspection: 0, start: 0, end: 0.14 }, passingRate);
    assert.deepEqual(run().moves.map((s) => s.move), ["U", "R"]);
    frames[1].hands = [];
    assert.equal(run().failure, "ambiguous");
    assert.deepEqual(run().moves, []);
  }
});

test("a stroke cannot explain a cut, regrip, opposite motion, hidden sources or contradictory evidence", () => {
  for (const move of ["", "y", "U2"]) assert.deepEqual(corroborateTurns(3, gestureFrames(3, move)), []);
  for (const dx of [0, 4]) assert.deepEqual(corroborateTurns(3, gestureFrames(3, "U", gripScramble, 0, dx)), []);
  const reject = (change: (frames: Observation[]) => void) => {
    const frames = gestureFrames(3);
    change(frames);
    assert.equal(corroborateTurn(3, frames, 0, 2), undefined);
  };
  reject(([, mid]) => { mid.hands![0].id = 2; });
  reject(([, , b]) => { b.time = 0.11; });
  reject(([, , b]) => { for (const f of b.faces) f.cells.fill(-1); });
  reject(([a, , b]) => {
    b.faces.length = 1;
    // A stale colour still stored behind an occlusion mask is not a source.
    a.faces[2].occluded = a.faces[2].cells.map((_, i) => i);
  });
  reject(([a, mid]) => {
    a.contactTime = mid.time;
    a.flow = { move: "U'", strength: 0.04, support: 4, residual: 0.002 };
  });
  reject(([a, mid]) => {
    mid.faces = structuredClone(a.faces);
    mid.faces[0].cells[4] = (a.faces[0].cells[4] + 1) % 6;
  });
});

test("motion-only support does not choose a winding or invent the unseen source strip", () => {
  const frames = gestureFrames(3);
  frames[0].faces.length = frames[2].faces.length = 1;
  frames[0].flow = { move: "U", strength: 0.04, support: 4, residual: 0.002 };
  frames[0].contactTime = frames[1].time;
  const [check] = corroborateTurns(3, frames);
  assert.equal(check.move, "U");
  assert.equal(check.stickers, undefined);
  const [action] = videoActions(3, frames);
  assert.equal(action.evidence, "gesture");
  assert.deepEqual(action.candidates, ["U", "U2", "U'"]);
  frames[2].faces[0].cells[4] = (frames[0].faces[0].cells[4] + 1) % 6;
  assert.deepEqual(corroborateTurns(3, frames), []);
});

test("an occluded strip starting to move is a single unfinished gesture, never a completed turn", () => {
  const [a, , b] = gestureFrames(3, "");
  a.contactTime = b.time = 0.02;
  a.contacts = [{ x: 45, y: 15, dx: -4, dy: 0, grid: 0, cell: 1, hand: 1, tip: 8 }];
  a.flow = { move: "U", strength: 0.04, support: 4, residual: 0.002 };
  const check = corroborateTurn(3, [a, b], 0, 1);
  assert.equal(check?.inFlight, true);
  assert.equal(check?.stickers, undefined);
  const actions = videoActions(3, [a, b]);
  assert.equal(actions.length, 1);
  assert.equal(actions[0].cross?.inFlight, true);
  assert.deepEqual(actions[0].candidates, ["U", "U2", "U'"]);
  const result = checkActions(3, actions, gripScramble, windowRange);
  assert.equal(result.stop?.reason, "unknown");
  assert.equal(result.checks.size, 0);

  const reject = (change: (start: Observation, end: Observation) => void) => {
    const pair = structuredClone([a, b]);
    change(pair[0], pair[1]);
    assert.deepEqual(corroborateTurns(3, pair), []);
  };
  reject((_, end) => { end.faces[0].occluded = []; });
  reject((_, end) => { end.hands![0].id++; });
  reject((start) => { start.flow!.strength = 0.2; });
  reject((start) => { start.flow!.residual = 0.03; });
  reject((start) => { start.contacts![0].dx *= -1; });
  for (const grid of [0, 2]) reject((_, end) => {
    const cells = end.faces[grid].cells;
    cells[4] = (cells[4] + 1) % 6;
  });

  const next = { ...b, time: 0.04 };
  Object.assign(b, { contactTime: next.time, contacts: a.contacts, flow: a.flow });
  assert.equal(corroborateTurn(3, [b, next], 0, 1)?.inFlight, true);
  assert.equal(corroborateTurns(3, [a, b, next]).length, 1);
});

test("cross-check prefers a selected range, then measured timing, then the scramble estimate", () => {
  const range = { inspection: 12, start: 15, end: 20 };
  const pickup = { start: 14, end: 19 };
  assert.deepEqual(actionCheckRange(range, pickup, 11, 21, true), { source: "manual", range });
  assert.deepEqual(actionCheckRange(range, pickup, 11, 21), {
    source: "video",
    range: { inspection: 11, ...pickup },
  });
  assert.deepEqual(actionCheckRange(range, { start: 14 }, 11, 21).range, { inspection: 11, start: 14, end: 21 });
  assert.deepEqual(actionCheckRange(range, undefined, 11, 21), { source: "scramble", range });
});

test("pre-start checks freeze repeated measurements, count negative views and never fill unseen stickers", () => {
  for (let n = 2; n <= 7; n++) {
    const frames = [0, 0.02, 0.04, 0.2, 0.22, 0.4, 0.42, 0.46, 0.48].map((t) =>
      sample(n, t, t >= 0.4 ? "D2 B" : base),
    );
    frames[0].faces[0].cells[0] = -1;
    frames[3].faces[0].cells[0] = -1;
    const original = structuredClone(frames);
    const readings = stableInspection(n, frames, 0, 0.46);
    assert.deepEqual(readings.map((s) => s.time), [0.02, 0.22, 0.42]);
    assert.equal(readings[0].faces[0].cells[0], -1);
    assert.equal(checkInspection(n, readings, ""), undefined);
    assert.deepEqual(checkInspection(n, readings, base), {
      total: 3,
      matched: 2,
      ambiguous: 0,
      covered: 3 * n * n - 1,
      bestTime: 0.02,
      mismatchTime: 0.42,
    });
    assert.equal(checkInspection(n, readings, "D2 B")?.matched, 1);
    assert.deepEqual(frames, original);
    assert.deepEqual(stableInspection(n, frames, 0.04, 0.22), []);
    assert.deepEqual(stableInspection(n, frames, 0, 0), []);
    const shifted = structuredClone(frames[1]);
    shifted.faces[0].corners[0].x += 40;
    assert.deepEqual(stableInspection(n, [frames[0], shifted], 0, 1), []);
    const missing = structuredClone(frames.slice(0, 2));
    for (const frame of missing) frame.faces[0].corners = [];
    assert.deepEqual(stableInspection(n, missing, 0, 1), []);
  }
});

test("a tracking gap stops the beam without discarding the preceding valid move", () => {
  const view = orientations(3).indexOf(frontView(3));
  const frames = [
    sample(3, 0, base, view),
    sample(3, 0.08, base + " F", view),
    sample(3, 0.6, base + " F", view),
    sample(3, 0.68, base + " F R", view),
  ];
  const actions = videoActions(3, frames);
  assert.equal(actions.length, 2);
  const { checks, stop } = checkActions(3, actions, base, windowRange);
  assert.deepEqual(stop, { time: actions[1].time, reason: "gap" });
  assert.equal(checks.get(actions[0])?.move, "F");
  assert.equal(checks.has(actions[1]), false);
  assert.equal(
    checkActions(3, [{ ...actions[0], candidates: [] }, actions[1]], base, windowRange).stop?.reason,
    "unknown",
  );
});

test("relative fingertip peaks require a continuous palm and a nearby measured cube", () => {
  const frames: Observation[] = Array.from({ length: 5 }, (_, i) => {
    const t = i * 0.12,
      c = Math.cos(t),
      s = Math.sin(t),
      scale = 1 + i / 20;
    const points = Array.from({ length: 21 }, (_, j) => {
      const a = j === 8 ? 6 : 0,
        b = j === 0 ? 20 : 0;
      return { x: 50 + i + scale * (a * c - b * s), y: 50 - i + scale * (a * s + b * c) };
    });
    return {
      ...sample(3, i / 50, base),
      box: { x: 20, y: 20, w: 60, h: 60 },
      hands: [{ id: 1, points, span: 20 * scale }],
      activity: { upper: 0.1, lower: 0.1 },
    };
  });
  assert.deepEqual(fingerPeaks(frames), []);
  for (const f of frames.slice(2)) f.hands![0].points[8].x += 5;
  assert.deepEqual(fingerPeaks(frames), [2]);
  const [event] = videoActions(3, frames);
  assert.equal(event.evidence, "motion");
  assert.deepEqual(event.candidates, []);
  assert.equal(event.finger, undefined);
  assert.deepEqual(fingerPeaks(frames.map((f) => ({ ...f, faces: [] }))), []);
  frames[2].hands = undefined;
  assert.deepEqual(fingerPeaks(frames), []);
});

// Two grids from the yellow-up, green-front frame. The side is partly
// covered by a finger and is deliberately less clear than the top.
function yellowUp(): Observation["faces"] {
  const [a, b, c, d, e, f] = [
    [225, 53],
    [312, 29],
    [327, 93],
    [240, 117],
    [342, 140],
    [255, 164],
  ].map(([x, y]) => ({ x, y }));
  return [
    { corners: [a, b, c, d], quality: 0.78, cells: [-1, 4, 4, -1, 4, 4, 4, 4, 4] },
    { corners: [d, c, e, f], quality: 0.488, cells: [2, 5, -1, -1, 2, 2, -1, -1, -1], edge: 2 },
  ];
}

test("physical up is independent of the yellow centre, corner order and choice of anchor", () => {
  const [top, front] = yellowUp();
  const rotated = [...top.corners.slice(1), top.corners[0]];
  const poses = [
    [top, front],
    [
      { ...top, corners: rotated },
      { ...front, edge: 1 },
    ],
    [
      { ...front, quality: 0.78, edge: undefined },
      { ...top, edge: 0, corners: [...top.corners.slice(2), ...top.corners.slice(0, 2)] },
    ],
  ];
  for (const [i, faces] of poses.entries()) {
    assert.deepEqual(readGrip(faces)?.colours, [3, 4, 2, 0, 1, 5]);
    const local = i === 2 ? "U" : "F";
    assert.deepEqual(handTurns(3, [local, local + "2", local + "'"], gridToHand(3, faces)), ["U", "U2", "U'"]);
  }
  // Looking down on U, the row nearest the viewer belongs to F, not U.
  assert.deepEqual(handTurns(3, ["D'"], gridToHand(3, [top, front])), ["F'"]);
  assert.equal(handTurns(3, ["F", "?"], gridToHand(3, [top, front])), undefined);
  top.cells[4] = 1;
  assert.deepEqual(readGrip([top, front])?.colours, [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(handTurns(3, ["F'"], gridToHand(3, [top, front])), ["U'"]);
  assert.equal(readGrip([top]), undefined);
  assert.equal(readGrip([top, { ...front, occluded: [4] }]), undefined);
  top.cells[4] = 5;
  assert.equal(readGrip([top, front]), undefined);
  assert.equal(gridToHand(3, sample(3, 0, base).faces), undefined);
});

test("spin + first row on a neighbour identifies the anchor layer, not rigid roll or a lone spinning face", () => {
  const grid = Array.from({ length: 36 }, (_, i) => {
    const x = (i % 6) / 6,
      y = Math.floor(i / 6) / 6;
    return { col: Math.floor(x * 3), row: Math.floor(y * 3), x, y, u: 0.05, v: -0.03 };
  });
  for (const dir of [1, -1]) {
    const spin = grid.map((t) => ({ ...t, u: t.u - dir * 0.14 * t.y, v: t.v + dir * 0.14 * t.x }));
    const side = grid.map((t) => ({ ...t, u: t.u - (t.row === 0 ? dir * 0.08 : 0) }));
    assert.equal(faceFlow(spin, [spin], 3), undefined);
    assert.equal(faceFlow(spin, [grid], 3), undefined);
    assert.equal(faceFlow(grid, [side], 3), undefined);
    const flow = faceFlow(spin, [side], 3)!;
    assert.equal(flow.move, dir === 1 ? "F" : "F'");
    const frames = [
      { time: 0, faces: yellowUp(), flow, contactTime: 0.03 },
      { time: 0.03, faces: yellowUp() },
    ];
    const [action] = videoActions(3, frames);
    assert.deepEqual(actionTurns(3, action), dir === 1 ? ["U", "U2", "U'"] : ["U'", "U2", "U"]);
    assert.equal(action.candidates[0], flow.move);
  }
});

test("motion can borrow a nearby side, but not a different grid or corner order", () => {
  const [top, front] = yellowUp();
  const before = { time: 0, faces: [top, front] };
  const basis = { time: 0.02, faces: [top] };
  const action = {
    start: 0.02,
    time: 0.03,
    end: 0.04,
    evidence: "flow" as const,
    candidates: ["F"],
    basis,
    before,
    after: { time: 0.04, faces: [top, front] },
  };
  assert.deepEqual(actionTurns(3, action), ["U"]);
  const different = { ...basis, faces: [{ ...top, corners: [...top.corners.slice(1), top.corners[0]] }] };
  const moved = { ...action, basis: different };
  assert.equal(actionTurns(3, moved), undefined);
  assert.equal(checkActions(3, [moved], base, windowRange).stop?.reason, "unreadable");
});

function holdingFrames(alg: string, from: number): Observation[] {
  const faces = yellowUp();
  const view = gridToHand(3, faces)!;
  const state = facelets(prepareCube(3, alg));
  const hands = [{ id: 1, span: 68, points: Array.from({ length: 21 }, () => ({ x: 255, y: 152 })) }];
  return Array.from({ length: 5 }, (_, i) => ({
    time: from + i * 0.02,
    hands,
    faces: faces.map((f) => ({ ...f, cells: view.grids[(f.edge ?? -1) + 1].map((j) => state[j]) })),
  }));
}

function projectedHold(alg: string, from: number): Observation[] {
  return holdingFrames(alg, from).map((s, i) => ({
    ...s,
    time: from + i * 0.03,
    projection: { faces: s.faces, score: 1, camera: [250, 150, 24, 0, -0.87, 0] },
  }));
}

test("after a filmed y, the original blue B turns as R, only on a verified solve", () => {
  const range = { inspection: 0, start: 0, end: 1 };
  const frames = [...projectedHold("B'", 0), ...projectedHold("B' y", 0.28), ...projectedHold("B' y R", 0.55)];
  const result = reviewHolding(frames, "B'", [{ time: 0.5, move: "B" }], range);
  assert.ok(result.keys?.length);
  assert.equal(result.replay?.setup, "");
  assert.deepEqual(result.replay?.moves.map((m) => m.move), ["y", "R"]);
  assert.equal(result.replay.moves[1].time, 0.5);
  assert.equal(turnCount(result.replay.moves), 1);
  const incomplete = reviewHolding(frames, "B'", [{ time: 0.5, move: "F" }], range);
  assert.equal(incomplete.keys, undefined);
  assert.equal(incomplete.replay, undefined);
  const noHands = reviewHolding(frames.map((s) => ({ ...s, hands: [] })), "B'", [{ time: 0.5, move: "B" }], range);
  assert.equal(noHands.replay, undefined);
  assert.ok(noHands.keys?.length);
});

test("a short wrist motion and return without a layer turn remains visible but is not two regrips", () => {
  const frames = [
    ...projectedHold("B'", 0),
    ...projectedHold("B' y", 0.2),
    ...projectedHold("B'", 0.4),
    ...projectedHold("", 0.68),
  ];
  const moves = [{ time: 0.62, move: "B" }];
  const result = reviewHolding(frames, "B'", moves, { inspection: 0, start: 0, end: 1 });
  assert.deepEqual(result.replay?.moves, moves);
  assert.deepEqual(result.rotations, []);
  const view = interpolateViews(result.keys!)!;
  assert.ok(view(0.26).angleTo(view(0)) > 1.4);
  assert.ok(view(0.46).angleTo(view(0)) < 0.01);
});

test("a slice moves the centres, not the grip or the physical replay camera", () => {
  const range = { inspection: 0, start: 0, end: 1 };
  const frames = [...projectedHold("2R' y", 0), ...projectedHold("2R' y 2F", 0.43)];
  const result = reviewHolding(frames, "2R'", [{ time: 0.4, move: "2R" }], range);
  assert.equal(result.replay?.setup, "y");
  assert.deepEqual(result.replay.moves, [{ time: 0.4, move: "2F" }]);
  assert.deepEqual(result.rotations, []);
  assert.ok(result.keys!.at(-1)!.view.angleTo(result.keys![0].view) < 1e-6);
});

test("alternative projections before or after two fast turns do not create a false whole-cube flip", () => {
  const range = { inspection: 0, start: 0, end: 1 };
  const frames: Observation[] = projectedHold("", 0.25).map((s) => ({
    time: s.time,
    faces: [],
    hypotheses: [s.projection!],
  }));
  const states = ["", "U2", "U2 D2"].map((alg) => facelets(prepareCube(3, alg)));
  const expected = trackViews(frames, [states[0]], [], range);
  assert.equal(expected.length, frames.length);
  for (const [a, b] of [[0.12, 0.18], [0.41, 0.45]]) {
    const moves = [{ time: a, move: "U2" }, { time: b, move: "D2" }];
    const timed = trackViews(frames, a < 0.25 ? states : [...states].reverse(), moves, range);
    assert.equal(timed.length, frames.length);
    timed.forEach((k, i) => assert.ok(k.view.angleTo(expected[i].view) < 1e-6));
  }
});

test("a competing denser projection cannot reset a continuous view by 180 degrees and back", () => {
  const frames = [0, 0.15, 0.3, 0.45].flatMap((from, k) => {
    const flipped = projectedHold("y2", from);
    return projectedHold("", from).map((s, i) => ({
      time: s.time,
      faces: [],
      projection: {
        ...s.projection!,
        faces: s.faces.map((f) => ({ ...f, cells: f.cells.map((c, j) => (j < 3 ? -1 : c)) })),
      },
      hypotheses: k === 1 || k === 2 ? [flipped[i].projection!] : [],
    }));
  });
  const keys = trackViews(frames, [facelets(prepareCube(3, ""))], [], { inspection: 0, start: 0, end: 1 });
  assert.equal(keys.length, frames.length);
  assert.ok(keys.every((key) => key.view.angleTo(keys[0].view) < 1e-6));
});

test("the 3D camera removes setup and partial eased regrips exactly once, even when seeking backward", () => {
  const model = prepareCube(3, "z B' x2 y 2R");
  const [,, setup, regrip] = model.turns;
  const keys = [
    { time: 0, view: rotationOf(model.turns[0], 0.37) },
    { time: 1, view: rotationOf(regrip).multiply(rotationOf(setup)) },
  ];
  const view = replayView(keys, model, 2, "x2")!;
  const observed = interpolateViews(keys)!;
  for (const step of [3, 3.25, 3.5, 4, 4.5, 5, 3.25, 3]) {
    const progress = 1 - step / model.turns.length;
    const { index, fraction } = turnAt(progress, model.turns.length);
    const applied = rotationOf(regrip, index >= 4 ? 1 : fraction).multiply(rotationOf(setup));
    const time = (step - 3) / 2;
    assert.ok(view(time, progress).multiply(applied).angleTo(observed(time)) < 1e-6);
  }
});

test("a filmed inspection rotation precedes the first move; initial alignment is not itself a move", () => {
  const range = { inspection: 0, start: 0.32, end: 1 };
  const moves = [{ time: 0.55, move: "D" }];
  const initial = holdingFrames("D'", 0);
  const upsideDown = holdingFrames("D' z2", 0.2);
  const finished = holdingFrames("D' z2 U", 0.65);
  const frames = [...initial, ...upsideDown, ...finished];
  const { replay } = reviewHolding(frames, "D'", moves, range);
  assert.ok(replay);
  assert.equal(replay.setup, "");
  assert.deepEqual(replay.moves, [
    { time: 0.14, move: "z2" },
    { time: 0.55, move: "U" },
  ]);
  assert.equal(turnCount(replay.moves), 1);
  assert.equal(analyzeSolve(replay.moves, [], range, true, true)?.total.tps, 1 / (1 - 0.32));
  const alreadyHeld = reviewHolding([...upsideDown, ...finished], "D'", moves, range).replay!;
  assert.equal(alreadyHeld.setup, "z2");
  assert.deepEqual(alreadyHeld.moves, [{ time: 0.55, move: "U" }]);
  assert.equal(heldReplay("D' z2", [{ time: 0.55, move: "U" }], stableHolds(upsideDown, 0, 1), range)?.setup, "");
  assert.equal(
    reviewHolding(
      frames.map((f) => ({ ...f, hands: [] })),
      "D'",
      moves,
      range,
    ).replay,
    undefined,
  );
  assert.equal(reviewHolding(frames, "D'", [], range).replay, undefined);
  const unrelated = frames.map((f) => ({
    ...f,
    hands: f.hands?.map((h) => ({ ...h, points: h.points.map(() => ({ x: 5, y: 20 })) })),
  }));
  assert.equal(reviewHolding(unrelated, "D'", moves, range).replay, undefined);
  assert.equal(heldReplay("D'", [{ time: 0.8, move: "D" }], stableHolds(initial, 0, 1), range), undefined);
  assert.equal(heldReplay("D'", [{ time: 0.55, move: "R" }], stableHolds(initial, 0, 1), range), undefined);
  assert.equal(heldReplay("D'", [{ time: 0.14, move: "D" }], stableHolds(frames, 0, 1), range), undefined);
});

test("keep consecutive inspection regrips but do not bridge a long blind interval even at the same pose", () => {
  const range = { inspection: 0, start: 0.6, end: 2 };
  const moves = [{ time: 0.8, move: "D" }];
  const frames = [
    ...holdingFrames("D'", 0),
    ...holdingFrames("D' z", 0.2),
    ...holdingFrames("D' z2", 0.4),
    ...holdingFrames("D' z2 U", 0.84),
  ];
  const replay = reviewHolding(frames, "D'", moves, range).replay!;
  assert.deepEqual(
    replay.moves.map((m) => m.move),
    ["z", "z", "U"],
  );
  assert.ok(replay.rotations.every((r) => r.time < range.start));
  const gap = [...holdingFrames("D'", 0), ...holdingFrames("D' D", 1.2)];
  const holds = stableHolds(gap, 0, 2);
  assert.equal(holds.length, 2);
  assert.equal(heldReplay("D'", moves, holds, range), undefined);
});

test("relative x/y/z use the current grip and rotations neither add steps nor change the reverse check", () => {
  const range = { inspection: 0, start: 0, end: 1 };
  const moves = [
    { time: 0.12, move: "D" },
    { time: 0.8, move: "R'" },
  ];
  const scramble = "R D'";
  for (const rotation of ["x", "y", "z", "x'", "y'", "z'", "x2", "y2", "z2"]) {
    const frames = [...holdingFrames("z2", 0), ...holdingFrames("z2 " + rotation, 0.28)];
    const holds = stableHolds(frames, 0, 1);
    const result = heldReplay(scramble, moves, holds, range)!;
    assert.equal(result.setup, "z2");
    assert.deepEqual(result.moves.map((m) => m.move).slice(0, 2), ["U", rotation]);
    assert.equal(result.moves[2].time, 0.8);
    const model = prepareCube(3, `${scramble} ${result.setup} ${result.moves.map((m) => m.move).join(" ")}`);
    assert.ok(verifySolution(model, result.moves));
    const stats = analyzeSolve(result.moves, [], range, true, true)!.total;
    assert.equal(stats.rotations, 1);
    assert.equal(stats.tps, 2);
  }
  const first = holdingFrames("", 0);
  for (const other of [holdingFrames("x y", 0.2), holdingFrames("y", 0.7), holdingFrames("z", 0.2).slice(0, 2)]) {
    const holds = stableHolds([...first, ...other], 0, 1);
    assert.deepEqual(gripChanges(holds), []);
    if (holds.length > 1) assert.equal(heldReplay(scramble, moves, holds, range), undefined);
  }
});

test("a physical layer is remapped under all 24 camera poses, including reversed inner intervals", () => {
  assert.equal(turnTable(3).length, 18);
  assert.equal(turnTable(3, true).length, 27);
  assert.equal(layerOf("2R2"), layerOf("2R'"));
  assert.notEqual(layerOf("2F2"), layerOf("2R'"));
  assert.notEqual(layerOf("R2"), layerOf("2R"));
  for (const [n, moves] of [[3, ["2R", "2U'", "2F2"]], [5, ["R", "U'", "F2", "3R", "2-3Uw", "Fw'"]]] as const)
    for (const pose of orientations(n)) for (const move of moves) {
      const local = absoluteTurn(n, move, frontView(n))!,
        actual = absoluteTurn(n, move, pose)!;
      assert.ok(actual, move);
      for (const [k, face] of frontView(n).grids.entries())
        for (const [cell, index] of face.entries()) {
          const src = local.map[index];
          const j = frontView(n).grids.findIndex((g) => g.includes(src));
          if (j >= 0)
            assert.equal(actual.map[pose.grids[k][cell]], pose.grids[j][frontView(n).grids[j].indexOf(src)], move);
        }
    }
});

test("flow subtracts global translation, zoom and roll and keeps direction on a moving outer or inner layer", () => {
  const tracks = Array.from({ length: 25 }, (_, i) => {
    const col = i % 5,
      row = Math.floor(i / 5),
      x = col / 5,
      y = row / 5;
    return { col, row, x, y, u: 0.2 + 0.04 * x - 0.08 * y, v: -0.1 + 0.04 * y + 0.08 * x };
  });
  assert.equal(layerFlow(tracks, 5), undefined);
  for (const [col, m] of [
    [4, "R"],
    [3, "2R"],
    [0, "L'"],
  ] as const) {
    for (const dir of [-1, 1]) {
      const shifted = tracks.map((t) => ({ ...t, v: t.v + (t.col === col ? dir * 0.12 : 0) }));
      assert.equal(layerFlow(shifted, 5)?.move, dir === -1 ? m : m.endsWith("'") ? "L" : m + "'");
    }
  }
});

test("alignment is bound to video bytes and native PTS; a trough alone cannot supply a move", async () => {
  const movie = new File(["abc"], "a.mp4");
  const sha256 = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
  const values = [1, 0.1, 0.1, 1, 1, 0.1, 1, 1, 0.1, 0.01, 1];
  const samples = values.map((_, i) => sample(3, i * 0.02, base));
  const frames = values.map((p, i) => [samples[i].time, p]);
  const file = (frames: number[][]) =>
    new File([JSON.stringify({ schema: "cube-alignment/1", sha256, frames })], "alignment.json");
  assert.deepEqual(await readAlignment(file(frames), movie, samples), values);
  await assert.rejects(readAlignment(file(frames), new File(["abd"], "a.mp4"), samples));
  await assert.rejects(readAlignment(file(frames.slice(1)), movie, samples));
  await assert.rejects(readAlignment(file([[0, 1.1], ...frames.slice(1)]), movie, samples));
  await assert.rejects(readAlignment(file([[0.02, 1], ...frames.slice(1)]), movie, samples));
  assert.deepEqual(alignmentWindows(samples, values), [
    { left: 1, right: 3 },
    { left: 8, right: 10 },
  ]);
  const events = videoActions(3, samples, values);
  assert.deepEqual(
    events.map((a) => a.candidates),
    [[], []],
  );
  assert.equal(crossCheck(3, events, base, windowRange).size, 0);
  assert.deepEqual(videoActions(4, samples, values), []);
  assert.deepEqual(
    alignmentWindows(
      samples.map((s, i) => ({ ...s, time: i / 10 })),
      values,
    ),
    [],
  );
});

test("camera import binds native video, crop, corners, common edges and hand coordinates", async () => {
  const source = { file: new File(["abc"], "clip.mp4"), width: 640, height: 320 };
  const scan = { size: 3, samples: [sample(3, 0, base)], width: 320, height: 160, frameTimes: [0] };
  const evidence: CameraEvidence = {
    schema: "cube-camera/1",
    sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    width: source.width,
    height: source.height,
    region: null,
    frames: [
      [
        0,
        1,
        [
          [0.98, 75, Array(9).fill(0), [100, 100, 220, 100, 220, 220, 100, 220]],
          [0.91, 80, [0, 1, 2, 3, 4, 5, 0, 1, -1], [220, 30, 220, 100, 100, 100, 100, 30]],
        ],
      ],
    ],
  };
  const file = (changes: Partial<CameraEvidence> = {}) =>
    new File([JSON.stringify({ ...evidence, ...changes })], "cam.json");
  const [frame] = await readCamera(file(), source, scan);
  assert.ok(frame.visible && frame.clear && !frame.interference);
  assert.deepEqual(frame.faces[0].corners[0], { x: 50, y: 50 });
  assert.deepEqual(frame.faces[1].corners[0], frame.faces[0].corners[1]);
  assert.equal(frame.faces[1].edge, 0);
  assert.deepEqual(frame.faces[1].cells, [2, 5, -1, 1, 4, 1, 0, 3, 0]);
  await assert.rejects(readCamera(file({ sha256: "wrong" }), source, scan));
  await assert.rejects(readCamera(file({ width: 320 }), source, scan));
  await assert.rejects(readCamera(file({ region: [0, 0, 0.5, 1] }), source, scan));
  await assert.rejects(readCamera(file({ frames: [[0.005, 1, []]] }), source, scan));
  await assert.rejects(readCamera(file(), source, { ...scan, frameTimes: [] }));
  const faces = evidence.frames[0][2];
  faces.push([0.99, 90, Array(9).fill(0), [400, 100, 500, 100, 500, 200, 400, 200]]);
  const [two] = await readCamera(file(), source, scan);
  assert.ok(two.interference && !two.clear && !two.visible);
  faces.length = 1;
  faces[0][3][0] = 0;
  assert.equal((await readCamera(file(), source, scan))[0].visible, false);
  faces[0][2][2] = 6;
  await assert.rejects(readCamera(file(), source, scan));
});

function cameraSequence(plates: [string, number][]) {
  const frames: CameraFrame[] = [];
  for (const [algorithm, gap] of plates) {
    const still = sample(3, 0, algorithm, orientations(3).indexOf(frontView(3)));
    for (let i = -gap; i < 24; i++) {
      frames.push({
        ...still,
        time: frames.length / 120,
        aligned: i < 0 ? 0 : 1,
        visible: true,
        interference: false,
        clear: i >= 0,
        faces: i < 0 ? [] : still.faces,
      });
    }
  }
  return frames;
}

test("preview uses the displayed native frame and never borrows hands from outside partial scans", () => {
  const times = [0, 0.01, 0.02, 0.03];
  const samples = times.slice(1, 3).map((time) => ({ time, faces: [], hands: [] }));
  const scan = { width: 320, height: 240, size: 3, samples, frameTimes: times.slice(1, 3) };
  assert.equal(previewSample(scan, times, 0), undefined);
  assert.equal(previewSample(scan, times, 0.0199), samples[0]);
  assert.equal(previewSample(scan, times, 0.02), samples[1]);
  assert.equal(previewSample(scan, times, 0.03), undefined);
  assert.equal(previewSample({ ...scan, frameTimes: [] }, times, 0.0199), samples[1]);
  assert.equal(previewSample(undefined, times, 0.01), undefined);
});

test("occlusion warnings require a fingertip and foreground pixels on the primary grid", () => {
  const pixels: Pixels = { width: 90, height: 90, data: new Uint8ClampedArray(90 * 90 * 4) };
  const corners = [{ x: 0, y: 0 }, { x: 90, y: 0 }, { x: 90, y: 90 }, { x: 0, y: 90 }];
  const hand = {
    id: 1,
    span: 50,
    points: Array.from({ length: 21 }, (_, i) => (i === 7 || i === 8 ? { x: 45, y: 45 } : { x: 1, y: 1 })),
  };
  function read(hands: Observation["hands"], colour = -1) {
    const face = () => ({ corners, cells: Array(9).fill(colour), quality: 0.5 });
    const sample: Observation = { time: 0, hands, faces: [face()], alternates: [[face()]] };
    markOcclusion(pixels, sample, 3);
    return sample;
  }
  assert.equal(occludedCells(read([hand])), 0); // Finger behind the cube or a blurred grid.
  for (let i = 0; i < pixels.data.length; i += 4) pixels.data.set([190, 130, 100, 255], i);
  assert.equal(occludedCells(read(undefined)), 0);
  assert.equal(occludedCells(read([])), 0);
  assert.equal(occludedCells(read([hand], 4)), 0); // A measured yellow sticker is not skin.
  const covered = read([hand]);
  assert.deepEqual(covered.faces[0].occluded, [4]);
  assert.deepEqual(covered.alternates?.[0][0].occluded, [4]);
  assert.equal(occludedCells(covered), 1);
});

test("brief fingertip coverage retains the raw mask but does not trigger a warning", () => {
  const face = (...occluded: number[]) => ({ corners: [], cells: Array(9).fill(-1), quality: 0.4, occluded });
  const samples: Observation[] = [
    { time: 0.1, faces: [face(4)] },
    { time: 0.14, faces: [] },
    { time: 0.25, faces: [face(0, 1), face(2)] },
    { time: 0.4, faces: [face(0, 1, 2)] },
    { time: 0.56, faces: [face(3)] },
  ];
  assert.deepEqual(occlusionWindows(samples), []);
  const frameTimes = samples.map((s) => s.time);
  const scan = { width: 320, height: 240, size: 3, samples, frameTimes };
  const times = [0, ...frameTimes, 0.58];
  assert.equal(occludedCells(previewSample(scan, times, 0.249)), 0);
  assert.equal(occludedCells(previewSample(scan, times, 0.25)), 3);
  assert.equal(occludedCells(previewSample(scan, times, 0.58)), 0);
});

test("warn only for sustained loss of evidence or severe occlusion, and only on affected PTS", () => {
  const blocked = (time: number, count = 4): Observation => ({
    time, faces: [{ corners: [], quality: 0.5, cells: Array(9).fill(1), occluded: Array.from({ length: count }, (_, i) => i) }],
  });
  const hits = [blocked(0), blocked(0.08), blocked(0.16)];
  assert.deepEqual(occlusionWindows(hits.slice(0, 2)), []);
  const alerts = occlusionAlerts([hits[0], { time: 0.04, faces: [] }, ...hits.slice(1), blocked(0.5, 6)]);
  assert.deepEqual(alerts.windows, [
    { start: 0, end: 0.16, frames: 3, peakTime: 0, peakCells: 4 },
    { start: 0.5, end: 0.5, frames: 1, peakTime: 0.5, peakCells: 6 },
  ]);
  assert.deepEqual([...alerts.times], [0, 0.08, 0.16, 0.5]);
  assert.deepEqual(occlusionEvidence(hits[0]), { blocked: 4, area: 9, readable: 5, level: 1 });
  assert.deepEqual(occlusionEvidence(blocked(0.5, 6)), { blocked: 6, area: 9, readable: 3, level: 2 });
  const side = { corners: [], quality: 1, cells: Array(9).fill(2), edge: 0 };
  assert.deepEqual(occlusionEvidence({ ...hits[0], faces: [...hits[0].faces, side] }), { blocked: 4, area: 9, readable: 14, level: 0 });
  assert.deepEqual(occlusionWindows(hits.map((s) => ({ ...s, faces: [...s.faces, side] }))), []);
  const { hands, box } = solveHands(() => undefined)[0];
  const flow = { move: "U", strength: 0.08, support: 4, residual: 0.02 };
  assert.deepEqual(occlusionWindows(hits.map((s) => ({ ...s, hands, box, flow }))), []);
  assert.equal(occlusionWindows(hits.map((s) => ({ ...s, hands, box }))).length, 1);
});

test("occlusion sheets use adjacent source samples, preserve gaps and cover both clip edges", () => {
  const blocked = { corners: [], quality: 0.4, cells: Array(9).fill(1), occluded: [0, 1, 2, 3] };
  const severe = { ...blocked, occluded: [0, 1, 2, 3, 4, 5] };
  const samples = Array.from({ length: 45 }, (_, i) => ({
    time: 7 + i * 0.05 + (i % 2) * 0.007,
    faces: i === 44 ? [severe] : [0, 2, 3].includes(i) ? [blocked] : [],
  }));
  const scan = { width: 320, height: 240, size: 3, samples };
  const alerts = occlusionAlerts(samples);
  const pages = occlusionPages(scan, alerts);
  assert.equal(pages.length, 2);
  assert.deepEqual(pages[0].samples, samples.slice(0, 20));
  assert.deepEqual(pages[1].samples, samples.slice(-20));
  assert.deepEqual(pages[0].samples.filter(s => alerts.times.has(s.time)), [samples[0], samples[2], samples[3]]);
  assert.equal(pages[1].peak, samples[44]);
  const short = samples.slice(-4);
  assert.deepEqual(occlusionPages({ ...scan, samples: short }, occlusionAlerts(short))[0].samples, short);
  assert.deepEqual(occlusionPages(scan, occlusionAlerts([])), []);
  const long = samples.map(s => ({ ...s, faces: [blocked] }));
  const all = occlusionPages({ ...scan, samples: long }, occlusionAlerts(long));
  assert.deepEqual(all.map(p => p.samples.length), [20, 20, 5]);
  assert.deepEqual(all.flatMap(p => p.samples), long);
});

test("sheet crop maps a stable cube location through the scan region and clamps at edges", () => {
  const source = { width: 1200, height: 1000 };
  const scan = { width: 300, height: 200, size: 3, samples: [], region: { x: 0.25, y: 0.2, w: 0.5, h: 0.4 } };
  const near = { time: 0, faces: [], box: { x: 130, y: 80, w: 40, h: 40 } };
  const bad = { ...near, box: { x: 0, y: 0, w: 290, h: 160 } };
  assert.deepEqual(occlusionCrop(source, scan, [near, bad, near]), { x: 520, y: 320, w: 160, h: 160 });
  const grid = { corners: [{ x: 270, y: 170 }, { x: 300, y: 200 }], quality: 1, cells: Array(9).fill(0) };
  assert.deepEqual(occlusionCrop(source, scan, [{ time: 0, faces: [grid] }]), { x: 780, y: 480, w: 120, h: 120 });
  assert.deepEqual(occlusionCrop(source, scan, [{ time: 0, faces: [] }]), sourceBox(source, scan.region));
});

test("hand diagnostics separate model outages from empty detections and prefer distinct palms", () => {
  const hand = (id: number, x: number) => ({ id, span: 50, points: Array.from({ length: 21 }, () => ({ x, y: 70 })) });
  const frames: Observation[] = [
    { time: 0, faces: [] },
    { time: 1, faces: [], hands: [] },
    { time: 2, faces: [], hands: [hand(1, 70)] },
    { time: 3, faces: [], hands: [hand(1, 70), hand(2, 71)] },
    { time: 4, faces: [], hands: [hand(1, 70), hand(2, 250)] },
  ];
  assert.deepEqual(handStats(frames, 320, 240), { measured: 4, detected: 3, both: 2, bestTime: 4 });
  assert.equal(handStats(frames.slice(0, 2), 320, 240).bestTime, undefined);
  frames[3].box = frames[4].box = { x: 50, y: 50, w: 50, h: 50 };
  assert.equal(handStats(frames, 320, 240).bestTime, 3);
});

test("analysis logs report only verified turns, preserve inference and omit private source and landmark data", () => {
  const start = "F' U' R'";
  const frames = cameraSequence([[start, 0], ["F'", 18], ["", 10]]);
  const range = { inspection: 0, start: 0, end: frames.length / 120 };
  const report = recognizeCamera("333", start, frames, range);
  frames[0].hands = [{ id: 1, span: 60, points: Array.from({ length: 21 }, () => ({ x: 5, y: 90 })) }];
  const input: DiagnosticInput = {
    source: { file: new File(["private"], "private.mp4"), url: "blob:private", duration: range.end, width: 640, height: 480 },
    event: "333",
    fps: 120,
    from: 0,
    to: range.end,
    range,
    rate: report.quality.rate,
    scan: { width: 320, height: 240, size: 3, samples: frames, frameTimes: frames.map((f) => f.time) },
    camera: frames,
    cameraReport: report,
    recognition: report,
    readable: report.quality.clear,
    events: [{ code: "complete", elapsedMs: 40, samples: frames.length }],
    scanning: false,
    manual: false,
  };
  const [cross] = corroborateTurns(3, gestureFrames(3));
  const withGesture = analysisLog({ ...input, corroborations: [cross] });
  assert.deepEqual(withGesture.scan?.gestureCandidates, [{
    start: 0, end: 0.06, move: "U", frames: 3, occluded: 1, tip: 8,
    stickers: { explained: 10, fixed: 12, shared: 23 },
  }]);
  assert.deepEqual(withGesture.review?.steps, report.steps);
  assert.doesNotMatch(JSON.stringify(withGesture), /private|points|corners|scramble/i);
  const verified = analysisLog(input);
  assert.equal(verified.schema, "cube-analysis-log/1");
  assert.equal(verified.status, "verified");
  assert.deepEqual(verified.review?.steps, report.steps);
  assert.deepEqual(verified.review?.steps.filter((s) => s.inferred).map((s) => s.move), ["R", "U"]);
  assert.doesNotMatch(JSON.stringify(verified), /private|points|corners|scramble/i);
  // Imported camera grids must not replace occlusion evidence on the local scan.
  const time = frames[0].time;
  const covered = { ...frames[0], faces: [{ cells: [-1], occluded: [0], quality: 0.4, corners: [] }] };
  const local = analysisLog({ ...input, scan: { ...input.scan!, samples: [covered, ...frames.slice(1)] } });
  assert.deepEqual(local.scan?.occlusions, [{ start: time, end: time, frames: 1, peakTime: time, peakCells: 1 }]);
  assert.deepEqual(local.review?.steps, verified.review?.steps);
  assert.doesNotMatch(JSON.stringify(local), /points|corners|cells"\s*:/);
  const rotation = { time: report.moves[0].time / 2, move: "y" };
  const rotated = analysisLog({ ...input, recognition: { ...report, moves: [rotation, ...report.moves] } }).review!;
  assert.equal(rotated.steps[0].gesture, undefined);
  assert.equal(rotated.steps[0].inferred, undefined);
  assert.deepEqual(rotated.steps.slice(1), report.steps);
  const unconfirmed = { ...input, recognition: undefined, cameraReport: recognizeCamera("333", "", frames, range) };
  assert.equal(analysisLog(unconfirmed).status, "waiting-for-scramble");
  assert.equal(analysisLog(unconfirmed).review?.failure, undefined);
  const manual = analysisLog({ ...unconfirmed, manual: true });
  assert.equal(manual.status, "manual");
  assert.deepEqual(manual.review?.steps, []);
  const failed = analysisLog({ ...input, recognition: { failure: "ambiguous", time: 0.2, moves: report.moves } });
  assert.equal(failed.status, "failed");
  assert.equal(failed.review?.time, 0.2);
  assert.deepEqual(failed.review?.steps, []);
  const live = analysisLog({ ...input, scanning: true });
  assert.equal(live.status, "scanning");
  assert.equal(live.review, undefined);
  const stopped = analysisLog({ ...input, scan: undefined, events: [{ code: "cancelled", elapsedMs: 30 }] });
  assert.equal(stopped.status, "cancelled");
  assert.equal(stopped.review, undefined);
});

test("camera bridges missing B using C and a later D, rejecting unknown order and an unverified ending", () => {
  const start = "F' U' R'";
  const run = (frames: CameraFrame[], scramble = start) =>
    recognizeCamera("333", scramble, frames, { inspection: 0, start: 0, end: frames.length / 120 });
  const frames = cameraSequence([
    [start, 0],
    ["F'", 18],
    ["", 10],
  ]);
  const result = run(frames);
  assert.equal(result.failure, undefined);
  assert.deepEqual(
    result.steps.map((s) => [s.move, s.inferred]),
    [
      ["R", true],
      ["U", true],
      ["F", false],
    ],
  );
  assert.ok(result.steps[0].time < result.steps[1].time && result.steps[1].time < frames[42].time);
  assert.equal(run(frames, "D B").failure, "initial");
  assert.equal(
    run(
      cameraSequence([
        ["U' R'", 0],
        ["", 18],
      ]),
      "U' R'",
    ).failure,
    "ambiguous",
  );
  // Opposite faces commute. C and D cannot recover which hand went first.
  const commuting = "F' L' R'";
  const tied = run(
    cameraSequence([
      [commuting, 0],
      ["F'", 18],
      ["", 10],
    ]),
    commuting,
  );
  assert.equal(tied.failure, "ambiguous");
  assert.deepEqual(tied.moves, []);
  assert.equal(
    run(
      cameraSequence([
        [start, 0],
        ["F' U'", 10],
      ]),
    ).failure,
    "unfinished",
  );
  assert.deepEqual(
    run(
      cameraSequence([
        [start, 0],
        [start, 10],
      ]),
    ).steps,
    [],
  );
});

test("camera uses two measured movement intervals to bridge a long unreadable plateau, never a cut", () => {
  const start = "F' U' R'";
  const run = (frames: CameraFrame[], scramble = start) =>
    recognizeCamera("333", scramble, frames, { inspection: 0, start: 0, end: frames.length / 120 });
  function missingB(a: string, b: string) {
    const frames = cameraSequence([
      [a, 0],
      [b, 18],
      ["F'", 18],
      ["", 10],
      ["", 0],
      ["", 0],
      ["", 0],
      ["", 0],
    ]);
    for (const f of frames.slice(42, 66)) {
      f.faces = [];
      f.clear = false;
    }
    return frames;
  }
  const frames = missingB(start, "F' U'");
  const result = run(frames);
  assert.equal(result.failure, undefined);
  assert.deepEqual(
    result.steps.map((s) => s.move),
    ["R", "U", "F"],
  );
  // First low sample to first aligned sample in each independent window.
  assert.ok(Math.abs(result.steps[0].time - (24 + 42) / 240) < 1e-8);
  assert.ok(Math.abs(result.steps[1].time - (66 + 84) / 240) < 1e-8);
  frames[54].interference = true;
  assert.equal(run(frames).failure, "gap");
  frames[54].interference = false;
  for (const f of frames.slice(42, 66)) f.aligned = 0;
  assert.equal(run(frames).failure, "gap");

  const half = run(missingB("F' R2", "F' R'"), "F' R2");
  assert.deepEqual(
    half.steps.map((s) => [s.move, s.inferred]),
    [
      ["R2", true],
      ["F", false],
    ],
  );
});

test("camera gate checks 98% by time and frame count, focus, distractions and original frame rate", () => {
  const clip = Array.from({ length: 100 }, (_, i) => ({
    time: i / 120,
    faces: [],
    visible: i >= 2,
    interference: false,
    clear: i >= 2,
    aligned: 1,
  }));
  const check = (frames: CameraFrame[]) => cameraQuality("333", frames, { start: 0, end: 100 / 120 });
  assert.equal(check(clip).failure, undefined);
  assert.equal(check(clip.map((f, i) => ({ ...f, visible: i >= 3 }))).failure, "visibility");
  assert.equal(check(clip.map((f, i) => ({ ...f, time: i === 2 ? 2.5 / 120 : f.time }))).failure, "visibility");
  const cropped = cameraQuality("333", clip, { start: 0.5 / 120, end: 80 / 120 });
  assert.equal(cropped.total, 80);
  assert.equal(cropped.visible, 78);
  assert.equal(cropped.failure, "visibility");
  assert.equal(check(clip.map((f, i) => ({ ...f, clear: i >= 31 }))).failure, "clarity");
  assert.equal(check(clip.map((f, i) => ({ ...f, interference: i < 3 }))).failure, "interference");
  assert.equal(check(clip.map((f, i) => ({ ...f, time: i / 25 }))).failure, "low-fps");
});

test("camera strokes track a single continuous finger relative to the palm, abstaining on regrips", () => {
  function hand(i: number, stroke: number, id = 1): Observation {
    const frame = sample(3, i * 0.02, base);
    frame.faces.length = 1;
    const points = Array.from({ length: 21 }, () => ({ x: 15, y: 60 }));
    points[0].y = 110;
    points[7] = { x: 15, y: 20 };
    points[8] = { x: 15 + stroke, y: 15 - stroke };
    frame.hands = [{ id, span: 50, points: points.map(({ x, y }) => ({ x: x + 8 * i, y: y - 4 * i })) }];
    return frame;
  }
  const start = hand(0, 0),
    mid = hand(1, 4),
    end = hand(2, 8);
  assert.deepEqual(fingerStrokes(start, hand(1, 0), hand(2, 0)), []);
  assert.deepEqual(fingerStrokes(start, hand(1, 4, 2), end), []);
  assert.deepEqual(fingerStrokes(start, mid, hand(2, -8)), []);
  start.contacts = fingerStrokes(start, mid, end);
  assert.equal(start.contacts.length, 1);
  const vote = (move: string) =>
    strokeDirection(start, orientations(3)[0], prepareCube(3, base), prepareCube(3, move).turns[0]);
  assert.deepEqual([vote("R"), vote("R'"), vote("L"), vote("R2")], [1, -1, 0, 0]);
});

test("palm tracking survives detector order reversal, not lost hands, cuts or invalid landmarks", () => {
  const run = handTracker(200, 200);
  const hand = (x: number) => Array.from({ length: 21 }, (_, i) => ({ x, y: i === 0 ? 0.7 : 0.5 }));
  const a = run([hand(0.25), hand(0.75)], 0);
  assert.deepEqual(
    a.map((h) => h.id),
    [1, 2],
  );
  assert.deepEqual(
    run([hand(0.74), hand(0.26)], 0.02).map((h) => h.id),
    [2, 1],
  );
  assert.equal(fingerDistance(a[0], 8, 50, 100), 0);
  assert.equal(fingerDistance(a[0], 8, 70, 100), 0.5);
  assert.equal(run([hand(0.25)], 0.3)[0].id, 3);
  assert.deepEqual(run([hand(NaN), []], 0.32), []);
  assert.equal(run([hand(0.25), hand(0.25)], 0.34)[0].id, 4);
});

test("detector failure is not an empty hand reading and cancellation terminates loading", async () => {
  const controller = new AbortController();
  const missing = handDetector(200, 200, controller.signal);
  assert.equal(await missing.detect({} as ImageData, 0), undefined);
  let terminated = false;
  const previous = globalThis.Worker;
  try {
    globalThis.Worker = class {
      postMessage() {}
      terminate() {
        terminated = true;
      }
    } as unknown as typeof Worker;
    const loading = handDetector(200, 200, controller.signal);
    const waiting = loading.detect({} as ImageData, 0);
    controller.abort();
    await assert.rejects(waiting, { name: "AbortError" });
    assert.ok(terminated);
  } finally {
    globalThis.Worker = previous;
  }
});

const closeCells = [1, 0, 3, 5, 1, 5, 4, 2, 4];
function closeGrid(mask: (k: number, u: number, v: number) => number[] | undefined) {
  const width = 320,
    height = 320,
    data = new Uint8ClampedArray(width * height * 4);
  const pitch = 72;
  for (let y = 0; y < 3 * pitch; y++)
    for (let x = 0; x < 3 * pitch; x++) {
      const k = 3 * Math.floor(y / pitch) + Math.floor(x / pitch);
      const u = x % pitch,
        v = y % pitch;
      const pixel = ((y + 32) * width + x + 32) * 4;
      const colour = closeCells[k] === 1 ? [218, 205, 179] : syntheticPalette[closeCells[k]];
      if (u && v) data.set(mask(k, u, v) ?? colour, pixel);
    }
  return { width, height, data };
}

test("a 3x3 close-up recovers the full grid, not a small grid inside one red sticker", () => {
  const input = closeGrid((k, u, v) => {
    if (k === 3 || k === 4) return [145, 113, 109];
    if (k === 1 && (u === 24 || u === 48 || v === 24 || v === 48)) return [42, 21, 21];
  });
  const measured = detect(input, 3, 0);
  assert.equal(measured.faces.length, 1);
  assert.deepEqual(measured.faces[0].cells, [1, 0, 3, -1, -1, 5, 4, 2, 4]);
  const initial = prepareCube(3, base);
  assert.equal(calibrate(3, facelets(initial), measured.faces), orientations(3)[4]);
  const second = detect(input, 3, 0.1, measured);
  assert.deepEqual(resumeMoves(initial, [measured, second], windowRange, 0), []);
  input.data.fill(0);
  assert.deepEqual(detect(input, 3, 0.15, measured).faces, []);
});

test("tighter close-up sampling can recover clipped stickers but cannot replace an observed colour", () => {
  const shot = (conflict: boolean) =>
    closeGrid((k, u, v) => {
      if ((k === 3 || k === 8) && Math.abs(u - 36) > 14) return [145, 113, 109];
      // Red specks cover the inner sampling points of an otherwise yellow sticker.
      const inner = (x: number) => [25, 36, 47].some((p) => Math.abs(x - p) <= 3);
      if (conflict && k === 6 && inner(u) && inner(v)) return syntheticPalette[0];
    });
  const clear = detect(shot(false), 3, 0).faces[0];
  assert.deepEqual(clear.cells, closeCells);
  const noisy = detect(shot(true), 3, 0).faces[0];
  assert.deepEqual(noisy.corners, clear.corners);
  assert.deepEqual(noisy.cells, [-1, 0, 3, -1, -1, 5, 4, 2, -1]);
});

test("stationary three-face views and rigid regrips never add a layer turn on orders 2 to 7", () => {
  for (let n = 2; n <= 7; n++) {
    const initial = prepareCube(n, base);
    const frames = orientations(n).map((_, i) => sample(n, i / 24, base, i));
    for (const frame of frames) frame.faces[0].gridQuality = 1;
    const range = { ...windowRange, end: 1 };
    assert.deepEqual(resumeMoves(initial, frames, range, 0), []);
    const result = recognize(n, base, frames, range, passingRate);
    assert.equal(result.failure, "unfinished");
    assert.equal(result.visual?.resolvedTurns, 0);
    assert.deepEqual(result.moves, []);
  }
});

test("calibrate one shared orientation across three faces, including masked cells and inspection regrips", () => {
  const cube = prepareCube(5, scramble);
  const state = facelets(cube);
  const views = orientations(5);
  assert.equal(views.length, 24);
  for (const [i, view] of views.entries()) {
    const { faces } = sample(5, 0, scramble, i);
    faces[1].cells[3] = -1;
    assert.equal(calibrate(5, state, faces), view);
    assert.equal(alignedFaces(cube, cube.turns.length, faces)?.[1].cells[3], state[view.grids[2][3]]);
    assert.equal(faces[1].cells[3], -1);
    faces[2].cells[4] = (faces[2].cells[4] + 1) % 6;
    assert.equal(calibrate(5, state, faces), undefined);
    assert.equal(calibrate(5, state, [faces[0], faces[1], faces[1]]), undefined);
    assert.equal(calibrate(5, state, [faces[0], { ...faces[1], edge: undefined }]), undefined);
  }
  const data = [sample(5, 0, scramble), sample(5, 0.17, scramble, 17)];
  assert.deepEqual(recommendation(rankScrambles(5, [other, target], data, 0, 1))?.candidate, target);
  data.push(sample(5, 0.35, other.moves));
  assert.equal(recommendation(rankScrambles(5, [other, target], data, 0, 1)), undefined);
});

test("use event-specific native frame-rate gates with NTSC tolerance", () => {
  assert.equal(minimumFps("222"), 60);
  assert.deepEqual(
    ["333", "333oh", "333bf", "444", "555", "666", "777", "444bf", "555bf"].map(minimumFps),
    [30, 30, 30, 30, 30, 30, 30, 30, 30],
  );
  assert.equal(minimumFps("clock"), 0);
  assert.equal(averageFps([]), null);
  assert.equal(averageFps([0]), null);
  assert.equal(averageFps(frameTimes(60)), 60);

  const exact60 = frameTimes(60),
    ntsc60 = frameTimes(60000 / 1001),
    exact30 = frameTimes(30),
    ntsc30 = frameTimes(30000 / 1001);
  assert.equal(checkFrameRate("333", exact60, { start: 0, end: 2 }).failure, undefined);
  assert.equal(checkFrameRate("333", ntsc60, { start: 0, end: 2 }).failure, undefined);
  assert.equal(checkFrameRate("333", exact30, { start: 0, end: 2 }).failure, undefined);
  assert.equal(checkFrameRate("333", ntsc30, { start: 0, end: 2 }).failure, undefined);
  assert.equal(checkFrameRate("333", frameTimes(29), { start: 0, end: 2 }).failure, "low-fps");
  assert.equal(checkFrameRate("333oh", exact30, { start: 0, end: 2 }).failure, undefined);
  assert.equal(checkFrameRate("333oh", ntsc30, { start: 0, end: 2 }).failure, undefined);
  assert.equal(checkFrameRate("333bf", exact30, { start: 0, end: 2 }).failure, undefined);
  assert.equal(checkFrameRate("333bf", ntsc30, { start: 0, end: 2 }).failure, undefined);
  assert.equal(checkFrameRate("333bf", frameTimes(29), { start: 0, end: 2 }).failure, "low-fps");
  assert.equal(checkFrameRate("333bf", exact30.filter((_, i) => i < 25 || i > 28), { start: 0, end: 2 }).failure, "low-fps");
  for (const fps of [24, 25, 30, 50, 59]) {
    assert.equal(checkFrameRate("222", frameTimes(fps), { start: 0, end: 2 }).failure, "low-fps");
  }
  for (const fps of [24, 25, 29]) {
    assert.equal(checkFrameRate("555", frameTimes(fps), { start: 0, end: 2 }).failure, "low-fps");
  }
  assert.equal(checkFrameRate("222", frameTimes(59), { start: 0.016, end: 0.45 }).failure, "low-fps");
  assert.equal(
    checkFrameRate(
      "333",
      ntsc60.map((t) => Math.round(t * 1000) / 1000),
      { start: 0.015, end: 1.9 },
    ).failure,
    undefined,
  );
  assert.equal(checkFrameRate("333oh", frameTimes(29), { start: 0, end: 2 }).failure, "low-fps");
  assert.equal(checkFrameRate("333", frameTimes(120), { start: 0, end: 2 }).failure, undefined);

  const variable = Array.from({ length: 121 }, (_, i) => i / 60 + (i >= 75 ? 0.04 : 0));
  assert.equal(checkFrameRate("222", variable, { start: 0, end: 1.2 }).failure, undefined);
  assert.equal(checkFrameRate("222", variable, { start: 1.3, end: 2 }).failure, undefined);
  assert.equal(checkFrameRate("222", variable, { start: 0, end: 1.27 }).failure, "low-fps");
  assert.equal(checkFrameRate("222", exact60, { start: 0, end: 2.08 }).failure, undefined);
  const slowWindow = checkFrameRate("222", variable, { start: 0, end: 2 });
  assert.equal(slowWindow.failure, "low-fps");
  assert.ok(slowWindow.time! >= 0.2 && slowWindow.time! <= 0.3);

  assert.equal(checkFrameRate("333", [], { start: 0, end: 2 }).failure, "unknown-fps");
  assert.equal(checkFrameRate("333", exact60, { start: 0, end: 0.05 }).failure, "unknown-fps");
  assert.equal(checkFrameRate("333", [0, 0.01, 0.01, 0.02, 0.03], { start: 0, end: 0.03 }).failure, "unknown-fps");
  assert.equal(checkFrameRate("clock", [], { start: 0, end: 2 }).failure, undefined);
  assert.equal(frameIndex(exact60, 0.5), 30);
  assert.equal(adjacentFrame(exact60, 0.5, -1), 29 / 60);
  assert.equal(adjacentFrame(exact60, 0.5, 1), 31 / 60);
  assert.equal(adjacentFrame(exact60, 0, -1), 0);
  assert.equal(adjacentFrame(exact60, 2, 1), 2);
  assert.equal(adjacentFrame(variable, 1.24, 1), 1.29);
});

test("only one isolated 30 Hz dropout with regular neighbours is tolerated on a 3x3", () => {
  const range = { start: 0, end: 4 };
  const without = (...indices: number[]) => frameTimes(30, 4).filter((_, i) => !indices.includes(i));
  for (const event of ["333", "333oh"]) {
    const single = checkFrameRate(event, without(60), range);
    assert.equal(single.failure, undefined);
    assert.equal(single.dropped, true);
    assert.ok(single.fps! < 29.1 && single.fps! > 29);
    assert.equal(checkFrameRate(event, without(60, 61), range).failure, "low-fps");
    assert.equal(checkFrameRate(event, without(40, 80), range).failure, "low-fps");
    assert.equal(checkFrameRate(event, without(15), range).failure, "low-fps");
    assert.equal(checkFrameRate(event, without(60, 119), { start: 0, end: 3.99 }).failure, "low-fps");
    assert.equal(checkFrameRate(event, frameTimes(29, 4), range).failure, "low-fps");
  }
  assert.equal(checkFrameRate("444", without(60), range).failure, "low-fps");
});

test("a failed native frame-rate check disables automatic turns", () => {
  for (const [event, n, fps] of [
    ["222", 2, 30],
    ["333", 3, 29],
    ["555", 5, 25],
  ] as const) {
    const frames = sequence(n);
    for (const times of [frameTimes(fps), []]) {
      const rate = checkFrameRate(event, times, windowRange);
      const result = recognize(n, base, frames, windowRange, rate);
      assert.equal(result.failure, times.length ? "low-fps" : "unknown-fps");
      assert.deepEqual(result.moves, []);
      assert.equal(analyzeSolve(result.moves, [], windowRange, false, true), undefined);
    }
  }
  const oh = checkFrameRate("333oh", frameTimes(30), windowRange);
  assert.equal(recognize(3, base, sequence(3), windowRange, oh).moves.length, inverse.length);
});

test("verify complete sequences on 2–7 layer cubes and reorient at a regrip", () => {
  for (const n of [2, 3, 4, 5, 6, 7]) {
    const frames = sequence(n);
    frames.splice(1, 0, sample(n, 0.06, base, 8));
    const result = recognize(n, base, frames, windowRange, passingRate);
    assert.equal(result.failure, undefined);
    assert.equal(result.moves.length, 10);
    if (n !== 2)
      assert.deepEqual(
        result.moves.map((m) => m.move),
        inverse,
      );
  }
});

test("return no automatic prefix, interpolated turns, phases or TPS on incomplete or contradictory evidence", () => {
  const data = sequence(3);
  const wrong = sequence(3);
  wrong[4].faces[2].cells[8] = (wrong[4].faces[2].cells[8] + 1) % 6;
  const hidden = sequence(3);
  hidden.at(-1)!.faces.length = 1;
  const still = sample(3, 0.06, base);
  still.faces.length = 1;
  for (const [frames, alg, end] of [
    [[], base, 1.3],
    [data, "bad", 1.3],
    [data, "F R", 1.3],
    [data.slice(1), base, 1.3],
    [data.slice(0, -1), base, 1.15],
    [wrong, base, 1.3],
    [hidden, base, 1.3],
    [[data[0], still, ...data.slice(1)], base, 1.3],
    [data.filter((_, i) => i < 3 || i > 5), base, 1.3],
    [data, base, 1.8],
    [[data[0], sample(3, 0.14, base + " U R F'")], base, 0.25],
  ] as [Observation[], string, number][]) {
    const result = recognize(3, alg, frames, { ...windowRange, end }, passingRate);
    assert.ok(result.failure);
    assert.deepEqual(result.moves, []);
    assert.equal(analyzeSolve(result.moves, [], windowRange, false, true), undefined);
  }
  assert.equal(nearest(data, 1.5), undefined);
  assert.equal(nearest(data, 0.51)?.time, 0.48);
});

test("sparse automatic grids must rule out a stationary regrip by at least three stickers", () => {
  const cube = prepareCube(3, base),
    before = sample(3, 0, base, 8),
    stationary = sample(3, 0.1, base),
    range = { ...windowRange, end: 0.15 };
  for (const visibleChanges of [1, 2, 3]) {
    const after = sample(3, 0.1, base + " R");
    let changed = 0;
    for (const [i, f] of after.faces.entries())
      f.cells = f.cells.map((c, j) => (c === stationary.faces[i].cells[j] || ++changed <= visibleChanges ? c : -1));
    const frames = [before, after];
    const turn = [{ move: "R", time: 0.1 }];
    assert.deepEqual(resumeMoves(cube, frames, range, 0), turn); // Explicit calibration.
    after.faces[0].gridQuality = 0.87;
    assert.deepEqual(resumeMoves(cube, frames, range, 0), visibleChanges < 3 ? [] : turn);
    if (visibleChanges < 3)
      assert.deepEqual(recognize(3, base, frames, range, passingRate).visual, {
        failure: "ambiguous",
        time: after.time,
        resolvedTurns: 0,
      });
  }
});

test("opposite windings require two consistent contacts on the moving layer", () => {
  const cube = prepareCube(3, base),
    before = sample(3, 0, base);
  const after = sample(3, 0.1, base + " R"),
    other = sample(3, 0.1, base + " R'");
  // Occlude exactly the stickers that distinguish the two directions.
  for (const [i, f] of after.faces.entries()) f.cells = f.cells.map((c, j) => (c === other.faces[i].cells[j] ? c : -1));
  before.faces[0].cells[0] = before.faces[0].cells[2] = -1;
  const frames = [before, after];
  const range = { ...windowRange, end: 0.15 };
  const contacts = [
    { grid: 0, cell: 0, x: 15, y: 15, dx: 7, dy: -7 },
    { grid: 0, cell: 2, x: 75, y: 15, dx: 7, dy: 7 },
  ];
  const direction = (move: string) => handDirection(before, orientations(3)[0], cube, prepareCube(3, move).turns[0]);
  before.contactTime = after.time;
  before.contacts = contacts.slice(0, 1);
  assert.equal(direction("R"), 0);
  assert.equal(recognize(3, base, frames, range, passingRate).failure, "ambiguous");
  assert.deepEqual(resumeMoves(cube, frames, range, 0), []);
  before.contacts = contacts;
  assert.equal(direction("R"), 1);
  assert.equal(direction("R'"), -1);
  assert.equal(direction("R2"), 0);
  assert.equal(direction("L"), 0);
  assert.deepEqual(resumeMoves(cube, frames, range, 0), [{ time: 0.1, move: "R" }]);
  assert.deepEqual(resumeMoves(cube, [before, { time: 0.05, faces: [] }, after], range, 0), []);
  assert.deepEqual(resumeMoves(cube, [before, { ...after, time: 0.12 }], range, 0), []);
  before.contacts = contacts.map((p) => ({ ...p, dx: -p.dx, dy: -p.dy }));
  assert.deepEqual(resumeMoves(cube, frames, range, 0), [{ time: 0.1, move: "R'" }]);
  assert.deepEqual(recognize(3, base, frames, range, passingRate).moves, []);
  const contradicted = [before, sample(3, 0.1, base + " R")];
  assert.equal(recognize(3, base, contradicted, range, passingRate).failure, "conflict");
  assert.deepEqual(resumeMoves(cube, contradicted, range, 0), []);
});

test("a finger gesture cannot select the layer or the final pose of a turn", () => {
  const before = sample(3, 0, base);
  before.faces[0].cells[0] = before.faces[0].cells[2] = -1;
  before.contactTime = 0.06;
  before.contacts = [
    { grid: 0, cell: 0, x: 15, y: 15, dx: -7, dy: 7 },
    { grid: 0, cell: 2, x: 75, y: 15, dx: -7, dy: -7 },
  ];
  // Exactly two explanations survive the colour readings. The gesture
  // contradicts R but cannot certify the other explanation in a new pose.
  for (const [move, view] of [
    ["R'", 14],
    ["U", 7],
  ] as const) {
    const first = sample(3, 0.06, base + " R"),
      second = sample(3, 0.06, base + " " + move, view);
    for (const [i, face] of first.faces.entries())
      face.cells = face.cells.map((c, j) => (c === second.faces[i].cells[j] ? c : -1));
    const range = { ...windowRange, end: 0.1 };
    assert.equal(recognize(3, base, [before, first], range, passingRate).failure, "ambiguous");
    assert.deepEqual(resumeMoves(prepareCube(3, base), [before, first], range, 0), []);
  }
});

test("subtract camera translation before measuring finger displacement and ignore flat skin patches", () => {
  const layer = (shift: number, extra: number, flat = false, width = 4) => {
    const data = new Uint8ClampedArray(100 * 100 * 4);
    for (let i = -4; i <= width; i++)
      for (let j = -4; j <= 4; j++) {
        const delta = flat ? 0 : (i * i + j * 13 + i * j + 90) % 48;
        data.set([170 + delta, 110 + delta, 86 + delta, 255], 4 * (15 + i + extra + shift + (15 + j) * 100));
      }
    return { width: 100, height: 100, data };
  };
  const a = sample(3, 0, base),
    b = sample(3, 0.04, base);
  a.faces[0].cells[0] = -1;
  for (const p of b.faces[0].corners) p.x += 3;
  assert.deepEqual(handMotion(layer(0, 0), a, layer(3, 0), b, 3), []);
  assert.deepEqual(handMotion(layer(0, 0, true), a, layer(3, 4, true), b, 3), []);
  const contacts = handMotion(layer(0, 0), a, layer(3, 4), b, 3);
  assert.equal(contacts.length, 1);
  assert.equal(contacts[0].dx, 4);
  assert.equal(contacts[0].dy, 0);
  // The finger at the edge leaves the centre of the sticker uncovered.
  const edge = handMotion(layer(0, 7), a, layer(3, 11), b, 3);
  assert.deepEqual(edge, [{ grid: 0, cell: 0, x: 22, y: 15, dx: 4, dy: 0 }]);
  // Multiple probes on the same finger still contribute only one vote.
  assert.equal(handMotion(layer(0, 0, false, 10), a, layer(3, 4, false, 10), b, 3).length, 1);
});

test("reverse every intermediate state and regrip, reject a corrupted hidden face even with a solved end", () => {
  const moves = ["x'", "Rw2", "D'", "y"].map((move, time) => ({ time, move }));
  const model = prepareCube(5, "D Rw2 x x' Rw2 D' y");
  assert.equal(verifySolution(model, moves), true);
  const net = unfolded(model, model.turns.length);
  assert.equal(net.length, 6);
  assert.ok(net.every((f) => f.cells.length === 25 && new Set(f.cells).size === 1));
  assert.equal(new Set(net.flatMap((f) => f.cells)).size, 6);
  const tile = model.states[5][149];
  model.states[5][149] = { ...tile, home: (tile.home + 1) % 6 };
  assert.equal(verifySolution(model, moves), false);
});

test("resume only after an exact edited anchor and retain canonical half-width turns", () => {
  const prefix = scramble + " y2 x' D Lw D' x D Rw'";
  const edited = prepareCube(5, prefix),
    state = facelets(edited);
  const range = { inspection: 0, start: 1, end: 7 };
  const frames = [
    sample(5, 1, prefix),
    sample(5, 1.4, prefix + " L"),
    sample(5, 4.99, prefix),
    sample(5, 5.2, prefix + " F"),
    sample(5, 5.4, prefix + " F Rw'"),
  ];
  assert.deepEqual(resumeMoves(edited, frames, range, 5), [
    { time: 5.2, move: "F" },
    { time: 5.4, move: "Rw'" },
  ]);
  assert.deepEqual(facelets(edited), state);
  for (const t of [2, 5.1, 7]) assert.deepEqual(resumeMoves(edited, frames, range, t), []);
  assert.deepEqual(resumeMoves(edited, frames, { ...range, end: 5.3 }, 5), [{ time: 5.2, move: "F" }]);
  for (const [n, turn] of [
    [2, "U"],
    [4, "Rw"],
    [6, "3Fw"],
  ] as const) {
    const frames = [sample(n, 0, base), sample(n, 0.2, base + " " + turn)];
    assert.deepEqual(resumeMoves(prepareCube(n, base), frames, windowRange, 0), [{ time: 0.2, move: turn }]);
  }
});

test("stop timing at a sustained drop after repeated near-solid views", () => {
  const solid = (time: number, y: number) => ({
    time,
    box: { x: 10, y, w: 50, h: 50 },
    faces: [{ cells: Array(25).fill(3), quality: 0.95, corners: [] }],
  });
  const data = [
    ...observations,
    solid(8.7, 10),
    solid(8.8, 20),
    solid(8.9, 10),
    solid(9, 70),
    solid(9.1, 80),
    solid(9.2, 80),
  ];
  assert.equal(suggestRange(data, 10, 5).end, 9);
});

test("distinguish CFOP, high-order reduction and solved positions independent of orientation", () => {
  for (const [n, alg, expected] of [
    [2, "U", "last"],
    [3, "U R", "cross"],
    [3, "R U R' U'", "f2l"],
    [3, "R U R' U R U2 R'", "oll"],
    [3, "U", "pll"],
    [5, scramble, "centers2"],
    [4, "Rw U R U' Rw'", "edges"],
    [5, "x y2", "finish"],
  ] as const) {
    const cube = prepareCube(n, alg + " x' y");
    assert.equal(cubeStage(cube, cube.turns.length), expected, alg);
  }
});
function phases(event: string, initial: string, turns: string[]) {
  const moves = turns.map((move, i) => ({ time: i + 1, move }));
  return modelMarkers(event, initial, prepareModel(event, initial, moves), moves, 0).map((m) => m.stage);
}

test("only label Yau when three paired cross edges precede the remaining centers", () => {
  assert.deepEqual(phases("555", "Rw U2 Rw' D2", ["D2", "Rw", "U2", "Rw'"]), ["yau3", "centers", "finish"]);
  assert.deepEqual(phases("555", "Rw U2 Rw' D2", []), ["centers"]);
  assert.ok(!phases("333", "R", ["R'", "U"]).includes("finish"));
});

test("review only accepts 2–7 cubes, including one-handed and blindfolded events", () => {
  assert.deepEqual(events.map(cubeSize), [2, 3, 4, 5, 6, 7, 3, 3, 4, 5]);
  for (const event of ["sq1", "clock", "pyram", "minx", "fto", "skewb", "333foo", "888"]) {
    assert.equal(cubeSize(event), 0);
    assert.throws(() => prepareModel(event, "R", []));
    assert.throws(() => parseMoves(event, [{ time: 1, move: "R" }], project.range));
    assert.throws(() => readProject(JSON.stringify({ ...project, event }), 5));
  }
});

const project: Project = {
  version: 1,
  event: "333",
  scramble: "U'",
  range: { inspection: 0, start: 1, end: 5 },
  moves: [{ time: 2, move: "U" }],
  markers: null,
  notes: [{ time: 1.125, text: "Review" }],
  view: { shape: "original", zoom: 1, fill: false, showPanel: true, showModel: true },
};
test("round-trip the filmed attitude on the original clock, rejecting broken or unbounded tracks", () => {
  const keys = prepareCube(3, "x y'").turns.map((t, i) => ({ time: i + 0.125, view: rotationOf(t, 0.7) }));
  const attitude = packViews(keys)!;
  const saved = readProject(JSON.stringify({ ...project, attitude }), 5);
  const loaded = unpackViews(saved.attitude)!;
  assert.equal(loaded.length, keys.length);
  loaded.forEach((k, i) => {
    assert.equal(k.time, keys[i].time);
    assert.ok(k.view.angleTo(keys[i].view) < 3e-6);
  });
  assert.equal(packViews([]), undefined);
  assert.equal(unpackViews(undefined), undefined);
  for (const bad of [[], [attitude[0], attitude[0]], [...attitude].reverse(), [[6, 0, 0, 0, 1]],
    [[-1, 0, 0, 0, 1]], [[1, 0, 0, 0, 0]], [[1, 1, 1, 1, 1]], [[1, null, 0, 0, 1]], [[1, 0, 0, 1]]]) {
    assert.throws(() => readProject(JSON.stringify({ ...project, attitude: bad }), 5));
  }
  for (const invalid of [{ moves: null }, { event: "444" }]) {
    assert.throws(() => readProject(JSON.stringify({ ...project, attitude, ...invalid }), 5));
  }
});

test("round-trip a review without video data and reject malformed timelines or turns", () => {
  assert.deepEqual(readProject(JSON.stringify(project), 5), project);
  const blind = { ...project, event: "333bf", range: { ...project.range, execution: 1.75 } };
  assert.deepEqual(readProject(JSON.stringify(blind), 5), blind);
  for (const execution of [1, 5, null, "2"]) {
    assert.throws(() => readProject(JSON.stringify({ ...blind, range: { ...blind.range, execution } }), 5));
  }
  const pending = { ...project, pendingStart: true, moves: [{ time: 0.2, move: "y" }] };
  assert.deepEqual(readProject(JSON.stringify(pending), 5), pending);
  const rotated = { ...project, setup: "z2 y'", moves: [{ time: 2, move: "D" }] };
  assert.deepEqual(readProject(JSON.stringify(rotated), 5), rotated);
  for (const setup of ["U", "x2 B", "x y z", {}, ""])
    assert.throws(() => readProject(JSON.stringify({ ...project, setup }), 5));
  const styled = { ...project, view: { ...project.view, replayPosition: "right", showFinish: true } };
  assert.deepEqual(readProject(JSON.stringify(styled), 5), styled);
  for (const bad of [
    { version: 0 },
    { pendingStart: 1 },
    { view: { ...project.view, showFinish: "yes" } },
    { view: { ...project.view, replayPosition: "cover" } },
    { event: "oops" },
    { range: { inspection: 0, start: 5, end: 6 } },
    { moves: [{ time: 2, move: "Q" }] },
    { moves: [{ time: 0.1, move: "U" }] },
    { notes: [{ time: 10, text: "oops" }] },
    { markers: [{ time: 1, stage: "bad" }] },
  ])
    assert.throws(() => readProject(JSON.stringify({ ...project, ...bad }), 5));
  const entries = parseMoves(
    "333",
    [
      { time: 2, move: "U" },
      { time: 0.1, move: "y2" },
    ],
    project.range,
  );
  assert.equal(entries[0].move, "y2");
  assert.equal(turnCount(entries), 1);
  assert.throws(() => parseMoves("333", [entries[0], entries[0]], project.range));
});

function replayScene(scramble = project.scramble, moves = project.moves!): Scene {
  return {
    ...project.view,
    width: 720,
    height: 1280,
    ratio: 9 / 16,
    range: project.range,
    tr: (_, en) => en,
    markers: [],
    notes: project.notes,
    model: prepareModel("333", scramble, moves),
    moves,
    auto: true,
    complete: true,
  };
}

test("solve time accepts stopwatch readings, not ambiguous or non-positive input", () => {
  assert.equal(parseSolveTime(" 23.25 "), 23.25);
  assert.equal(parseSolveTime("1:23.45"), 83.45);
  assert.equal(parseSolveTime("10：03.007"), 603.007);
  assert.equal(parseSolveTime("4,8"), 4.8);
  assert.equal(parseSolveTime("60"), 60);
  for (const text of ["", "-1", "0.00", "0:00", "1:60", "1:3", "3.1234", "1e2", "DNF", "23.25s", "Infinity"]) {
    assert.equal(parseSolveTime(text), undefined, text);
  }
});

test("calibrating 23.49 to 23.25 updates the timer, TPS, subtitles and project without moving any of 87 turns", () => {
  const moves = Array.from({ length: 87 }, (_, i) => ({ time: 10.5 + i * 0.26, move: "U" }));
  const original = structuredClone(moves);
  const scene = replayScene("U", moves);
  scene.range = { inspection: 2, start: 10, end: 33.49 };
  scene.markers = [{ stage: "finish", time: moves.at(-1)!.time }];
  assert.equal(atTime(scene, 36).elapsed.toFixed(2), "23.49");
  const range = calibrateTiming("333", scene.range, 36, parseSolveTime("23.25")!, "auto", moves, [])!;
  assert.deepEqual(range, { inspection: 2, start: 10, end: 33.25 });
  scene.range = range;
  scene.analysis = analyzeSolve(moves, scene.markers, range, true, true);
  assert.equal(scene.analysis?.total.duration, 23.25);
  assert.equal(scene.analysis?.total.tps?.toFixed(2), "3.74");
  assert.equal(atTime(scene, 33.24).label, "Awaiting stop");
  assert.equal(atTime(scene, 33.25).label, "Finish");
  assert.equal(atTime(scene, 36).elapsed, 23.25);
  assert.equal(atTime(scene, 36).index, 87);
  assert.match(srt(scene, 36), /00:00:33,250 --> 00:00:36,000\nFinish/);
  const saved = readProject(JSON.stringify({ ...project, scramble: "U", range, moves }), 36);
  assert.deepEqual(saved.range, range);
  assert.deepEqual(saved.moves, original);
});

test("auto alignment protects original turns, inspection rotations and manual phases; explicit anchors stay fixed", () => {
  const range = { inspection: 1, start: 2, end: 7 };
  const moves = [{ time: 1.2, move: "y" }, { time: 2.5, move: "R" }, { time: 6.75, move: "U" }];
  const align = (seconds: number, anchor: "auto" | "start" | "end" = "auto") =>
    calibrateTiming("333", range, 8, seconds, anchor, moves, []);
  assert.deepEqual(align(4.5), { ...range, start: 2.25, end: 6.75 });
  assert.deepEqual(align(4.5, "end"), { ...range, start: 2.5 });
  assert.deepEqual(align(5.5, "start"), { ...range, end: 7.5 });
  assert.deepEqual(align(6.5), { ...range, start: 1.5, end: 8 });
  assert.equal(align(4.5, "start"), undefined);
  assert.equal(align(6.5, "end"), undefined);
  assert.equal(align(4.24), undefined);
  assert.equal(align(7.01), undefined);
  assert.equal(align(NaN), undefined);
  assert.equal(calibrateTiming("333", range, 8, 4.5, "auto", moves, [{ time: 2.1, stage: "cross" }]), undefined);
  const boundary = calibrateTiming("333", { inspection: 0, start: 0.6, end: 1 }, 1, 0.3, "start", [{ time: 0.9, move: "U" }], []);
  assert.equal(boundary?.end, 0.9);
});

test("blind timing includes memorisation and never discards the execution boundary", () => {
  const range = { inspection: 1, start: 2, execution: 5, end: 9 };
  const moves = [{ time: 5.5, move: "R" }, { time: 8.75, move: "U" }];
  assert.deepEqual(calibrateTiming("333bf", range, 10, 6, "end", moves, []), { ...range, start: 3 });
  assert.equal(calibrateTiming("333bf", range, 10, 4, "end", moves, []), undefined);
  assert.equal(calibrateTiming("333bf", range, 10, 3.5, "auto", moves, []), undefined);
});

test("3D replay reserves a separate rail and remaps the analysis crop to the footage", () => {
  const scene = replayScene();
  const replay = prepareReplay(scene, project.scramble, "auto")!;
  scene.replay = replay;
  assert.equal(replay.side, "bottom");
  assert.deepEqual(replay.video, { x: 0, y: 0, w: 720, h: 1016 });
  assert.deepEqual(replay.rail, { x: 0, y: 1016, w: 720, h: 264 });
  assert.deepEqual(framing(scene), { x: 74.25, y: 0, w: 571.5, h: 1016 });
  const region = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 };
  scene.scan = { region, width: 180, height: 320, size: 3, samples: [] };
  assert.deepEqual(scanFrame(scene), { x: 217.125, y: 254, w: 285.75, h: 508 });
  for (const ratio of [9 / 16, 16 / 9]) {
    const landscape = replayLayout(1280, 720, ratio, "auto");
    assert.equal(landscape.side, "right");
    assert.equal(landscape.rail.x, landscape.video.w);
    assert.equal(landscape.rail.x + landscape.rail.w, 1280);
  }
  assert.equal(replayLayout(720, 1280, 9 / 16, "right").side, "right");
  assert.equal(replayLayout(1280, 720, 16 / 9, "bottom").side, "bottom");
});

test("3D replay requires a scramble and real turns, and never presents failed automatic guesses", () => {
  const scene = replayScene();
  assert.equal(prepareReplay(scene, "", "auto"), undefined);
  assert.equal(prepareReplay({ ...scene, moves: [] }, "U'", "auto"), undefined);
  assert.equal(prepareReplay(replayScene("U'", [{ time: 0.5, move: "y2" }]), "U'", "auto"), undefined);
  scene.complete = false;
  assert.equal(prepareReplay(scene, "U'", "auto"), undefined);
  scene.auto = false;
  assert.equal(prepareReplay(scene, "U'", "auto")?.total, 1);
});

test("3D replay seeks from the scrambled pose through a turn to solved without counting regrips", () => {
  const scene = replayScene("U'", [{ time: 0.5, move: "y" }, { time: 2, move: "U" }]);
  const replay = prepareReplay(scene, "U'", "auto")!;
  const step = (t: number) => replayStep(replay, atTime(scene, t));
  assert.equal(replay.total, 1);
  assert.deepEqual(step(0), { active: -1, count: 0, progress: 2 / 3 });
  assert.deepEqual(step(1), { active: 0, count: 0, progress: 1 / 3 });
  const halfway = step(1.93);
  assert.equal(halfway.active, 1);
  assert.equal(halfway.count, 1);
  assert.ok(Math.abs(halfway.progress - 0.5 / 3) < 1e-8);
  assert.deepEqual(step(2), { active: 1, count: 1, progress: 0 });
  assert.deepEqual(step(1.93), halfway);
});

test("the overlay and replay animate the same setup, regrip, quick turns and half turn in source time", () => {
  const scene = replayScene("D' z2", [
    { time: 0.5, move: "y" },
    { time: 1.04, move: "U" },
    { time: 1.12, move: "R" },
    { time: 2, move: "F2" },
  ]);
  const replay = prepareReplay(scene, "D'", "auto", "z2")!;
  const at = (t: number) => {
    const moment = atTime(scene, t);
    const progress = cubeProgress(replay.model, scene.moves.length, moment);
    assert.equal(progress, replayStep(replay, moment).progress);
    return turnAt(progress, replay.model.turns.length);
  };
  assert.equal(at(0).index, 2); // scramble and starting grip already applied
  assert.equal(at(0.99).fraction, 0); // the first layer cannot turn in inspection
  for (const [index, t] of [0.38, 1.02, 1.08, 1.9].entries()) {
    const half = at(t);
    assert.equal(half.index, index + 2);
    assert.ok(Math.abs(half.fraction - 0.5) < 1e-6);
  }
  assert.ok(at(1.85).fraction > 0 && at(1.85).fraction < 0.25);
  assert.ok(at(1.95).fraction > 0.75 && at(1.95).fraction < 1);
  assert.equal(at(2).index, 6);
  assert.equal(at(1.02).index, 3);
});

test("the title keeps the original scramble separate from the initial pose and filmed inspection rotations", () => {
  const scene = replayScene("D' z2", [
    { time: 0.5, move: "y" },
    { time: 2, move: "U" },
  ]);
  scene.replay = prepareReplay(scene, "D'", "auto", "z2");
  const text = srt(scene, 6);
  assert.match(text, /Scramble · Initial grip z2\nD'\n/);
  assert.match(text, /00:00:03,500 --> 00:00:04,000\nInspection · y/);
  assert.equal(scene.replay?.total, 1);
  assert.equal(scene.replay?.model.turns.length, 4);
});

test("multi-page replay titles retain the full scramble and shift SRT, not source times", () => {
  const scramble = "U U' ".repeat(18) + "U'";
  const pages = scramblePages(scramble);
  assert.equal(pages.length, 2);
  assert.equal(pages.flat().join(" "), scramble);
  assert.ok(pages.every((p) => p.length <= 5 && p.every((line) => line.split(" ").length <= 7)));
  const scene = replayScene(scramble);
  scene.replay = prepareReplay(scene, scramble, "auto");
  assert.equal(scene.replay?.duration, 6);
  const text = srt(scene, 6);
  assert.match(text, /^1\n00:00:00,000 --> 00:00:03,000\nScramble/);
  assert.match(text, /2\n00:00:03,000 --> 00:00:06,000\nScramble/);
  assert.match(text, /3\n00:00:06,000 --> 00:00:07,000/);
  assert.match(text, /00:00:08,000 --> 00:00:08,650\nSolve · U · Review/);
  assert.equal(atTime(scene, 2).index, 1);
  assert.equal(atTime(scene, 2).note, "Review");
});

test("finish splits require a complete timed solve and keep rotations in notation, not TPS", () => {
  const scene = replayScene();
  assert.equal(prepareFinish(scene), undefined);
  const moves = [
    { time: 0.2, move: "y2" },
    { time: 1.5, move: "Rw2" },
    { time: 1.75, move: "x'" },
    { time: 2, move: "U" },
    { time: 3, move: "F'" },
  ];
  scene.markers = [{ time: 1, stage: "cross" }, { time: 2, stage: "f2l" }, { time: 3, stage: "finish" }];
  scene.analysis = analyzeSolve(moves, scene.markers, scene.range, false, false);
  assert.equal(prepareFinish(scene), undefined);
  scene.analysis = analyzeSolve(moves, scene.markers, scene.range, true, false);
  assert.equal(prepareFinish({ ...scene, complete: false }), undefined);
  assert.equal(prepareFinish({ ...scene, pendingStart: true }), undefined);
  const finish = prepareFinish(scene)!;
  assert.equal(finish.start, 5); // timer stop, not the solved marker at 3
  assert.equal(finish.total.tps, 3 / 4);
  assert.equal(finish.pages.length, 1);
  assert.deepEqual(finish.pages[0].rows.map(({ phase, lines }) => [phase.marker.stage, lines, phase.tps]), [
    ["cross", ["Rw2 x' U"], 2],
    ["f2l", ["F'"], 1 / 3],
  ]);
});

test("a long high-order split continues without dropping or duplicating a move or its statistics", () => {
  const moves = Array.from({ length: 96 }, (_, i) => ({ time: 1 + i / 30, move: ["3Rw2", "U'", "2L", "Fw"][i % 4] }));
  const analysis = analyzeSolve(moves, [{ time: 1, stage: "edges8" }], project.range, true, false)!;
  const area = { x: 0, y: 0, w: 420, h: 160 };
  const { pages } = layoutFinish(analysis, area);
  assert.ok(pages.length > 2);
  assert.ok(pages.every((p) => p.height <= area.h && p.rows.length === 1));
  const rows = pages.flatMap((page) => page.rows);
  assert.ok(rows.every((row, i) => row.phase === analysis.phases[0] && row.continued === (i > 0)));
  assert.equal(rows.flatMap((r) => r.lines).join(" "), moves.map((m) => m.move).join(" "));
  assert.throws(() => layoutFinish(analysis, { ...area, h: 40 }), RangeError);
});

test("finish pages split VFR samples at the stop and extend only the last frame for missing footage", () => {
  const analysis = analyzeSolve(
    [{ time: 2, move: "U" }, { time: 4, move: "D" }],
    [{ time: 1, stage: "oll" }, { time: 2, stage: "pll" }], project.range, true, false,
  )!;
  const finish = layoutFinish(analysis, { x: 0, y: 0, w: 620, h: 110 });
  assert.equal(finish.end, 11);
  assert.deepEqual([4.999, 5, 7.999, 8, 12, 2].map((t) => finishPageAt(finish, t)), [-1, 0, 0, 1, 1, -1]);
  assert.equal(finishFrames(finish, 4.75, 0.25, false), undefined);
  assert.equal(finishFrames(finish, 10, 2, true), undefined);
  assert.deepEqual(finishFrames(finish, 4.75, 0.25, true), [
    { timestamp: 4.75, duration: 0.25, renderTime: 4.75 },
    { timestamp: 5, duration: 3, renderTime: 5 },
    { timestamp: 8, duration: 3, renderTime: 8 },
  ]);
  assert.deepEqual(finishFrames(finish, 7.5, 0.75, false), [
    { timestamp: 7.5, duration: 0.5, renderTime: 7.5 },
    { timestamp: 8, duration: 0.25, renderTime: 8 },
  ]);
  const rounded = 5 - 0.0000003;
  assert.deepEqual(finishFrames(finish, rounded, 0.25, false), [{ timestamp: rounded, duration: 0.25, renderTime: 5 }]);
});

test("finish layouts clear captions, the timer card and both replay rails in portrait and landscape", () => {
  for (const [width, height] of [[1280, 720], [720, 1280]]) {
    const scene: Scene = { ...replayScene(), width, height, ratio: width / height };
    scene.analysis = analyzeSolve(scene.moves, [], scene.range, true, true);
    const scale = Math.min(width / 680, height / 720);
    for (const panel of [{ x: 26, y: 98 }, panelPosition(scene)]) {
      const { area } = prepareFinish({ ...scene, panel })!;
      assert.ok(area.y > 84 && area.y + area.h < height / scale);
      assert.ok(area.y > panel.y + 234 || area.y + area.h < panel.y);
    }
    for (const side of ["bottom", "right"] as const) {
      scene.replay = prepareReplay(scene, project.scramble, side)!;
      const { area } = prepareFinish(scene)!;
      assert.ok(area.x > 0 && (area.x + area.w) * scale < scene.replay.video.w);
      assert.ok(area.y > 84 && (area.y + area.h) * scale < scene.replay.video.h);
    }
  }
});

test("the panel avoids the measured cube across frames and reserves the subtitle row", () => {
  const scene: Scene = {
    ...project.view,
    zoom: 1,
    showPanel: true,
    showModel: true,
    width: 1280,
    height: 720,
    ratio: 16 / 9,
    range: project.range,
    tr: (_, en) => en,
    markers: [],
    moves: [],
    notes: [],
    auto: true,
    complete: false,
  };
  assert.deepEqual(panelPosition(scene), { x: 26, y: 460 });
  function frame(x: number, time: number): Observation {
    return {
      time,
      faces: [
        {
          quality: 1,
          cells: [],
          corners: [
            { x, y: 225 },
            { x: x + 70, y: 225 },
            { x: x + 70, y: 310 },
            { x, y: 310 },
          ],
        },
      ],
    };
  }
  scene.scan = { width: 640, height: 360, samples: [frame(185, 0)], size: 5 };
  assert.deepEqual(panelPosition(scene), { x: 762, y: 460 });
  scene.scan.samples.push(frame(430, 1));
  assert.deepEqual(panelPosition(scene), { x: 26, y: 98 });
});

test("preview and subtitles agree on caption duration, seeking and finish time", () => {
  const scene: Scene = {
    ...project.view,
    width: 1280,
    height: 720,
    ratio: 16 / 9,
    range: project.range,
    tr: (_, en) => en,
    markers: [{ time: 1, stage: "pll", estimated: true }],
    moves: project.moves!,
    notes: project.notes,
    auto: false,
    complete: true,
  };
  assert.equal(atTime(scene, 4.124).note, "Review");
  assert.equal(atTime(scene, 4.125).note, undefined);
  assert.equal(atTime(scene, 0.2).index, 0);
  assert.equal(atTime(scene, 5.5).elapsed, 4);
  scene.analysis = analyzeSolve(scene.moves, scene.markers, scene.range, scene.complete, scene.auto);
  assert.equal(atTime(scene, 0.9).phase, undefined);
  assert.equal(atTime(scene, 2).phase?.tps, 0.25);
  assert.equal(atTime(scene, 5).phase, undefined);
  const text = srt(scene, 6);
  assert.match(text, /00:00:02,000 --> 00:00:02,650\n≈ PLL · U · Review/);
  assert.match(text, /00:00:05,000 --> 00:00:06,000\nFinish/);
});

test("phase TPS includes the boundary turn, counts wide and half turns once and keeps the timer tail", () => {
  const moves = [
    { time: 0.3, move: "y2" },
    { time: 1, move: "Rw2" },
    { time: 1.2, move: "x'" },
    { time: 1.5, move: "U2" },
    { time: 2, move: "F'" },
    { time: 2.3, move: "z2" },
    { time: 3.5, move: "U" },
    { time: 4.5, move: "D" },
    { time: 5.1, move: "B" },
  ];
  const analysis = analyzeSolve(
    moves,
    [
      { time: 1, stage: "cross" },
      { time: 2, stage: "f2l" },
      { time: 4.5, stage: "finish" },
    ],
    project.range,
    true,
    false,
  )!;
  const { total, phases } = analysis;
  assert.deepEqual(
    phases.map((p) => [p.marker.stage, p.first, p.turns.length, p.duration, p.tps, p.rotations]),
    [
      ["cross", 1, 3, 1, 3, 1],
      ["f2l", 4, 2, 3, 2 / 3, 1],
    ],
  );
  assert.deepEqual(
    phases.flatMap((p) => p.turns),
    total.turns,
  );
  assert.deepEqual(
    phases.flatMap((p) => p.gaps),
    total.gaps,
  );
  assert.equal(total.tps, 1.25);
  assert.equal(total.rotations, 2);
  assert.equal(total.meanGap, 0.875);
  assert.equal(share(phases[0], total), 25);
  assert.equal(phaseAt(analysis, 2), phases[1]);
  assert.equal(phaseAt(analysis, 5), undefined);
  assert.deepEqual(total.longest, { start: 2, duration: 1.5, after: 3 });
  assert.equal(longGaps(phases[1], 1.5).seconds, 1.5);
  assert.equal(longGaps(total, 0.5).gaps.length, 4);
  assert.equal(longGaps(total, 1).gaps.length, 2);
  const selected = selectSteps(analysis, 2, 4)!;
  assert.deepEqual(
    selected.entries.map((m) => m.move),
    ["x'", "U2", "F'", "z2", "U"],
  );
  assert.equal(selected.rotations, 2);
  assert.equal(selected.tps, 3 / 2.5);
  assert.equal(selectSteps(analysis, 1, 1)?.tps, null);
  assert.equal(selectSteps(analysis, 5, 5)?.tps, 1);
  for (const [first, last] of [
    [0, 1],
    [4, 3],
    [1.5, 3],
    [1, 6],
    [1, NaN],
  ])
    assert.equal(selectSteps(analysis, first, last), undefined);
});

test("compute a sliding one-second peak and apply inclusive decimal gap thresholds", () => {
  const moves = [1.1, 1.8, 1.9, 2.1, 2.3, 2.8].map((time) => ({ time, move: "R" }));
  const { total } = analyzeSolve(moves, [], project.range, true, false)!;
  assert.equal(total.peak?.count, 4); // 1.8, 1.9, 2.1, 2.3, but not 2.8
  assert.equal(total.peak?.start.toFixed(2), "1.30");
  assert.deepEqual(
    longGaps(total, 0.5).gaps.map((g) => g.after),
    [1, 5],
  );
  assert.equal(total.longest?.after, 1);
});

test("partial tracking excludes the unobserved tail, estimated future phases and inspection rotations", () => {
  const moves = [
    { time: 1.1, move: "D" },
    { time: 1.7, move: "R2" },
  ];
  const analysis = analyzeSolve(
    moves,
    [
      { time: 1.7, stage: "f2l" },
      { time: 2.5, stage: "pll", estimated: true },
    ],
    project.range,
    false,
    true,
  )!;
  const { total, phases } = analysis;
  assert.equal(total.end, 1.7);
  assert.equal(total.tps?.toFixed(2), "2.86");
  assert.equal(total.rotations, null);
  assert.equal(total.peak, undefined);
  assert.equal(phases.length, 1);
  assert.deepEqual(phases[0].marker, { time: 1, stage: "solve", estimated: true });
  assert.equal(phaseAt(analysis, 1.71), undefined);
  const csv = statisticsCsv(analysis, 0.5, (_, en) => en);
  assert.match(csv, /Recorded part,Solve,Yes,1.0000,1.7000,0.7000,100.00,1,2,2,2.86,,,0.5,1,0.6000/);
  assert.doesNotMatch(csv, /NaN|Infinity|PLL/);
  assert.equal(
    analyzeSolve(
      [
        { time: 0.5, move: "y" },
        { time: 1.3, move: "z" },
      ],
      [],
      project.range,
      false,
      false,
    ),
    undefined,
  );
  const single = analyzeSolve([{ time: 1, move: "B" }], [], project.range, false, false)!;
  assert.equal(single.total.tps, null);
  assert.equal(single.total.longest, undefined);
  assert.equal(share(single.phases[0], single.total), null);
  assert.doesNotMatch(
    statisticsCsv(single, 0.5, (cn) => cn),
    /NaN|Infinity/,
  );
});

test("real model markers yield adjacent 3x3 and reduction splits", () => {
  for (const [event, scramble, turns, wanted] of [
    [
      "333",
      "U R",
      ["R'", "U'"],
      [
        ["cross", 1],
        ["pll", 1],
      ],
    ],
    [
      "555",
      "Rw U2 Rw' D2",
      ["D2", "Rw", "U2", "Rw'"],
      [
        ["yau3", 1],
        ["centers", 3],
      ],
    ],
  ] as const) {
    const moves = turns.map((move, i) => ({ time: 1 + i, move }));
    const markers = modelMarkers(event, scramble, prepareModel(event, scramble, moves), moves, 0);
    const analysis = analyzeSolve(moves, markers, { inspection: 0, start: 0, end: turns.length + 0.25 }, true, false)!;
    assert.deepEqual(
      analysis.phases.map((p) => [p.marker.stage, p.turns.length]),
      wanted,
      event,
    );
    assert.equal(
      analysis.phases.reduce((sum, p) => sum + p.duration, 0),
      analysis.total.duration,
    );
  }
});

test("inner slices and blocks use two cuts, support reverse checks and have one canonical observation", () => {
  for (const [n, token, expansion, canonical] of [
    [4, "2R", "Rw R'", "2R"],
    [5, "3R", "3Rw Rw'", "3R"],
    [5, "2-3Lw'", "3Lw' L", "3-4Rw"],
    [5, "2-4Fw2'", "4Fw2 F2", "2-4Fw2"],
    [6, "3-4Dw", "4Dw Dw'", "3-4Uw'"],
    [7, "4B'", "4Bw' 3Bw", "4F"],
  ] as const) {
    const first = prepareCube(n, scramble);
    const alg = scramble + " " + token;
    assert.deepEqual(facelets(prepareCube(n, alg)), facelets(prepareCube(n, scramble + " " + expansion)), token);
    assert.deepEqual(resumeMoves(first, [sample(n, 0, scramble), sample(n, 0.1, alg)], windowRange, 0), [
      { time: 0.1, move: canonical },
    ]);
    const undo = token.endsWith("'") ? token.slice(0, -1) : token + "'";
    assert.ok(verifySolution(prepareCube(n, token + " " + undo), [{ time: 0.1, move: undo }]));
  }
  for (const token of ["1U", "5D", "3-2Rw", "2-2Uw", "2-5Fw", "2-3L", "1-2Dw", "3-4xw"])
    assert.throws(() => prepareCube(5, token));
});

test("retain both turn directions through an occlusion, never merge distinct histories reaching the same state", () => {
  const initial = prepareCube(3, base),
    before = sample(3, 0, base),
    partial = sample(3, 0.08, base + " R"),
    other = sample(3, 0.08, base + " R'");
  for (const [i, f] of partial.faces.entries())
    f.cells = f.cells.map((c, j) => (c === other.faces[i].cells[j] ? c : -1));
  const frames = [before, partial];
  assert.deepEqual(resumeMoves(initial, frames, windowRange, 0), []);
  assert.deepEqual(resumeMoves(initial, [...frames, sample(3, 0.17, base + " R F")], windowRange, 0), [
    { time: 0.08, move: "R" },
    { time: 0.17, move: "F" },
  ]);
  // Both R then no change and R' R2 lead to R, even after another turn.
  const same = [...frames, sample(3, 0.17, base + " R"), sample(3, 0.21, base + " R F")];
  assert.equal(recognize(3, base, same, { ...windowRange, end: 0.24 }, passingRate).failure, "ambiguous");
  assert.deepEqual(resumeMoves(initial, same, windowRange, 0), []);
  assert.deepEqual(
    resumeMoves(initial, [...frames, sample(3, 0.19, base + " R"), sample(3, 0.34, base + " R F")], windowRange, 0),
    [],
  );
});

test("inspection can resume after pickup occlusion, but isolated matches and other solves cannot delay start", () => {
  const start = [sample(5, 0.1, scramble), sample(5, 0.4, scramble, 6)];
  const estimate = (...times: number[]) =>
    suggestRange([...start, ...times.map((t) => sample(5, t, scramble, 3))], 12, 5, scramble).start;
  assert.equal(estimate(3.7, 3.75, 4.6), 4.6);
  assert.equal(estimate(3.7, 3.75), 0.4);
  assert.equal(estimate(3.7), 0.4);
  assert.equal(estimate(5.5, 5.8), 0.4);
});

test("compare an entered timeline with the measured faces without treating rotations, holds or ambiguity as new steps", () => {
  const moves = [
    { time: 0.2, move: "R" },
    { time: 0.25, move: "x" },
    { time: 0.4, move: "F" },
  ];
  const model = prepareCube(5, scramble + " R x F");
  const first = sample(5, 0.19, scramble + " R"),
    next = sample(5, 0.26, scramble + " R x", 12);
  first.faces.length = 1;
  const frames = [
    sample(5, 0, scramble),
    first,
    next,
    sample(5, 0.38, scramble + " R x F"),
    sample(5, 1.4, scramble + " R x F"),
  ];
  assert.deepEqual(
    [...compareReference(model, moves, frames, windowRange).values()],
    [
      { index: 1, time: 0.26, faces: 3, stickers: 75 },
      { index: 3, time: 0.38, faces: 3, stickers: 75 },
    ],
  );
  const same = prepareCube(5, scramble + " R R' R");
  assert.equal(
    compareReference(
      same,
      [
        { time: 0.15, move: "R" },
        { time: 0.2, move: "R'" },
        { time: 0.25, move: "R" },
      ],
      [first],
      windowRange,
    ).size,
    0,
  );
  assert.equal(compareReference(model, moves, [sample(5, 0.15, scramble + " F")], windowRange).size, 0);
});

test("follow a Yau base across regrips and keep the last cross edge distinct from the last eight", () => {
  const initial = "Rw U R U' Rw' U Rw U2 Rw' D";
  const moves = "D' Rw U2 Rw' y x x' y' U' Rw U R' U' Rw'".split(" ");
  assert.deepEqual(phases("555", initial, moves), ["yau3", "centers", "yau4", "edges8", "finish"]);
});

test("the analysis rectangle round-trips, maps to full preview and rejects invalid crops", () => {
  const region = { x: 0.125, y: 0.25, w: 0.75, h: 0.625 };
  const view = { ...project.view, region };
  const source = { width: 1920, height: 1080 };
  assert.deepEqual(sourceBox(source, region), { x: 240, y: 270, w: 1440, h: 675 });
  assert.deepEqual(sourceBox(source), { x: 0, y: 0, w: 1920, h: 1080 });
  assert.deepEqual(readProject(JSON.stringify({ ...project, view }), 5).view, view);
  const scene = {
    ...view,
    ratio: 16 / 9,
    width: 1280,
    height: 960,
    scan: { region, width: 640, height: 300, size: 5, samples: [] },
    range: project.range,
    tr: (_, en) => en,
    markers: [],
    moves: [],
    notes: [],
    auto: true,
    complete: false,
  } satisfies Scene;
  assert.deepEqual(scanFrame(scene), { x: 160, y: 300, w: 960, h: 450 });
  assert.deepEqual(scanFrame({ ...scene, zoom: 2 }), { x: -320, y: 120, w: 1920, h: 900 });
  for (const bad of [
    null,
    {},
    { ...region, x: -0.1 },
    { ...region, h: 1 },
    { ...region, w: 0.001 },
    { ...region, y: "0.1" },
  ]) {
    assert.throws(() => readProject(JSON.stringify({ ...project, view: { ...view, region: bad } }), 5));
  }
  assert.throws(() => sourceBox(source, { ...region, x: NaN }));
});

test("a small cube at a fingertip beats a larger colourful background near another wrist", () => {
  const cells = [0, 2, 3, 4, 5, 0, 2, 3, 4];
  const image = syntheticGrid(3, cells, 10);
  for (let y = 96; y < 174; y++)
    for (let x = 120; x < 198; x++) {
      const colour = [0, 2, 4, 5][Number(x >= 159) + 2 * Number(y >= 135)];
      image.data.set(syntheticPalette[colour], (y * image.width + x) * 4);
    }
  const solver = { id: 1, span: 25, points: Array.from({ length: 21 }, () => ({ x: 102, y: 55 })) };
  const judge = { id: 2, span: 40, points: Array.from({ length: 21 }, () => ({ x: 215, y: 58 })) };
  solver.points[8] = { x: 77, y: 42 };
  judge.points[0] = { x: 153, y: 110 };
  const visual = detect(image, 3, 0);
  assert.ok(visual.box && visual.box.x >= 120);
  // The same constraint must apply before the project has an event: the
  // four large background panels alone look like a well-defined 2x2.
  assert.equal(estimateFrameSize({ ...image, hands: [judge] }), 0);
  assert.equal(estimateFrameSize({ ...image, hands: [judge, solver] }), 3);
  assert.deepEqual(gridTracker(3)(image, 0, undefined), visual);
  assert.equal(gridTracker(3)(image, 0, [judge]).box, undefined);
  const tracker = gridTracker(3);
  const found = tracker(image, 0, [judge, solver]);
  assert.ok(found.box && found.box.x <= 46 && found.box.x + found.box.w === solver.points[8].x);
  assert.deepEqual(found.faces[0]?.cells, cells);
  assert.deepEqual(tracker(image, 0.02, [solver]).faces, found.faces);
  // A dropped hand must not transfer the track to another person, even
  // when they touch a plausible target. A later shot can start a new track.
  judge.points[8] = { x: 154, y: 109 };
  assert.equal(tracker(image, 0.04, [judge]).box, undefined);
  assert.ok((tracker(image, 0.5, [judge]).box?.x ?? 0) >= 120);
});

test("a grip never supplies missing pixels or prevents a fresh stationary cube after a gap", () => {
  const image = syntheticGrid(3, [0, 2, 3, 4, 5, 0, 2, 3, 4], 10);
  const hand = { id: 1, span: 25, points: Array.from({ length: 21 }, () => ({ x: 72, y: 42 })) };
  const blank = { ...image, data: new Uint8ClampedArray(image.data.length) };
  const tracker = gridTracker(3);
  assert.ok(tracker(image, 0, [hand]).box);
  assert.ok(tracker(image, 0.04, []).faces.length);
  assert.equal(tracker(blank, 0.06, []).box, undefined);
  assert.equal(tracker(blank, 0.08, [hand]).box, undefined);
  const parked = syntheticGrid(3, [2, 4, 0, 3, 5, 2, 0, 3, 5]);
  assert.equal(tracker(parked, 0.1, []).box, undefined);
  assert.deepEqual(tracker(parked, 0.6, []), detect(parked, 3, 0.6));
  assert.equal(gridTracker(3)(parked, 0, [hand]).box, undefined);
});

test("a high-order grid track forgets scale after a cut and reads fresh colours on every frame", () => {
  const cells = observations[0].faces[0].cells,
    tracker = gridTracker(5);
  const image = syntheticGrid(5, cells, 24);
  for (let i = 0; i < 6; i++) assert.ok(tracker(image, i * 0.04).faces[0]);
  const other = syntheticGrid(5, observations[1].faces[0].cells, 16);
  assert.deepEqual(tracker(other, 1.2), detect(other, 5, 1.2));
  assert.deepEqual(tracker({ ...other, data: new Uint8ClampedArray(other.data.length) }, 1.25).faces, []);
});

test("all face states, including inner slices and rotations, keep the actual timeline source", () => {
  const initial = "3R 2-3Uw'";
  const moves = ["2-3Uw", "3R'", "z"].map((move, i) => ({ time: i + 1, move }));
  const model = prepareCube(5, initial + " 2-3Uw 3R' z");
  const matches = new Map([[1, { index: 1, time: 1.03, faces: 2, stickers: 23 }]]);
  const manual = stateRecord(model, moves, 0.5, false, matches);
  assert.equal(manual.source, "manual");
  assert.equal(manual.reverseVerified, true);
  assert.equal(manual.states.length, 4);
  assert.equal(manual.states[0].time, 0.5);
  assert.deepEqual(manual.states[1].referenceMatch, matches.get(1));
  assert.ok(Object.values(manual.states[3].faces).every((f) => f.length === 25 && new Set(f).size === 1));
  assert.notDeepEqual(manual.states[2].faces, manual.states[3].faces);
  const automatic = stateRecord(model, moves, 0.5, true, matches);
  assert.equal(automatic.source, "video");
  assert.equal(automatic.states[1].referenceMatch, undefined);
  const partial = prepareCube(5, initial + " 2-3Uw");
  assert.throws(() => stateRecord(partial, moves.slice(0, 1), 0, true));
  assert.equal(stateRecord(partial, moves.slice(0, 1), 0, false).reverseVerified, false);
  assert.equal(stateRecord(prepareCube(5, initial), [], 0, true).source, "scramble");
});

test("a 2×2 inspection requires more than one face and a comparable range stays within the clip", () => {
  const entry = { ...target, moves: "U R F' R' U' F' U' R' U R U'" };
  const frames = [0, 0.16].map((time) => ({
    time,
    faces: [
      { quality: 0.92, cells: [5, 0, 3, 2], corners: [] },
      { quality: 0.87, edge: 3, cells: [4, -1, 4, 4], corners: [] },
    ],
  }));
  assert.equal(recommendation(rankScrambles(2, [entry], frames, 0, 1))?.candidate, entry);
  frames.forEach((frame) => (frame.faces.length = 1));
  assert.equal(recommendation(rankScrambles(2, [entry], frames, 0, 1)), undefined);
  const range = { inspection: 12, start: 12, end: 40 };
  assert.equal(inspectionEnd(5, range), 27);
  assert.equal(inspectionEnd(3, range), 27);
  assert.equal(inspectionEnd(6, range), 32);
  assert.equal(inspectionEnd(7, { ...range, end: 28 }), 28);
  assert.equal(inspectionEnd(7, { ...range, start: 15 }), 15);
});

test("a long hand cover can split one inspection, but neither a rival nor a later repeat can be merged", () => {
  const burst = (c: typeof target, time: number) => [0, 0.3].map((t) => sample(5, time + t, c.moves));
  const groups = (...frames: Observation[]) => indexScrambles(5, [target, other], frames).inspections();
  const a = burst(target, 0),
    b = burst(target, 8),
    c = burst(other, 26);
  const merged = groups(...a, ...b, ...c);
  assert.deepEqual(
    merged.map((m) => [m.candidate, m.inspection, m.start, m.next, m.frames]),
    [
      [target, 0, 8.3, 26, 4],
      [other, 26, 26.3, undefined, 2],
    ],
  );
  assert.equal(groups(...a, ...burst(target, 16), ...c).length, 3);
  assert.equal(groups(...a, ...burst(other, 7), ...burst(target, 14)).length, 3);
  assert.equal(groups(...a, sample(5, 6, other.moves), ...burst(target, 12), ...c).length, 3);
  assert.equal(groups(...a, ...b).length, 0);
});

test("selecting a compilation segment estimates pickup and stop in the source timeline and rechecks the suggestion", () => {
  const frames: Observation[] = Array.from({ length: 151 }, (_, i) => ({
    time: 20 + i / 25,
    faces: i <= 15 ? sample(5, 0, scramble).faces : [],
    activity: { upper: i >= 35 && i < 116 ? 0.09 : 0, lower: i >= 115 && i <= 120 ? 0.18 : 0 },
  }));
  const index = indexScrambles(
    5,
    [target, other],
    [
      sample(5, 0, other.moves),
      sample(5, 0.2, other.moves),
      ...frames,
      sample(5, 27, other.moves),
      sample(5, 27.3, other.moves),
    ],
  );
  const groups = index.inspections();
  assert.equal(groups.length, 3);
  const { range, time, pendingStart } = index.selectInspection(groups[1], 40);
  assert.equal(pendingStart, true, "a pickup without a layer turn is only a provisional start");
  assert.equal(range.inspection, 20);
  assert.ok(time >= range.inspection && time <= range.start);
  assert.ok(Math.abs(range.start - 21.4) < 0.12 && Math.abs(range.end - 24.7) < 0.15);
  assert.equal(recommendation(index.rank(range.inspection, range.start))?.candidate, target);
  assert.equal(index.selectInspection(groups[0], 40).range.end, 20);
  assert.equal(index.selectInspection(groups[2], 40).range.end, 40);
});

test("isolated five-cell 2×2 collisions cannot extend an inspection after a long absence", () => {
  const a = { ...target, moves: "R U F R2 U'" },
    b = { ...other, moves: "L U B' R F'" };
  const clear = (c: typeof target, time: number) => sample(2, time, c.moves);
  const weak = (time: number) => {
    const f = clear(b, time);
    f.faces = f.faces.slice(0, 2);
    f.faces[0].gridQuality = 0.91;
    f.faces[1].cells.fill(-1, 1);
    return f;
  };
  const groups = (...frames: Observation[]) => indexScrambles(2, [a, b], frames).inspections();
  const first = [clear(a, 0), clear(a, 0.2)],
    last = [clear(b, 20), clear(b, 20.2)];
  const selected = groups(...first, weak(3), weak(3.03), weak(5), weak(5.04), ...last);
  assert.deepEqual(
    selected.map((m) => [m.candidate, m.start]),
    [
      [a, 0.2],
      [b, 20.2],
    ],
  );
  assert.equal(groups(...first, weak(0.4), weak(0.6), ...last).length, 0);
  assert.equal(groups(...first, weak(3), weak(3.2), ...last).length, 0);
});

test("a repeated noisy primary grid may suggest a scramble but never calibrates or overrides a rival", () => {
  const partial: Observation[] = observations.map(({ time, faces: [f] }) => ({
    time,
    faces: [{ ...f, gridQuality: 0.93, cells: [(f.cells[0] + 1) % 6, ...f.cells.slice(1)] }],
  }));
  const pick = (samples: Observation[], choices = [target, other]) =>
    recommendation(rankScrambles(5, choices, samples, 0, 2));
  const match = pick(partial);
  assert.equal(match?.candidate, target);
  assert.equal(match?.partial, true);
  assert.equal(match?.frames, 3);
  assert.equal(calibrate(5, facelets(prepareCube(5, scramble)), partial[0].faces), undefined);
  assert.equal(pick(partial.slice(1)), undefined);
  assert.equal(pick(partial.map((f) => ({ ...f, time: 0.1 }))), undefined);
  assert.equal(pick(partial, [target, { ...other, moves: "?" }]), undefined);
  assert.equal(pick(partial, [target, { ...target, extra: true }]), undefined);
  assert.equal(pick([...partial, sample(5, 1, other.moves)]), undefined);
  assert.equal(
    pick(partial.map((s) => ({ ...s, faces: s.faces.map((f) => ({ ...f, gridQuality: undefined })) }))),
    undefined,
  );
});

test("separate mat activity from the solve, reject isolated flicker and clip cuts", () => {
  const dark = { width: 4, height: 6, data: new Uint8ClampedArray(4 * 6 * 4) };
  const light = { ...dark, data: dark.data.slice() };
  light.data.fill(100, 4 * 4 * 4);
  assert.deepEqual(activity(dark, light), { upper: 0, lower: 1 });
  const frames = Array.from({ length: 151 }, (_, i) => ({
    time: i / 25,
    faces: [],
    activity: { upper: i >= 35 && i < 116 ? 0.09 : 0, lower: i >= 115 && i <= 120 ? 0.18 : 0 },
  }));
  const range = motionBounds(frames, 0.6, 6, 5, 6)!;
  assert.ok(Math.abs(range.start - 1.4) < 0.12);
  assert.equal(motionBounds(frames, 0.6, 6, 2, 1)?.start, 0.6);
  assert.ok(Math.abs(range.end - 4.7) < 0.15);
  const flash = frames.map((s) => ({ ...s, activity: { upper: s.time === 1.4 ? 1 : 0, lower: 0 } }));
  assert.deepEqual(motionBounds(flash, 0.6, 6, 5, 6), { start: 0.6, end: 6 });
  assert.equal(motionBounds(flash.slice(0, 6), 0.6, 6, 5, 6), undefined);
  const cut = frames.map((s) => (s.activity.lower ? { ...s, activity: { upper: 0.99, lower: 0.9 } } : s));
  assert.equal(motionBounds(cut, 0.6, 6, 5, 6)?.end, 6);
});

function overheadHands(x: number, y: number, offset: number) {
  return [-1, 1].map((id) => ({
    id: id + 2,
    span: 60,
    points: Array.from({ length: 21 }, () => ({ x: x + id * offset, y })),
  }));
}

test("first contact measures the parked high-order grid backwards, without copying stickers across gaps", () => {
  const frame = { width: 140, height: 140, data: new Uint8ClampedArray(140 * 140 * 4) };
  const cells = Array.from({ length: 16 }, (_, k) => (Math.floor(k / 4) + k % 4) % 6);
  const corners = [{ x: 20, y: 20 }, { x: 100, y: 20 }, { x: 100, y: 100 }, { x: 20, y: 100 }];
  const fit = (missing: number, cut = false, grip = true) => {
    const frames: Observation[] = [];
    const track = parkedGrids(4, frames);
    for (let i = 0; i <= 5; i++) {
      const mask = new Int8Array(frame.width * frame.height).fill(-1);
      for (let y = 0; y < 80; y++) for (let x = 0; x < 80; x++) {
        const k = Math.floor(y / 20) * 4 + Math.floor(x / 20);
        mask[(20 + y) * frame.width + 20 + x] = i === 3 && k === 0 ? missing : cells[k];
      }
      const s: Observation = { time: i / 30, faces: [] };
      if (i === 5) {
        s.box = { x: 20, y: 20, w: 80, h: 80 };
        s.faces = [{ cells, corners, quality: 1, gridQuality: 0.9 }];
      }
      track(frame, mask, s, overheadHands(60, i === 5 && grip ? 60 : 130, 36), cut && i === 4);
      frames.push(s);
    }
    return frames;
  };
  const frames = fit(-1);
  assert.deepEqual(frames[0].faces[0].cells, cells);
  assert.deepEqual(frames[3].faces[0].cells, [-1, ...cells.slice(1)]);
  assert.deepEqual(frames.filter((s) => s.parked).map((s) => s.time), frames.slice(0, 5).map((s) => s.time));
  assert.equal(fit(5).some((s) => s.parked), false);
  assert.equal(fit(-1, true).some((s) => s.parked), false);
  assert.equal(fit(-1, false, false).some((s) => s.parked), false);
});

test("overhead timer pairs a two-palm departure with a lift towards the lap and a return to the same pads", () => {
  for (const n of [4, 5, 6, 7]) {
    const mixed = sample(n, 0, base).faces[0];
    mixed.cells = Array.from({ length: n * n }, (_, i) => i % 5);
    const solid = sample(n, 0, "").faces[0];
    const frames: Observation[] = Array.from({ length: 90 }, (_, i) => {
      const time = i / 30;
      if (i < 10 || i >= 80) return { time, faces: [], hands: overheadHands(200, i === 9 ? 340 : 350, 80) };
      const y = i < 16 ? 260 : i < 76 ? 460 : 440 - 30 * (i - 76);
      return { time, hands: overheadHands(200, y, 36), box: { x: 160, y: y - 40, w: 80, h: 80 },
        faces: i < 16 ? [mixed] : i >= 76 ? [solid] : [] };
    });
    const find = (s: Observation[]) => overheadPickup(s, n, 3);
    const range = { start: 0.3, end: 80 / 30 };
    assert.deepEqual(find(frames), range);
    assert.deepEqual(suggestRange(frames, 3, n, undefined, 2.45), { inspection: 0, ...range });
    assert.deepEqual(videoPickup(frames, n, 0, 3), { start: 0.3, end: 2.666667 });
    assert.equal(find(frames.map((s) => ({ ...s, hands: s.hands?.slice(0, 1) }))), undefined);
    assert.equal(find(frames.map((s, i) => i > 15 && i < 76 ? { ...s, box: undefined } : s)), undefined);
    assert.equal(find(frames.map((s, i) => i >= 76 ? { ...s, faces: [] } : s)), undefined);
    assert.equal(find(frames.map((s, i) => i >= 80 ? { ...s, hands: overheadHands(200, 150, 80) } : s)), undefined);
    assert.equal(find(frames.map((s, i) => i === 51 ? { ...s, activity: { upper: 0.9, lower: 0.9 } } : s)), undefined);
    assert.equal(find(frames.filter((_, i) => i !== 75)), undefined);
  }
});

function pickupFixture(n: number): Observation[] {
  const parked = sample(n, 0, base).faces;
  parked[0].cells = Array.from({ length: n * n }, (_, k) => k % 4);
  const solved = sample(n, 0, "").faces;
  return Array.from({ length: 120 }, (_, i) => {
    const up = i >= 26 && i < 90;
    const box = { x: 100, y: up ? 20 : 120, w: 90, h: 90 };
    const points = Array.from({ length: 21 }, () => ({ x: 145, y: box.y + 45 }));
    return {
      time: i / 25,
      activity: { upper: up ? 0.09 : 0, lower: i === 25 ? 0.15 : 0 },
      box,
      faces: i >= 90 ? solved : parked,
      hands: up ? [{ id: 1, span: 72, points }] : [],
    };
  });
}

test("video-only pickup requires a parked grid, lift, hands and continuous frames on 2-7", () => {
  for (let n = 2; n <= 7; n++) {
    const frames = pickupFixture(n);
    const find = (samples: Observation[]) => videoPickup(samples, n, 0, 4.8);
    assert.deepEqual(find(frames), { start: 1, end: 3.6 });
    const offset = 177.71;
    const shifted = frames.map((s) => ({ ...s, time: s.time + offset }));
    assert.deepEqual(videoPickup([...frames, ...shifted], n, offset, offset + 4.8), {
      start: offset + 1,
      end: offset + 3.6,
    });
    assert.deepEqual(find(frames.slice(0, 90)), { start: 1, end: undefined });
    assert.equal(find(frames.map((s) => ({ ...s, hands: [] }))), undefined);
    assert.equal(find(frames.map((s) => ({ ...s, box: frames[0].box }))), undefined);
    assert.equal(find(frames.map((s) => ({ ...s, faces: [] }))), undefined);
    assert.equal(find(frames.map((s) => ({ ...s, faces: frames[90].faces }))), undefined);
    assert.equal(find(frames.filter((_, i) => i !== 26)), undefined);
    assert.equal(find(frames.map((s, i) => (i === 28 ? { ...s, activity: { upper: 0.8, lower: 0.8 } } : s))), undefined);
  }
});

test("a second rest with a fresh pickup supersedes the inspection lift", () => {
  const frames = pickupFixture(3);
  const first = frames.slice(0, 50);
  const second = frames.map((s) => ({ ...s, time: s.time + 2 }));
  assert.deepEqual(videoPickup([...first, ...second], 3, 0, 6.8), { start: 3, end: 5.6 });
  assert.equal(videoPickup([...first, ...second.map((s) => ({ ...s, hands: [] }))], 3, 0, 6.8), undefined);
});

test("read a foreshortened high-order face in warm light without forcing a face onto a flat patch", () => {
  const box = { x: 20, y: 20, w: 140, h: 140 };
  for (const n of [6, 7]) {
    const frame = { width: 190, height: 190, data: new Uint8ClampedArray(190 * 190 * 4) };
    assert.equal(uprightGrid(frame, n, box), undefined);
    const cells = Array.from({ length: n * n }, (_, i) => ((i % n) + Math.floor(i / n) * 2) % 6);
    // Project a square sticker lattice onto an oblique plane.
    const left = 23,
      span = 79,
      top = 46,
      drop = 15,
      height = 90;
    for (let x = left; x < left + span; x++)
      for (let y = 20; y < 160; y++) {
        const u = (x - left) / span,
          v = (y - top - drop * u) / (height + 9 * u);
        if (v < 0 || v >= 1) continue;
        const c = cells[Math.floor(v * n) * n + Math.floor(u * n)];
        frame.data.set(c === 1 ? [234, 216, 186] : syntheticPalette[c], (y * frame.width + x) * 4);
      }
    const grid = uprightGrid(frame, n, box);
    assert.ok(grid);
    assert.deepEqual(readCorners(frame, n, grid.corners)[0].cells, cells);
    assert.equal(uprightGrid(syntheticGrid(n, cells, 20), n, { x: 45, y: 25, w: n * 20, h: n * 20 }), undefined);
  }
});

test("bridge one sparse automatic misfit only between strong identical stationary views", () => {
  function broken() {
    const frames = sequence(3),
      bad = sample(3, 0.03, base);
    bad.faces.length = 1;
    Object.assign(bad.faces[0], { quality: 0.6, gridQuality: 0.51, cells: [0, 0, 0, 0, 0, 0, -1, -1, -1] });
    frames.splice(1, 0, bad, sample(3, 0.06, base));
    return frames;
  }
  const run = (frames: Observation[]) => recognize(3, base, frames, windowRange, passingRate);
  assert.deepEqual(
    run(broken()).moves.map((m) => m.move),
    inverse,
  );
  for (const edit of [
    (f: Observation[]) => {
      f[1].faces[0].quality = 0.85;
    },
    (f: Observation[]) => {
      delete f[1].faces[0].gridQuality;
    },
    (f: Observation[]) => {
      f[1].faces[0].cells.fill(0);
    },
    (f: Observation[]) => {
      f[2].time = 0.11;
    },
    (f: Observation[]) => {
      f[2].faces.length = 1;
    },
    (f: Observation[]) => {
      f[1].contacts = [{ grid: 0, cell: 0, x: 0, y: 0, dx: 1, dy: 1 }];
    },
  ]) {
    const frames = broken();
    edit(frames);
    assert.ok(run(frames).failure);
    assert.deepEqual(run(frames).moves, []);
  }
});

test("a low-rate diagnosis locates the visual failure but never releases turns", () => {
  const frames = sequence(3),
    rate = checkFrameRate("333", frameTimes(25), windowRange);
  const slow = recognize(3, base, frames, windowRange, rate);
  assert.equal(slow.failure, "low-fps");
  assert.equal(slow.visual?.resolvedTurns, 10);
  assert.deepEqual(slow.moves, []);
  frames[4].faces[2].cells[8] = (frames[4].faces[2].cells[8] + 1) % 6;
  const blocked = recognize(3, base, frames, windowRange, rate);
  assert.equal(blocked.visual?.failure, "conflict");
  assert.equal(blocked.visual?.time, 0.48);
  assert.equal(blocked.visual?.resolvedTurns, 3);
  assert.deepEqual(blocked.moves, []);
  assert.equal(recognize(3, base, frames, windowRange, checkFrameRate("333", [], windowRange)).visual, undefined);
});

test("untimed checkpoints reject repeated states, hidden turns, rotations, weak reads and out-of-order matches", () => {
  const find = (alg: string, frames: Observation[]) =>
    alignReference(
      prepareCube(5, scramble + " " + alg),
      alg.split(" ").map((move) => ({ move })),
      frames,
      { start: 3, end: 8 },
    );
  const first = sample(5, 4, scramble + " R"),
    second = sample(5, 5, scramble + " R x F"),
    third = sample(5, 7, scramble + " R x F U");
  const frames = [
    sample(5, 3, scramble),
    sample(5, 3.1, scramble + " R x F U"),
    first,
    sample(5, 4.5, scramble + " R x", 12),
    second,
    third,
  ];
  first.faces.length = 1;
  assert.deepEqual(
    find("R x F U", frames).map((m) => [m.index, m.time]),
    [
      [1, 4.5],
      [3, 5],
      [4, 7],
    ],
  );
  assert.deepEqual(find("R R' R", [first]), []);
  assert.deepEqual(find("R R'", [sample(5, 4, scramble)]), []);
  assert.deepEqual(find("R", [sample(5, 2, scramble + " R")]), []);
  first.faces[0].cells.fill(-1, 17);
  assert.deepEqual(find("R", [first]), []);
});

test("a return to the mat needs a drop and solid adjacent colours, not a replay or spare cube", () => {
  const frame = (time: number, y: number, n = 4) => ({ ...sample(n, time, ""), box: { x: 50, y, w: 70, h: 70 } });
  const anchor = frame(0, 110),
    drop = frame(1.4, 110);
  const high = [frame(1.2, 35), frame(1.3, 40)];
  assert.equal(placement([...high, drop], 4, 0, 20, anchor), 1.4);
  assert.equal(placement([drop], 4, 0, 20, anchor), 20);
  drop.faces.length = 2;
  assert.equal(placement([high[1], drop], 4, 0, 20, anchor), 20);
  assert.equal(placement([...high, drop], 4, 0, 20, anchor), 1.4);
  drop.faces[1].cells.fill((drop.faces[0].cells[0] + 3) % 6);
  assert.equal(placement([...high, drop], 4, 0, 20, anchor), 20);
  drop.faces[1].cells[1] = drop.faces[0].cells[0];
  assert.equal(placement([...high, drop], 4, 0, 20, anchor), 20);
  const parked = [frame(1.4, 110, 2), frame(1.5, 112, 2)];
  assert.equal(placement(parked, 2, 0, 20, frame(0, 108, 2)), 1.4);
  assert.equal(placement(parked, 2, 0, 20, frame(0, 10, 2)), 20);
});

test("alternate grids can supply a checkpoint but cannot overrule conflicting steps", () => {
  const first = sample(5, 4, scramble + " R"),
    second = sample(5, 5, scramble + " R x F");
  const model = prepareCube(5, scramble + " R x F U");
  const lookup = (faces: Observation["faces"]) =>
    alignReference(
      model,
      ["R", "x", "F", "U"].map((move) => ({ move })),
      [{ ...first, faces, alternates: [second.faces] }],
      { start: 3, end: 8 },
    );
  assert.deepEqual(lookup(first.faces), []);
  assert.deepEqual(
    lookup([]).map(({ index, time }) => [index, time]),
    [[3, 4]],
  );
});
