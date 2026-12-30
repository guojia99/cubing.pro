import assert from "node:assert/strict";
import { test } from "node:test";
import type { SummaryEvent } from "@/services/cubing-pro/wca/summary";
import { summaryLabels } from "@/i18n/messages/wca-summary";
import { yearTicks, type Story } from "./charts";
import { gainBaseline, gainPercent, gapLabel, historyOptions, scores, selectHistory } from "./results";
import { availableModules, chapterInfo, chapters, duration, sceneAt } from "./story";
import { calendarMonths } from "./insights";
import { defaults, selectModules, speedFor, type Settings } from "./settings";
import { milestones } from "./milestones";
import { prepareCube } from "./cube";
import { chooseOpening, hasDiagrams, openingSeconds } from "./opening";
import { prepareSkewb, skewbGeometry } from "./skewb";
import { turnAt, type Vec } from "./puzzle3d";
import { orbitTurn, peerLayout } from "./peers";
import { radarAxes } from "./radar";

test("clockwise turns move the upper right front sticker to the expected side", () => {
  for (const [turn, expected] of [["R", [2, 3, -2]], ["U", [-3, 2, 2]], ["F", [2, -2, 3]]] as const) {
    const { states } = prepareCube(3, turn);
    const i = states[0].findIndex(({ center }) => center.join() === "2,2,3");
    assert.deepEqual(states[1][i].center, expected);
  }
});

test("wide turns, rotations and inverses preserve every facelet for sizes 2 through 7", () => {
  for (let size = 2; size <= 7; size++) {
    const wide = size >= 6 ? "3Rw" : "Rw";
    const { states } = prepareCube(size, `U2 F D' ${wide} b x y z z' y' x' b' ${wide}' D F' U2`);
    const coords = states.map((state) => state.map((tile) => tile.center.join()));
    for (const frame of coords) assert.equal(new Set(frame).size, size * size * 6);
    assert.deepEqual(coords.at(-1), coords[0]);
  }
  assert.throws(() => prepareCube(3, "4Rw"));
  assert.throws(() => prepareCube(3, "?"));
});

test("Skewb twists move a rigid half along the diagonal and land on the WCA sticker layout", () => {
  const key = (corners: Vec[]) => corners.map((v) => v.map(Math.round).join()).sort().join("/");
  const solved = skewbGeometry().tiles;
  const slots = solved.map((tile) => key(tile.corners));
  assert.equal(new Set(slots).size, 30);
  assert.equal(solved.filter((tile) => tile.corners.length === 4).length, 6);
  const { turns, states } = prepareSkewb("R U R' U' L R L B' R' L R' B L'");
  assert.deepEqual(states[2].map((color) => "URFDLB"[color]).join("").match(/.{5}/g),
    ["RBRRU", "DRBDD", "FDFFL", "BDBFB", "UUFUL", "LULRL"]);
  for (const [i, move] of turns.entries()) {
    const mid = skewbGeometry(move, 0.5);
    assert.equal(mid.cut.length, 6);
    assert.equal(mid.tiles.filter((tile) => tile.moving).length, 15);
    mid.tiles.forEach((tile, j) => {
      if (!tile.moving) assert.deepEqual(tile.corners, solved[j].corners);
      tile.corners.forEach((v, k) => assert.ok(Math.abs(Math.hypot(...v) - Math.hypot(...solved[j].corners[k])) < 1e-10));
    });
    const destinations = skewbGeometry(move, 1).tiles.map((tile) => slots.indexOf(key(tile.corners)));
    assert.equal(new Set(destinations).size, 30);
    destinations.forEach((dest, j) => assert.equal(states[i][j], states[i + 1][dest]));
  }
  assert.deepEqual(turnAt(0, turns.length), { index: turns.length, fraction: 0 });
  assert.deepEqual(turnAt(1, turns.length), { index: 0, fraction: 0 });
});

