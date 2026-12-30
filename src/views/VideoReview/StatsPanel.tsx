import { memo, useState } from "react";
import { useI18n } from "@/contexts/I18nProvider";
import { reviewFormats } from "./measurements";
import { download } from "./media";
import { stageLabel, type Translate } from "./stages";
import { longGaps, selectSteps, share, statisticsCsv, type Analysis } from "./statistics";
import s from "./studio.module.css";

type Props = {
  analysis: Analysis;
  tr: Translate;
  seek: (time: number) => void;
};

export const StatsPanel = memo(function StatsPanel({
  analysis,
  tr,
  seek,
  active,
}: Props & { active?: Analysis["phases"][number] }) {
  const { locale, t } = useI18n();
  const { decimal, seconds, milliseconds, percent: formatPercent } = reviewFormats(locale);
  const { total, phases, complete, auto } = analysis;
  const { peak, longest } = total;
  const [threshold, setThreshold] = useState(0.5);
  const [expanded, setExpanded] = useState(true);
  const pauses = longGaps(total, threshold);
  const rotations = (n: number | null) => (n === null ? "—" : `${n} ${tr("转体", "rot.")}`);
  const title = tr("速拧统计", "Solve statistics");
  return (
    <section className={s.card} aria-label={title}>
      <div className={s.row}>
        <h2>
          <button className={s.statsToggle} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            <span aria-hidden="true">{expanded ? "▾" : "▸"}</span> {title}
          </button>
        </h2>
        <button
          onClick={() =>
            download(
              new Blob([statisticsCsv(analysis, threshold, tr)], { type: "text/csv;charset=utf-8" }),
              "review-stats.csv",
            )
          }
        >
          {t("videoReview.exportStats")}
        </button>
      </div>
      <div className={s.statsBody} hidden={!expanded}>
        {!complete && (
          <small className={s.hint}>
            {tr("仅统计已记录片段", "Recorded part only")} · {seconds(total.start)} – {seconds(total.end)}
            {tr("，未跟踪的时间不参与计算。", ". Untracked time is excluded.")}
          </small>
        )}
        <div className={s.metrics}>
          <div>
            <small>{complete ? tr("全程 TPS", "Overall TPS") : tr("片段 TPS", "Partial TPS")}</small>
            <b>{total.tps == null ? "—" : decimal(total.tps)}</b>
            <small>
              {total.turns.length} {tr("步", "turns")} · {seconds(total.duration)}
            </small>
          </div>
          <button disabled={!peak} onClick={() => peak && seek(peak.start)}>
            <small>
              {tr("1 秒峰值", "Peak 1s TPS")} {peak && "↗"}
            </small>
            <b>{peak?.count ?? "—"}</b>
            <small>{peak && `${seconds(peak.start)} – ${seconds(peak.start + 1)}`}</small>
          </button>
          <button disabled={!longest} onClick={() => longest && seek(longest.start)}>
            <small>
              {tr("最长步间隔", "Longest gap")} {longest && "↗"}
            </small>
            <b>{longest ? seconds(longest.duration) : "—"}</b>
            <small>{longest && `#${longest.after} → #${longest.after + 1}`}</small>
          </button>
          <div>
            <small>{tr("长间隔合计", "Time in long gaps")}</small>
            <b>{total.gaps.length ? seconds(pauses.seconds) : "—"}</b>
            <small>
              {pauses.gaps.length} {tr("次", "gaps")} · ≥ {seconds(threshold)}
            </small>
          </div>
        </div>
        <div className={s.rhythm}>
          <small>
            {tr("平均步间隔", "Mean gap")}{" "}
            <b>{total.meanGap == null ? "—" : milliseconds(total.meanGap * 1000)}</b>
          </small>
          <small>
            {tr("记录转体", "Recorded rotations")} <b>{total.rotations ?? "—"}</b>
          </small>
          <small>
            {tr("起表至首步", "Start to first turn")} <b>{seconds(total.turns[0].time - total.start)}</b>
          </small>
          {complete && (
            <small>
              {tr("末步至停表", "Last turn to stop")} <b>{seconds(total.end - total.turns.at(-1)!.time)}</b>
            </small>
          )}
        </div>
        <table className={s.splits}>
          <thead>
            <tr>
              <th scope="col">{tr("阶段", "Phase")}</th>
              <th scope="col">{tr("用时", "Time")}</th>
              <th scope="col">{tr("步数", "Turns")}</th>
              <th scope="col">TPS</th>
              <th scope="col">{tr("长间隔", "Gaps")}</th>
            </tr>
          </thead>
          <tbody>
            {phases.map((phase, i) => {
              const { marker, turns, first } = phase;
              const name = stageLabel(marker.stage, tr);
              const percent = share(phase, total);
              const { gaps, seconds: gapTime } = longGaps(phase, threshold);
              return (
                <tr key={i} aria-current={phase === active ? "step" : undefined}>
                  <th scope="row">
                    <button onClick={() => seek(phase.start)} aria-label={tr(`跳转到${name}`, `Seek to ${name}`)}>
                      {marker.estimated && "≈ "}
                      {name}
                      <small>{turns.length ? `#${first}–${first + turns.length - 1}` : "—"}</small>
                    </button>
                  </th>
                  <td>
                    {seconds(phase.duration)}
                    <small>{percent != null && formatPercent(percent / 100)}</small>
                    <div className={s.share}>
                      <div style={{ width: `${percent ?? 0}%` }} />
                    </div>
                  </td>
                  <td>
                    {turns.length}
                    <small>{rotations(phase.rotations)}</small>
                  </td>
                  <td>
                    <strong>{phase.tps == null ? "—" : decimal(phase.tps)}</strong>
                    <small>
                      {tr("峰值", "Peak")} {phase.peak?.count ?? "—"}
                    </small>
                  </td>
                  <td>
                    {gaps.length}
                    <small>{seconds(gapTime)}</small>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <small>
          {tr("点击阶段、峰值或最长步间隔可定位视频。", "Select a phase, peak or longest gap to seek.")}
          {auto &&
            tr(
              "自动识别按采样时间计步，转体不计步；未识别到转体时显示 —。",
              "Automatic timing uses video samples. Rotations are excluded; — means none detected.",
            )}
        </small>
        <StepRange key={total.turns.length} {...{ analysis, tr, seek, threshold }} />
        <details>
          <summary>
            {tr("检查长间隔", "Review long gaps")} · ≥ {seconds(threshold)} · {pauses.gaps.length} {tr("次", "gaps")}
          </summary>
          <label>
            {tr("长间隔阈值", "Long gap threshold")}
            <select value={threshold} onChange={(e) => setThreshold(Number(e.target.value))}>
              {[0.3, 0.5, 0.75, 1, 1.5, 2].map((n) => (
                <option key={n} value={n}>
                  {seconds(n)}
                </option>
              ))}
            </select>
          </label>
          <small>
            {tr(
              "按相邻两步的时间差筛选。期间可能在观察、转体或转动，间隔长度不等于停手时长。",
              "Gaps are measured between consecutive turns. They can include looking, rotating or turning the puzzle.",
            )}
          </small>
          <div className={s.list}>
            {pauses.gaps.map((gap) => (
              <button key={gap.after} onClick={() => seek(gap.start)}>
                #{gap.after} → #{gap.after + 1} · {seconds(gap.start)} – {seconds(gap.start + gap.duration)} ·{" "}
                <b>{seconds(gap.duration)}</b>
              </button>
            ))}
            {!pauses.gaps.length && <small>{tr("没有达到阈值的间隔。", "No gaps meet this threshold.")}</small>}
          </div>
        </details>
        <details>
          <summary>{tr("统计口径", "How these metrics work")}</summary>
          <small>
            {tr(
              "TPS 为步数除以秒数。宽转、内层转动和半转各记一步，x、y、z 整体转体单列。观察期不计入。",
              "TPS is turns divided by seconds. Wide turns, inner slices and half turns count once. Whole-puzzle x, y and z rotations are separate. Inspection is excluded.",
            )}
          </small>
          <small>
            {tr(
              "换段帧上的动作计入前一段，最后一段计至停表。峰值为连续 1 秒内最多步数。每个长间隔归入后一步所在的阶段。",
              "The boundary turn closes the previous phase. The last phase includes stopping the timer. Peak is the most turns in one second. A gap belongs to the phase of the following turn.",
            )}
          </small>
        </details>
      </div>
    </section>
  );
});

function StepRange({ analysis, tr, seek, threshold }: Props & { threshold: number }) {
  const { locale, tf } = useI18n();
  const { decimal, seconds } = reviewFormats(locale);
  const count = analysis.total.turns.length;
  const [first, setFirst] = useState("1");
  const [last, setLast] = useState(String(Math.min(10, count)));
  const split = selectSteps(analysis, Number(first), Number(last));
  return (
    <details>
      <summary>{tr("按步号计算 TPS", "TPS by turn range")}</summary>
      <div className={s.times}>
        <label>
          {tr("起始步号", "First turn")}
          <input type="number" min={1} max={count} value={first} onChange={(e) => setFirst(e.target.value)} />
        </label>
        <label>
          {tr("结束步号", "Last turn")}
          <input type="number" min={1} max={count} value={last} onChange={(e) => setLast(e.target.value)} />
        </label>
        <button className={s.seekRange} disabled={!split} onClick={() => split && seek(split.start)}>
          {tr("定位片段", "Seek to range")}
        </button>
      </div>
      {split ? (
        <div className={s.hint}>
          <strong>
            {tf("videoReview.stepRange", {
              tps: split.tps == null ? "—" : decimal(split.tps),
              count: split.turns.length,
              duration: seconds(split.duration),
            })}
          </strong>
          <small>
            {seconds(split.start)} – {seconds(split.end)} · {tr("峰值", "Peak")} {split.peak?.count ?? "—"} ·{" "}
            {tr("长间隔", "Long gaps")} {longGaps(split, threshold).gaps.length}
          </small>
          <div className={s.moves}>{split.entries.map((m) => m.move).join(" ")}</div>
        </div>
      ) : (
        <small role="alert">
          {tr(`请选择 1 到 ${count} 之间的连续步号。`, `Select consecutive turns from 1 to ${count}.`)}
        </small>
      )}
      <small>
        {tr(
          "从前一步结束算到所选末步完成。第 1 步从起表算起，区间不含落表时间。",
          "Timing starts at the previous turn or timer start and ends at the last selected turn. It excludes stopping the timer.",
        )}
      </small>
    </details>
  );
}
