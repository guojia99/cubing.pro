import { CubesCn } from "@/components/CubeIcon/cube";
import { getIntlLocale } from "@/i18n/locales";
import type { SummaryLabel } from "@/i18n/messages/wca-summary";
import { count, drawEvents, drawPodium, drawRate, drawPBs, stats, type Story } from "./charts";
import { formatRankingResult } from "../CustomRanking/ranking";
import { drawOpening, openingCopy, openingSeconds } from "./opening";
import { drawCalendar, drawConsistency, drawGains, drawHistory, drawHighlights, drawNearPBs, drawPlacements, drawRecords } from "./insights";
import { gainBaseline, gainRows, nearRows, recordFor, resultKind, scores } from "./results";
import { drawPeers, peerStats } from "./peers";
import { drawRadar, hasRadar } from "./radar";
import { drawBestRanks } from "./ranks";
import { blue, box, clamp, dot, ease, chartFont, palette, setTheme, ink, muted, text, wash, type Context } from "./draw";
import { elapsedLabel, milestones } from "./milestones";
import { chapterTime, modules, speedFor, type Chapter, type RecapModule, type Scene } from "./settings";
import { drawIllustration, panel, wordmark } from "./illustration";
import { drawQR } from "./qr";
import { cityName, drawMap } from "./map";

export type { Chapter } from "./settings";

export const videoFormats = ["landscape", "portrait"] as const;
export type VideoFormat = (typeof videoFormats)[number];
export const videoSizes = {
  landscape: { width: 1920, height: 1080, ratio: "16:9" },
  portrait: { width: 1080, height: 1920, ratio: "9:16" },
} as const;

export const storyTitle = ({ p, label }: Story) => label(p.career ? "career" : p.years === 1 ? "annual" : "recap");
export function availableModules({ p, radar, averageRadar, history, averageHistory }: Story): RecapModule[] {
  if (!p.competitions) return [];
  const available: Record<RecapModule, boolean> = {
    radar: hasRadar(radar), averageRadar: hasRadar(averageRadar),
    gains: !!p.gains.length, averageGains: !!p.average_gains.length,
    history: !!history, averageHistory: !!averageHistory,
    singlePB: !!p.single_pbs, averagePB: !!p.average_pbs,
    singleRecord: !!p.longest_single, averageRecord: !!p.longest_average,
    singleNearPB: p.near_pbs.some((v) => v.kind === "single"), averageNearPB: p.near_pbs.some((v) => v.kind === "average"),
    consistency: !!p.consistency.length, placements: !!p.placements.length, podiums: !!p.podiums,
    bestRanks: !!p.best_ranks?.length, rate: !!p.attempts, favorites: !!p.events?.length, calendar: true,
    highlights: p.competitions > 1 && !!(p.most_solved && p.most_events && p.most_pbs),
    map: !!p.city_count, peers: !!p.peers?.length, timeline: true,
  };
  return modules.filter((key) => available[key]);
}

export function chapters(story: Story): Chapter[] {
  return availableModules(story).filter((key): key is Chapter => key !== "timeline" && !story.settings?.hidden.includes(key));
}

function scenes(story: Story) {
  const keys: Scene[] = ["opening", ...chapters(story)];
  if (!story.settings?.hidden.includes("timeline")) keys.push("timeline");
  return keys.map((key) => {
    const speed = speedFor(story.settings, key), length = key === "opening" ? openingSeconds(story.opening) : chapterTime;
    return { key, speed, length, seconds: length / speed };
  });
}

export function duration(story: Story) {
  // Use the same centisecond precision as the playback slider, including at 3×.
  const seconds = scenes(story).reduce((total, scene) => total + scene.seconds, 0);
  return Math.round(seconds * 100) / 100;
}

export function sceneAt(story: Story, seconds: number) {
  const list = scenes(story);
  let index = 0;
  while (index < list.length - 1 && seconds >= list[index].seconds) seconds -= list[index++].seconds;
  const { key, speed, length } = list[index];
  return { key, index, total: list.length, length, t: Math.min(length, seconds * speed) };
}