function event(event_id: string, groups: string[]): SummaryEvent {
  return {
    event_id, best: 1000, average: 0, previous_best: 0, pbs: 1, clean_rounds: 1, rounds: 1, solved: 1, history: [],
    previous_average: 0, first_single: 1000, first_average: 0, single_pbs: 1, average_pbs: 0,
    attempts: 1, success_rate: 100, average_history: [], average_meet_id: "",
    source: { id: "Open", date: "2026-03-04", name: "Open", round: "f", attempt: 2,
      scrambles: groups.map((group, i) => ({ group, moves: i ? "F2" : "R U" })) },
  };
}

test("radar compares each event's first and last meet against its own period best", () => {
  const history = [
    { meet_id: "A", date: "2021-04-02", best: 2000 }, { meet_id: "B", date: "2023-06-05", best: 1000 },
    { meet_id: "C", date: "2026-04-30", best: 1250 },
  ];
  const axes = radarAxes([
    { ...event("333", []), history, source: null },
    { ...event("333fm", []), best: 25, history: [
      { meet_id: "AM", date: "2026-02-01", best: 25 }, { meet_id: "PM", date: "2026-02-01", best: 30 },
    ] },
  ], "zh-CN");
  assert.deepEqual(axes[0].first, { date: "2021-04-02", value: "20.00", radius: 0.5 });
  assert.deepEqual(axes[0].last, { date: "2026-04-30", value: "12.50", radius: 0.8 });
  assert.deepEqual(axes[0].best, { value: "10.00", date: "2023-06-05" });
  assert.equal(axes[1].first.radius, 1);
  assert.equal(axes[1].last.value, "30");
  assert.equal(axes[1].last.radius, 25 / 30);
  assert.deepEqual(axes[0].timeline.map((meet) => meet.id), ["A", "B", "AM", "PM", "C"]);
  assert.deepEqual(axes[0].frames.map((p) => p?.value), ["20.00", "10.00", "10.00", "10.00", "12.50"]);
  assert.deepEqual(axes[1].frames.map((p) => p?.value), [undefined, undefined, "25", "30", "30"]);
});

test("radar uses each average's own competition dates and move-count precision", () => {
  const item = { ...event("333fm", []), average: 2733, average_meet_id: "B", average_history: [
    { meet_id: "A", date: "2024-01-03", best: 3000 }, { meet_id: "B", date: "2026-11-28", best: 2733 },
  ] };
  assert.deepEqual(radarAxes([item], "zh-CN"), []);
  const [axis] = radarAxes([item], "zh-CN", "average");
  assert.deepEqual(axis.best, { value: "27.33", date: "2026-11-28" });
  assert.equal(axis.first.radius, 2733 / 3000);
  assert.equal(axis.last.radius, 1);
});

test("radar keeps all comparable events in server order without padding sparse periods", () => {
  const history = [{ meet_id: "A", date: "2026-01-01", best: 1000 }, { meet_id: "B", date: "2026-02-02", best: 1100 }];
  const skip = [event("777", []), { ...event("555", []), history: history.slice(0, 1) },
    ...["333mbf", "333mbo"].map((id) => ({ ...event(id, []), history }))];
  assert.deepEqual(radarAxes(skip, "zh-CN"), []);
  const ids = ["skewb", "333", "222", "pyram", "444", "minx", "clock", "666", "777", "555", "333oh", "sq1", "333bf", "444bf", "555bf", "333fm"];
  const axes = radarAxes([...skip, ...ids.map((id) => ({ ...event(id, []), history }))], "zh-CN");
  assert.deepEqual(axes.map((a) => a.id), ids);
});

test("recap chapters require five comparable events per metric independently", () => {
  const history = [{ meet_id: "A", date: "2026-01-01", best: 1000 }, { meet_id: "B", date: "2026-02-02", best: 1100 }];
  const items = ["333", "222", "444", "pyram", "clock"].map(id => ({ ...event(id, []), history, average: 1000, average_history: history }));
  const p = { competitions: 2, gains: [], average_gains: [], consistency: [], near_pbs: [], placements: [] } as unknown as Story["p"];
  const visible = (singles: number, averages: number) => chapters({
    p, radar: radarAxes(items.slice(0, singles), "zh-CN"), averageRadar: radarAxes(items.slice(0, averages), "zh-CN", "average"),
  } as Story).filter((v) => v === "radar" || v === "averageRadar");
  assert.deepEqual(visible(4, 4), []);
  assert.deepEqual(visible(5, 4), ["radar"]);
  assert.deepEqual(visible(4, 5), ["averageRadar"]);
  assert.deepEqual(visible(5, 5), ["radar", "averageRadar"]);
});

