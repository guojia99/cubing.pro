import { useMemo } from "react";
import type { Cube } from "../Wca/Summary/cube";
import { download } from "./media";
import { unfolded, palette } from "./pose";
import type { TimedMove } from "./recognition";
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
  inspection,
}: {
  model: Cube;
  moves: TimedMove[];
  time: number;
  seek: (time: number) => void;
  auto: boolean;
  verified: boolean;
  tr: Translate;
  inspection: number;
}) {
  const index = moves.filter((m) => m.time <= time).length;
  const offset = model.turns.length - moves.length;
  const faces = useMemo(() => unfolded(model, offset + index), [model, offset, index]);
  const label = auto ? tr("视频识别", "Video") : tr("录入解法", "Entered moves");
  const stateLabel = index
    ? `${index}/${moves.length} · ${moves[index - 1].move} · ${moves[index - 1].time.toFixed(3)}s`
    : tr("初始打乱", "Initial scramble");
  function save() {
    const states = Array.from({ length: moves.length + 1 }, (_, i) => ({
      index: i,
      time: i ? moves[i - 1].time : inspection,
      move: i ? moves[i - 1].move : null,
      faces: Object.fromEntries(
        unfolded(model, offset + i).map((f) => [f.label, f.cells.map((c) => "RWGOYB"[c]).join("")]),
      ),
    }));
    download(
      new Blob(
        [
          JSON.stringify(
            {
              size: model.size,
              source: !moves.length ? "scramble" : auto ? "video" : "manual",
              reverseVerified: verified,
              colors: { R: "red", W: "white", G: "green", O: "orange", Y: "yellow", B: "blue" },
              states,
            },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
      "cube-states.json",
    );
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
    </details>
  );
}