export function calendarPeak({ p, label, locale }: Story) {
  if (!p.peaks.length) return "";
  const intl = getIntlLocale(locale);
  const format = new Intl.DateTimeFormat(intl, p.years === 1 ? { month: "short" } : { year: "numeric" });
  const times = p.peaks.map(({ label: t }) => format.format(p.years === 1 ? new Date(p.start_year, +t - 1, 1) : new Date(+t, 0, 1)));
  return label(times.length > 1 ? "peaks" : "peak", p.peaks[0].competitions, new Intl.ListFormat(intl).format(times));
}

export function highlight(story: Story, chapter: Chapter) {
  const { p, label, locale } = story;
  if (chapter === "history" || chapter === "averageHistory") {
    const e = story[chapter]!, kind = resultKind(chapter);
    const date = kind === "single" ? e.source?.date : story.report.meets[e.average_meet_id]?.date;
    return [label(kind), formatRankingResult(scores(e, kind).best, e.event_id, kind), date].filter(Boolean).join("  ·  ");
  }
  if (chapter === "gains" || chapter === "averageGains") {
    const gains = gainRows(story, chapter);
    return gainBaseline(gains) === "mixedFirst" ? label("firstNote") : "";
  }
  if (chapter === "consistency") return label("consistencyNote");
  if (chapter === "bestRanks") return label("ranksNote");
  if (chapter === "singleNearPB" || chapter === "averageNearPB") return label("nearNote");
  if ((chapter === "singlePB" || (!p.single_pbs && chapter === "averagePB")) && p.pb_streak) {
    return `${label("pbRun", p.pb_streak)}  ·  ${p.pb_streak_start}${p.pb_streak_end !== p.pb_streak_start ? ` – ${p.pb_streak_end}` : ""}`;
  }
  if (chapter === "calendar" && p.longest_streak > 1) return `${label("streak", p.longest_streak)}   ·   ${p.streak_start} – ${p.streak_end}`;
  if (chapter === "rate" && p.clean_rounds) return label("clean", p.clean_rounds);
  if (chapter === "peers" && p.repeat_peers) return label("again", p.repeat_peers);
  if (chapter === "favorites" && p.debuts.length) {
    const names = p.debuts.length > 3 ? String(p.debuts.length) : p.debuts.map((id) => CubesCn(id, locale)).join(" / ");
    return `${label("debuts")} · ${names}`;
  }
  if (chapter === "calendar") return calendarPeak(story);
  if (chapter === "map" && p.top_city) return [label("topCity", p.top_city.competitions, cityName(p.top_city, locale)),
    p.new_cities ? label("firstVisits", p.new_cities) : ""].filter(Boolean).join("  ·  ");
  return "";
}

export function chapterInfo(story: Story, chapter: Chapter): { feature: string; n: number; detail: string; fixed?: string } {
  const { p, label } = story;
  const unit = label(p.years === 1 ? "monthly" : "yearly");
  const info = (feature: SummaryLabel, n: number, detail: string) => ({ feature: label(feature), n, detail });
  switch (chapter) {
    case "radar": return info("radarEvents", story.radar.length, label("radar"));
    case "map": return info("cities", p.city_count, p.multi_city ? label("multi", p.multi_city) : "");
    case "rate": return info("solved", p.solved, `${label("attempts")} ${p.attempts}`);
    case "favorites": return info("events", p.event_count, `${label("solved")}  ·  TOP ${Math.min(p.event_count, 5)}`);
    case "singlePB": return info(chapter, p.single_pbs, unit);
    case "averagePB": return info(chapter, p.average_pbs, unit);
    case "peers": return info("peers", p.peer_count, peerStats(story).join("  ·  "));
    case "averageRadar": return info("radarEvents", story.averageRadar.length, label("averageRadar"));
    case "history": case "averageHistory": {
      const e = story[chapter]!;
      return info(chapter === "history" ? "withSingle" : "withAverage", scores(e, resultKind(chapter)).points.length, CubesCn(e.event_id, story.locale));
    }
    case "calendar": return info("active", p.active_months || 1, `${label("competitions")} ${p.competitions}`);
    case "gains": case "averageGains": {
      const gains = gainRows(story, chapter), baseline = gainBaseline(gains);
      return info(chapter === "gains" ? "gained" : "averageGained", gains.length, label(baseline === "fromFirst" ? "fromFirst" : "before"));
    }
    case "consistency": return info("eligibleEvents", p.consistency.length, label("consistency"));
    case "singleNearPB": case "averageNearPB": return info(chapter, nearRows(p, chapter).length, "");
    case "placements": return info("placedEvents", p.placements.length, `${label("finals")} ${p.finals}${p.top_ten ? `  ·  TOP 10 × ${p.top_ten}` : ""}`);
    case "bestRanks": {
      const { scope, rank } = p.best_ranks![0];
      return { feature: scope, n: rank, detail: label(chapter), fixed: `#${rank.toLocaleString(story.locale)}` };
    }
    case "singleRecord": case "averageRecord": return info(chapter, recordFor(p, chapter).days, label("days"));
    case "highlights": return info("meetSolved", p.most_solved.solved, label("highlights"));
    case "podiums": return info("podiums", p.podiums, `${label("finals")} ${p.finals}`);
  }
}

