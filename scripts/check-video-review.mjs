// Run the production decoder and recognizer against private local footage.
// Only the public competition, event and round are sent to the API. Labels
// stay in Node so they cannot influence detection or candidate selection.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";

const manifest = process.argv[2];
if (!manifest) throw Error("Usage: npm run test:video-review:footage -- /path/to/cases.json");
const cases = JSON.parse(await readFile(manifest, "utf8"));
assert.ok(Array.isArray(cases) && cases.length, "Expected an array of local videos");
const cache = process.env.VIDEO_REVIEW_CACHE;
if (cache) await mkdir(cache, { recursive: true });
const rounds = new Map();
async function loadRound({ competition, event, round, candidates, scrambles }) {
  if (scrambles !== undefined) {
    assert.ok(candidates === undefined && Array.isArray(scrambles) && scrambles.length, "Expected one local round");
    const keys = new Set();
    return scrambles.map(({ moves, group, number, extra }) => {
      assert.ok(typeof moves === "string" && moves.trim(), "Expected a scramble string");
      assert.ok(
        typeof group === "string" &&
          group.trim() &&
          typeof extra === "boolean" &&
          Number.isSafeInteger(number) &&
          number > 0,
        "Invalid scramble identifier",
      );
      const key = group + (extra ? "*" : "") + number;
      assert.ok(!keys.has(key), "Duplicate scramble identifier");
      keys.add(key);
      return { moves, group, number, extra };
    });
  }
  if (candidates !== undefined) {
    assert.ok(Array.isArray(candidates) && candidates.length, "Expected local scrambles");
    return candidates.map((moves, i) => {
      assert.ok(typeof moves === "string" && moves.trim(), "Expected a scramble string");
      return { group: "A", number: i + 1, extra: false, moves };
    });
  }
  for (const id of [competition, event, round])
    assert.ok(typeof id === "string" && /^[a-z0-9]+$/i.test(id), "Invalid competition, event or round ID");
  const url = `https://cubing.pro/v3/cube-api/wca/competitions/${competition}/scrambles?event=${event}&round=${round}`;
  if (!rounds.has(url)) {
    const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw Error(`Round lookup failed (${response.status})`);
    const data = await response.json();
    assert.deepEqual([data.competition, data.event, data.round], [competition, event, round]);
    assert.ok(data.scrambles?.length, `No published scrambles for ${competition} ${event} ${round}`);
    rounds.set(url, data.scrambles);
  }
  return rounds.get(url);
}

const bundle = await build({
  stdin: {
    contents: `export {scan, sourceFrameTimes} from './media';
      export {averageFps, checkFrameRate} from './frameRate';
      export {scanMode, inspectionEnd, rankScrambles, recommendation, suggestRange, recognize} from './recognition';`,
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
  // Intercept every request. The page can load the local OpenCV bundle but
  // has no network access or dependency on a running development server.
  const origin = "https://video-review.invalid";
  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (url === origin + "/") return route.fulfill({ contentType: "text/html", body: '<input type="file">' });
    if (url === origin + "/vendor/opencv/4.11.0/opencv.js")
      return route.fulfill({
        path: resolve("public/vendor/opencv/4.11.0/opencv.js"),
        contentType: "application/javascript",
      });
    return route.abort();
  });
  await page.goto(origin);
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  for (const [index, item] of cases.entries()) {
    const { file, event, attempts = [{ from: 0 }] } = item;
    assert.ok(Array.isArray(attempts) && attempts.length, "No attempts");
    const starts = attempts.map(({ from }) => from);
    assert.ok(
      starts.every((t, i) => Number.isFinite(t) && t >= 0 && (!i || t > starts[i - 1])),
      "Invalid clip boundaries",
    );
    const candidates = await loadRound(item);
    await page.locator("input").setInputFiles(resolve(dirname(manifest), file));
    const results = await page.evaluate(
      async ({ event, candidates, starts, region, saveSamples }) => {
        const file = document.querySelector("input").files[0];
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
          const mode = review.scanMode(event);
          if (!mode) throw Error("Unsupported event");
          const signal = new AbortController().signal;
          const sourceTimes = await review.sourceFrameTimes(file, signal).catch(() => []);
          const { samples, frameTimes = [] } = await review.scan(
            { file, url, duration, width, height },
            mode,
            signal,
            () => {},
            { region },
          );
          const sourceFps = review.averageFps(sourceTimes.length ? sourceTimes : frameTimes);
          if (!window.cv || !(await window.cv).cvtColor) throw Error("OpenCV did not load");
          if (saveSamples) window.scanData = { samples, frameTimes, duration, width, height };
          return starts.map((from, i) => {
            const end = starts[i + 1] ?? duration;
            const clip = samples
              .filter((s) => s.time >= from && s.time < end)
              .map((s) => ({
                ...s,
                time: s.time - from,
                contactTime: s.contactTime == null ? undefined : s.contactTime - from,
              }));
            const n = mode === "clock" ? 0 : mode;
            const to = review.inspectionEnd(mode, review.suggestRange(clip, end - from, n));
            const match = review.recommendation(review.rankScrambles(mode, candidates, clip, 0, to));
            const candidate = match?.candidate;
            const range = review.suggestRange(clip, end - from, n, candidate?.moves);
            const times = frameTimes.filter((t) => t >= from && t < end).map((t) => t - from);
            const rate = review.checkFrameRate(event, times, range);
            const result = candidate && n ? review.recognize(n, candidate.moves, clip, range, rate) : undefined;
            return {
              from,
              end,
              sourceFps,
              minimumFps: rate.minimum || null,
              slowestFps: rate.fps,
              rateFailure: rate.failure ?? null,
              decodedFrames: n ? times.length : null,
              recommended: candidate ? candidate.group + (candidate.extra ? "*" : "") + candidate.number : null,
              partial: match?.partial ?? false,
              suggestedStart: from + range.start,
              suggestedEnd: from + range.end,
              visualFailure: result?.visual?.failure ?? null,
              visualTime: result?.visual?.time == null ? null : from + result.visual.time,
              resolvedTurns: result?.visual?.resolvedTurns ?? result?.moves.length ?? null,
              complete: !!result && !result.failure,
              matchedFrames: match?.frames ?? 0,
              bestTime: match ? from + match.bestTime : null,
              solution: result && !result.failure ? result.moves.map((m) => m.move).join(" ") : null,
              failure: result?.failure ?? (!candidate ? "no-match" : !n ? "manual" : null),
              stoppedAt: result?.time == null ? null : from + result.time,
            };
          });
        } finally {
          video.removeAttribute("src");
          video.load();
          URL.revokeObjectURL(url);
        }
      },
      { event, candidates, starts, region: item.region, saveSamples: !!cache },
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
      const { expected, solution, rateFailure } = attempts[i];
      const checked = expected !== undefined || solution !== undefined || rateFailure !== undefined;
      const mismatch = !checked
        ? null
        : (expected !== undefined && expected !== row.recommended) ||
          (solution !== undefined && solution !== row.solution) ||
          (rateFailure !== undefined && rateFailure !== row.rateFailure);
      console.log(
        JSON.stringify({
          video: index + 1,
          attempt: i + 1,
          candidates: candidates.length,
          ...row,
          expected,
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
