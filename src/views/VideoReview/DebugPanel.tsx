import { memo, useState } from "react";
import {
  LuChevronDown,
  LuChevronUp,
  LuDownload,
  LuLocateFixed,
  LuPlay,
  LuScrollText,
  LuTriangleAlert,
} from "react-icons/lu";
import { previewSample, type AnalysisLog, type RunCode } from "./diagnostics";
import { frameIndex } from "./frameRate";
import { isRotation, turnCount } from "./project";
import { download, type Scan } from "./media";
import type { CameraFrame } from "./cameraEvidence";
import type { Failure } from "./recognition";
import type { Translate } from "./stages";
import s from "./studio.module.css";

type LogProps = {
  log: AnalysisLog;
  tr: Translate;
  percent: (n: number) => string;
  preciseSeconds: (n: number) => string;
  seek: (time: number) => void;
  failureText: (failure: Failure, tr: Translate) => string;
};

type Props = LogProps & {
  scan?: Scan;
  time: number;
  times: number[];
  progress: number | null;
  selecting: boolean;
  skeleton: boolean;
  tracks: boolean;
  guide: boolean;
  setSkeleton: (value: boolean) => void;
  setTracks: (value: boolean) => void;
  setGuide: (value: boolean) => void;
};

function gestureText(gesture: number, tr: Translate) {
  if (!gesture) return tr("无手势投票", "No gesture vote");
  return gesture > 0 ? tr("手势同向", "Gesture agrees") : tr("手势反向", "Gesture differs");
}

type Row = { text: string; time?: number; elapsedMs?: number; attention?: boolean; step?: boolean; occluded?: boolean };