export function drawChapter(c: Context, story: Story, chapter: Chapter, progress: number, time: number) {
  setTheme(c, story.theme);
  c.save();
  switch (chapter) {
    case "radar": drawRadar(c, story, progress, true); break;
    case "averageRadar": drawRadar(c, story, progress, true, "average"); break;
    case "map":
      if (story.map.points.length) drawMap(c, story.map, progress, time);
      else story.p.cities.slice(0, 6).forEach((city, i) => {
        text(c, cityName(city, story.locale), 30, 25 + 42 * i, 18);
        text(c, `× ${city.competitions}`, 450, 25 + 42 * i, 17, blue, 650, "right");
      });
      break;
    case "rate": drawRate(c, story, progress); break;
    case "favorites": drawEvents(c, story, progress); break;
    case "singlePB": case "averagePB": drawPBs(c, story, progress, chapter); break;
    case "history": case "averageHistory": drawHistory(c, story, progress, chapter); break;
    case "calendar": drawCalendar(c, story, progress); break;
    case "gains": case "averageGains": drawGains(c, story, progress, chapter); break;
    case "consistency": drawConsistency(c, story, progress); break;
    case "singleNearPB": case "averageNearPB": drawNearPBs(c, story, progress, chapter); break;
    case "placements": drawPlacements(c, story, progress); break;
    case "bestRanks": drawBestRanks(c, story, progress); break;
    case "singleRecord": case "averageRecord": drawRecords(c, story, progress, chapter); break;
    case "highlights": drawHighlights(c, story, progress); break;
    case "peers": drawPeers(c, story, progress, time); break;
    case "podiums": drawPodium(c, story, progress); break;
  }
  c.restore();
}

function headline(c: Context, s: Story, y: number, width = 355) {
  text(c, s.range, 32, y, 64, ink, 800, "left", width);
  text(c, storyTitle(s), 33, y + 66, 40, ink, 750, "left", width);
  text(c, s.name, 34, y + 126, 26, ink, 700, "left", 245);
  text(c, s.report.wca_id, 34, y + 159, 16, muted, 550);
}
function statRow(c: Context, { p, label }: Story, y: number, k: number, { left, width, height } = { left: 20, width: 500, height: 110 }) {
  panel(c, left, y, width, height);
  const cell = width / stats.length;
  stats.forEach((key, i) => {
    const x = Math.floor(left + (i + 0.5) * cell);
    text(c, count(key === "cities" ? p.city_count : p[key], k), x, y + height / 2 - 15, 32, ink, 750, "center", cell - 13);
    text(c, label(key), x, y + height / 2 + 23, 14, muted, 550, "center", cell - 12);
  });
}
function meetName(c: Context, name: string, x: number, y: number, align: CanvasTextAlign, width: number) {
  c.font = `650 17px ${chartFont(c, 17)}`;
  const words = name.trim().split(/\s+/);
  const lines = [words[0]];
  for (const word of words.slice(1)) {
    const next = `${lines.at(-1)} ${word}`;
    if (lines.length < 3 && c.measureText(next).width > width) lines.push(word);
    else lines[lines.length - 1] = next;
  }
  lines.forEach((line, i) => text(c, line, x, y + i * 21, 17, ink, 650, align, width));
}

