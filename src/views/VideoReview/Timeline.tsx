import { memo, useId, useState } from "react";
import { useI18n } from "@/contexts/I18nProvider";
import { reviewFormats } from "./measurements";
import { stageLabel, stages, type Stage, type Marker, type Note, type Translate } from "./stages";
import { cubeSize, type Range, type TimedMove } from "./recognition";
import { byTime, parseMoves } from "./project";
import { parseSolveTime, type TimingAnchor } from "./solveTiming";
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
  applySolveTime: (seconds: number, anchor: TimingAnchor) => boolean;
  resetRange: () => void;
  markers: Marker[];
  setMarkers: (markers: Marker[] | null) => void;
  moves: TimedMove[];
  setMoves: (moves: TimedMove[] | null) => boolean;
  notes: Note[];
  setNotes: (notes: Note[]) => void;
  confirmed: boolean;
  auto: boolean;
};

function SolveTimeForm({ tr, range, pendingStart, applySolveTime }: Pick<Props, "tr" | "range" | "pendingStart" | "applySolveTime">) {
  const id = useId();
  const { seconds, preciseSeconds } = reviewFormats(useI18n().locale);
  const elapsed = range.end - range.start;
  const format = Math.round(elapsed * 1000) % 10 ? preciseSeconds : seconds;
  const [value, setValue] = useState("");
  const [anchor, setAnchor] = useState<TimingAnchor>(pendingStart ? "end" : "auto");
  const [error, setError] = useState<"format" | "range">();
  return (
    <form className={s.solveTime} onSubmit={(e) => {
      e.preventDefault();
      const total = parseSolveTime(value);
      if (total == null) return setError("format");
      if (!applySolveTime(total, anchor)) return setError("range");
      setError(undefined);
      setValue("");
    }}>
      <div className={s.row}>
        <label htmlFor={id}>{tr("实际用时", "Actual solve time")}</label>
        <small aria-live="polite">{!pendingStart && `${tr("当前用时", "Current time")} ${format(elapsed)}`}</small>
      </div>
      <div className={s.row}>
        <input id={id} type="text" value={value} placeholder="23.25 / 1:23.45" autoComplete="off"
          aria-invalid={!!error} aria-describedby={`${id}-help`}
          onChange={(e) => { setValue(e.target.value); setError(undefined); }} />
        <select aria-label={tr("校准方式", "Timing anchor")} value={anchor} disabled={pendingStart}
          onChange={(e) => { setAnchor(e.target.value as TimingAnchor); setError(undefined); }}>
          <option value="auto">{tr("自动对齐", "Auto align")}</option>
          <option value="start">{tr("固定起点", "Keep start")}</option>
          <option value="end">{tr("固定终点", "Keep stop")}</option>
        </select>
        <button type="submit" disabled={!value.trim()}>{tr("按用时校准", "Apply time")}</button>
      </div>
      <small id={`${id}-help`} role={error ? "alert" : undefined}>
        {error === "format" ? tr("请输入正数秒或分:秒，例如 23.25 或 1:23.45。", "Enter positive seconds or m:ss, e.g. 23.25 or 1:23.45.")
          : error ? tr("区间超出原片或无法保留所有动作和阶段，请核对用时或校准方式。", "The interval must fit the video, moves and phases. Check the time or anchor.")
          : pendingStart ? tr("起点待定。请先确认下方的计时结束，再按用时反推起点。", "Start unknown. Check the stop below before calculating the start.")
          : anchor === "auto" ? tr("优先保留起点，必要时平移区间以保留所有动作。", "Keeps the start when possible and shifts the interval to include all moves.")
          : tr("只调整计时区间，不移动原片中的动作。", "Only the timer changes. Moves stay on their original frames.")}
      </small>
    </form>
  );
}

export function Timeline({
  event,
  tr,
  time,
  range,
  pendingStart,
  duration,
  seek,
  setRange,
  applySolveTime,
  resetRange,
  markers,
  setMarkers,
  moves,
  setMoves,
  notes,
  setNotes,
  confirmed,
  auto,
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
    if (next.execution != null && (next.execution <= next.start || next.execution >= next.end)) delete next.execution;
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
      <SolveTimeForm key={`${range.inspection}:${range.start}:${range.end}:${pendingStart}`}
        {...{ tr, range, pendingStart, applySolveTime }} />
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
                    if (Number.isFinite(v) && (!value || v !== Number(value))) pin(key, v);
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
      {confirmed && (
        <details>
          <summary>{tr("批量录入转动", "Edit timed moves")}</summary>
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