test("opening prefers an unambiguous set, and a requested group must match the chosen event", () => {
  const events = [event("333", ["A", "B"]), event("333mbf", ["A"]), event("222", ["C"])];
  assert.equal(chooseOpening(events, null, null)?.event.event_id, "222");
  const auto = chooseOpening(events, "333", null)!;
  assert.ok(auto.candidate && !auto.selected && auto.cube);
  assert.equal(auto.moves, "R U");
  assert.equal(chooseOpening(events, "333", "C")?.selected, false);
  const picked = chooseOpening(events, "333", "B")!;
  assert.ok(picked.selected && picked.candidate);
  assert.equal(picked.moves, "F2");
  assert.equal(picked.cube?.turns.length, 1);
  assert.equal(openingSeconds(picked), 6);
});

test("blindfolded openings use the matching standard cube with their own scramble", () => {
  for (const size of [3, 4, 5]) {
    const id = String(size).repeat(3);
    const standard = event(id, ["A"]);
    const blind = event(`${id}bf`, ["A", "B"]);
    const moves = "U' F2 Rw D2 Fw'";
    blind.source!.scrambles[1].moves = moves;
    const opening = chooseOpening([standard, blind], blind.event_id, "B")!;
    assert.equal(opening.event, blind);
    assert.equal(hasDiagrams(opening), false);
    assert.deepEqual(opening.cube, prepareCube(size, moves));
  }
});

test("Skewb openings use the requested 3D scramble and never load the flat diagram", () => {
  const item = event("skewb", ["A", "B", "C"]);
  item.source!.scrambles[1].moves = "L B L B L' B R' U L R' U";
  const opening = chooseOpening([item], "skewb", "B")!;
  assert.equal(opening.cube?.kind, "skewb");
  assert.equal(opening.cube.turns.length, 11);
  assert.equal(openingSeconds(opening), 6);
  assert.equal(hasDiagrams(opening), false);
  assert.equal(chooseOpening([item], "skewb", "C")?.cube, undefined);
  assert.equal(chooseOpening([event("skewb", [])], "skewb", null)?.cube, undefined);
});

test("non-cubic openings render the selected set in 3D, with diagrams only when WebGL2 is unavailable", () => {
  for (const [id, moves] of Object.entries({
    pyram: "R U b'", minx: "R++ D-- U'", sq1: "(1, 0) / (-1,0)", clock: "UR4+ y2 D1-",
  })) {
    const item = event(id, ["A", "B"]);
    item.source!.scrambles[1].moves = moves;
    const opening = chooseOpening([item], id, "B")!;
    assert.equal(opening.cube?.kind, id);
    assert.equal(opening.cube.turns.length, 3);
    assert.equal(hasDiagrams(opening), false);
    const fallback = chooseOpening([item], id, "B", false)!;
    assert.equal(fallback.cube, undefined);
    assert.equal(hasDiagrams(fallback), true);
    item.source!.scrambles[1].moves = "?";
    const invalid = chooseOpening([item], id, "B")!;
    assert.equal(invalid.cube, undefined);
    assert.equal(hasDiagrams(invalid), false);
  }
});

test("missing results and absent scrambles never produce a replacement scramble", () => {
  const item = event("333", []);
  const unavailable = chooseOpening([item], null, null)!;
  assert.equal(unavailable.cube, undefined);
  assert.equal(unavailable.moves, undefined);
  assert.equal(chooseOpening([{ ...item, source: null }], "333", "A"), undefined);
});

