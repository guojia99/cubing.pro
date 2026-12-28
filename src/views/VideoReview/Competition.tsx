import { useEffect, useMemo, useState } from "react";
import { useI18n } from "@/contexts/I18nProvider";
import { formatRoundName } from "@/i18n/messages/domain";
import { getRoundSet, searchCompetitions, type CompetitionOption } from "@/services/cubing-pro/wca/scrambles";
import { cubeSize, rankScrambles, recommendation, type Candidate, type Range } from "./recognition";
import type { Translate } from "./stages";
import type { Observation } from "./vision";
import s from "./studio.module.css";

type Props = {
  tr: Translate;
  event: string;
  samples: Observation[];
  range: Range;
  confirm: (moves: string, name: string) => void;
  reset: () => void;
  seek: (time: number) => void;
};
export function Competition({ tr, event, samples, range, confirm, reset, seek }: Props) {
  const { locale } = useI18n();
  const [query, setQuery] = useState(""),
    [competition, setCompetition] = useState(""),
    [round, setRound] = useState("");
  const [options, setOptions] = useState<CompetitionOption[]>([]),
    [rounds, setRounds] = useState<string[]>([]),
    [candidates, setCandidates] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(false),
    [error, setError] = useState(false),
    [retry, setRetry] = useState(0);
  const [roundEvent, setRoundEvent] = useState(event);
  if (roundEvent !== event) {
    setRoundEvent(event);
    setRounds([]);
    setRound("");
    setCandidates([]);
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
            const data = await getRoundSet(competition, event, round, signal);
            if (signal.aborted) return;
            if (round) setCandidates(data.scrambles);
            else {
              setRounds(data.rounds);
              if (data.rounds.length === 1) setRound(data.rounds[0]);
            }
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
  }, [query, competition, event, round, retry]);
  const n = cubeSize(event);
  const matches = useMemo(
    () =>
      rankScrambles(
        n,
        candidates,
        samples,
        range.inspection,
        range.start > range.inspection ? range.start : Math.min(range.inspection + 15, range.end),
      ),
    [n, candidates, samples, range],
  );
  const best = recommendation(matches);
  const name = (c: Candidate) =>
    `${c.group || "–"} ${tr("组", "")} · ${c.extra ? tr("备用 ", "Extra ") : ""}#${c.number}`;
  function change(id: string) {
    reset();
    setRounds([]);
    setRound("");
    setCandidates([]);
    setCompetition(id);
    setError(false);
    setLoading(!!query.trim() && !!event);
  }
  return (
    <>
      <label>
        {tr("比赛", "Competition")}
        <input
          type="search"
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
      {options.length > 0 && !competition && (
        <div className={s.list}>
          {options.map((o) => (
            <button key={o.id} onClick={() => change(o.id)}>
              {o.name}
              <small>{o.id}</small>
            </button>
          ))}
        </div>
      )}
      {competition && (
        <div className={s.row}>
          <strong>{competition}</strong>
          <button
            onClick={() => {
              setQuery("");
              setOptions([]);
              change("");
              setLoading(false);
            }}
          >
            {tr("更换", "Change")}
          </button>
        </div>
      )}
      {rounds.length > 0 && (
        <label>
          {tr("轮次", "Round")}
          <select
            aria-label={tr("轮次", "Round")}
            value={round}
            onChange={(e) => {
              reset();
              setCandidates([]);
              setRound(e.target.value);
              setLoading(true);
            }}
          >
            <option value="" disabled>
              {tr("选择轮次", "Select a round")}
            </option>
            {rounds.map((r) => (
              <option key={r} value={r}>
                {formatRoundName(r, locale)} · {r}
              </option>
            ))}
          </select>
        </label>
      )}
      {loading ? (
        <small role="status">{tr("正在查询…", "Looking up…")}</small>
      ) : error ? (
        <div role="alert">
          {tr("查询失败，可以手动输入打乱。", "Lookup failed. You can enter a scramble below.")}{" "}
          <button onClick={() => setRetry(retry + 1)}>{tr("重试", "Retry")}</button>
        </div>
      ) : query.trim() && !options.length && !competition ? (
        <small>
          {tr("没有找到比赛，请尝试英文名或比赛 ID。", "No competition found. Try the English name or ID.")}
        </small>
      ) : competition && !event ? (
        <small>{tr("选择项目或导入视频以查看轮次。", "Choose an event or load a video to see rounds.")}</small>
      ) : competition && (!rounds.length || (round && !candidates.length)) ? (
        <small>{tr("该项目或轮次暂无已公开的打乱。", "No published scrambles for this event or round.")}</small>
      ) : null}
      {!!matches.length && (
        <>
          <div className={s.row}>
            <strong>
              {tr("全轮打乱", "All scrambles")} · {matches.length}
            </strong>
            <small>{tr("含备用", "Including extras")}</small>
          </div>
          {best ? (
            <div className={s.hint}>
              <strong>
                {tr("推荐", "Suggested")} · {name(best.candidate)} · {Math.round(best.score! * 100)}%
              </strong>
              <small>
                {best.frames}{" "}
                {tr("帧颜色匹配，分数仅反映可见面。", "matching frames. Scores cover visible stickers only.")}
              </small>
              <div className={s.row}>
                <button onClick={() => seek(best.bestTime!)}>{tr("查看匹配帧", "View frame")}</button>
                <button className={s.primary} onClick={() => confirm(best.candidate.moves, name(best.candidate))}>
                  {tr("确认打乱", "Confirm scramble")}
                </button>
              </div>
            </div>
          ) : (
            <small>
              {!n
                ? tr("异形项目请核对后选择。", "Verify non-cubic scrambles manually.")
                : !samples.length
                  ? tr("导入视频后自动比对。", "Load a video to compare.")
                  : tr("画面证据不足或有多个接近的结果，请核对。", "Weak or ambiguous match. Verify before selecting.")}
            </small>
          )}
          <details>
            <summary>
              {tr("查看全部候选", "Browse candidates")} ({matches.length})
            </summary>
            <div className={s.list}>
              {matches.map(({ candidate: c, score }, i) => (
                <button key={i} onClick={() => confirm(c.moves, name(c))}>
                  <strong>
                    {name(c)} {score === null ? "" : ` · ${Math.round(score * 100)}%`}
                  </strong>
                  <small>{c.moves}</small>
                </button>
              ))}
            </div>
          </details>
        </>
      )}
    </>
  );
}
