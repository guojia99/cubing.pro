"use client";

import { Alert, Button, ConfigProvider, Dropdown, Segmented, Select, Spin } from "antd";
import { isAxiosError } from "axios";
import { useRouter, useSearchParams } from "next/navigation";
import { WcaPlayerLink } from "@/components/Link/WcaLinks";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LuChartNoAxesColumn, LuChevronDown, LuCirclePlay, LuFilm, LuImageDown, LuMapPin, LuMonitor, LuRotateCcw, LuSmartphone, LuTrophy, LuUsersRound } from "react-icons/lu";
import { WcaPersonSearchSelect } from "@/components/admin/WcaPersonSearchSelect";
import { CubesCn } from "@/components/CubeIcon/cube";
import { useI18n } from "@/contexts/I18nProvider";
import { summaryLabels, type SummaryLabel } from "@/i18n/messages/wca-summary";
import { isRestrictedPlayer } from "@/services/cubing-pro/wca/player";
import { getPlayerSummary, periods, type PlayerSummary, type Period } from "@/services/cubing-pro/wca/summary";
import { formatWcaPersonName } from "../utils/personName";
import { normalizeWcaId } from "../utils/wcaIds";
import { formatRankingResult } from "../CustomRanking/ranking";
import { Animation, CoverArt, Preview, type VideoChoice } from "./Animation";
import { stats, type Story } from "./charts";
import { downloadStory } from "./export";
import { loadEventIcons, type Context } from "./draw";
import { MusicError } from "./music";
import { MusicPicker, useMusicPicker } from "./MusicPicker";
import { PeerChart } from "./PeerChart";
import { peerStats } from "./peers";
import { usePeerOrbs } from "./usePeerOrbs";
import { RadarChart } from "./RadarChart";
import { rankDescription } from "./ranks";
import { ResultDetails } from "./ResultDetails";
import { gainPercent, gainRows, gapLabel, historyOptions, nearRows, recordFor, resultKind, scores, selectHistory, type HistoryKey } from "./results";
import { radarAxes } from "./radar";
import { chooseOpening, diagramFrames, hasDiagrams, loadPuzzleRenderer, openingCopy, type Opening } from "./opening";
import { cityName, loadBoundaries, makeMap } from "./map";
import { chapterInfo, chapters, drawChapter, highlight, storyTitle, videoFormats, videoSizes, type Chapter, type VideoFormat } from "./story";
import { EventName } from "./eventName";
import { calendarMonths } from "./insights";
import { speedFor } from "./settings";
import { SettingsPanel, SpeedPicker, useSettings, type Preferences } from "./SettingsPanel";
import { Timeline } from "./Timeline";
import { Illustration, ShareCode, ThemePicker, useArtwork } from "./ThemePicker";
import { palettes, parseTheme, themeStyle, type Theme } from "./themes";
import { ShareGrid } from "./ShareGrid";
import "./summary.css";
import "./themes.css";

function Controls({ story, video, prefs }: { story: Story; video: VideoChoice; prefs: Preferences }) {
  const { label } = story;
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState<"image" | "video" | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<"exportError" | "musicError">();
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);
  useEffect(() => setError(undefined), [video.music.choice]);
  const blockVideo = !!busy || video.music.reading || !story.art;
  const start = async (kind: "image" | VideoFormat) => {
    if (current.current || (kind !== "image" && video.music.reading)) return;
    const task = new AbortController();
    current.current = task;
    setBusy(kind === "image" ? "image" : "video"); setError(undefined); setProgress(0);
    try { await downloadStory(story, kind, task.signal, setProgress, video.music.choice); }
    catch (cause) { if (!task.signal.aborted) setError(cause instanceof MusicError ? "musicError" : "exportError"); }
    finally { current.current = null; setBusy(null); }
  };
  return <div className="recap-tools"><div className="recap-actions">
    <SettingsPanel story={story} prefs={prefs} />
    <Button icon={<LuCirclePlay />} disabled={video.music.reading || !story.art} onClick={() => setPreview(true)}>{label("play")}</Button>
    <Button icon={<LuImageDown />} loading={busy === "image"} disabled={busy === "video" || !story.art} onClick={() => start("image")}>{label("poster")}</Button>
    <ShareGrid story={story} disabled={!!busy || !story.art} />
    {busy === "video" ? <Button onClick={() => current.current?.abort()}>{label("cancel")} · {progress}%</Button> :
      <Dropdown trigger={["click"]} disabled={blockVideo} placement="bottomRight" classNames={{ root: "recap-video-menu" }} menu={{
        selectable: true, selectedKeys: [video.format],
        items: videoFormats.map((key) => {
          const { width, height, ratio } = videoSizes[key];
          return {
            key, icon: key === "landscape" ? <LuMonitor /> : <LuSmartphone />,
            label: <div className="recap-video-option">
              <span>{label(key)} {ratio}{key === "portrait" && ` · ${label("phone")}`}</span>
              <small>{width} × {height}</small>
            </div>,
            onClick: () => { video.onChange(key); void start(key); },
          };
        }),
      }}>
        <Button type="primary" disabled={blockVideo} icon={<LuFilm />}>{label("video")} <LuChevronDown /></Button>
      </Dropdown>}
    <MusicPicker label={label} music={video.music} disabled={busy === "video"} />
    {error && <Alert type="error" role="alert" title={label(error)} />}
    {preview && <Preview story={story} video={video} close={() => setPreview(false)} />}
  </div>{story.qr && <ShareCode story={story} />}</div>;
}

