import { memo, useState } from "react";
import { useI18n } from "@/contexts/I18nProvider";
import { reviewFormats } from "./measurements";
import { stageLabel, stages, type Stage, type Marker, type Note, type Translate } from "./stages";
import { cubeSize, type Range, type TimedMove } from "./recognition";
import { byTime, parseMoves } from "./project";
import s from "./studio.module.css";

type Props = {
  event: string;
  tr: Translate;
  time: number;
  range: Range;
  pendingStart: boolean;
  duration: number;
  seek: (t: number) => void;
  setRange: (range: Range, key: keyof Range) => void;
  resetRange: () => void;
  markers: Marker[];
  setMarkers: (markers: Marker[] | null) => void;
  moves: TimedMove[];
  setMoves: (moves: TimedMove[] | null) => boolean;
  notes: Note[];
  setNotes: (notes: Note[]) => void;
  confirmed: boolean;
  auto: boolean;
  resume?: () => TimedMove[];
};
export function Timeline({
  event,
  tr,
  time,
  range,
  pendingStart,
  duration,
  seek,
  setRange,
  resetRange,
  markers,
  setMarkers,
  moves,
  setMoves,
  notes,
  setNotes,
  confirmed,
  auto,
  resume,
}: Props) {
  const options = stages(event);
  const [stage, setStage] = useState<Stage>(options[0]);
  const [move, setMove] = useState(""),
    [note, setNote] = useState(""),
    [bulk, setBulk] = useState(""),
    [invalid, setInvalid] = useState(false);
  const pin = (key: keyof Range, value: number) => {
    const next = { ...range, [key]: Math.min(duration, Math.max(0, value)) };
    if (key === "inspection") next.start = Math.max(next.start, next.inspection);
    if (key === "start") next.inspection = Math.min(next.inspection, next.start);
    if (key === "end" && pendingStart && next.end <= next.start) next.start = next.inspection;
    if (next.start < next.end) setRange(next, key);
  };
  function record(batch: boolean) {
    try {
      const entries = batch
        ? bulk
            .trim()
            .split(/\n/)
            .filter((line) => line.trim())
            .map((line) => {
              const found = /^\s*(\d+(?:\.\d+)?)\s+(.+)$/.exec(line);
              if (!found) throw Error();
              return { time: Number(found[1]), move: found[2] };
            })
        : [...moves.filter((m) => Math.abs(m.time - time) > 0.001), { time, move }];
      const sorted = parseMoves(event, entries, range);
      if (!sorted.length || !setMoves(sorted)) throw Error();
      setMove("");
      setInvalid(false);
    } catch {
      setInvalid(true);
    }
  }
  return (
    <section className={s.card}>
      <div className={s.row}>
        <h2>{tr("时间轴与标注", "Timeline & annotations")}</h2>
        <button onClick={resetRange}>{tr("重估区间", "Estimate timing")}</button>
      </div>
      <div className={s.times}>
        {(["inspection", "start", "end"] as const).map((key, i) => {
          const value = key === "start" && pendingStart ? "" : range[key].toFixed(3);
          return (
            <div key={key}>
              <label>
                {[tr("观察起点", "Inspection"), tr("计时开始", "Start"), tr("计时结束", "Stop")][i]}
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  max={duration}
                  key={value}
                  defaultValue={value}
                  placeholder={!value ? tr("待确认", "Unconfirmed") : undefined}
                  onBlur={(e) => {
                    const v = e.target.valueAsNumber;
                    if (Number.isFinite(v)) pin(key, v);
                    e.target.value = value;
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                />
              </label>
              <button
                onClick={() => pin(key, time)}
                disabled={key === "end" ? time <= (pendingStart ? range.inspection : range.start) : time >= range.end}
              >
                {tr("取当前帧", "Set here")}
              </button>
            </div>
          );
        })}
      </div>
      <small>
        {tr(
          "单位为秒。观察起点到计时开始用于比对打乱。两者相同时最多取 15 秒，六、七阶取 20 秒。",
          "Times in seconds. Matching uses inspection through start. When equal, it uses up to 15 seconds (20 for 6×6 and 7×7).",
        )}
      </small>
      <div className={s.row}>
        <select aria-label={tr("阶段", "Phase")} value={stage} onChange={(e) => setStage(e.target.value as Stage)}>
          {options.map((k) => (
            <option key={k} value={k}>
              {stageLabel(k, tr)}
            </option>
          ))}
        </select>
        <button
          disabled={time < range.start || time > range.end}
          onClick={() =>
            setMarkers(
              [...markers.filter((m) => m.stage !== stage && Math.abs(m.time - time) > 0.001), { stage, time }].sort(
                byTime,
              ),
            )
          }
        >
          {tr("标记阶段", "Mark phase")}
        </button>
        <button onClick={() => setMarkers(null)}>{tr("自动分段", "Auto split")}</button>
      </div>
      <form
        className={s.row}
        onSubmit={(e) => {
          e.preventDefault();
          if (note.trim()) {
            setNotes([...notes.filter((n) => n.time !== time), { time, text: note.trim() }].sort(byTime));
            setNote("");
          }
        }}
      >
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={100}
          placeholder={tr("在当前帧添加字幕，持续 3 秒", "Caption this frame for 3 seconds")}
        />
        <button disabled={!note.trim()}>{tr("添加字幕", "Add caption")}</button>
      </form>
      <form
        className={s.row}
        onSubmit={(e) => {
          e.preventDefault();
          record(false);
        }}
      >
        <input
          value={move}
          disabled={!confirmed}
          onChange={(e) => setMove(e.target.value)}
          placeholder={
            confirmed
              ? tr("单步转动", "One move") + " · R'"
              : tr("确认打乱后可录入转动", "Confirm a scramble to record moves")
          }
        />
        <button disabled={!confirmed || !move.trim()}>{tr("记录转动", "Record move")}</button>
      </form>
      {resume && <ResumeTracking {...{ resume, moves, setMoves, seek, tr, setInvalid }} />}
      {confirmed && (
        <details>
          <summary>{tr("批量校正转动", "Edit timed moves")}</summary>
          <small>
            {tr(
              "每行填写秒数和一步转动。应用后替换转动列表，并保留字幕。",
              "One timestamp in seconds and one move per line. Applying replaces moves and keeps captions.",
            )}
          </small>
          {cubeSize(event) >= 4 && (
            <small>
              {tr(
                "内层示例 · 2R 单转第二层，2-3Rw 同转第二、三层。",
                "Inner slices · 2R turns layer 2, 2-3Rw turns layers 2 and 3 together.",
              )}
            </small>
          )}
          <textarea
            value={bulk}
            rows={5}
            onChange={(e) => setBulk(e.target.value)}
            placeholder={"3.20 R\n3.48 U\n3.70 R'"}
          />
          <div className={s.row}>
            <button onClick={() => setBulk(moves.map((m) => `${m.time.toFixed(4)} ${m.move}`).join("\n"))}>
              {tr("载入当前记录", "Load current")}
            </button>
            <button onClick={() => record(true)}>{tr("应用", "Apply")}</button>
            <button
              onClick={() => {
                setMoves(null);
                setInvalid(false);
              }}
            >
              {tr("恢复自动识别", "Reset tracking")}
            </button>
          </div>
        </details>
      )}
      {invalid && (
        <small role="alert">
          {tr(
            "请检查项目记号、转动合法性及时间。每一步需在计时区间内且时间唯一，转体可在观察时录入。",
            "Check notation and move legality. Use distinct times within the solve. Rotations may start during inspection.",
          )}
        </small>
      )}
      <small>
        {tr("点击记录可跳转，拖动进度条后可重新标记。", "Select an entry to seek, or scrub to set a new marker.")}
      </small>
      <Entries {...{ moves, markers, notes, setMoves, setNotes, setMarkers, tr, seek, auto, setInvalid }} />
    </section>
  );
}

const ResumeTracking = memo(function ResumeTracking({
  tr,
  resume,
  moves,
  setMoves,
  seek,
  setInvalid,
}: Pick<Props, "tr" | "moves" | "setMoves" | "seek"> & {
  resume: () => TimedMove[];
  setInvalid: (value: boolean) => void;
}) {
  const { seconds } = reviewFormats(useI18n().locale);
  const [preview, setPreview] = useState<{ source: typeof resume; turns: TimedMove[]; count: number }>();
  // Changing the model, time range or sampled frames invalidates this preview.
  if (!preview || preview.source !== resume)
    return (
      <button
        onClick={() => {
          const turns = resume();
          setPreview({ source: resume, turns, count: turns.length ? 1 : 0 });
          if (turns.length) seek(turns[0].time);
        }}
      >
        {tr("从末步继续识别", "Continue from last move")} · {seconds(moves.at(-1)!.time)}
      </button>
    );

  const { turns, count } = preview;
  return (
    <div className={s.hint}>
      <small role="status">
        {turns.length
          ? tr(
              "点击转动可定位视频并选中到这一步。核对后再追加到校正记录。",
              "Select a move to seek and include all moves through it. Review before appending.",
            )
          : tr(
              "末步附近没有匹配到连续转动。请核对已有记录，或手动补到下一个清晰画面。",
              "No continuous match near the last move. Check your edits or add moves up to a clear frame.",
            )}
      </small>
      {!!turns.length && (
        <div className={s.list}>
          {turns.map(({ time, move }, i) => (
            <button
              key={time}
              aria-pressed={i < count}
              onClick={() => {
                setPreview({ ...preview, count: i + 1 });
                seek(time);
              }}
            >
              {i < count ? "✓" : "○"} {seconds(time)} · {move}
            </button>
          ))}
        </div>
      )}
      <div className={s.row}>
        <button onClick={() => setPreview(undefined)}>{tr("取消", "Cancel")}</button>
        {!!count && (
          <button className={s.primary} onClick={() => setInvalid(!setMoves([...moves, ...turns.slice(0, count)]))}>
            {tr(`追加已核对的 ${count} 步`, `Append ${count} reviewed moves`)}
          </button>
        )}
      </div>
    </div>
  );
});

// Keep long move lists out of the per-frame playback updates.
const Entries = memo(function Entries({
  moves,
  markers,
  notes,
  setMoves,
  setNotes,
  setMarkers,
  tr,
  seek,
  auto,
  setInvalid,
}: Pick<Props, "moves" | "markers" | "notes" | "setMoves" | "setNotes" | "setMarkers" | "tr" | "seek" | "auto"> & {
  setInvalid: (value: boolean) => void;
}) {
  const { seconds } = reviewFormats(useI18n().locale);
  const entries = [
    ...moves.map((m) => ({
      type: "move",
      time: m.time,
      text: m.move,
      remove: () => {
        setInvalid(!setMoves(moves.filter((other) => other !== m)));
      },
    })),
    ...notes.map((n) => ({
      type: "note",
      time: n.time,
      text: n.text,
      remove: () => setNotes(notes.filter((other) => other !== n)),
    })),
    ...markers.map((m) => ({
      type: "stage",
      time: m.time,
      text: (m.estimated ? "≈ " : "") + stageLabel(m.stage, tr),
      remove: () => setMarkers(markers.filter((other) => other !== m)),
    })),
  ].sort(byTime);
  return (
    <div className={s.log}>
      {entries.map((item, i) => (
        <div key={i} className={s.row}>
          <button onClick={() => seek(item.time)}>
            <b>{seconds(item.time)}</b>
            <span>{item.text}</span>
            {auto && item.type === "move" && <small>{tr("已核验", "Verified")}</small>}
          </button>
          <button aria-label={tr("删除", "Remove") + " " + item.text} onClick={item.remove}>
            ×
          </button>
        </div>
      ))}
    </div>
  );
});