function logRows({ log, tr, percent, failureText }: LogProps) {
  const labels: Record<RunCode, string> = {
    start:
      tr("开始分析", "Analysis started") +
      ` · ${log.source.width} × ${log.source.height}` +
      (log.source.fps ? ` · ${+log.source.fps.toFixed(2)} fps` : ""),
    probe: tr("自动检测项目", "Detecting puzzle"),
    native: tr("按原片时间戳逐帧解码", "Decoding native frames"),
    fallback: tr("回退至跳转采样，原生帧率未知", "Seek sampling, native frame rate unknown"),
    "hand-ready": tr("手部模型就绪", "Hand model ready") + " · MediaPipe",
    "hand-unavailable": tr("手部模型不可用", "Hand model unavailable"),
    "hand-lost": tr("手部检测中断", "Hand detection interrupted"),
    progress: tr("扫描进度", "Scan progress"),
    complete: tr("扫描完成", "Scan complete"),
    cancelled: tr("扫描已停止", "Scan stopped"),
    "scan-error": tr("读取画面失败", "Frame analysis failed"),
    "model-rejected": tr("手部模型文件无效", "Invalid hand model file"),
    "camera-rejected": tr("视觉证据校验未通过", "Camera evidence rejected"),
    "camera-imported": tr("视觉证据已校验", "Camera evidence checked"),
    "camera-removed": tr("视觉证据已移除", "Camera evidence removed"),
    "alignment-rejected": tr("对齐证据校验未通过", "Alignment rejected"),
    "alignment-imported": tr("对齐证据已校验", "Alignment checked"),
    "alignment-removed": tr("对齐证据已移除", "Alignment removed"),
  };
  const rows: Row[] = log.events.map(({ code, elapsedMs, time, progress, samples }) => ({
    text:
      labels[code] +
      (progress == null ? "" : ` · ${progress}%`) +
      (samples == null ? "" : ` · ${samples} ${tr("帧", "frames")}`),
    elapsedMs,
    time,
    attention: [
      "fallback",
      "hand-unavailable",
      "hand-lost",
      "cancelled",
      "scan-error",
      "model-rejected",
      "camera-rejected",
      "alignment-rejected",
    ].includes(code),
  }));
  const { review, scan } = log;
  const hands = scan?.hands;
  if (hands?.measured)
    rows.push({
      text: `${tr("手部检出", "Hands detected")} ${hands.detected} / ${hands.measured} · ${tr("双手", "Two hands")} ${hands.both}`,
      time: hands.bestTime,
      attention: !hands.detected && !!review,
    });
  if (scan?.firstLayerTurn != null) rows.push({
    text: tr("首次转层（估计）", "First layer turn (estimated)"), time: scan.firstLayerTurn,
  });
  for (const { frames, peakTime, peakCells } of scan?.occlusions ?? [])
    rows.push({
      text: tr(
        `魔方被遮挡 · ${frames} 帧，最多 ${peakCells} 格`,
        `Cube obscured · ${frames} frame${frames === 1 ? "" : "s"}, up to ${peakCells} sticker${peakCells === 1 ? "" : "s"}`,
      ),
      attention: true,
      occluded: true,
      time: peakTime,
    });
  for (const { start, end, move, stickers, occluded, inFlight } of scan?.gestureCandidates ?? []) {
    const support = stickers
      ? tr(`手势 + 色格 · ${stickers.explained} 格变化，${stickers.fixed} 格静止`, `Gesture + colour · ${stickers.explained} changed, ${stickers.fixed} fixed`)
      : inFlight ? tr("手势 + 光流 · 尚未到位", "Gesture + flow · in motion") : tr("手势 + 光流", "Gesture + flow");
    rows.push({
      text: `${tr("镜头候选", "Camera candidate")} ${move} · ${support}` +
        (occluded ? tr(` · 指尖覆盖 ${occluded} 格`, ` · ${occluded} under fingers`) : ""),
      time: (start + end) / 2,
    });
  }
  if (!review) return rows;
  const { rate, quality, firstMissing, firstInterference, anchor, windows, failure, time, visual, steps } = review;
  if (rate.minimum)
    rows.push({
      text: `${tr("区间最低帧率", "Minimum measured rate")} ${rate.fps == null ? "?" : +rate.fps.toFixed(2)} / ${rate.minimum} fps`,
      time: rate.time,
      attention: !!rate.failure,
    });
  if (quality) {
    rows.push({
      text: `${tr("在画", "In frame")} ${percent(quality.coverage)} · ${tr("清晰", "Clear")} ${quality.clear} / ${quality.total} · ${tr("疑似干扰", "Interference")} ${quality.interference}`,
      attention: !!quality.failure,
    });
    if (firstMissing != null)
      rows.push({ text: tr("首次未确认在画", "First unconfirmed view"), time: firstMissing, attention: true });
    if (firstInterference != null)
      rows.push({ text: tr("首次疑似干扰", "First possible interference"), time: firstInterference, attention: true });
  }
  if (anchor)
    rows.push({
      text: `${tr("初态匹配", "Initial matches")} ${anchor.frames} · ${tr("状态窗口", "State windows")} ${windows}`,
      time: anchor.bestTime,
    });
  if (failure) rows.push({ text: failureText(failure, tr), time, attention: true });
  if (visual && visual.failure !== failure)
    rows.push({
      text: `${tr("画面检查", "Visual check")} · ${visual.resolvedTurns} ${tr("步", "moves")}${visual.failure ? ` · ${failureText(visual.failure, tr)}` : ""}`,
      time: visual.time,
      attention: !!visual.failure,
    });
  if (log.status === "manual")
    rows.push({ text: tr("录入解法，未核验视频转动", "Entered solution, video turns unverified") });
  if (log.status === "manual-only") rows.push({ text: tr("此项目仅支持手工复盘", "Manual review only") });
  if (log.status === "unknown-event") rows.push({ text: tr("项目未确定", "Puzzle undetermined"), attention: true });
  if (log.status === "waiting-for-scramble") rows.push({ text: tr("等待确认打乱", "Waiting for scramble") });
  if (log.status === "verified")
    rows.push({ text: `${tr("全程核验通过", "Sequence verified")} · ${turnCount(steps)} ${tr("步", "moves")}` });
  const grip = review.holding;
  if (grip?.applied)
    rows.push({ text: `${tr("起始摆放", "Initial grip")} · ${grip.setup || tr("标准", "Standard")}`, time: grip.first });
  let number = 0;
  steps.forEach(({ time, move, inferred, gesture }) =>
    rows.push({
      step: true,
      time,
      attention: inferred || gesture === -1,
      text:
        `${isRotation(move) ? tr("估计转体", "Estimated rotation") : `#${++number}`} ${move}` +
        (inferred ? ` · ${tr("推断转动", "Inferred turn")}` : "") +
        (gesture != null ? ` · ${gestureText(gesture, tr)}` : ""),
    }),
  );
  return rows;
}

