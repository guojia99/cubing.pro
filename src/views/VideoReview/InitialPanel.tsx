import { useEffect, useState } from "react";
import { LuCheck, LuRefreshCw } from "react-icons/lu";
import type { InitialState } from "./initialState";
import { palette, unfoldState } from "./pose";
import type { Translate } from "./stages";
import s from "./studio.module.css";

type Props = {
  tr: Translate;
  size: number;
  initial: InitialState;
  automatic: boolean;
  confirm: (moves: string, name: string, derived?: boolean) => void;
};

function Setup({ tr, size, state, confirm, automatic }: Omit<Props, "initial"> & { state: number[] }) {
  const [moves, setMoves] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let disposed = false;
    async function solve() {
      const [{ equivalentScramble }, { loadSearch }] = await Promise.all([
        import("./solveInitial"), import("@/components/puzzles/shortPuzzleSetup"),
      ]);
      const search = await loadSearch();
      if (disposed) return;
      const result = await equivalentScramble(size, state, search);
      if (!disposed) setMoves(result);
    }
    solve().catch(() => { if (!disposed) setFailed(true); });
    return () => { disposed = true; };
  }, [size, state, retry]);
  useEffect(() => {
    // Only a unique, sticker-verified initial state may start direct review.
    // Never replace a chosen scramble, a timeline edit, or a selected clip.
    if (automatic && moves) confirm(moves, tr("视频等价打乱", "Video-derived setup"), true);
  }, [automatic, moves, confirm, tr]);
  if (failed) return (
    <div className={s.row} role="alert">
      {tr("未能生成并核验等价打乱。", "Could not generate and verify a setup.")}
      <button onClick={() => { setFailed(false); setRetry(retry + 1); }}><LuRefreshCw />{tr("重新求解", "Retry solver")}</button>
    </div>
  );
  if (moves == null) return <small role="status">{tr("正在生成并核对等价打乱…", "Generating and checking setup…")}</small>;
  if (!moves) return <small>{tr("初态已还原。", "The initial state is solved.")}</small>;
  return (
    <>
      <label>
        {tr("等价打乱 · 逐格回放一致", "Equivalent scramble · every sticker verified")}
        <textarea readOnly rows={3} value={moves} onFocus={(e) => e.currentTarget.select()} />
      </label>
      <button onClick={() => confirm(moves, tr("视频等价打乱", "Video-derived setup"))}>
        <LuCheck />{tr("使用等价打乱", "Use equivalent scramble")}
      </button>
    </>
  );
}

export function InitialPanel({ tr, size, initial, confirm, automatic }: Props) {
  const { state, status, readings, measured, filtered } = initial;
  const title = tr("起手前配色", "Pre-solve colours");
  const source = [
    readings && `${tr("采用读数", "Readings used")} ${readings}`,
    state && initial.opening && tr("观察期与起手帧共同确认", "Confirmed by inspection and opening frames"),
    filtered && `${tr("三面复测筛除", "Filtered by repeat check")} ${filtered}`,
  ].filter(Boolean).join(" · ");
  if (!state) {
    const message = {
      "no-start": tr("计时起点待定", "Start time unknown"),
      insufficient: tr("可见面不足", "Too few visible faces"),
      ambiguous: tr("多种配色符合画面", "Multiple possible states"),
      conflict: tr("色格冲突，请核对观察区间", "Conflicting readings. Check inspection times"),
      limit: tr("朝向过多，无法确认", "Too many possible orientations"),
    }[status];
    return <small>{title} · {message}{source && ` · ${source}`}</small>;
  }
  return (
    <div className={s.recovered}>
      <strong>{title} · {tr("六面唯一", "Unique state")}</strong>
      <small>
        {tr("实测", "Measured")} {measured} / {state.length} · {tr("推断", "Inferred")} {state.length - measured}
      </small>
      <small>{source}</small>
      <div className={s.net} aria-label={title}>
        {unfoldState(size, state).map((f) => (
          <div key={f.label} style={{ gridRow: f.row, gridColumn: f.col, gridTemplateColumns: `repeat(${size}, 1fr)` }}
            aria-label={`${f.label} ${f.cells.map((v) => "RWGOYB"[v]).join("")}`}>
            {f.cells.map((v, i) => <span key={i} style={{ background: palette[v] }} />)}
            <b>{f.label}</b>
          </div>
        ))}
      </div>
      <Setup key={state.join("")} {...{ tr, size, state, confirm, automatic }} />
    </div>
  );
}
