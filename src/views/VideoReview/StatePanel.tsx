import { useMemo, useState } from "react";
import { useI18n } from "@/contexts/I18nProvider";
import { reviewFormats } from "./measurements";
import type { Cube } from "../Wca/Summary/cube";
import { download } from "./media";
import { unfolded, palette } from "./pose";
import { alignReference, compareReference, stateRecord } from "./reference";
import { turnCount } from "./project";
import type { Observation } from "./vision";
import type { Range, TimedMove } from "./recognition";
import type { Translate } from "./stages";
import s from "./studio.module.css";

export function StatePanel({
  model,
  moves,
  time,
  seek,
  auto,
  verified,
  tr,
  range,
  samples,
}: {
  model: Cube;
  moves: TimedMove[];
  time: number;
  seek: (time: number) => void;
  auto: boolean;
  verified: boolean;
  tr: Translate;
  range: Range;
  samples: Observation[];
}) {
  const { preciseSeconds } = reviewFormats(useI18n().locale);
  const { inspection } = range;
  const reference = useMemo(() => {
    if (auto || !moves.length || !samples.length) return;
    const matches = compareReference(model, moves, samples, range);
    const multiple = Array.from(matches.values()).filter((m) => m.faces > 1).length;
    return { matches, multiple, count: turnCount(moves) };
  }, [auto, moves, samples, model, range]);
  const [showAlignment, setShowAlignment] = useState(false);
  const checkpoints = useMemo(
    () => (showAlignment && reference?.count ? alignReference(model, moves, samples, range) : undefined),
    [showAlignment, reference, model, moves, samples, range],
  );
  const index = moves.filter((m) => m.time <= time).length;
  const offset = model.turns.length - moves.length;
  const faces = useMemo(() => unfolded(model, offset + index), [model, offset, index]);
  const label = auto ? tr("视频识别", "Video") : tr("录入解法", "Entered moves");
  const stateLabel = index
    ? `${index}/${moves.length} · ${moves[index - 1].move} · ${preciseSeconds(moves[index - 1].time)}`
    : tr("初始打乱", "Initial scramble");
  const match = reference?.matches.get(index);
  function save() {
    const record = stateRecord(model, moves, inspection, auto, reference?.matches);
    download(new Blob([JSON.stringify(record, null, 2)], { type: "application/json" }), "cube-states.json");
  }
  return (
    <details className={s.states}>
      <summary>
        {tr("六面状态", "All six faces")} · {stateLabel}
      </summary>
      <div className={s.net} aria-label={stateLabel}>
        {faces.map((f) => (
          <div
            key={f.label}
            style={{ gridRow: f.row, gridColumn: f.col, gridTemplateColumns: `repeat(${model.size}, 1fr)` }}
            aria-label={`${f.label} ${f.cells.map((c) => "RWGOYB"[c]).join("")}`}
          >
            {f.cells.map((v, i) => (
              <span key={i} style={{ background: palette[v] }} />
            ))}
            <b>{f.label}</b>
          </div>
        ))}
      </div>
      <div className={s.row}>
        {!!moves.length && (
          <>
            <button disabled={!index} onClick={() => seek(index <= 1 ? inspection : moves[index - 2].time)}>
              {tr("上一步", "Previous")}
            </button>
            <button disabled={index === moves.length} onClick={() => seek(moves[index].time)}>
              {tr("下一步", "Next")}
            </button>
          </>
        )}
        <button onClick={save}>{tr("下载六面状态 · JSON", "Download states · JSON")}</button>
      </div>
      <small>
        {moves.length
          ? `${label} · ${verified ? tr("已从还原终态逐步反推至打乱，六面一致。", "Every reverse step agrees back to the scramble.") : tr("仅演算已录入的动作。", "Computed from the entered moves only.")}`
          : tr("仅显示打乱生成的初始状态。", "Only the initial scramble is shown.")}
      </small>
      {reference && !!reference.count && (
        <>
          <small>
            {tr("录入解法与多面画面吻合的步骤", "Entered steps matching multiple faces")} · {reference.multiple} /{" "}
            {reference.count}
            {tr(
              "。仅对照前后 0.15 秒内的状态，不代表自动识别通过。",
              ". Local check within ±0.15 s only. This does not verify automatic recognition.",
            )}
          </small>
          <div className={s.row}>
            <button aria-expanded={showAlignment} onClick={() => setShowAlignment((v) => !v)}>
              {showAlignment
                ? tr("收起顺序核对", "Hide checkpoints")
                : tr("按画面顺序找核对点", "Find checkpoints without timestamps")}
            </button>
          </div>
          {checkpoints && (
            <>
              <small>
                {tr("全段唯一匹配", "Unique states in order")} · {checkpoints.length} / {reference.count} ·{" "}
                {tr("其中多面", "Multiple faces")} {checkpoints.filter((m) => m.faces > 1).length}
                {tr(
                  "。忽略录入时间，仅定位可见状态，不推断中间动作。",
                  ". Uses measured states only. No interpolation or timeline edits.",
                )}
              </small>
              <div className={s.row}>
                {checkpoints.map((m) => (
                  <button key={m.index} onClick={() => seek(m.time)}>
                    #{m.index} {moves[m.index - 1].move} · {preciseSeconds(m.time)} · {m.faces} {tr("面", "faces")}
                  </button>
                ))}
              </div>
            </>
          )}
          {match && (
            <button onClick={() => seek(match.time)}>
              {tr("查看对应画面", "View matching frame")} · {preciseSeconds(match.time)} · {match.faces}{" "}
              {tr("面", "faces")} · {match.stickers} {tr("格", "stickers")}
            </button>
          )}
        </>
      )}
    </details>
  );
}
