// Run the production decoder and recognizer against private local footage.
// Only the public competition, event and round are sent to the API. Labels
// stay in Node so they cannot influence detection or candidate selection.
import assert from "node:assert/strict";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";

const manifest = process.argv[2];
if (!manifest) throw Error("Usage: npm run test:video-review:footage -- /path/to/cases.json");
const cases = JSON.parse(await readFile(manifest, "utf8"));
assert.ok(Array.isArray(cases) && cases.length, "Expected an array of local videos");
const cache = process.env.VIDEO_REVIEW_CACHE;
const only = process.env.VIDEO_REVIEW_VIDEOS?.split(",").map(Number);
if (only)
  assert.ok(
    only.every((i) => Number.isInteger(i) && i > 0 && i <= cases.length),
    "Invalid video number",
  );
const vision = "/vendor/mediapipe/1.5.0/";
if (cases.some(({ event }, i) => (!only || only.includes(i + 1)) && (!event || /^([2-7])\1\1/.test(event)))) {
  await access(resolve("public" + vision + "hand_landmarker.task")).catch(() => {
    throw Error("Missing hand model. Run npm run setup:video-review:hands before cube footage tests.");
  });
}
if (cache) await mkdir(cache, { recursive: true });
const rounds = new Map();
async function loadRound({ competition, event, round, candidates, scrambles }) {
  if (scrambles !== undefined) {
    assert.ok(candidates === undefined && Array.isArray(scrambles) && scrambles.length, "Expected local scrambles");
    const keys = new Set();
    return scrambles.map(({ moves, group, number, extra, round: id = round }) => {
      assert.ok(!id || (typeof id === "string" && /^[a-z0-9]+$/i.test(id) && (!round || id === round)), "Invalid round");
      assert.ok(typeof moves === "string" && moves.trim(), "Expected a scramble string");
      assert.ok(
        typeof group === "string" &&
          group.trim() &&
          typeof extra === "boolean" &&
          Number.isSafeInteger(number) &&
          number > 0,
        "Invalid scramble identifier",
      );
      const key = JSON.stringify([id, group, extra, number]);
      assert.ok(!keys.has(key), "Duplicate scramble identifier");
      keys.add(key);
      return { moves, group, number, extra, round: id };
    });
  }
  if (candidates !== undefined) {
    assert.ok(Array.isArray(candidates) && candidates.length, "Expected local scrambles");
    return candidates.map((moves, i) => {
      assert.ok(typeof moves === "string" && moves.trim(), "Expected a scramble string");
      return { group: "A", number: i + 1, extra: false, moves, round };
    });
  }
  if (competition === undefined && round === undefined && /^([2-7])\1\1/.test(event)) return [];
  round ??= "";
  for (const id of round ? [competition, event, round] : [competition, event])
    assert.ok(typeof id === "string" && /^[a-z0-9]+$/i.test(id), "Invalid competition, event or round ID");
  const url = `https://cubing.pro/v3/cube-api/wca/competitions/${competition}/scrambles?event=${event}` + (round ? `&round=${round}` : "");
  if (!rounds.has(url)) {
    const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw Error(`Round lookup failed (${response.status})`);
    const data = await response.json();
    assert.deepEqual([data.competition, data.event, data.round], [competition, event, round]);
    if (round) {
      assert.ok(data.scrambles?.length, `No published scrambles for ${competition} ${event} ${round}`);
      rounds.set(url, data.scrambles.map((c) => ({ ...c, round })));
    } else {
      assert.ok(data.rounds?.length && data.rounds.every(Boolean), `No published rounds for ${competition} ${event}`);
      const sets = await Promise.all(data.rounds.map((id) => loadRound({ competition, event, round: id })));
      rounds.set(url, sets.flat());
    }
  }
  return rounds.get(url);
}