function endpoints(c: Context, s: Story, y: number, progress = 1, canvasWidth = 540) {
  const inset = canvasWidth === 540 ? 20 : 32, width = canvasWidth - inset * 2;
  const left = inset + 25, right = canvasWidth - left, center = canvasWidth / 2;
  const t = palette(c);
  const stops = milestones(s, width - 36), single = stops.length === 1;
  const track = y + 75, sweep = 1.3 * clamp(progress);
  panel(c, inset, y, width, 167);
  if (!single) {
    const stroke = c.createLinearGradient(left, 0, right, 0);
    stroke.addColorStop(0, t.primary); stroke.addColorStop(0.5, `${t.muted}55`); stroke.addColorStop(1, t.second);
    box(c, left, track - 1, (right - left) * clamp(sweep), 2, 1, stroke);
    text(c, elapsedLabel(s), center, y + 23, 14, muted, 550, "center", 154);
  }
  stops.forEach((meet, i) => {
    const first = i === 0, last = i === stops.length - 1;
    const x = single ? center : first ? left : last ? right :
      center + (i - (stops.length - 1) / 2) * (width - 236) / (stops.length - 2);
    const k = ease((sweep - (single ? 0 : (x - left) / (right - left))) / 0.3);
    c.save(); c.globalAlpha *= k; c.translate(0, (1 - k) * 6);
    if (first || last) {
      const align = single ? "center" : first ? "left" : "right", edge = single ? center : first ? left - 7 : right + 7;
      text(c, s.label(first ? "first" : "last"), edge, y + 23, 14, muted, 550, align, 148);
      text(c, meet.date, edge, y + 49, 17, ink, 700, align, 98);
      dot(c, x, track, 9, `${first ? t.primary : t.second}44`); dot(c, x, track, 6, "white");
      dot(c, x, track, 5, first ? t.primary : t.second);
      meetName(c, meet.name, edge, y + 101, align, single ? width - 36 : width / 2 - 30);
    } else {
      text(c, meet.date, x, y + 50, 13, muted, 500, "center", 74);
      dot(c, x, track, 4.5, "white"); dot(c, x, track, 3.5, t.muted);
    }
    c.restore();
  });
}
function footer(c: Context, s: Story, y: number, width = 540) {
  text(c, `${s.label("asOf")} ${s.report.as_of}`, 32, y, 14, muted, 500, "left", 317);
  text(c, "cubing.pro", width - 32, y, 16, blue, 700, "right");
}

export function poster(s: Story) {
  // Stay below the 16-megapixel canvas limit even with every module enabled.
  const sections = chapters(s).map((chapter) => {
    const line = highlight(s, chapter);
    return { chapter, line, height: line ? 356 : 330 };
  });
  const copy = openingCopy(s);
  const illustrated = s.theme && s.theme !== "plain" && s.art?.hero;
  const banner = illustrated ? 180 : 0;
  const top = (copy ? 558 : 440) + banner;
  const gap = 14, end = sections.reduce((y, { height }) => y + height + gap, top);
  const canvas = document.createElement("canvas");
  const timeline = !s.settings?.hidden.includes("timeline"), height = end + (timeline ? 235 : 62);
  canvas.width = Math.min(1080, Math.floor(Math.sqrt(16_000_000 * 540 / height)));
  const scale = canvas.width / 540;
  canvas.height = Math.floor(height * scale);
  const c = canvas.getContext("2d")!;
  setTheme(c, s.theme);
  c.scale(scale, scale); wash(c, 540, height);
  if (illustrated) drawIllustration(c, s, 0, 6, 540, banner);
  c.save(); c.translate(0, banner);
  wordmark(c, 31, 33);
  headline(c, s, 111, 249);
  if (s.qr) {
    drawQR(c, s, 299, 40, 215);
    text(c, s.label("scan"), 406, 272, 14, blue, 600, "center", 212);
    if (copy) drawOpening(c, s.opening, 448, 353, 0.34, 0);
  } else drawOpening(c, s.opening, 396, 178, s.opening?.frames ? 0.68 : 0.87, 0);
  if (copy) {
    text(c, `${s.label("single")}   ·   ${copy.result}`, 34, 318, 21, ink, 700, "left", s.qr ? 338 : 466);
    text(c, `${copy.source.date}   ·   ${copy.source.name}`, 34, 351, 16, muted, 550, "left", s.qr ? 338 : 468);
    text(c, `${copy.origin}   ·   ${copy.note}`, 34, 379, 15, muted, 550, "left", s.qr ? 338 : 468);
  }
  c.restore();
  statRow(c, s, top - 131, 1);
  let y = top;
  for (const { chapter, line, height } of sections) {
    c.save(); c.translate(0, y);
    panel(c, 20, 0, 500, height);
    const { n, feature, detail } = chapterInfo(s, chapter);
    if (chapter === "bestRanks") text(c, detail, 270, 30, 22, ink, 700, "center", 452);
    else {
      text(c, `${feature}   ${count(n, 1)}`, 39, 30, 21, ink, 700, "left", 221);
      text(c, detail, 499, 30, 14, muted, 550, "right", 225);
    }
    if (line) text(c, line, 270, 334, 16, blue, 600, "center", 456);
    c.translate(30, 51); drawChapter(c, s, chapter, 1, 2.5); c.restore();
    y += height + gap;
  }
  if (timeline) endpoints(c, s, end);
  footer(c, s, height - 34);
  return canvas;
}