// Keep the full log out of the playback render loop, including when expanded.
const LogViewer = memo(function LogViewer(props: LogProps) {
  const { log, tr, preciseSeconds, seek } = props;
  const [filter, setFilter] = useState<"all" | "step" | "attention">("all");
  const rows = logRows(props);
  const shown = filter === "all" ? rows : rows.filter((r) => r[filter]);
  const exportLog = () =>
    download(new Blob([JSON.stringify(log, null, 2)], { type: "application/json" }), "analysis-log.json");
  return (
    <section className={s.logViewer} aria-label={tr("分析日志", "Analysis log")}>
      <div className={s.row}>
        <div className={s.logFilters}>
          {(["all", "step", "attention"] as const).map((key) => (
            <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>
              {key === "all" ? tr("全部", "All") : key === "step" ? tr("转动", "Turns") : tr("需核对", "Check")}{" "}
              {key === "all" ? rows.length : rows.filter((row) => row[key]).length}
            </button>
          ))}
        </div>
        <button onClick={exportLog}>
          <LuDownload />
          {tr("下载日志", "Download log")} · JSON
        </button>
      </div>
      <ol key={filter} className={s.entries} tabIndex={0} aria-label={tr("分析记录", "Analysis entries")}>
        {!shown.length && <li>{tr("暂无记录", "No entries")}</li>}
        {shown.map((row, i) => (
          <li key={i} data-attention={row.attention || undefined} data-occluded={row.occluded}>
            <span>{row.elapsedMs != null ? `+${preciseSeconds(row.elapsedMs / 1000)}` : tr("核验", "Review")}</span>
            <span>
              {row.attention && <LuTriangleAlert />}
              {row.text}
            </span>
            {row.time != null && (
              <button title={tr("定位到原片", "Seek to source")} onClick={() => seek(row.time!)}>
                <LuPlay />
                {preciseSeconds(row.time)}
              </button>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
});

export function DebugPanel({
  scan,
  time,
  times,
  progress,
  selecting,
  skeleton,
  tracks,
  guide,
  setSkeleton,
  setTracks,
  setGuide,
  ...props
}: Props) {
  const { log, tr, preciseSeconds, seek, percent } = props;
  const [open, setOpen] = useState(false);
  const sample = previewSample(scan, times, time);
  const frame = sample && "aligned" in sample ? (sample as CameraFrame) : undefined;
  const hands = sample?.hands;
  const best = log.scan?.hands?.bestTime;
  const pts = times.length ? frameIndex(times, time) : undefined;
  const steps = log.review?.steps;
  const last = steps?.findLastIndex((step) => step.time <= time + 1e-6) ?? -1;
  const step = steps?.[last];
  const showFrame = !selecting && scan && (guide || (!!scan.size && (skeleton || tracks)));
  return (
    <section className={s.debug} aria-label={tr("画面调试", "Preview diagnostics")}>
      <div className={s.debugTools}>
        <strong>{tr("画面调试", "Preview diagnostics")}</strong>
        {!!scan?.size && (
          <>
            <label className={s.toggle} title={tr("H 为跟踪编号，不代表左右手", "H is a track ID, not handedness")}>
              <input type="checkbox" checked={skeleton} onChange={(e) => setSkeleton(e.target.checked)} />
              {tr("手部骨骼", "Hand skeleton")}
            </label>
            <label className={s.toggle} title={tr("最近 120 毫秒的指尖轨迹", "Fingertip paths over the last 120 ms")}>
              <input type="checkbox" checked={tracks} onChange={(e) => setTracks(e.target.checked)} />
              {tr("手部轨迹", "Hand tracks")}
              {tracks && hands && ` · ${hands.length}`}
            </label>
          </>
        )}
        {scan && (
          <label
            className={s.toggle}
            title={tr(
              "青线为面边界，红框为被遮挡色格，色点为实测贴纸，黄色箭头为相对运动",
              "Teal face edges, red outlines on obscured stickers, measured colours and yellow motion arrows",
            )}
          >
            <input type="checkbox" checked={guide} onChange={(e) => setGuide(e.target.checked)} />
            {tr("定位框（仅预览）", "Detection guide (preview)")}
          </label>
        )}
        {best != null && (
          <button
            disabled={selecting}
            onClick={() => {
              setSkeleton(true);
              seek(best);
            }}
          >
            <LuLocateFixed />
            {tr("定位手部", "Find hands")}
          </button>
        )}
        {progress != null && (
          <small>
            {tr("扫描", "Scanning")} {progress}%
          </small>
        )}
        <button aria-expanded={open} onClick={() => setOpen(!open)}>
          <LuScrollText />
          {tr("分析日志", "Analysis log")}
          {open ? <LuChevronUp /> : <LuChevronDown />}
        </button>
      </div>
      {showFrame && (
        <div className={s.frameReadout}>
          {pts != null && (
            <b>
              #{pts + 1} · {preciseSeconds(times[pts])}
            </b>
          )}
          {!sample ? (
            <span>{progress != null ? tr("此帧尚未扫描", "Frame pending") : tr("无帧数据", "No frame data")}</span>
          ) : (
            <>
              {!!scan.size && (
                <span>
                  {!hands
                    ? tr("手部模型不可用", "Hand model unavailable")
                    : hands.length
                      ? `${hands.map((h) => `H${h.id}`).join(" + ")} · ${hands.reduce((sum, h) => sum + h.points.length, 0)} ${tr("关节点", "landmarks")}`
                      : tr("当前帧未检出手", "No hands detected")}
                </span>
              )}
              {!!scan.size && (
                <span>
                  {tr("可见面", "Faces")} {sample.faces.length} · {tr("实测色格", "Stickers")}{" "}
                  {sample.faces.map((f) => f.cells.filter((c) => c >= 0).length).join(" + ") || 0}
                </span>
              )}
              {sample.contacts && (
                <span>
                  {tr("接触点", "Contacts")} {sample.contacts.length}
                </span>
              )}
              {frame && (
                <span>
                  {tr("对齐", "Alignment")} {percent(frame.aligned)} ·{" "}
                  {frame.interference
                    ? tr("疑似干扰", "Interference")
                    : !frame.visible
                      ? tr("未确认在画", "View uncertain")
                      : frame.clear
                        ? tr("在画且清晰", "In frame, clear")
                        : tr("在画但不清晰", "In frame, unclear")}
                </span>
              )}
              {step && (
                <span>
                  {isRotation(step.move) ? tr("估计转体", "Estimated rotation") : `${tr("最近转动", "Last turn")} #${turnCount(steps!.slice(0, last + 1))}`} {step.move}
                  {step.inferred && ` · ${tr("推断", "Inferred")}`}
                  {step.gesture != null && ` · ${gestureText(step.gesture, tr)}`}
                </span>
              )}
            </>
          )}
        </div>
      )}
      {open && <LogViewer key={progress != null ? "scan" : "review"} {...props} />}
    </section>
  );
}