type SelectEvent = (key: HistoryKey, id: string) => void;

function Card({ story, chapter, selectEvent, orbs, prefs }: {
  story: Story; chapter: Chapter; selectEvent: SelectEvent; prefs: Preferences; orbs?: ReturnType<typeof usePeerOrbs>;
}) {
  const speed = speedFor(prefs.settings, chapter);
  const [replay, setReplay] = useState(0);
  const { label, p, locale } = story;
  const { n, feature, detail } = chapterInfo(story, chapter);
  const icon = chapter === "map" ? <LuMapPin /> : chapter === "peers" ? <LuUsersRound /> :
    chapter === "bestRanks" ? <LuTrophy /> : <LuChartNoAxesColumn />;
  const peers = chapter === "peers", map = chapter === "map", calendar = chapter === "calendar";
  const line = highlight(story, chapter);
  const history = chapter === "history" || chapter === "averageHistory" ? chapter : undefined;
  const record = chapter === "singleRecord" || chapter === "averageRecord" ? recordFor(p, chapter) : undefined;
  const description = chapter === "singlePB" || chapter === "averagePB" ? p.trend.map((v) =>
    `${v.label} · ${v[chapter === "singlePB" ? "single_pbs" : "average_pbs"]}`).join(", ") :
    calendar ? calendarMonths(p).join(", ") :
    chapter === "gains" || chapter === "averageGains" ? gainRows(story, chapter).map((g) => `${CubesCn(g.event_id, locale)} ${gainPercent(g.percent)}`).join(", ") :
    history ? scores(story[history]!, resultKind(history)).points.map((v) => `${v.date} ${formatRankingResult(v.best, story[history]!.event_id, resultKind(history))}`).join(", ") :
    chapter === "consistency" ? p.consistency.map((v) => `${CubesCn(v.event_id, locale)} ${v.near_best}/${v.rounds} · ${v.percent}%`).join(", ") :
    chapter === "singleNearPB" || chapter === "averageNearPB" ? nearRows(p, chapter).map((v) => `${CubesCn(v.event_id, locale)} ${label(v.kind)} ${gapLabel(story, v)}`).join(", ") :
    chapter === "placements" ? p.placements.map((v) => `${CubesCn(v.event_id, locale)} #${v.place}`).join(", ") :
    chapter === "bestRanks" ? rankDescription(story) :
    record ? `${CubesCn(record.event_id, locale)} · ${label("elapsed", record.days)}` :
    chapter === "rate" ? `${p.success_rate}% · ${p.dnf} DNF · ${p.dns} DNS` :
    chapter === "podiums" ? p.medals.join(" / ") : detail;
  const paint = useCallback((c: Context, k: number, t: number) => {
    drawChapter(c, story, chapter, k, t);
  }, [story, chapter]);
  return <section className={`recap-card recap-${chapter}`}>
    <div className="recap-card-head">
      <h2>{icon}{label(chapter)}</h2>
      <div className="recap-chart-actions">
        {peers && orbs && <Button size="small" loading={orbs.loading} type={orbs.draw ? "default" : "text"}
          aria-pressed={!!orbs.draw} aria-label={`${label("peers")} ${label("orbs")}`} onClick={orbs.toggle}>{label("orbs")}</Button>}
        <Button size="small" type="text" icon={<LuRotateCcw />} onClick={() => setReplay((v) => v + 1)}
          aria-label={label(map ? "relight" : peers ? "regroup" : "replay")} title={label("replay")} />
        <SpeedPicker scene={chapter} prefs={prefs} label={label} />
      </div>
    </div>
    {chapter !== "bestRanks" && <div className="recap-feature">
      <strong>{n.toLocaleString(locale)}</strong>{record ? label("days") : feature}
      {peers && <span className="recap-peer-stats">{peerStats(story).map(item => <span key={item}>{item}</span>)}</span>}
      {history ? <Select aria-label={label(history)} value={story[history]!.event_id} onChange={(value) => selectEvent(history, value)}
        options={historyOptions(p.events, resultKind(history)).map(({ event_id }) => ({ value: event_id, label: <EventName id={event_id} locale={locale} /> }))} /> :
        !peers && !record && detail && detail !== label(chapter) && <span>{detail}</span>}
    </div>}
    <div className="recap-figure">
      {peers ? <PeerChart story={story} speed={speed} replay={replay} onBackground={orbs?.setBackground} /> :
        <Animation key={replay} replay={replay > 0} label={`${label(chapter)} · ${description}`} seconds={map ? 3.75 : calendar ? 2.4 : 1.45}
          speed={speed} paint={paint} />}
    </div>
    {line && <p className="recap-highlight">
      {chapter === "favorites" && p.debuts.length <= 3 ? <>{label("debuts")} · {p.debuts.map((id) =>
        <EventName key={id} id={id} locale={locale} />)}</> : line}
    </p>}
    {map && <details className="recap-list">
      <summary>{label("cities")} · {p.city_count}<LuChevronDown /></summary>
      <div className="recap-city-list">{p.cities.map((city) => <span key={`${city.country}/${city.city}`} title={`${city.city} · ${city.first_date}`}>
        {cityName(city, locale)}{city.new && " ✦"} <b>× {city.competitions}</b>
      </span>)}</div>
    </details>}
    {calendar && p.competitions > 1 && <div className="recap-dates"><span>{p.first.date}</span><i /><span>{p.last.date}</span></div>}
    <ResultDetails story={story} chapter={chapter} />
  </section>;
}