// Landscape has a narrower text column. Wrap explanations on word or CJK
// character boundaries, keeping dates and results intact.
function caption(c: Context, value: string, x: number, y: number, width: number) {
  if (!value) return;
  c.font = `600 18px ${chartFont(c, 18)}`;
  const measured = c.measureText(value).width;
  const parts = value.split(/\s+·\s+/);
  const splitAtDot = measured > width && parts.length === 2 && parts.every((part) => c.measureText(part).width <= width);
  const lines = splitAtDot ? parts : [];
  if (!splitAtDot) {
    // Balance short two-line captions, avoiding a final line of punctuation.
    const limit = measured > width && measured < 1.8 * width ? measured / 2 + 16 : width;
    let line = "";
    for (const token of value.split(/(\s+|[\u3040-\u9fff])/u)) {
      if (!token) continue;
      if (line && lines.length < 2 && !/^[\s，。！？、,.]/u.test(token) && c.measureText(line + token).width > limit) {
        lines.push(line); line = "";
      }
      line += token;
    }
    lines.push(line);
  }
  lines.forEach((line, i) => text(c, line.trim(), x, y + i * 25, 18, blue, 600, "left", width));
}

function openingScene(c: Context, s: Story, t: number, wide: boolean) {
  const copy = openingCopy(s);
  const title = `${s.range}   ${storyTitle(s)}`, player = `${s.name}    ·    ${s.report.wca_id}`;
  if (wide) {
    text(c, title, 32, 122, 50, ink, 750, "left", 492);
    text(c, player, 34, 183, 22, muted, 550, "left", 490);
    drawOpening(c, s.opening, 726, 196, 1.08, t);
    statRow(c, s, 360, t / 1.65, { left: 32, width: 896, height: 94 });
  } else {
    text(c, title, 270, 133, 43, ink, 750, "center", 474);
    text(c, player, 270, 192, 20, muted, 550, "center", 458);
    drawOpening(c, s.opening, 270, 411, 1.21, t);
    statRow(c, s, 735, t / 1.65);
  }
  if (copy) {
    const x = wide ? 34 : 270, y = wide ? 244 : 626, align = wide ? "left" : "center";
    text(c, `${s.label("single")}   ·   ${copy.result}`, x, y, 27, ink, 700, align, wide ? 490 : 464);
    text(c, `${copy.source.date}  ·  ${copy.source.name}`, x, y + 40, 16, muted, 550, align, wide ? 490 : 464);
    text(c, `${copy.origin}   ·   ${copy.note}`, x, y + 70, 16, muted, 550, align, wide ? 490 : 466);
  }
}

