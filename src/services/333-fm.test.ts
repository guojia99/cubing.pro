import assert from "node:assert/strict";
import { test } from "node:test";
import {
  FmError, fmDiagramScramble, fmSourceUrl, isFmDate, isFmUserId,
  loadFmCompetition, loadFmLeagueWeeks, loadFmOngoing, loadFmPractices, loadFmSeasons, parseFmLink,
} from "./333-fm";

const daily = { kind: "daily", day: "2026-12-05" } as const;
const signal = () => new AbortController().signal;
const entry = (number: number) => ({ id: 100 + number, number, scramble: " R U2 F' " });
const fixture = { name: "Daily 2026-12-05", scrambles: [entry(1)] };
const fmError = (code: string) => (error: unknown) => error instanceof FmError && error.code === code;

test("333.fm links normalize supported details and preserve source identifiers", () => {
  const examples = [
    [" https://333.fm/practice/2018guoz01/14/\u00a0", { kind: "practice", userId: "2018GUOZ01", practice: 14 }],
    ["333.fm/practice/682/14?view=all#scrambles", { kind: "practice", userId: "682", practice: 14 }],
    ["/league/13/week/5", { kind: "league", season: 13, week: 5 }],
    ["https://333.fm/daily/2026-12-05", daily],
    ["http://333.fm/weekly/2026-1/", { kind: "weekly", year: 2026, week: 1 }],
  ] as const;
  for (const [input, expected] of examples) assert.deepEqual(parseFmLink(input), expected, input);
  assert.equal(fmSourceUrl({ kind: "weekly", year: 26, week: 1 }), "https://333.fm/weekly/0026-01");
});

test("333.fm link and form validators reject malformed sources", () => {
  for (const input of [
    "", "https://example.com/daily/2026-12-05", "https://333.fm.example.com/daily/2026-12-05",
    "https://user:password@333.fm/daily/2026-12-05", "https://333.fm:8443/daily/2026-12-05",
    "ftp://333.fm/daily/2026-12-05", "//example.com/daily/2026-12-05", "/practice/abc/14",
    "/practice/682/0", "/league/0/week/1", "/league/1/week/9007199254740992",
    "/daily/2026-02-29", "/daily/2026-13-01", "/weekly/2026-00", "/weekly/2026-54",
    "/weekly/0000-01", "/daily/on-going", "/practice/682/competitions",
  ]) assert.throws(() => parseFmLink(input), fmError("invalidLink"), input);
  assert.equal(isFmDate("2024-02-29"), true);
  assert.equal(isFmDate("2026-2-05"), false);
  assert.equal(isFmUserId("2018GUOZ01"), true);
  assert.equal(isFmUserId("682"), true);
  assert.equal(isFmUserId("0"), false);
});

test("diagram notation normalizes primes and validates every move", () => {
  assert.equal(fmDiagramScramble(" R’  U′ F2' \n Rw' 2Lw2 r M E S x y2 z' "), "R' U' F2 Rw' 2Lw2 r M E S x y2 z'");
  for (const input of ["", "R nope U", "R3", "<svg>", "3Rw", "R''", "R2x"] ) {
    assert.throws(() => fmDiagramScramble(input), fmError("invalidData"), input);
  }
});

test("practice import resolves a public profile anonymously and retains original numbering", async t => {
  const requests: { url: string; init?: RequestInit }[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init?: RequestInit) => {
    requests.push({ url, init });
    return Response.json(url.includes("/profile/") ? { id: 682, wcaId: "2018GUOZ01" } : {
      name: "Practice #14", scrambles: [entry(3), entry(1)],
    });
  });
  const batch = await loadFmCompetition({ kind: "practice", userId: "682", practice: 14 }, signal());
  assert.deepEqual(batch.source, { kind: "practice", userId: "2018GUOZ01", practice: 14 });
  assert.equal(batch.url, "https://333.fm/practice/2018GUOZ01/14");
  assert.deepEqual(batch.scrambles.map(({ number }) => number), [1, 3]);
  assert.equal(batch.scrambles[0].scramble, "R U2 F'");
  assert.deepEqual(requests.map(({ url }) => url), [
    "https://api.333.fm/profile/682", "https://api.333.fm/practice/practice-682-14",
  ]);
  for (const { init } of requests) {
    assert.equal(init?.credentials, "omit");
    assert.ok(init?.signal instanceof AbortSignal);
    assert.equal(init?.headers, undefined);
  }
});

test("practice profiles without WCA IDs use their numeric identity", async t => {
  t.mock.method(globalThis, "fetch", async (url: string) => Response.json(
    url.includes("/profile/") ? { id: 682, wcaId: null } : fixture,
  ));
  const batch = await loadFmCompetition({ kind: "practice", userId: "682", practice: 1 }, signal());
  assert.deepEqual(batch.source, { kind: "practice", userId: "682", practice: 1 });
});