const bundle = await build({
  stdin: {
    contents: `export {scan, sourceFrameTimes} from './media';
      export {readCamera} from './cameraEvidence';
      export {cameraAnchor, recognizeCamera} from './cameraSearch';
      export {videoActions} from './videoActions';
      export {videoPickup, videoAttempts} from './solveMotion';
      export {firstLayerTurn} from './turnStart';
      export {solveHandUsage, turnHandUsage} from './handUsage';
      export {reconstructInitial} from './initialState';
      export {equivalentScramble} from './solveInitial';
      export {loadSearch} from '../../components/puzzles/shortPuzzleSetup';
      export {actionCheckRange, checkActions} from './actionCheck';
      export {checkInspection, stableInspection} from './inspectionCheck';
      export {averageFps, checkFrameRate} from './frameRate';
      export {scanMode, inspectionEnd, indexScrambles, recommendation, suggestRange, recognize} from './recognition';`,
    resolveDir: resolve("src/views/VideoReview"),
  },
  bundle: true,
  write: false,
  globalName: "review",
  platform: "browser",
  format: "iife",
});
const browser = await chromium.launch({ channel: process.env.VIDEO_REVIEW_BROWSER || undefined });
try {
  const page = await browser.newPage();
  // The production worker and all model files must work offline.
  const origin = "https://video-review.invalid";
  const assets = new Map([
    ["/vendor/opencv/4.11.0/opencv.js", "application/javascript"],
    ["/video-review-hands.js", "application/javascript"],
    [vision + "vision_bundle.js", "application/javascript"],
    [vision + "vision_wasm_internal.js", "application/javascript"],
    [vision + "vision_wasm_internal.wasm", "application/wasm"],
    [vision + "hand_landmarker.task", "application/octet-stream"],
  ]);
  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (url === origin + "/") return route.fulfill({ contentType: "text/html", body: '<input id="video" type="file"><input id="camera" type="file">' });
    const path = new URL(url).pathname;
    if (url === origin + path && /^\/two-solver\/scrambler\/[\w-]+\.js$/.test(path))
      return route.fulfill({ path: resolve("public" + path), contentType: "application/javascript" });
    if (url === origin + path && assets.has(path))
      return route.fulfill({ path: resolve("public" + path), contentType: assets.get(path) });
    return route.abort();
  });
  await page.goto(origin);
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  for (const [index, item] of cases.entries()) {
    if (only && !only.includes(index + 1)) continue;
    const { file, event, attempts = [{ from: 0 }] } = item;
    assert.ok(Array.isArray(attempts) && attempts.length, "No attempts");
    const starts = attempts.map(({ from }) => from);
    assert.ok(
      starts.every((t, i) => Number.isFinite(t) && t >= 0 && (!i || t > starts[i - 1])),
      "Invalid clip boundaries",
    );
    // A file-only manifest exercises the same size probe and automatic
    // segmentation as direct review. Do not silently ignore any hints.
    if (event == null) assert.deepEqual(Object.keys(item), ["file"], "File-only review takes no event, clips or candidates");
    const candidates = event == null ? [] : await loadRound(item);
    await page.locator("#video").setInputFiles(resolve(dirname(manifest), file));
    await page.locator("#camera").setInputFiles(item.camera ? resolve(dirname(manifest), item.camera) : []);
    const results = await page.evaluate(
      async ({ event, candidates, starts, region, saveSamples, saveEvents }) => {
        const file = document.querySelector("#video").files[0];
        const evidence = document.querySelector("#camera").files[0];
        const url = URL.createObjectURL(file);
        const video = document.createElement("video");
        try {
          await new Promise((resolve, reject) => {
            video.onloadedmetadata = resolve;
            video.onerror = () => reject(Error("Cannot decode video"));
            video.src = url;
          });
          const { duration, videoWidth: width, videoHeight: height } = video;
          if (!Number.isFinite(duration) || starts.at(-1) >= duration) throw Error("Clip outside video");
          const mode = event == null ? null : review.scanMode(event);
          if (event != null && !mode) throw Error("Unsupported event");
          const signal = new AbortController().signal;
          const sourceTimes = await review.sourceFrameTimes(file, signal).catch(() => []);
          const scan = await review.scan({ file, url, duration, width, height }, mode, signal, () => {}, { region });
          const camera = evidence && await review.readCamera(evidence, {file, width, height}, scan);
          const {
            samples,
            frameTimes = [],
            width: scanWidth,
            height: scanHeight,
          } = scan;
          const sourceFps = review.averageFps(sourceTimes.length ? sourceTimes : frameTimes);
          if (!window.cv || !(await window.cv).cvtColor) throw Error("OpenCV did not load");
          if (samples.some((s) => !Array.isArray(s.hands)))
            throw Error("Hand detector unavailable or interrupted");
          if (saveSamples) window.scanData = { samples, frameTimes, duration, width, height, scanWidth, scanHeight };
          const n = scan.size;
          if (!n) throw Error("Could not detect the cube size");
          const detected = mode == null ? review.videoAttempts(samples, n, duration) : [];
          if (detected.length) starts = detected.map((r) => r.inspection);
          return await Promise.all(starts.map(async (from, i) => {
            const end = starts[i + 1] ?? duration;
            const clip = samples
              .filter((s) => s.time >= from && s.time < end)
              .map((s) => ({
                ...s,
                time: s.time - from,
                contactTime: s.contactTime == null ? undefined : s.contactTime - from,
              }));
            const actions = review.videoActions(n, clip);
            const attempt = detected[i];
            const pickup = attempt ? { start: attempt.start - from, end: attempt.end - from } : review.videoPickup(clip, n, 0, end - from);
            const execution = attempt?.execution == null ? undefined : attempt.execution - from;
            const firstTurn = review.firstLayerTurn(attempt ? clip.filter(s => s.time >= (execution ?? 0) && s.time <= pickup.end) : clip, n);
            // Studio keeps the bounds detected on the entire compilation.
            // Re-detecting on the cropped clip can lose the placement cue.
            const rangeFor = (moves) => attempt
              ? { inspection: 0, start: attempt.start - from, execution, end: attempt.end - from }
              : review.suggestRange(clip, end - from, n, moves, firstTurn ?? null);
            const estimated = rangeFor();
            const usage = n !== 3 ? undefined : pickup ? review.solveHandUsage(clip, 0, end - from, pickup)
              : firstTurn == null ? undefined : review.turnHandUsage(clip, firstTurn, estimated.end);
            const detectedEvent = execution != null ? "333bf" : n === 3 ? usage?.event ?? "333" : String(n).repeat(3);
            const recovered = n ? review.reconstructInitial(n, clip, 0, execution ?? pickup?.start ?? firstTurn, pickup && (pickup.end ?? end - from)) : undefined;
            const equivalent = recovered?.state
              ? await review.equivalentScramble(n, recovered.state, await review.loadSearch()) : undefined;
            const events = saveEvents
              ? actions.map(({ start, time, end, candidates, evidence, finger, cross, stroke }) => ({
                  start: from + start,
                  time: from + time,
                  end: from + end,
                  candidates,
                  evidence,
                  finger,
                  stroke: stroke && { dx: stroke.dx, dy: stroke.dy, strength: stroke.strength },
                  gesture: cross && { frames: cross.frames, occluded: cross.occluded, stickers: cross.stickers, inFlight: cross.inFlight },
                }))
              : undefined;
            const to = review.inspectionEnd(n, estimated);
            const matches = candidates.length ? review.indexScrambles(n, candidates, clip).rank(0, to, recovered?.state) : [];
            const observed = camera?.filter(f => f.time >= from && f.time < end).map(f => ({...f, time:f.time-from}));
            const anchors = observed && candidates.flatMap(candidate => {
              const anchor = review.cameraAnchor(observed, candidate.moves, 0);
              return anchor ? [{candidate, ...anchor}] : [];
            });
            const match = anchors ? (anchors.length === 1 ? anchors[0] : undefined) : review.recommendation(matches);
            const candidate = match?.candidate;
            const setup = candidate?.moves ?? (observed ? undefined : equivalent);
            const range = observed ? {inspection:0, start:0, end:end-from} : rangeFor(setup);
            const { range: actionRange, source } = review.actionCheckRange(range, pickup, 0, end - from);
            const { checks, stop } = review.checkActions(n, actions, setup ?? "", actionRange);
            const initial = setup && review.checkInspection(
              n,
              review.stableInspection(n, clip, actionRange.inspection, actionRange.start),
              setup,
            );
            const times = frameTimes.filter((t) => t >= from && t < end).map((t) => t - from);
            const rate = review.checkFrameRate(event ?? detectedEvent, times, range);
            const cameraResult = observed && review.recognizeCamera(event, setup ?? "", observed, range);
            const result = cameraResult ?? (setup && n ? review.recognize(n, setup, clip, range, rate) : undefined);
            // Report the no-candidate route independently. Derive this range
            // and rate from the video setup, never from a competition match.
            const directRange = !observed && equivalent && rangeFor(equivalent);
            const direct = directRange && (setup === equivalent ? result : review.recognize(
              n, equivalent, clip, directRange, review.checkFrameRate(event ?? detectedEvent, times, directRange),
            ));
            return {
              videoOnly: observed ? undefined : {
                complete: !!direct && !direct.failure,
                failure: direct ? direct.failure ?? null : "no-initial",
                solution: direct && !direct.failure ? direct.moves.map((m) => m.move).join(" ") : null,
                moves: direct && !direct.failure ? direct.moves.map((m) => ({ ...m, time: from + m.time })) : undefined,
              },
              camera: cameraResult && {
                quality: cameraResult.quality, windows: cameraResult.windows,
                steps: cameraResult.steps.map(s => ({ ...s, time: from + s.time })),
              },
              from,
              end,
              sourceFps,
              minimumFps: rate.minimum || null,
              slowestFps: rate.fps,
              dropped: rate.dropped,
              rateFailure: rate.failure ?? null,
              sourceFrames: frameTimes.length,
              decodedFrames: n ? times.length : null,
              firstLayerTurn: firstTurn == null ? null : from + firstTurn,
              detectedEvent: n === 3 || mode == null ? detectedEvent : undefined,
              recovered: recovered && { ...recovered, equivalent, exactCandidates: matches.filter((m) => m.exact).length },
              handUsage: usage && { ...usage, start: from + usage.start, end: from + usage.end },
              videoPickup: pickup && {
                start: from + pickup.start,
                end: pickup.end == null ? null : from + pickup.end,
              },
              inspection: initial && {
                ...initial,
                bestTime: initial.bestTime == null ? null : from + initial.bestTime,
                mismatchTime: initial.mismatchTime == null ? null : from + initial.mismatchTime,
              },
              videoActions: n
                ? {
                    count: actions.length,
                    events,
                    flow: actions.filter((a) => a.evidence === "flow").length,
                    stickers: actions.filter((a) => a.evidence === "stickers").length,
                    both: actions.filter((a) => a.evidence === "both").length,
                    motion: actions.filter((a) => a.evidence === "motion").length,
                    strokes: actions.filter((a) => a.stroke).length,
                    gesture: actions.filter((a) => a.evidence === "gesture").length,
                    fingers: actions.filter((a) => a.finger).length,
                    checkRange: setup ? source : null,
                    checked: checks.size,
                    matches: [...checks.values()].filter((c) => c.status === "match").length,
                    stop: stop && { ...stop, time: from + stop.time },
                  }
                : undefined,
              hands: n
                ? {
                    one: clip.filter((s) => s.hands.length === 1).length,
                    both: clip.filter((s) => s.hands.length === 2).length,
                    withoutGrid: clip.filter((s) => s.hands.length && !s.faces.length).length,
                    occluded: clip.reduce(
                      (sum, s) => sum + s.faces.reduce((k, f) => k + (f.occluded?.length ?? 0), 0),
                      0,
                    ),
                    contacts: clip.filter((s) => s.contacts?.some((c) => c.tip != null) && s.contactTime < end - from)
                      .length,
                  }
                : undefined,
              recommended: candidate ? candidate.group + (candidate.extra ? "*" : "") + candidate.number : null,
              recommendedRound: candidate?.round || null,
              partial: match?.partial ?? false,
              suggestedStart: from + range.start,
              executionStart: attempt?.execution,
              suggestedEnd: from + range.end,
              visualFailure: result?.visual?.failure ?? null,
              visualTime: result?.visual?.time == null ? null : from + result.visual.time,
              resolvedTurns: result?.visual?.resolvedTurns ?? result?.moves.length ?? null,
              complete: !!result && !result.failure,
              matchedFrames: match?.frames ?? 0,
              bestTime: match?.bestTime == null ? null : from + match.bestTime,
              solution: result && !result.failure ? result.moves.map((m) => m.move).join(" ") : null,
              failure: result ? result.failure ?? null : !candidates.length ? "no-scramble" : !candidate ? "no-match" : "manual",
              stoppedAt: result?.time == null ? null : from + result.time,
            };
          }));
        } finally {
          video.removeAttribute("src");
          video.load();
          URL.revokeObjectURL(url);
        }
      },
      { event, candidates, starts, region: item.region, saveSamples: !!cache, saveEvents: process.env.VIDEO_REVIEW_EVENTS === "1" },
    );
    if (cache) {
      const data = await page.evaluate(() => {
        const json = JSON.stringify(window.scanData);
        delete window.scanData;
        return json;
      });
      await writeFile(resolve(cache, `${index}.json`), data);
    }
    for (const [i, row] of results.entries()) {
      const { expected, expectedRound, expectedEvent, solution, rateFailure } = attempts[i] ?? {};
      const checked = [expected, expectedRound, expectedEvent, solution, rateFailure].some((v) => v !== undefined);
      const mismatch = !checked
        ? null
        : (expected !== undefined && expected !== row.recommended) ||
          (expectedRound !== undefined && expectedRound !== row.recommendedRound) ||
          (expectedEvent !== undefined && expectedEvent !== row.detectedEvent) ||
          (solution !== undefined && solution !== row.solution) ||
          (rateFailure !== undefined && rateFailure !== row.rateFailure);
      console.log(
        JSON.stringify({
          video: index + 1,
          attempt: i + 1,
          candidates: candidates.length,
          ...row,
          expected,
          expectedRound,
          expectedEvent,
          expectedSolution: solution,
          expectedRateFailure: rateFailure,
          checked,
          mismatch,
        }),
      );
      if (mismatch) process.exitCode = 1;
    }
  }
} finally {
  await browser.close();
}