function closingScene(c: Context, s: Story, t: number, wide: boolean) {
  const id = `${s.report.wca_id}   ·   ${s.range}`, time = openingSeconds(s.opening) + t;
  const progress = (t - 0.32) / 1.78;
  const illustrated = s.theme && s.theme !== "plain" && s.art?.hero;
  if (wide) {
    if (illustrated) drawIllustration(c, s, 561, 65, 367, 201);
    else drawOpening(c, s.opening, 736, 164, 0.76, time);
    text(c, s.name, 32, 101, 39, ink, 750, "left", 512);
    text(c, id, 34, 146, 18, blue, 600);
    statRow(c, s, 177, 1, { left: 32, width: 516, height: 94 });
    endpoints(c, s, 287, progress, 960);
  } else {
    if (illustrated) drawIllustration(c, s, 0, 78, 540, 333);
    else drawOpening(c, s.opening, 270, 246, 1.05, time);
    text(c, s.name, 270, 450, 39, ink, 750, "center", 458);
    text(c, id, 270, 499, 18, blue, 600, "center");
    statRow(c, s, 546, 1); endpoints(c, s, 676, progress);
  }
}

function chapterScene(c: Context, s: Story, chapter: Chapter, index: number, t: number, wide: boolean) {
  const { n, feature, detail, fixed } = chapterInfo(s, chapter);
  const number = fixed ?? count(n, (t - 0.24) / 1.8), line = highlight(s, chapter);
  const progress = clamp((t - 0.36) / (chapter === "map" || chapter === "peers" ? 2.86 : 2.12));
  text(c, s.name, 32, wide ? 114 : 131, 24, ink, 700, "left", wide ? 214 : 320);
  text(c, s.report.wca_id, 33, wide ? 149 : 166, 16, muted, 550);
  text(c, String(index).padStart(2, "0"), wide ? 330 : 505, wide ? 128 : 140, 67, `${palette(c).muted}77`, 700, "right");
  if (wide) {
    text(c, number, 29, 250, 99, blue, 800, "left", 302);
    text(c, feature, 34, 330, 33, ink, 700, "left", 300);
    caption(c, line, 34, 381, 300);
    panel(c, 360, 78, 568, 376);
    c.save(); c.translate(380, 94); c.scale(1.1, 1.1);
  } else {
    text(c, number, 29, 296, 99, blue, 800, "left", 465);
    text(c, feature, 34, 385, 35, ink, 700, "left", 470);
    text(c, line, 34, 433, 19, blue, 600, "left", 470);
    panel(c, 16, 465, 508, 345);
    c.save(); c.translate(30, 481);
  }
  drawChapter(c, s, chapter, progress, t);
  c.restore();
  text(c, detail || s.label(chapter), wide ? 644 : 270, wide ? 421 : 777, 17, muted, 600, "center", wide ? 528 : 450);
}

// Preview and export sample the same timeline. Each aspect ratio has its own
// composition, keeping chart geometry and the puzzle projection undistorted.
export function frame(c: Context, s: Story, seconds: number) {
  const { key, index, total, t, length } = sceneAt(s, seconds);
  const wide = c.canvas.width > c.canvas.height;
  const width = wide ? 960 : 540, height = wide ? 540 : 960;
  const scale = c.canvas.width / width;
  setTheme(c, s.theme);
  c.save(); c.scale(scale, scale);
  wash(c, width, height); wordmark(c, 31, 33);
  text(c, `${s.range}    /    WCA`, width - 32, 45, 16, muted, 650, "right");
  footer(c, s, wide ? 505 : 918, width);
  const step = (width - 64) / total, track = wide ? 474 : 872;
  for (let i = 0; i < total; i++) {
    box(c, 32 + i * step, track, step - 4, 4, 2, `${palette(c).muted}55`);
    if (i <= index) box(c, 32 + i * step, track, (step - 4) * (i === index ? clamp(t / length) : 1), 4, 2, palette(c).primary);
  }
  const enter = index ? ease(t / 0.45) : 1;
  const exit = index === total - 1 ? 0 : clamp((t - length + 0.34) / 0.34) ** 2;
  c.globalAlpha = enter * (1 - exit);
  c.translate(0, (52 * (1 - enter) - 60 * exit) * (wide ? 0.5 : 1));
  if (key === "opening") openingScene(c, s, t, wide);
  else if (key === "timeline") closingScene(c, s, t, wide);
  else chapterScene(c, s, key, index, t, wide);
  c.restore();
}
