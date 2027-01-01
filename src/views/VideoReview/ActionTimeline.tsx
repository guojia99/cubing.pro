import { useMemo } from "react";
import { LuChevronLeft, LuChevronRight, LuPlay } from "react-icons/lu";
import type { CrossCheck } from "./turnEvidence";
import { videoActions } from "./videoActions";
import { actionTurns, type Holding } from "./holding";
import type { videoPickup } from "./solveMotion";
import { actionCheckRange, checkActions } from "./actionCheck";
import { checkInspection, stableInspection } from "./inspectionCheck";
import type { Observation } from "./vision";
import type { Translate } from "./stages";
import type { Range } from "./recognition";
import s from "./studio.module.css";

type Props = {
  size: number;
  samples: Observation[];
  corroborations: CrossCheck[];
  scanFrom: number;
  scanTo: number;
  pickup: ReturnType<typeof videoPickup>;
  manualRange: boolean;
  range: Range;
  scramble: string;
  time: number;
  tr: Translate;
  preciseSeconds: (seconds: number) => string;
  seek: (time: number) => void;
};

export function HoldingSummary({
  holding,
  tr,
  seek,
  preciseSeconds,
}: Pick<Props, "tr" | "seek" | "preciseSeconds"> & { holding: Holding }) {
  const { holds, rotations, replay } = holding;
  const first = holds[0];
  if (!first) return null;
  const names = [
    tr("红", "Red"),
    tr("白", "White"),
    tr("绿", "Green"),
    tr("橙", "Orange"),
    tr("黄", "Yellow"),
    tr("蓝", "Blue"),
  ];
  const label = (i: number) => {
    const colours = holds[i].visible ?? holds[i].grip.colours;
    return `U ${names[colours[1]]} · F ${names[colours[2]]}`;
  };
  return (
    <section className={s.actions} aria-label={tr("持握与转体", "Grip and rotations")}>
      <div className={s.row}>
        <button className={s.actionStop} onClick={() => seek(first.first)}>
          <LuPlay /> {preciseSeconds(first.first)} · {tr("起始摆放", "Initial grip")} · {label(0)}
          {replay?.setup && ` (${replay.setup})`}
        </button>
        <small>
          {replay
            ? tr("按持握方位复盘", "Grip-relative replay")
            : tr("持握候选 · 未写入复盘", "Grip cues only · not applied")}
        </small>
      </div>
      {!!rotations.length && (
        <details open={rotations.length <= 4}>
          <summary>
            {tr("估计转体", "Estimated rotations")} · {rotations.length} · {tr("不计步", "Excluded from move count")}
          </summary>
          <div className={s.frameReadout}>
            {rotations.map(({ time, move }) => (
              <button key={time} className={s.actionStop} onClick={() => seek(time)}>
                <LuPlay /> {preciseSeconds(time)} · {move} · {label(holds.findIndex((h) => h.first > time))}
              </button>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}

export function ActionTimeline({
  size,
  samples,
  corroborations,
  scanFrom,
  scanTo,
  pickup,
  manualRange,
  range,
  scramble,
  time,
  tr,
  preciseSeconds,
  seek,
}: Props) {
  const actions = useMemo(() => videoActions(size, samples, undefined, corroborations), [size, samples, corroborations]);
  const { range: checkRange, source } = useMemo(
    () => actionCheckRange(range, pickup, scanFrom, scanTo, manualRange),
    [range, pickup, scanFrom, scanTo, manualRange],
  );
  const inspection = useMemo(
    () => stableInspection(size, samples, checkRange.inspection, checkRange.start),
    [size, samples, checkRange.inspection, checkRange.start],
  );
  const initial = useMemo(() => checkInspection(size, inspection, scramble), [size, inspection, scramble]);
  const { checks, stop } = useMemo(
    () => checkActions(size, actions, scramble, checkRange),
    [actions, checkRange, scramble, size],
  );
  const reasons = {
    unknown: tr("转面待定", "Unknown layer"),
    unreadable: tr("前后画面不足", "Insufficient views"),
    gap: tr("画面间隔超过 0.25 秒", "Gap over 0.25 s"),
    overlap: tr("动作区间重叠", "Overlapping views"),
    conflict: tr("画面与候选路径冲突", "No consistent path"),
    pruned: tr("保留路径耗尽", "No surviving paths"),
    invalid: tr("打乱无效", "Invalid scramble"),
    empty: tr("计时区间无候选", "No candidates in range"),
  };
  const matched = Array.from(checks.values()).filter((v) => v.status === "match").length;
  const next = actions.findIndex((a) => a.time > time + 0.001);
  const anchor = next < 0 ? actions.length - 1 : next;
  const from = Math.max(0, Math.min(actions.length - 5, anchor - 2));
  const back = actions.findLast((a) => a.time < time - 0.001);
  const fingers = [
    tr("拇指", "Thumb"),
    tr("食指", "Index"),
    tr("中指", "Middle"),
    tr("无名指", "Ring"),
    tr("小指", "Little"),
  ];
  return (
    <section className={s.actions} aria-label={tr("视频动作", "Video actions")}>
      <div className={`${s.row} ${s.actionTools}`}>
        <strong>
          {tr("视频动作候选", "Video candidates")} · {actions.length}
        </strong>
        {!!actions.length && (
          <div className={s.row}>
            <button title={tr("上一动作", "Previous action")} disabled={!back} onClick={() => back && seek(back.time)}>
              <LuChevronLeft />
            </button>
            <button title={tr("下一动作", "Next action")} disabled={next < 0} onClick={() => seek(actions[next].time)}>
              <LuChevronRight />
            </button>
          </div>
        )}
      </div>
      {pickup && (
        <div className={s.row}>
          <small>{tr("视频计时候选", "Video timing cues")}</small>
          <button className={s.actionStop} onClick={() => seek(pickup.start)}>
            <LuPlay /> {tr("起手", "Pickup")} {preciseSeconds(pickup.start)}
          </button>
          {pickup.end == null ? (
            <small>{tr("放下待定", "Drop unknown")}</small>
          ) : (
            <>
              <button className={s.actionStop} onClick={() => seek(pickup.end!)}>
                <LuPlay /> {tr("放下", "Drop")} {preciseSeconds(pickup.end)}
              </button>
              <small>{tr("用时", "Elapsed")} {preciseSeconds(pickup.end - pickup.start)}</small>
            </>
          )}
        </div>
      )}
      {initial && (
        <div className={s.row}>
          <small>
            {source === "manual"
              ? tr("选定时段", "Selected range")
              : source === "video"
                ? tr("视频时段", "Video range")
                : tr("打乱匹配时段", "Scramble-based range")}
          </small>
          <small>
            {initial.total
              ? `${tr("起手前唯一吻合", "Unique pre-start matches")} ${initial.matched} / ${initial.total} · ${tr("覆盖色格", "Stickers seen")} ${initial.covered} / ${6 * size * size}`
              : tr("起手前无稳定读数", "No stable pre-start readings")}
            {!!initial.ambiguous && ` · ${tr("多解", "Ambiguous")} ${initial.ambiguous}`}
          </small>
          {initial.bestTime != null && (
            <button className={s.actionStop} onClick={() => seek(initial.bestTime!)}>
              <LuPlay /> {preciseSeconds(initial.bestTime)} · {tr("初态吻合", "Initial match")}
            </button>
          )}
          {initial.mismatchTime != null && (
            <button className={s.actionStop} onClick={() => seek(initial.mismatchTime!)}>
              <LuPlay /> {preciseSeconds(initial.mismatchTime)} · {tr("首个不符读数", "First mismatch")}
            </button>
          )}
        </div>
      )}
      {!actions.length ? (
        <small>{tr("没有足够的分层运动证据。", "Insufficient layer motion.")}</small>
      ) : (
        <>
          <div className={s.row}>
            <small>{tr("按持握方位标记 · 方位不明时标注镜头坐标", "Grip-relative · camera fallback labelled")}</small>
            <small>
              {scramble
                ? checks.size
                  ? `${tr("打乱交叉验证 · 动作吻合", "Scramble check · move matches")} ${matched} / ${checks.size}`
                  : tr("打乱交叉验证 · 暂无可核对动作", "Scramble check · no comparable moves")
                : tr("未提供打乱", "No scramble")}
            </small>
          </div>
          {stop && (
            <button className={s.actionStop} onClick={() => seek(stop.time)}>
              <LuPlay />
              {preciseSeconds(stop.time)} · {tr("局部动作比对停止", "Local action comparison stopped")}: {reasons[stop.reason]}
            </button>
          )}
          {actions.slice(from, from + 5).map((a) => {
            const check = checks.get(a);
            const held = actionTurns(size, a);
            const candidates = held ?? a.candidates;
            const stroke = a.stroke;
            const arrow = stroke && "→↘↓↙←↖↑↗"[(Math.round(Math.atan2(stroke.dy, stroke.dx) * 4 / Math.PI) + 8) % 8];
            const evidence =
              stroke ? tr(`${fingers[stroke.tip / 4 - 1]}轨迹 + 色块 · 镜头 ${arrow}`, `${fingers[stroke.tip / 4 - 1]} + stickers · camera ${arrow}`)
                : a.cross?.stickers
                ? tr(`手势 + 色格 · ${a.cross.stickers.explained} 格变化`, `Gesture + colour · ${a.cross.stickers.explained} changed`)
                : a.cross?.inFlight ? tr("手势 + 光流 · 尚未到位", "Gesture + flow · in motion")
                : a.cross ? tr("手势 + 光流候选", "Gesture + flow candidate")
                : a.evidence === "motion"
                ? tr("指尖运动", "Fingertip motion")
                : a.evidence === "alignment"
                  ? tr("对齐变化", "Alignment")
                  : a.evidence === "both"
                    ? tr("光流 + 色格", "Flow + colour")
                    : a.evidence === "flow"
                      ? tr("光流", "Flow")
                      : tr("色格", "Colour");
            const status =
              check?.status === "match"
                ? `${tr("打乱坐标吻合", "Scramble match")} ${check.move}`
                : check?.status === "conflict"
                  ? tr("冲突", "Conflict")
                  : check
                    ? tr("多解", "Ambiguous")
                    : tr("未核对", "Unchecked");
            return (
              <button
                key={a.time}
                className={s.action}
                data-status={check?.status}
                aria-current={time >= a.start && time <= a.end ? "time" : undefined}
                title={`${preciseSeconds(a.start)} – ${preciseSeconds(a.end)} · ${held ? tr("持握", "Grip") : tr("镜头", "Camera")} ${candidates.join(" / ")}`}
                onClick={() => seek(a.time)}
              >
                <span>
                  <LuPlay />
                  {preciseSeconds(a.time)}
                </span>
                <b>
                  {candidates[0] ?? tr("待定", "Unknown")}
                  {candidates.length > 1 ? " ?" : ""}
                </b>
                <span>
                  {!held && !!candidates.length && tr("镜头坐标 · ", "Camera · ")}
                  {evidence}
                  {!!a.cross?.occluded && tr(` · 遮挡 ${a.cross.occluded} 格`, ` · ${a.cross.occluded} obscured`)}
                  {a.alignedWindow && a.evidence !== "alignment" && tr(" + 对齐", " + alignment")}
                  {!stroke && a.finger && ` · ${fingers[a.finger.tip / 4 - 1]}${tr("接触", " contact")}`}
                </span>
                <span>{status}</span>
              </button>
            );
          })}
        </>
      )}
    </section>
  );
}