type PickOpening = (event: string, group?: string) => void;

function OpeningPicker({ story, pick }: { story: Story; pick: PickOpening }) {
  const { opening, label, p, locale } = story;
  if (!opening) return null;
  const { event, moves, group, candidate } = opening;
  const { origin, note, source } = openingCopy(story)!;
  return <section className="recap-opening">
    <div className="recap-options">
      <strong>{label("opening")}</strong>
      <Select aria-label={label("opening")} value={event.event_id} onChange={(id) => pick(id)}
        options={p.events.filter((e) => e.source).map((e) => ({ value: e.event_id,
          label: <><EventName id={e.event_id} locale={locale} /> · {formatRankingResult(e.best, e.event_id, "single")}</> }))} />
      {candidate && <Select aria-label={label("group")} value={group} onSelect={(g) => pick(event.event_id, g)}
        options={source.scrambles.map((s) => ({ value: s.group, label: `${label("group")} ${s.group}` }))} />}
    </div>
    <p>{label("single")} · {source.date} · {source.name}</p>
    <div className="recap-source"><span>{origin} · {note}</span>{candidate && <span>{label("chooseGroup")}</span>}</div>
    {moves && <details><summary>{label("scramble")}</summary><code>{moves}</code></details>}
  </section>;
}

function Summary({ story: base, pick, video, orbs, prefs }: {
  story: Story; pick: PickOpening; video: VideoChoice; prefs: Preferences; orbs: ReturnType<typeof usePeerOrbs>;
}) {
  const [selected, setSelected] = useState<Partial<Record<HistoryKey, string>>>({});
  const selectEvent: SelectEvent = (key, id) => setSelected((prev) => ({ ...prev, [key]: id }));
  const { name, range, label, p, report } = base;
  const peerStory = useMemo(() => ({ ...base, drawOrbs: orbs.draw, peerBackground: orbs.background }), [base, orbs.draw, orbs.background]);
  const results = useMemo(() => {
    const preferred = base.opening?.event.event_id;
    return { ...peerStory, history: selectHistory(p.events, "single", selected.history ?? preferred),
      averageHistory: selectHistory(p.events, "average", selected.averageHistory ?? preferred) };
  }, [base, peerStory, p, selected]);
  const story = useMemo(() => ({ ...results, settings: prefs.settings }), [results, prefs.settings]);
  const list = chapters(story);
  const custom = story.theme !== "plain";
  const title = storyTitle(story);
  return <>
    <header className="recap-cover">
      {custom && <Illustration story={story} />}
      <div className="recap-copy">
        {custom && <div className="recap-imprint">{"CubingPro"} <i /> {"WCA"}</div>}
        <WcaPlayerLink wcaId={report.wca_id} className="recap-person">{name} <span>{report.wca_id}</span></WcaPlayerLink>
        <h1><strong className={p.years > 1 ? "recap-range" : undefined}>{range}</strong> <span>{title}</span></h1>
      </div>
      {!custom && <CoverArt key={story.opening?.group} story={story} />}
      {p.competitions > 0 && <SpeedPicker scene="opening" prefs={prefs} label={label} />}
      <dl className="recap-stats">{stats.map((key) => <div key={key}>
        <dt>{label(key)}</dt><dd>{(key === "cities" ? p.city_count : p[key]).toLocaleString(story.locale)}</dd>
      </div>)}</dl>
    </header>
    {p.competitions > 0 ? <>
      <Controls story={story} video={video} prefs={prefs} />
      <div className="recap-setup">
        <OpeningPicker story={story} pick={pick} />
        {custom && story.opening && <CoverArt key={story.opening.group} story={story} />}
      </div>
      <div className="recap-grid">
        {list.map((chapter) => chapter === "radar" || chapter === "averageRadar" ? <RadarChart key={chapter} chapter={chapter} story={base} prefs={prefs} /> :
          <Card key={chapter} chapter={chapter} selectEvent={selectEvent} orbs={orbs} prefs={prefs}
            story={chapter === "peers" ? peerStory : chapter === "history" || chapter === "averageHistory" ? results : base} />)}
      </div>
      {!prefs.settings.hidden.includes("timeline") && <Timeline story={story} prefs={prefs} />}
    </> : <p className="recap-state">{label("empty")}</p>}
    <footer>{label("asOf")} {report.as_of}</footer>
  </>;
}