test("the orbit keeps each bubble clear of the centre, frame and other names, even for twelve ties", () => {
  for (let n = 0; n <= 12; n++) for (const top of [1, 15, 500]) {
    const peers = Array.from({ length: n }, (_, i) => ({
      wca_id: String(i), name: String(i), competitions: Math.max(1, Math.ceil(top / (i + 1))), meet_ids: [],
    }));
    assert.equal(peerLayout(peers).length, n);
    assert.deepEqual(peerLayout(peers), peerLayout([...peers]));
    for (let frame = 0; frame < 240; frame++) {
      const bubbles = peerLayout(peers, frame / 240, 1, frame * 0.4);
      bubbles.forEach(({ x, y, r }, i) => {
        assert.ok(x - r >= 0 && x + r <= 480 && y - r >= 0 && y + r <= 268);
        assert.ok(Math.hypot(x - 240, y - 134) > r + 46);
        if (i) assert.equal(Math.sign(bubbles[i - 1].r - r), Math.sign(peers[i - 1].competitions - peers[i].competitions));
        for (const b of bubbles.slice(0, i)) assert.ok(Math.hypot(x - b.x, y - b.y) > r + b.r + 3);
      });
    }
  }
});

test("bubbles gather gradually and keep their colour when rankings change", () => {
  const peers = ["2015SUIL01", "2018RUAN04"].map((wca_id) => ({ wca_id, name: "", competitions: 5, meet_ids: [] }));
  const first = peerLayout(peers), next = peerLayout([...peers].reverse(), 0.3);
  assert.notEqual(first[0].color, first[1].color);
  assert.equal(first[0].color, next[1].color);
  assert.ok(peerLayout(peers, 0, 0).every(b => b.size === 0));
  assert.ok(peerLayout(peers, 0, 0.3).every(b => b.size > 0 && b.size < b.r));
  assert.ok(first.every(b => b.size === b.r));
});

test("peers float independently at a fixed turn and replay the same path when seeking a video", () => {
  const peers = ["2015SUIL01", "2018RUAN04"].map((wca_id) => ({ wca_id, name: "", competitions: 5, meet_ids: [] }));
  const start = peerLayout(peers, 0, 1, 2.5), next = peerLayout(peers, 0, 1, 3.5);
  assert.deepEqual(next, peerLayout(peers, 0, 1, 3.5));
  const dy = next.map((b, i) => b.y - start[i].y);
  assert.notEqual(dy[0], dy[1]);
  for (const [i, b] of next.entries()) {
    assert.ok(Math.hypot(b.x - start[i].x, dy[i]) > 0.5);
    assert.equal(b.size, start[i].size);
  }
});

test("a new selection takes the shorter arc from the current frame to the foreground", () => {
  const peers = Array.from({ length: 12 }, (_, i) => ({ wca_id: String(i), name: String(i), competitions: 5, meet_ids: [] }));
  const interrupted = orbitTurn(0, 11 / 12, 0.5);
  assert.ok(interrupted < 0 && interrupted > -1 / 12);
  for (let i = 0; i < peers.length; i++) {
    const to = i / peers.length;
    assert.equal(orbitTurn(interrupted, to, 0), interrupted);
    const final = orbitTurn(interrupted, to, 1);
    assert.ok(Math.abs(final - interrupted) <= 0.5);
    const selected = peerLayout(peers, final)[i];
    assert.ok(Math.abs(selected.z - 1) < 1e-9);
    assert.ok(Math.abs(selected.x - 240) < 1.3);
    assert.ok(Math.abs(selected.y - 223) < 4.3);
  }
});

test("the timeline keeps the actual endpoints and takes a stable, ordered subset of the server sample", () => {
  const all = Array.from({ length: 7 }, (_, i) => ({ id: `c${i}`, date: `2026-05-0${i + 1}`, name: `Open ${i}` }));
  const report = { meets: Object.fromEntries(all.map((m) => [m.id, m])) };
  const p = { first: all[0], last: all[6], timeline_ids: all.slice(1, 6).map((m) => m.id) };
  for (const [width, indices] of [
    [900, [0, 1, 2, 3, 4, 5, 6]], [460, [0, 1, 3, 5, 6]], [325, [0, 1, 5, 6]], [255, [0, 3, 6]], [190, [0, 6]],
  ] as const) {
    assert.deepEqual(milestones({ p, report }, width), indices.map((i) => all[i]));
  }
});