test("competition routes use public API paths and padded weekly identifiers", async t => {
  const paths: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    paths.push(url);
    return Response.json(fixture);
  });
  await loadFmCompetition({ kind: "league", season: 13, week: 5 }, signal());
  await loadFmCompetition(daily, signal());
  await loadFmCompetition({ kind: "weekly", year: 2026, week: 1 }, signal());
  assert.deepEqual(paths, [
    "https://api.333.fm/league/season/13/5", "https://api.333.fm/daily/2026-12-05", "https://api.333.fm/weekly/2026-01",
  ]);
  await assert.rejects(loadFmCompetition({ kind: "weekly", year: 2026, week: 54 }, signal()), fmError("invalidInput"));
  await assert.rejects(loadFmPractices("bad id", signal()), fmError("invalidInput"));
  await assert.rejects(loadFmLeagueWeeks(0, signal()), fmError("invalidInput"));
  assert.equal(paths.length, 3);
});

test("empty and malformed scramble batches fail before replacing a preview", async t => {
  let data: unknown;
  t.mock.method(globalThis, "fetch", async () => Response.json(data));
  data = { ...fixture, scrambles: [] };
  await assert.rejects(loadFmCompetition(daily, signal()), fmError("unpublished"));
  for (data of [
    null, {}, { ...fixture, name: " " }, { ...fixture, scrambles: [entry(1), entry(1)] },
    { ...fixture, scrambles: [entry(1), { ...entry(2), id: 101 }] },
    { ...fixture, scrambles: [{ ...entry(1), number: 0 }] },
    { ...fixture, scrambles: [{ ...entry(1), scramble: " " }] },
  ]) await assert.rejects(loadFmCompetition(daily, signal()), fmError("invalidData"));
});

test("catalogues validate source links and sort league seasons", async t => {
  const practice = { name: "Practice #14", url: "/practice/2018guoz01/14", status: 2 };
  const league = { name: "League S13 Week 5", url: "/league/13/week/5", status: 1 };
  let data: unknown = { created: [practice], joined: [] };
  t.mock.method(globalThis, "fetch", async () => Response.json(data));
  assert.deepEqual(await loadFmPractices("2018GUOZ01", signal()), [{ ...practice, url: "https://333.fm/practice/2018GUOZ01/14" }]);
  data = [{ number: 12, title: "S12" }, { number: 13, title: "S13" }];
  assert.deepEqual((await loadFmSeasons(signal())).map(({ number }) => number), [13, 12]);
  data = { competitions: [league] };
  assert.deepEqual(await loadFmLeagueWeeks(13, signal()), [{ ...league, url: "https://333.fm/league/13/week/5" }]);
  for (const url of ["https://example.com/league/13/week/5", "/daily/2026-12-05"]) {
    data = { competitions: [{ ...league, url }] };
    await assert.rejects(loadFmLeagueWeeks(13, signal()), fmError("invalidData"));
  }
});

test("current daily and weekly imports use returned canonical event names and URLs", async t => {
  const paths: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    paths.push(url);
    return Response.json({ ...fixture, url: url.includes("/weekly/") ? "/weekly/2026-49" : "/daily/2026-12-05" });
  });
  assert.deepEqual((await loadFmOngoing("daily", signal())).source, daily);
  assert.deepEqual((await loadFmOngoing("weekly", signal())).source, { kind: "weekly", year: 2026, week: 49 });
  assert.deepEqual(paths, ["https://api.333.fm/daily/on-going", "https://api.333.fm/weekly/on-going"]);
});

test("public API errors distinguish missing, unreadable and unavailable responses", async t => {
  let respond = () => new Response(null, { status: 404 });
  t.mock.method(globalThis, "fetch", async () => respond());
  await assert.rejects(loadFmCompetition(daily, signal()), fmError("notFound"));
  respond = () => new Response(null, { status: 503 });
  await assert.rejects(loadFmCompetition(daily, signal()), fmError("network"));
  respond = () => new Response("invalid json");
  await assert.rejects(loadFmCompetition(daily, signal()), fmError("invalidData"));
  respond = () => { throw new TypeError("Network unavailable"); };
  await assert.rejects(loadFmCompetition(daily, signal()), fmError("network"));
});

test("cancellation aborts anonymous requests with the caller's reason", async t => {
  let requestSignal: AbortSignal | null | undefined;
  t.mock.method(globalThis, "fetch", (_url: string, init?: RequestInit) => new Promise((_resolve, reject) => {
    requestSignal = init?.signal;
    requestSignal?.addEventListener("abort", () => reject(requestSignal?.reason), { once: true });
  }));
  const controller = new AbortController();
  const pending = loadFmCompetition(daily, controller.signal);
  const reason = new DOMException("Cancelled", "AbortError");
  controller.abort(reason);
  await assert.rejects(pending, error => error === reason);
  assert.equal(requestSignal?.aborted, true);
});
