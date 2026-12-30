import { useEffect, useMemo, useRef, useState } from "react";
import { LuChevronRight, LuListFilter, LuScanSearch, LuTrophy, LuX } from "react-icons/lu";
import { CubesCn } from "@/components/CubeIcon/cube";
import { useI18n } from "@/contexts/I18nProvider";
import { formatRoundName } from "@/i18n/messages/domain";
import { getRoundSet, searchCompetitions, type CompetitionOption } from "@/services/cubing-pro/wca/scrambles";
import { reviewFormats } from "./measurements";
import { scanMode, inspectionEnd, indexScrambles, recommendation, type Candidate, type Range } from "./recognition";
import type { Translate } from "./stages";
import type { Observation } from "./vision";
import s from "./studio.module.css";

type Props = {
  tr: Translate;
  event: string;
  samples: Observation[];
  range: Range;
  recovered?: number[];
  confirm: (moves: string, name: string) => boolean;
  progress: number | null;
  scanVideo: () => void;
  pause: () => void;
  seek: (time: number) => void;
  duration: number;
  selectInspection?: (selected: Range, pendingStart: boolean) => void;
};
export function Competition({ tr, event, samples, range, recovered, confirm, progress, scanVideo, pause, seek, duration, selectInspection }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [invalid, setInvalid] = useState(false);
  const { locale } = useI18n();
  const { decimal, seconds } = reviewFormats(locale);
  const [query, setQuery] = useState(""),
    [competition, setCompetition] = useState(""),
    [round, setRound] = useState("");
  const [options, setOptions] = useState<CompetitionOption[]>([]),
    [rounds, setRounds] = useState<string[]>([]),
    [pool, setPool] = useState<Candidate[]>([]),
    [missing, setMissing] = useState<string[]>([]);
  const [loading, setLoading] = useState(false),
    [error, setError] = useState(false),
    [retry, setRetry] = useState(0);
  const [roundEvent, setRoundEvent] = useState(event);
  if (roundEvent !== event) {
    setRoundEvent(event);
    setRounds([]);
    setRound("");
    setPool([]);
    setMissing([]);
    setError(false);
    setLoading(!!competition && !!event);
  }
  useEffect(() => {
    if (!query.trim() || (competition && !event)) return;
    const controller = new AbortController(),
      { signal } = controller;
    const timer = setTimeout(
      async () => {
        setLoading(true);
        setError(false);
        try {
          if (competition) {
            const { rounds } = await getRoundSet(competition, event, "", signal);
            if (signal.aborted) return;
            const results = await Promise.allSettled(rounds.map((id) => getRoundSet(competition, event, id, signal)));
            if (signal.aborted) return;
            setRounds(rounds);
            setRound((prev) => rounds.includes(prev) ? prev : "");
            setMissing(rounds.filter((_, i) => results[i].status === "rejected"));
            setPool(results.flatMap((result) => result.status === "fulfilled"
              ? result.value.scrambles.map((c) => ({ ...c, round: result.value.round })) : []));
          } else {
            const rows = await searchCompetitions(query.trim(), signal);
            if (signal.aborted) return;
            setOptions(rows);
            const exact = rows.find((row) => row.id.toLowerCase() === query.trim().toLowerCase());
            if (exact) setCompetition(exact.id);
          }
        } catch {
          if (!signal.aborted) setError(true);
        } finally {
          if (!signal.aborted) setLoading(false);
        }
      },
      competition ? 0 : 320,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, competition, event, retry]);
  const incomplete = round ? missing.includes(round) : missing.length > 0;
  const candidates = useMemo(() => {
    if (incomplete || error || loading) return [];
    return round ? pool.filter((c) => c.round === round) : pool;
  }, [incomplete, error, loading, round, pool]);
  const n = scanMode(event);
  const index = useMemo(() => indexScrambles(n, candidates, samples), [n, candidates, samples]);
  const inspections = useMemo(() => index.inspections(), [index]);
  const matches = useMemo(() => index.rank(range.inspection, inspectionEnd(n, range), recovered), [index, range, n, recovered]);
  const best = recommendation(matches);
  const exact = matches.filter((m) => m.exact).length;
  const name = (c: Candidate) =>
    (!round && c.round ? `${formatRoundName(c.round, locale)} (${c.round}) · ` : "") +
    `${c.group || "–"} ${tr("组", "")} · ${c.extra ? tr("备用 ", "Extra ") : ""}#${c.number}`;
  function change(id: string) {
    setInvalid(false);
    setRounds([]);
    setRound("");
    setPool([]);
    setMissing([]);
    setCompetition(id);
    setError(false);
    setLoading(!!id && !!event);
  }
  function choose(c: Candidate) {
    const suffix = round ? ` · ${formatRoundName(round, locale)} (${round})` : "";
    if (!confirm(c.moves, name(c) + suffix)) return setInvalid(true);
    dialog.current?.close();
  }
  function viewFrame(time: number) {
    dialog.current?.close();
    seek(time);
  }
  const title = tr("选择比赛打乱", "Choose a competition scramble");
  return (
    <>
      <button
        className={s.competitionButton}
        aria-haspopup="dialog"
        onClick={() => {
          pause();
          setInvalid(false);
          dialog.current?.showModal();
          if (!competition) search.current?.focus();
        }}
      >
        <LuTrophy aria-hidden /> {title} <LuChevronRight aria-hidden />
      </button>
      <dialog className={s.competitionDialog} ref={dialog} aria-label={title}>
        <div className={s.competitionHeader}>
          <h2>{title}</h2>
          {event && <small>{CubesCn(event, locale)}</small>}
          <button aria-label={tr("关闭", "Close")} onClick={() => dialog.current?.close()}><LuX aria-hidden /></button>
        </div>
        <div className={s.competitionBody}>
          {!competition ? (
            <>
              <label>
                {tr("比赛", "Competition")}
                <input
                  type="search"
                  ref={search}
                  placeholder={tr("搜索比赛名、城市或 WCA 比赛 ID", "Competition, city or WCA competition ID")}
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setOptions([]);
                    change("");
                    setLoading(!!e.target.value.trim());
                  }}
                />
              </label>
              {!query.trim() && <small>{tr(
                "选择比赛后，将比对本项目所有已公开的打乱，包括备用打乱。",
                "Compare all published scrambles for this event, including extras.",
              )}</small>}
              {!!options.length && (
                <div className={s.list}>
                  {options.map((o) => (
                    <button key={o.id} onClick={() => change(o.id)}>
                      {o.name}<small>{o.id}</small>
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className={s.row}>
              <strong>{competition}</strong>
              <button onClick={() => {
                setQuery("");
                setOptions([]);
                change("");
                requestAnimationFrame(() => search.current?.focus());
              }}>{tr("更换", "Change")}</button>
            </div>
          )}
          {rounds.length > 0 && (
            <div className={s.rounds} role="group" aria-label={tr("轮次", "Round")}>
              <LuListFilter aria-hidden />
              {["", ...rounds].map((id) => (
                <button key={id} data-round={id} aria-pressed={round === id} onClick={() => {
                  setRound(id);
                  setInvalid(false);
                }}>
                  {id ? formatRoundName(id, locale) : tr("全部轮次", "All rounds")}
                  {missing.includes(id) ? " · !" : ` · ${id ? pool.filter((c) => c.round === id).length : pool.length}`}
                </button>
              ))}
            </div>
          )}
          {loading ? (
            <small role="status">{tr("正在查询…", "Looking up…")}</small>
          ) : error || incomplete ? (
            <div role="alert">
              {incomplete ? tr("轮次数据不完整，已暂停匹配。", "Incomplete rounds. Matching paused.") : tr("查询失败，可以手动输入打乱。", "Lookup failed. You can enter a scramble manually.")} {" "}
              <button onClick={() => setRetry(retry + 1)}>{tr("重试", "Retry")}</button>
            </div>
          ) : query.trim() && !options.length && !competition ? (
            <small>{tr("没有找到比赛，请尝试英文名或比赛 ID。", "No competition found. Try the English name or ID.")}</small>
          ) : competition && !event ? (
            <small>{tr("选择项目后可查看轮次。", "Choose an event to see rounds.")}</small>
          ) : competition && (!rounds.length || !candidates.length) ? (
            <small>{tr("该项目或轮次暂无已公开的打乱。", "No published scrambles for this event or round.")}</small>
          ) : null}
          {!!matches.length && (
            <>
              {selectInspection && inspections.length > 1 && (
                <details>
                  <summary>{tr("合辑中的观察片段", "Inspections in this video")} ({inspections.length})</summary>
                  <small>{tr(
                    "仅列出能唯一匹配的片段。选取后请核对计时起止点，再确认打乱。",
                    "Only unique matches are listed. Check the start and stop times before confirming.",
                  )}</small>
                  <div className={s.list}>
                    {inspections.map((group) => (
                      <button key={group.inspection} onClick={() => {
                        const selected = index.selectInspection(group, duration);
                        selectInspection(selected.range, selected.pendingStart);
                        viewFrame(selected.time);
                      }}>
                        <strong>{name(group.candidate)}</strong>
                        <small>{decimal(group.inspection)} – {seconds(group.start)}</small>
                      </button>
                    ))}
                  </div>
                </details>
              )}
              <div className={s.hint} role="status">
                {progress !== null ? (
                  <>
                    <strong>{tr("分析画面", "Analyzing video")} · {progress}%</strong>
                    <progress max={100} value={progress} />
                  </>
                ) : best ? (
                  <>
                    <div className={s.row}>
                      <strong>{tr("推荐", "Suggested")} · {name(best.candidate)}</strong>
                      {best.confidence != null && <b>{tr("匹配置信度", "Match confidence")} {best.confidence}%</b>}
                    </div>
                    {best.exact ? <small>{tr("起手前六面配色完全一致。", "All six pre-solve faces agree.")}</small> : <small>
                      {best.frames} {best.partial
                        ? tr("帧支持此候选，部分色格未能核对，请确认。", "frames support this candidate. Some stickers are unverified. Please confirm.")
                        : tr("帧与打乱初态一致，请确认。", "frames agree with the initial state. Please confirm.")}
                    </small>}
                    <div className={s.row}>
                      {best.bestTime != null && <button onClick={() => viewFrame(best.bestTime!)}>{tr("查看匹配帧", "View frame")}</button>}
                      <button className={s.primary} onClick={() => choose(best.candidate)}>{tr("确认打乱", "Confirm scramble")}</button>
                    </div>
                  </>
                ) : recovered ? (
                  <small>{exact
                    ? `${tr("相同初态的候选", "Candidates with identical states")} · ${exact} · ${tr("无法唯一区分", "Ambiguous")}`
                    : tr("没有与六面配色一致的打乱。", "No scramble matches all six faces.")}</small>
                ) : !samples.length ? (
                  <div className={s.row}>
                    <strong>{tr("直接选择，或分析观察阶段后比对", "Pick manually or compare inspection frames")}</strong>
                    <button className={s.primary} onClick={scanVideo}><LuScanSearch aria-hidden />{tr("用视频匹配打乱", "Match from video")}</button>
                  </div>
                ) : <small>{tr("无法唯一识别打乱，请核对。", "Weak or ambiguous match. Verify before selecting.")}</small>}
              </div>
              {invalid && <small role="alert">{tr("打乱无效，请核对项目或选择其他候选。", "Invalid scramble. Check the event or choose another candidate.")}</small>}
              <div>
                <div className={s.row}>
                  <strong>{round ? tr("全轮打乱", "Round scrambles") : tr("全部轮次打乱", "All rounds")} · {matches.length}</strong>
                  <small>{tr("含备用", "Including extras")}</small>
                </div>
                {!!samples.length && <small>{tr(
                  "置信度根据观察阶段的可见色格和支持帧计算，不是统计概率。",
                  "Confidence reflects visible stickers and supporting inspection frames, not a statistical probability.",
                )}</small>}
              </div>
              <div className={`${s.list} ${s.candidates}`} key={round} aria-label={tr("打乱候选", "Scramble candidates")}>
                {matches.map(({ candidate: c, frames, confidence, exact }, i) => (
                  <button key={i} data-confidence={confidence} onClick={() => choose(c)}>
                    <span>
                      <strong>{name(c)}{exact ? tr(" · 六面一致", " · Exact state") : ""}</strong>
                      <small>{c.moves}</small>
                    </span>
                    {!!samples.length && (confidence == null ? (
                      <small>{tr("证据不足", "Insufficient evidence")}</small>
                    ) : (
                      <span className={s.matchScore}>
                        <b>{confidence}%</b>
                        <span aria-hidden><span style={{ width: `${confidence}%` }} /></span>
                        <small>{frames} {tr("帧支持", "supporting frames")}</small>
                      </span>
                    ))}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