test("short timelines distinguish one competition from two competitions on the same day", () => {
  const first = { id: "morning", date: "2024-02-29", name: "Morning" };
  const last = { ...first, id: "evening", name: "Evening" };
  const blank = { id: "", name: "", date: "" };
  const timeline = (a: typeof first, b: typeof first) => milestones({
    p: { first: a, last: b, timeline_ids: [] }, report: { meets: {} },
  }, 480);
  assert.deepEqual(timeline(blank, blank), []);
  assert.deepEqual(timeline(first, first), [first]);
  assert.deepEqual(timeline(first, last), [first, last]);
});

test("multi-decade charts retain both endpoint years with space for year labels", () => {
  for (let years = 13; years <= 45; years++) {
    const ticks = yearTicks(years);
    assert.equal(ticks[0], 0);
    assert.equal(ticks.at(-1), years - 1);
    assert.ok(ticks.length <= 10);
    for (let i = 1; i < ticks.length; i++) assert.ok(ticks[i] - ticks[i - 1] >= Math.ceil(years / 10));
  }
});

test("single and average trends choose comparable meets independently", () => {
  const history = [{ meet_id: "A", date: "2026-01-21", best: 1250 }, { meet_id: "B", date: "2026-02-01", best: 1000 }];
  const single = { ...event("333bf", []), history, average_history: history.slice(0, 1) };
  const both = { ...event("333", []), history, average: 1200, average_history: history.map((p) => ({ ...p, best: p.best + 200 })) };
  const events = [...["333mbf", "333mbo"].map((id) => ({ ...event(id, []), history })), single, both];
  assert.deepEqual(historyOptions(events, "single"), [single, both]);
  assert.equal(selectHistory(events, "single", "333bf"), single);
  assert.equal(selectHistory(events, "average", "333bf"), both);
  assert.equal(selectHistory(events, "single", "333"), both);
  assert.equal(selectHistory([single], "average"), undefined);
  assert.deepEqual(scores(both, "average"), { points: both.average_history, best: 1200 });
  assert.deepEqual(scores(both, "single"), { points: history, best: 1000 });
});

test("gain labels distinguish prior PBs, first results and strictly positive sub-precision gains", () => {
  const old = { event_id: "333", before: 1556, best: 1441, percent: 7.4, from_first: false };
  const first = { event_id: "333fm", before: 3000, best: 2833, percent: 5.6, from_first: true };
  assert.equal(gainBaseline([old]), "before");
  assert.equal(gainBaseline([old, first]), "mixedFirst");
  assert.equal(gainBaseline([first]), "fromFirst");
  assert.equal(gainPercent(0), "↑ <0.1%");
  assert.equal(gainPercent(old.percent), "↑ 7.4%");
});

test("near PB differences retain official time and move precision and identify ties", () => {
  const story = { label: summaryLabels("zh-CN") };
  const row = { event_id: "pyram", kind: "average" as const, meet_id: "Open", before: 770, best: 773, gap: 3 };
  assert.equal(gapLabel(story, row), "+0.03");
  assert.equal(gapLabel(story, { ...row, best: 770, gap: 0 }), "追平 PB");
  assert.equal(gapLabel(story, { ...row, event_id: "333fm", before: 2400, best: 2433, gap: 33 }), "+0.33");
  assert.equal(gapLabel(story, { ...row, event_id: "333fm", kind: "single", before: 24, best: 25, gap: 1 }), "+1");
});

test("preview and export include both result kinds in order, omitting unavailable insights", () => {
  const empty = { radar: [], averageRadar: [], p: { competitions: 0, gains: [], average_gains: [], consistency: [], near_pbs: [], placements: [] } } as unknown as Story;
  assert.deepEqual(chapters(empty), []);
  const sparse = { ...empty, p: { ...empty.p, competitions: 1, attempts: 1, events: [event("333", [])] } };
  assert.deepEqual(chapters(sparse), ["rate", "favorites", "calendar"]);
  const gain = { event_id: "333", before: 1250, best: 1000, percent: 20, from_first: false };
  const both = { ...event("333", []), history: [{ meet_id: "A", date: "2026-01-01", best: 1250 },
    { meet_id: "B", date: "2026-02-02", best: 1000 }] };
  const meet = { ...sparse.p.first, id: "A", solved: 2, pbs: 2, events: 1 };
  const full = { ...sparse, history: both, averageHistory: both, p: { ...sparse.p, competitions: 2, single_pbs: 1, average_pbs: 1,
    most_solved: meet, most_events: meet, most_pbs: meet, gains: [gain], average_gains: [gain] } };
  assert.deepEqual(chapters(full), ["gains", "averageGains", "history", "averageHistory", "singlePB", "averagePB", "rate", "favorites", "calendar", "highlights"]);
  assert.deepEqual(chapters({ ...sparse, p: { ...sparse.p, average_gains: [gain] } }).slice(0, 2), ["averageGains", "rate"]);
});