export function WcaSummaryView() {
  // One exported HTML page serves every player, year and period. Only read
  // these browser-specific values when the static shell has hydrated.
  const id = normalizeWcaId(useSearchParams()?.get("id"));
  const hidden = isRestrictedPlayer(id);
  const [webGL, setWebGL] = useState<boolean>();
  useEffect(() => {
    if (hidden) {
      window.location.replace("/404/");
      return;
    }
    return loadPuzzleRenderer(setWebGL);
  }, [hidden]);
  if (hidden) return null;
  return webGL !== undefined ? <ConfigProvider select={{ classNames: { popup: { root: "recap-select-popup" } } }}><SummaryPage id={id} webGL={webGL} /></ConfigProvider> : <div className="recap-state"><Spin size="large" /></div>;
}

function SummaryPage({ id, webGL }: { id: string; webGL: boolean }) {
  const router = useRouter(), params = useSearchParams();
  const { locale } = useI18n();
  const label = useMemo(() => summaryLabels(locale), [locale]);
  const now = new Date().getFullYear();
  const requestedId = params?.get("id");
  const requestedYear = Number(params?.get("year"));
  const year = Number.isInteger(requestedYear) && requestedYear >= 1982 && requestedYear <= now ? requestedYear : now;
  const span = periods.find((y) => String(y) === params?.get("span")) ?? 1;
  const [format, setFormat] = useState<VideoFormat>(() => window.matchMedia("(max-width: 740px)").matches ? "portrait" : "landscape");
  const prefs = useSettings();
  const theme = parseTheme(params?.get("theme")), qr = params?.get("qr") !== "0";
  const art = useArtwork(theme);
  const music = useMusicPicker(theme);
  const orbs = usePeerOrbs();
  const [report, setReport] = useState<PlayerSummary>();
  const [geo, setGeo] = useState<Awaited<ReturnType<typeof loadBoundaries>>>();
  const [failure, setFailure] = useState<SummaryLabel>();
  const [retry, setRetry] = useState(0);
  const requestedEvent = params?.get("event") ?? null, group = params?.get("group") ?? null;
  const styleParams = (search: URLSearchParams, key = theme, show = qr) => {
    if (key !== "plain") search.set("theme", key);
    else search.delete("theme");
    if (!show) search.set("qr", "0");
    else search.delete("qr");
    return `/wca/summary/?${search}`;
  };
  const customize = (key: Theme, show: boolean) => {
    router.replace(styleParams(new URLSearchParams(params?.toString()), key, show), { scroll: false });
  };
  const pick: PickOpening = (event, set) => {
    const search = new URLSearchParams({ id, year: String(year), span: String(span), event });
    if (set) search.set("group", set);
    router.replace(styleParams(search), { scroll: false });
  };
  const change = (person: string, end: number, years: Period) => {
    const search = new URLSearchParams({ year: String(end), span: String(years) });
    if (person) search.set("id", person);
    if (person === id && requestedEvent) search.set("event", requestedEvent);
    router.push(styleParams(search), { scroll: false });
  };
  useEffect(() => {
    setFailure(undefined);
    setReport(undefined);
    if (!id) return;
    const request = new AbortController();
    Promise.all([loadBoundaries(), loadEventIcons()]).then(([data]) => {
      if (!request.signal.aborted) setGeo(data);
    });
    getPlayerSummary(id, year, request.signal).then((data) => {
      if (!request.signal.aborted) setReport(data);
    }).catch((err) => {
      if (!request.signal.aborted) setFailure(isAxiosError(err) && [400, 404].includes(err.response?.status ?? 0) ? "missing" : "failed");
    });
    return () => request.abort();
  }, [id, year, retry]);
  const active = report?.wca_id === id && report.year === year;
  const p = active ? report.periods.find((p) => (p.career ? "all" : p.years) === span) : undefined;
  const error = failure ?? (active && !p ? "failed" : undefined);
  const base = useMemo<Story | null>(() => {
    if (!report || !p || !geo) return null;
    return { report, p, label, locale, name: formatWcaPersonName(report.name),
      radar: radarAxes(p.events, locale), averageRadar: radarAxes(p.events, locale, "average"),
      range: p.start_year === year ? String(year) : `${p.start_year}–${year}`, map: makeMap(p.cities, locale, geo, theme) };
  }, [label, locale, year, p, report, geo, theme]);
  const opening = useMemo(() => p && chooseOpening(p.events, requestedEvent, group, webGL), [p, requestedEvent, group, webGL]);
  const [prepared, setPrepared] = useState<Opening>();
  useEffect(() => {
    if (!opening || !hasDiagrams(opening)) return;
    let current = true;
    diagramFrames(opening).then((frames) => { if (current) setPrepared({ ...opening, frames }); })
      .catch(() => { if (current) setPrepared(opening); });
    return () => { current = false; };
  }, [opening]);
  const story = useMemo<Story | null>(() => {
    if (!base) return null;
    const styled = { ...base, theme, qr, art };
    if (!opening) return styled;
    if (!hasDiagrams(opening)) return { ...styled, opening };
    if (prepared?.event !== opening.event || prepared.group !== opening.group || prepared.selected !== opening.selected) return null;
    return { ...styled, opening: prepared };
  }, [base, opening, prepared, theme, qr, art]);
  const first = report?.wca_id === id ? Math.min(year, report.first_year) : 1982;
  const colors = palettes[theme];
  const ui = theme === "plain" ? undefined : { token: {
    fontFamily: colors.font, colorPrimary: colors.primary, colorText: colors.ink, colorTextSecondary: colors.muted,
    colorBgContainer: colors.card, colorBgElevated: colors.card, colorBorder: `${colors.muted}88`,
    colorTextLightSolid: colors.card, colorFillSecondary: `${colors.muted}24`, colorFillTertiary: `${colors.muted}16`,
    colorPrimaryBg: `${colors.primary}22`, borderRadius: theme === "doodle" ? 12 : theme === "ink" ? 4 : 0,
  } };
  return <ConfigProvider theme={ui}><div className="wca-recap" data-theme={theme} style={themeStyle(theme)}>
    <div className="recap-filter">
      <div className="recap-search">
        <WcaPersonSearchSelect key={id}
          selected={id ? { wca_id: id, name: report?.wca_id === id ? report.name : undefined } : undefined}
          onSelect={(person) => change(person.wca_id, year, span)} />
      </div>
      <Select aria-label={label("year")} value={year} onChange={(value) => change(id, value, span)}
        options={Array.from({ length: now - first + 1 }, (_, i) => ({ value: now - i, label: String(now - i) }))} />
      <Segmented<Period> value={span} onChange={(value) => change(id, year, value)} options={periods.map((value) => ({
        value, label: value === "all" ? label("all") : label(value === 1 ? "one" : "years", value),
      }))} />
    </div>
    {id && !error && <ThemePicker label={label} theme={theme} qr={qr} change={customize} />}
    {!id ? <header className="recap-cover recap-welcome">
      <div className="recap-copy"><h1><strong>{year}</strong> {label(span === "all" ? "career" : span === 1 ? "annual" : "recap")}</h1><p>{label(requestedId?.trim() ? "missing" : "welcome")}</p></div>
      <CoverArt />
    </header> : error ? <Alert type="error" title={label(error)} action={<Button onClick={() => setRetry(retry + 1)}>{label("retry")}</Button>} /> :
      story ? <Summary orbs={orbs} prefs={prefs} key={`${id}-${year}-${span}-${story.opening?.event.event_id}`} story={story} pick={pick}
        video={{ format, onChange: setFormat, music }} /> : <div className="recap-state"><Spin size="large" /></div>}
  </div></ConfigProvider>;
}