test("the best rankings chapter is optional and keeps the first available place fixed in the recap", () => {
  const story = { locale: "zh-CN", label: summaryLabels("zh-CN"), radar: [], averageRadar: [],
    p: { years: 1, competitions: 1, gains: [], average_gains: [], consistency: [], near_pbs: [], placements: [], best_ranks: [] },
  } as unknown as Story;
  const base = duration(story);
  assert.ok(!availableModules(story).includes("bestRanks"));
  story.p.best_ranks = [{ scope: "WR", rank: 12345, event_id: "333", kind: "average", best: 1234, month: "2025-02" }];
  assert.deepEqual(chapters(story), ["bestRanks", "calendar"]);
  assert.deepEqual(chapterInfo(story, "bestRanks"), { feature: "WR", n: 12345, fixed: "#12,345", detail: "最佳排名" });
  assert.equal(duration(story), base + 4);
  story.settings = { ...defaults, hidden: ["bestRanks"] };
  assert.deepEqual(chapters(story), ["calendar"]);
  assert.equal(duration(story), base);
});

test("the calendar locates a single meet in a multi-year period without a month series", () => {
  const p = { years: 3, start_year: 2023, first: { date: "2025-02-01" } } as Story["p"];
  const months = calendarMonths(p);
  assert.equal(months.length, 36);
  assert.deepEqual(months.flatMap((n, i) => n ? [i] : []), [25]);
});

test("module selection only changes available sections and can invert an empty selection", () => {
  const story = { radar: [], averageRadar: [], p: { competitions: 1, gains: [], average_gains: [], consistency: [],
    near_pbs: [{ kind: "average" }], longest_single: {}, placements: [] } } as unknown as Story;
  const available = availableModules(story);
  assert.deepEqual(available, ["singleRecord", "averageNearPB", "calendar", "timeline"]);
  const prefs: Settings = { ...defaults, hidden: ["map", "averageNearPB"] };
  const all = selectModules(prefs, available, "all");
  assert.deepEqual(all.hidden, ["map"]);
  const none = selectModules(all, available, "invert");
  assert.deepEqual(chapters({ ...story, settings: none }), []);
  assert.deepEqual(selectModules(none, available, "invert"), all);
  assert.deepEqual(chapters({ ...story, settings: prefs }), ["singleRecord", "calendar"]);
});

test("preview and video use each visible scene's speed, including the solve and optional timeline", () => {
  const settings: Settings = { speed: 2, overrides: { opening: 4, map: 0.5 }, hidden: ["calendar"] };
  const story = { settings, radar: [], averageRadar: [], p: { competitions: 1, gains: [], average_gains: [], consistency: [],
    near_pbs: [], city_count: 1, placements: [] } } as unknown as Story;
  assert.equal(speedFor(settings, "map"), 0.5);
  assert.equal(speedFor(settings, "timeline"), 2);
  assert.equal(duration(story), 11);
  assert.equal(sceneAt(story, 0.5).t, 2);
  assert.equal(sceneAt(story, 1).key, "map");
  assert.equal(sceneAt(story, 5).t, 2);
  assert.equal(sceneAt(story, 9).key, "timeline");
  assert.equal(sceneAt(story, 11).t, 4);
  settings.hidden.push("timeline", "map");
  assert.equal(duration(story), 1);
  assert.equal(sceneAt(story, 1).key, "opening");
  settings.overrides.opening = 3;
  assert.equal(duration(story), 1.33);
});
