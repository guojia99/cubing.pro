"use client";

import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { useI18n } from "@/contexts/I18nProvider";
import { CubesCn } from "@/components/CubeIcon/cube";
import { reviewFormats } from "./measurements";
import { Competition } from "./Competition";
import { Timeline } from "./Timeline";
import { StatePanel } from "./StatePanel";
import { StatsPanel } from "./StatsPanel";
import { analyzeSolve, phaseAt } from "./statistics";
import { byTime, events, readProject, turnCount, fitsRange, type Project } from "./project";
import { adjacentFrame, averageFps, checkFrameRate, frameIndex } from "./frameRate";
import {
  sourceBox,
  sourceFrameTimes,
  scan,
  ClockVisionUnavailable,
  download,
  exportVideo,
  type Scan,
  type Source,
} from "./media";
import {
  recognize,
  nearest,
  verifySolution,
  resumeMoves,
  cubeSize,
  scanMode,
  suggestRange,
  rankScrambles,
  inspectionEnd,
  type Failure,
  type TimedMove,
  type Range,
} from "./recognition";
import { stageLabel, modelMarkers, prepareModel, type Translate, type Marker, type Note } from "./stages";
import { drawGuide, scanFrame, framing, paint, panelPosition, srt, type Scene, type Renderer } from "./overlay";
import { readableClock } from "./clockVision";
import { readCorners, type Box, type Point, type Observation } from "./vision";
import s from "./studio.module.css";

const empty: Observation[] = [];
const noTimes: number[] = [];
const noMoves: TimedMove[] = [];
const initial: Range = { inspection: 0, start: 0, end: 0 };
function failureText(failure: Failure, tr: Translate) {
  return {
    "low-fps": tr("原片帧率不足，请使用更高帧率的原始录像。", "Use an original recording with a higher frame rate."),
    "unknown-fps": tr("无法核实计时区间的原始帧率。", "Cannot verify the frame rate of this solve."),
    initial: tr("计时起点无法唯一校准打乱朝向。", "No unique scramble pose at the start."),
    gap: tr("连续画面不足。", "Tracking was interrupted."),
    ambiguous: tr("有多种转动或朝向符合画面。", "More than one turn or pose fits."),
    conflict: tr("画面与合法转动不一致。", "No legal turn matches the frame."),
    unfinished: tr("无法从还原终态逐步核对至打乱。", "The solved state could not be verified back to the scramble."),
  }[failure];
}

export default function Studio() {
  const { locale, t, tf } = useI18n();
  const { decimal, timestamp, preciseSeconds } = reviewFormats(locale);
  const tr = useCallback<Translate>((cn, en) => (locale === "zh-CN" || locale === "yue-Hant-HK" ? cn : en), [locale]);
  const projectInput = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLInputElement>(null),
    video = useRef<HTMLVideoElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const [source, setSource] = useState<Source>(),
    [sourceTimes, setSourceTimes] = useState<number[]>(),
    [event, setEvent] = useState(""),
    [detected, setDetected] = useState(""),
    [result, setResult] = useState<Scan>();
  const [time, setTime] = useState(0),
    [playing, setPlaying] = useState(false),
    [speed, setSpeed] = useState(1);
  const [progress, setProgress] = useState<number | null>(null),
    [exporting, setExporting] = useState<number | null>(null),
    [error, setError] = useState("");
  const scanning = useRef<AbortController | null>(null),
    exporter = useRef<AbortController | null>(null);
  const [restart, setRestart] = useState(0),
    [renderer, setRenderer] = useState<Renderer>();
  const [confirmed, setConfirmed] = useState<{ moves: string; name: string; event: string }>(),
    [manual, setManual] = useState("");
  const [customRange, setRange] = useState<Range | null>(null),
    [customMoves, setMoves] = useState<TimedMove[] | null>(null),
    [customMarkers, setMarkers] = useState<Marker[] | null>(null),
    [notes, setNotes] = useState<Note[]>([]);
  const [shape, setShape] = useState("original"),
    [zoom, setZoom] = useState(1),
    [fill, setFill] = useState(false),
    [guide, setGuide] = useState(false),
    [points, setPoints] = useState<Point[] | null>(null);
  const [region, setRegion] = useState<Box>(),
    [regionStart, setRegionStart] = useState<Point | null | false>(false);
  const [limited, setLimited] = useState(false);
  const scanFrom = limited && customRange ? Math.max(0, customRange.inspection - 0.1) : 0;
  const scanTo = limited && customRange && source ? Math.min(source.duration, customRange.end + 0.1) : source?.duration;
  const [keepAudio, setKeepAudio] = useState(true);
  const [showModel, setShowModel] = useState(true),
    [showPanel, setShowPanel] = useState(true);
  const selected = event || confirmed?.event || detected,
    size = cubeSize(selected),
    mode = scanMode(selected);
  const samples = result?.samples ?? empty,
    scramble = confirmed?.moves ?? "";
  const estimated = useMemo(
    () => (source ? suggestRange(samples, source.duration, size, scramble) : initial),
    [samples, source, size, scramble],
  );
  const range = customRange ?? estimated;
  const times = sourceTimes?.length ? sourceTimes : (result?.frameTimes ?? noTimes);
  const fps = averageFps(times);
  const rate = useMemo(() => checkFrameRate(selected, result?.frameTimes ?? noTimes, range), [selected, result, range]);
  const required = rate.minimum;
  const recognition = useMemo(
    () =>
      customMoves || !size || !scramble || !samples.length
        ? undefined
        : recognize(size, scramble, samples, range, rate),
    [size, scramble, samples, range, customMoves, rate],
  );
  const moves = customMoves ?? recognition?.moves ?? noMoves;
  const model = useMemo(
    () => (scramble ? prepareModel(selected, scramble, moves) : undefined),
    [selected, scramble, moves],
  );
  const phases = useMemo(
    () => (model ? modelMarkers(selected, scramble, model, moves, range.start) : []),
    [model, selected, scramble, moves, range.start],
  );
  const complete = useMemo(
    () =>
      !!moves.length &&
      (model?.kind === "cube"
        ? customMoves
          ? verifySolution(model, moves)
          : !!recognition && !recognition.failure
        : phases.at(-1)?.stage === "finish"),
    [model, moves, phases, customMoves, recognition],
  );
  const resume = useMemo(() => {
    const last = customMoves?.at(-1);
    if (rate.failure || !last || complete || model?.kind !== "cube" || !samples.length || last.time >= range.end)
      return;
    return () => resumeMoves(model, samples, range, last.time);
  }, [customMoves, complete, model, samples, range, rate]);
  const markers = useMemo(() => {
    if (customMarkers) return customMarkers.filter((m) => m.time >= range.start && m.time <= range.end);
    return moves.length ? phases : [];
  }, [customMarkers, phases, moves, range]);
  const auto = !customMoves && !!mode;
  const analysis = useMemo(
    () => analyzeSolve(moves, markers, range, complete, auto),
    [moves, markers, range, complete, auto],
  );
  const check = useMemo(
    () =>
      scramble && mode
        ? rankScrambles(
            mode,
            [{ moves: scramble, extra: false, number: 0, group: "" }],
            samples,
            range.inspection,
            inspectionEnd(mode, range),
          )[0]
        : null,
    [mode, scramble, samples, range],
  );
  const readable = useMemo(
    () =>
      samples.filter(
        (sample) =>
          readableClock(sample.dials) ||
          sample.faces.some(
            (f) => f.quality >= 0.65 && new Set(f.cells.filter((c) => c >= 0)).size >= Math.min(3, size),
          ),
      ).length,
    [samples, size],
  );
  const visible = guide && !points ? nearest(samples, time, 0.56) : undefined;
  const scene = useMemo<Scene>(() => {
    const ratio = source ? source.width / source.height : 16 / 9;
    const r = shape === "original" ? ratio : shape === "portrait" ? 9 / 16 : 16 / 9;
    const width = r >= 1 ? 1280 : Math.max(2, Math.round(640 * r) * 2),
      height = r < 1 ? 1280 : Math.max(2, Math.round(640 / r) * 2);
    const next: Scene = {
      width,
      height,
      ratio,
      fill,
      zoom,
      range,
      model,
      moves,
      notes,
      markers,
      scan: result,
      tr,
      showModel,
      showPanel,
      auto,
      analysis,
      complete,
    };
    next.panel = panelPosition(next);
    return next;
  }, [
    source,
    shape,
    fill,
    zoom,
    range,
    model,
    moves,
    notes,
    markers,
    result,
    tr,
    showModel,
    showPanel,
    auto,
    analysis,
    complete,
  ]);
  useEffect(() => {
    if (!["sq1", "minx", "pyram", "clock"].includes(selected)) return;
    let disposed = false,
      instance: Renderer;
    void import("../Wca/Summary/threePuzzle")
      .then(({ createPuzzleRenderer }) => {
        if (!disposed) {
          instance = createPuzzleRenderer();
          setRenderer(instance);
        }
      })
      .catch(() => {
        if (!disposed) setRenderer(undefined);
      });
    return () => {
      disposed = true;
      instance?.dispose();
      setRenderer(undefined);
    };
  }, [selected]);
  useEffect(
    () => () => {
      if (source) URL.revokeObjectURL(source.url);
      exporter.current?.abort();
    },
    [source],
  );
  useEffect(() => {
    if (!source) return;
    const controller = new AbortController();
    void sourceFrameTimes(source.file, controller.signal)
      .catch(() => noTimes)
      .then((times) => {
        if (!controller.signal.aborted) setSourceTimes(times);
      });
    return () => controller.abort();
  }, [source]);
  // Confirming an auto-detected event need not decode the same video again.
  // A later crop or interval change must keep the scramble on that puzzle.
  const confirmedMode = useRef<ReturnType<typeof scanMode> | null>(null);
  useEffect(() => {
    confirmedMode.current = confirmed ? scanMode(confirmed.event) : null;
  }, [confirmed]);
  useEffect(() => {
    if (!source) return;
    const controller = new AbortController();
    scanning.current = controller;
    setProgress(0);
    setError("");
    setResult(undefined);
    scan(source, event ? scanMode(event) : confirmedMode.current, controller.signal, setProgress, {
      region,
      from: scanFrom,
      to: scanTo,
    })
      .then((data) => {
        if (controller.signal.aborted) return;
        // Keep the current event and round while the same file is rescanned.
        // A different detection takes effect only with its own observations.
        const next = data.clock ? "clock" : data.size ? String(data.size).repeat(3) : "";
        if (!event && confirmedMode.current !== null && scanMode(next) !== confirmedMode.current) {
          setRestart((v) => v + 1);
          return;
        }
        setDetected(next);
        setResult(data);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err instanceof ClockVisionUnavailable ? "opencv" : "scan");
      })
      .finally(() => {
        if (!controller.signal.aborted) setProgress(null);
      });
    return () => controller.abort();
  }, [source, event, restart, region, scanFrom, scanTo]);
  const render = useCallback(() => {
    const v = video.current,
      c = canvas.current?.getContext("2d");
    if (!v || !c || v.seeking || v.readyState < 2) return;
    paint(
      c,
      points || regionStart !== false ? { ...scene, showPanel: false } : scene,
      v.currentTime,
      renderer,
      (x, y, w, h) => c.drawImage(v, x, y, w, h),
    );
    if (regionStart) {
      const f = framing(scene);
      c.save();
      c.fillStyle = "#4debd5";
      c.beginPath();
      c.arc(f.x + regionStart.x * f.w, f.y + regionStart.y * f.h, 7, 0, 2 * Math.PI);
      c.fill();
      c.restore();
    } else if (regionStart === false && (guide || points)) drawGuide(c, scene, v.currentTime, points);
  }, [scene, guide, points, regionStart, renderer]);
  useEffect(() => {
    let id = 0;
    function frame() {
      render();
      if (playing) {
        setTime(video.current?.currentTime ?? 0);
        id = requestAnimationFrame(frame);
      }
    }
    frame();
    return () => cancelAnimationFrame(id);
  }, [render, playing]);
  const seek = useCallback(
    (value: number) => {
      const v = video.current;
      if (!v || !source) return;
      v.pause();
      setPoints(null);
      setTime((v.currentTime = Math.min(source.duration, Math.max(0, value))));
    },
    [source],
  );
  const seekStat = useCallback(
    (value: number) => {
      seek(value);
      canvas.current?.parentElement?.scrollIntoView({ block: "nearest" });
    },
    [seek],
  );
  function toggle() {
    const v = video.current;
    if (!v || !source) return;
    setPoints(null);
    if (v.paused) {
      v.playbackRate = speed;
      void v.play().catch(() => setError("play"));
    } else v.pause();
  }
  function reset() {
    setConfirmed(undefined);
    setMoves(null);
    setMarkers(null);
    setError("");
  }
  function open(file?: File) {
    const v = video.current;
    if (!file || !v || exporting !== null) return;
    scanning.current?.abort();
    setProgress(null);
    setSource(undefined);
    setSourceTimes(undefined);
    setDetected("");
    setTime(0);
    setPlaying(false);
    setResult(undefined);
    setRange(null);
    setRegionStart(false);
    setRegion(undefined);
    setLimited(false);
    setPoints(null);
    setNotes([]);
    setMoves(null);
    setMarkers(null);
    setError("");
    if (!event || source) reset();
    v.pause();
    const url = URL.createObjectURL(file);
    v.onloadedmetadata = () => {
      if (!Number.isFinite(v.duration) || v.duration <= 0 || !v.videoWidth) {
        URL.revokeObjectURL(url);
        setError("play");
        return;
      }
      setSource({ file, url, duration: v.duration, width: v.videoWidth, height: v.videoHeight });
      // Seek into the first frame so paused video surfaces are decoded on load.
      v.currentTime = Math.min(0.001, v.duration / 2);
    };
    v.onerror = () => {
      URL.revokeObjectURL(url);
      setError("play");
    };
    v.src = url;
    v.load();
  }
  function confirm(moves: string, name: string) {
    try {
      const cleaned = moves.replace(/[’′]/g, "'").trim();
      prepareModel(selected, cleaned, []);
      reset();
      setConfirmed({ moves: cleaned, name, event: selected });
    } catch {
      setError("scramble");
    }
  }
  function markRegion(clientX: number, clientY: number) {
    if (regionStart === false || !canvas.current) return;
    const rect = canvas.current.getBoundingClientRect(),
      f = framing(scene);
    const x = Math.min(1, Math.max(0, (((clientX - rect.left) * scene.width) / rect.width - f.x) / f.w));
    const y = Math.min(1, Math.max(0, (((clientY - rect.top) * scene.height) / rect.height - f.y) / f.h));
    if (!regionStart) return setRegionStart({ x, y });
    const w = Math.abs(x - regionStart.x),
      h = Math.abs(y - regionStart.y);
    if (w < 0.05 || h < 0.05) return;
    setRegion({ x: Math.min(x, regionStart.x), y: Math.min(y, regionStart.y), w, h });
    setRegionStart(false);
    setGuide(true);
  }
  function markCorner(clientX: number, clientY: number) {
    if (!points || !canvas.current || !result || !video.current || !source) return;
    const rect = canvas.current.getBoundingClientRect(),
      { x, y, w, h } = scanFrame(scene);
    const p = {
      x: ((((clientX - rect.left) * scene.width) / rect.width - x) * result.width) / w,
      y: ((((clientY - rect.top) * scene.height) / rect.height - y) * result.height) / h,
    };
    if (p.x < 0 || p.y < 0 || p.x >= result.width || p.y >= result.height) return;
    const next = [...points, p];
    if (next.length < 4) {
      setPoints(next);
      return;
    }
    const frame = document.createElement("canvas");
    frame.width = result.width;
    frame.height = result.height;
    const c = frame.getContext("2d")!;
    const crop = sourceBox(source, result.region);
    c.drawImage(video.current, crop.x, crop.y, crop.w, crop.h, 0, 0, frame.width, frame.height);
    const faces = readCorners(c.getImageData(0, 0, frame.width, frame.height), size, next);
    setPoints(null);
    setGuide(true);
    if (faces[0].quality < 0.57) {
      setError("corner");
      return;
    }
    setError("");
    // A manual reading replaces just this frame, even at 60/120 fps. Never
    // insert a timestamp into the evidence for the frame-rate requirement.
    const at = times[frameIndex(times, time)] ?? time;
    setResult({
      ...result,
      samples: [...samples.filter((v) => Math.abs(v.time - at) > 0.000001), { time: at, faces }].sort(byTime),
    });
  }
  const changeMoves = useCallback(
    (next: TimedMove[] | null) => {
      try {
        if (next) prepareModel(selected, scramble, next);
        setMoves(next);
        return true;
      } catch {
        return false;
      }
    },
    [selected, scramble],
  );
  function changeRange(next: Range | null) {
    if (customMoves?.some((m) => !fitsRange(selected, m, next ?? estimated))) {
      setError("range");
      return;
    }
    setError("");
    setRange(next);
    if (!next) setLimited(false);
  }
  function saveProject() {
    const project: Project = {
      version: 1,
      event: selected,
      scramble,
      range,
      moves: customMoves,
      markers: customMarkers ? markers : null,
      notes,
      view: { region, shape, zoom, fill, showModel, showPanel },
    };
    download(new Blob([JSON.stringify(project, null, 2)], { type: "application/json" }), "review.json");
  }
  async function loadProject(file?: File) {
    if (!file || !source) return;
    try {
      if (file.size > 2000000) throw Error();
      const project = readProject(await file.text(), source.duration);
      if (video.current?.src !== source.url) return;
      const { view } = project;
      if (project.event !== event) setResult(undefined);
      setEvent(project.event);
      setRange(project.range);
      setRegionStart(false);
      setRegion(view.region);
      setLimited(project.range.end - project.range.inspection < source.duration - 5);
      setMoves(project.moves);
      setMarkers(project.markers);
      setNotes(project.notes);
      setManual(project.scramble);
      setConfirmed(
        project.scramble
          ? { event: project.event, moves: project.scramble, name: tr("复盘文件", "Saved review") }
          : undefined,
      );
      setZoom(view.zoom);
      setFill(view.fill);
      setShowModel(view.showModel);
      setShowPanel(view.showPanel);
      setShape(view.shape);
      setError("");
      seek(project.range.start);
    } catch {
      setError("project");
    }
  }
  async function save() {
    if (!source) return;
    video.current?.pause();
    setExporting(0);
    setError("");
    const controller = new AbortController();
    exporter.current = controller;
    try {
      await exportVideo(source, scene, renderer, controller.signal, setExporting, keepAudio);
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error && err.message === "audio" ? "audio" : "export");
    } finally {
      setExporting(null);
    }
  }
  const errors: Record<string, string> = {
    audio: tr(
      "浏览器无法导出此音轨，请取消保留原声后重试。",
      "Audio export is unavailable. Turn off original audio to retry.",
    ),
    project: tr("无法读取复盘文件，请检查文件格式及视频时长。", "Check the review format and video duration."),
    range: tr("新区间会排除已校正的转动，请先调整记录。", "Edit the moves outside this interval first."),
    play: tr("浏览器无法播放此文件，请尝试 H.264 MP4。", "Cannot play this file. Try H.264 MP4."),
    opencv: tr(
      "OpenCV 加载失败，无法读取魔表。可重新分析或手动录入。",
      "OpenCV failed to load. Retry dial detection or enter the scramble manually.",
    ),
    scan: tr("无法自动读取画面，仍可手动标注。", "Frame analysis failed. Manual editing is available."),
    scramble: tr("打乱无效，请检查项目和转动记号。", "Invalid scramble. Check the event and notation."),
    corner: tr("无法读出这一面，请重选清晰帧。", "Cannot read this face. Try a clearer frame."),
    export: tr(
      "导出失败。请使用支持 WebCodecs 的新版浏览器，或先下载字幕。",
      "Export failed. Try a WebCodecs browser or download captions.",
    ),
  };
  return (
    <div className={s.studio}>
      <header className={s.header}>
        <div>
          <h1>{t("shell.route.tool-video-review")}</h1>
          <p>
            {tr(
              "视频在本机处理。加载分析模块和查询公开打乱时需要联网。",
              "Video stays on your device. Analysis modules and public competition data load over the network.",
            )}
          </p>
        </div>
        <input
          ref={input}
          type="file"
          hidden
          accept="video/*,.mov,.m4v,.mkv"
          onChange={(e) => {
            open(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {source && (
          <button disabled={exporting !== null} onClick={() => input.current?.click()}>
            {tr("更换视频", "Replace video")}
          </button>
        )}
      </header>
      <video
        className={s.decoder}
        aria-hidden="true"
        muted
        preload="auto"
        playsInline
        ref={video}
        onPlay={() => setPlaying(true)}
        onPause={() => {
          setPlaying(false);
          setTime(video.current?.currentTime ?? 0);
        }}
        onSeeked={render}
        onLoadedData={render}
      />
      {error && error !== "scramble" && (
        <div role="alert" className={s.warning}>
          {errors[error]}
        </div>
      )}
      <fieldset disabled={exporting !== null} className={s.layout}>
        <div className={s.left}>
          <div
            className={s.player}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              open(e.dataTransfer.files[0]);
            }}
          >
            {!source ? (
              <div className={s.drop}>
                <svg
                  width="78"
                  height="78"
                  viewBox="0 0 72 72"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M36 5 64 20 64 52 36 67 8 52 8 20Z M8 20 36 35 64 20M36 35V67M22 28V59M50 28V59M8 36 36 51 64 36M22 12.5 50 27.5M50 12.5 22 27.5" />
                </svg>
                <h2>{tr("拖入一段还原视频", "Drop a solve video here")}</h2>
                <p>
                  {tr(
                    "尽量保留观察阶段，让打乱面清晰入镜。",
                    "Keep the inspection and a clear view of the scrambled faces.",
                  )}
                </p>
                <button className={s.primary} onClick={() => input.current?.click()}>
                  {tr("选择本地视频", "Choose local video")}
                </button>
                <small>MP4 · MOV · WebM</small>
                <small>{t("videoReview.rateRequirements")}</small>
              </div>
            ) : (
              <>
                <canvas
                  ref={canvas}
                  width={scene.width}
                  height={scene.height}
                  style={{ cursor: points || regionStart !== false ? "crosshair" : "pointer" }}
                  aria-label={tr("复盘画面", "Review preview")}
                  onClick={(e) =>
                    regionStart !== false
                      ? markRegion(e.clientX, e.clientY)
                      : points
                        ? markCorner(e.clientX, e.clientY)
                        : toggle()
                  }
                />
                <div className={s.controls}>
                  <div className={s.track}>
                    <input
                      type="range"
                      min={0}
                      max={source.duration}
                      step={0.001}
                      value={time}
                      aria-label={tr("播放进度", "Seek")}
                      onChange={(e) => seek(e.target.valueAsNumber)}
                    />
                    {markers.map((m, i) => (
                      <i
                        key={i}
                        title={stageLabel(m.stage, tr)}
                        style={{ left: `${(m.time / source.duration) * 100}%` }}
                      />
                    ))}
                  </div>
                  <div className={s.row}>
                    <button onClick={toggle}>{playing ? tr("暂停", "Pause") : tr("播放", "Play")}</button>
                    <button
                      disabled={times.length < 2}
                      onClick={() => seek(adjacentFrame(times, time, -1))}
                      aria-label={tr("上一帧", "Previous frame")}
                    >
                      −
                    </button>
                    <button
                      disabled={times.length < 2}
                      onClick={() => seek(adjacentFrame(times, time, 1))}
                      aria-label={tr("下一帧", "Next frame")}
                    >
                      +
                    </button>
                    <b>
                      {timestamp(time)} / {preciseSeconds(source.duration)}
                    </b>
                    <select
                      aria-label={tr("倍速", "Speed")}
                      value={speed}
                      onChange={(e) => {
                        setSpeed(+e.target.value);
                        video.current!.playbackRate = +e.target.value;
                      }}
                    >
                      {[0.1, 0.25, 0.5, 0.75, 1, 1.5, 2].map((n) => (
                        <option key={n} value={n}>
                          {n}×
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </>
            )}
          </div>
          {source && (
            <section className={s.card}>
              <div className={s.row}>
                <strong>{source.file.name}</strong>
                <small>
                  {source.width} × {source.height} ·{" "}
                  {fps
                    ? tf("videoReview.sourceRate", { rate: decimal(fps) })
                    : sourceTimes
                      ? t("videoReview.unknownRate")
                      : t("videoReview.readingRate")}
                </small>
              </div>
              <div className={s.row}>
                <button
                  onClick={() => {
                    video.current?.pause();
                    setPoints(null);
                    setRegionStart(regionStart === false ? null : false);
                  }}
                >
                  {regionStart !== false
                    ? tr("取消框选", "Cancel selection")
                    : region
                      ? tr("重新框选", "Change detection area")
                      : tr("框选识别区域", "Set detection area")}
                </button>
                {region && (
                  <button
                    onClick={() => {
                      setRegion(undefined);
                      setRegionStart(false);
                      setPoints(null);
                    }}
                  >
                    {tr("恢复全画面", "Use full frame")}
                  </button>
                )}
                <label className={s.toggle}>
                  <input
                    type="checkbox"
                    checked={limited}
                    onChange={(e) => {
                      if (e.target.checked && !customRange) setRange(range);
                      setLimited(e.target.checked);
                      setPoints(null);
                    }}
                  />
                  {tr("仅分析选定片段", "Scan selected interval only")}
                </label>
              </div>
              {regionStart !== false && (
                <small>
                  {regionStart
                    ? tr(
                        "点选对角，宽高各至少占画面的 5%。",
                        "Pick the opposite corner. Minimum width and height are 5%.",
                      )
                    : tr(
                        "点选矩形区域的第一个角，保留全程手部和魔方，避开模型和字幕。",
                        "Pick the first corner. Include the hands and cube throughout the solve, excluding overlays.",
                      )}
                </small>
              )}
              {(region || limited) && (
                <small>
                  {tr(
                    "识别范围只影响分析。预览和导出保留原画面及时间轴。",
                    "Detection limits affect analysis only. Preview and export retain the full frame and timeline.",
                  )}
                </small>
              )}
              {!!required && result && (
                <div className={s.row} role="status">
                  <small>{tf("videoReview.trackingMinimum", { rate: required })}</small>
                  {rate.fps == null ? (
                    <b>{t("videoReview.unverifiedRate")}</b>
                  ) : rate.failure ? (
                    <b>{tf("videoReview.lowRate", { rate: decimal(rate.fps) })}</b>
                  ) : (
                    <small>{tf("videoReview.sufficientRate", { rate: decimal(rate.fps) })}</small>
                  )}
                  {rate.failure && (
                    <small>
                      {tr(
                        "仍可比对打乱、校准初态、手动录入和导出。",
                        "Scramble matching, calibration, manual editing and export are still available.",
                      )}
                    </small>
                  )}
                </div>
              )}
              {progress !== null ? (
                <div className={s.row} role="status">
                  <span>
                    {tr("分析画面", "Analyzing")} {progress}%
                  </span>
                  <progress max={100} value={progress} />
                  <button
                    onClick={() => {
                      scanning.current?.abort();
                      setProgress(null);
                    }}
                  >
                    {tr("停止", "Stop")}
                  </button>
                </div>
              ) : (
                <div className={s.row}>
                  <span role="status">
                    {result
                      ? size
                        ? readable >= 2
                          ? `${tr("可读帧", "Readable frames")} ${readable} / ${samples.length}`
                          : tr("可读帧不足，请选四角校正。", "Too few readable frames. Mark four corners.")
                        : mode === "clock"
                          ? `${tr("可读表盘帧", "Readable dial frames")} ${readable} / ${samples.length}`
                          : selected
                            ? tr("异形项目支持手动复盘。", "Manual review for this puzzle.")
                            : tr("无法识别项目，请手动选择。", "Puzzle unknown. Choose an event.")
                      : tr("未分析", "Not analyzed")}
                  </span>
                  <button
                    onClick={() => {
                      setResult(undefined);
                      setPoints(null);
                      setRestart(restart + 1);
                    }}
                  >
                    {tr("重新分析", "Analyze again")}
                  </button>
                </div>
              )}
              {!!result && (
                <div className={s.row}>
                  <label className={s.toggle}>
                    <input type="checkbox" checked={guide} onChange={(e) => setGuide(e.target.checked)} />
                    {tr("定位框（仅预览）", "Detection guide (preview)")}
                  </label>
                  {!!size && (
                    <button
                      onClick={() => {
                        video.current?.pause();
                        setRegionStart(false);
                        setPoints(points ? null : []);
                      }}
                    >
                      {points ? tr("取消", "Cancel") : tr("手选四角", "Mark four corners")}
                    </button>
                  )}
                  {points && (
                    <small>
                      {tr("顺时针点选同一面的四个外角", "Select the four outer corners of one face clockwise")} ·{" "}
                      {points.length}/4
                    </small>
                  )}
                </div>
              )}
              {visible?.dials && (
                <small>
                  {tr("指针读数（从左到右，逐行）", "Dial hours by row")} ·{" "}
                  {visible.dials.map((v) => (v < 0 ? "–" : v || 12)).join("  ")}
                </small>
              )}
              {visible && !visible.dials && (
                <small>
                  {tr("可见面", "Visible faces")} · {visible.faces.length} {tr("实测色格", "Measured stickers")} ·{" "}
                  {visible.faces.map((f) => f.cells.filter((c) => c >= 0).length).join(" + ")}
                </small>
              )}
              {guide && !points && !!size && (
                <small>
                  {tr(
                    "青线标出共边，色点表示实测贴纸，黄箭头表示手指相对魔方的运动。",
                    "Teal outlines show shared edges. Dots show measured colours. Yellow arrows show relative finger motion.",
                  )}
                </small>
              )}
              {confirmed && moves.length > 0 && (
                <strong>
                  {turnCount(moves)} {tr("步", "moves")} ·{" "}
                  {complete ? tr("模型已还原", "Solved in simulation") : tr("尚未验证还原", "Solve unverified")}
                </strong>
              )}
              {mode === "clock" && !customMoves && confirmed && (
                <div className={s.hint} role="status">
                  <strong>{tr("自动识别 0% · 无法识别", "Automatic review 0% · Unable to recognize")}</strong>
                  <small>
                    {tr(
                      "魔表仅比对初态指针。拨轮和按针操作需手动录入。",
                      "Clock matching covers the initial dial readings only. Enter wheel turns and pins manually.",
                    )}
                  </small>
                </div>
              )}
              {recognition && (
                <div className={s.hint} role="status">
                  {recognition.failure ? (
                    <>
                      <strong>{tr("自动识别 0% · 无法识别", "Automatic review 0% · Unable to recognize")}</strong>
                      <div className={s.row}>
                        <small>{failureText(recognition.failure, tr)}</small>
                        {recognition.time != null && (
                          <button
                            onClick={() => {
                              setGuide(true);
                              seekStat(recognition.time!);
                            }}
                          >
                            {tr("查看原片", "Check frame")} · {preciseSeconds(recognition.time)}
                          </button>
                        )}
                      </div>
                      {recognition.failure === "low-fps" && recognition.visual && (
                        <div className={s.row}>
                          <small>
                            {tr("画面检查", "Visual check")} ·{" "}
                            {recognition.visual.failure
                              ? failureText(recognition.visual.failure, tr)
                              : tr(
                                  "画面可连续跟踪，原片帧率仍未达标。",
                                  "Continuous tracking, below the required frame rate.",
                                )}
                          </small>
                          {recognition.visual.time != null && (
                            <button
                              onClick={() => {
                                setGuide(true);
                                seekStat(recognition.visual!.time!);
                              }}
                            >
                              {tr("查看首个断点", "First tracking break")} · {preciseSeconds(recognition.visual.time)}
                            </button>
                          )}
                        </div>
                      )}
                    </>
                  ) : (
                    <strong>
                      {tr("自动识别 100% · 全程核验通过", "Automatic review 100% · Full sequence verified")}
                    </strong>
                  )}
                  <small>
                    {tr(
                      "百分比表示整段核验是否通过。手动录入可单独复盘。",
                      "The percentage indicates pass or fail for the entire sequence. Manual review is separate.",
                    )}
                  </small>
                </div>
              )}
              {customMoves && (
                <small>
                  {tr(
                    "正在按录入解法演算，未验证视频动作。",
                    "Simulated from entered moves. Video actions are unverified.",
                  )}
                </small>
              )}
              {model?.kind === "cube" && (
                <StatePanel
                  {...{
                    model,
                    moves,
                    time,
                    seek: seekStat,
                    auto,
                    verified: complete,
                    tr,
                    range,
                    samples,
                  }}
                />
              )}
            </section>
          )}
          {source && confirmed && analysis && (
            <StatsPanel
              key={selected + source.url + scramble}
              analysis={analysis}
              tr={tr}
              seek={seekStat}
              active={phaseAt(analysis, time)}
            />
          )}
          {source && (
            <Timeline
              key={selected + source.url}
              {...{
                event: selected,
                tr,
                time,
                range,
                duration: source.duration,
                seek,
                markers,
                setMarkers,
                moves,
                notes,
                setNotes,
                confirmed: !!confirmed,
                auto: !customMoves,
                resume,
              }}
              setRange={changeRange}
              resetRange={() => changeRange(null)}
              setMoves={changeMoves}
            />
          )}
        </div>
        <aside className={s.left}>
          <section className={s.card}>
            <h2>{tr("项目与打乱", "Event & scramble")}</h2>
            <label>
              {tr("项目", "Event")}
              <select
                aria-label={tr("项目", "Event")}
                value={event}
                onChange={(e) => {
                  reset();
                  setManual("");
                  setResult(undefined);
                  setDetected("");
                  setEvent(e.target.value);
                  setPoints(null);
                }}
              >
                <option value="">
                  {tr("自动识别项目", "Detect puzzle")}
                  {!event && selected ? ` · ${CubesCn(selected, locale)}` : ""}
                </option>
                {events.map((id) => (
                  <option key={id} value={id}>
                    {CubesCn(id, locale)}
                  </option>
                ))}
              </select>
            </label>
            {!!required && !result && <small>{tf("videoReview.trackingMinimum", { rate: required })}</small>}
            <Competition
              {...{ tr, event: selected, samples, range, confirm, reset, seek }}
              duration={source?.duration ?? 0}
              selectInspection={!confirmed && source ? changeRange : undefined}
            />
            <label>
              {tr("或手动输入打乱", "Or enter a scramble")}
              <textarea
                disabled={!selected}
                rows={3}
                placeholder={
                  selected
                    ? tr("粘贴完整打乱公式", "Paste a full scramble")
                    : tr("先导入视频或选择项目", "Load a video or choose an event")
                }
                value={manual}
                onChange={(e) => setManual(e.target.value)}
              />
            </label>
            <button disabled={!selected || !manual.trim()} onClick={() => confirm(manual, tr("手动输入", "Manual"))}>
              {tr("使用输入的打乱", "Use entered scramble")}
            </button>
            {error === "scramble" && <small role="alert">{errors.scramble}</small>}
            {confirmed && (
              <div className={s.hint}>
                <div className={s.row}>
                  <strong>
                    {tr("已确认", "Confirmed")} · {confirmed.name}
                  </strong>
                  <button onClick={reset}>{tr("清除", "Clear")}</button>
                </div>
                {check &&
                  !!samples.length &&
                  (check.frames >= 2 ? (
                    <div className={s.row}>
                      <small>
                        {mode === "clock"
                          ? tr("初态指针已匹配", "Initial dials matched")
                          : tr("初态朝向已校准", "Initial pose calibrated")}{" "}
                        · {check.frames} {tr("帧", "frames")}
                      </small>
                      <button
                        onClick={() => {
                          setGuide(true);
                          seekStat(check.bestTime!);
                        }}
                      >
                        {tr("查看校准帧", "View calibration")}
                      </button>
                    </div>
                  ) : (
                    <small>
                      {tr(
                        "无法校准初态，请核对打乱和观察区间。",
                        "Cannot calibrate. Check the scramble and inspection range.",
                      )}
                    </small>
                  ))}
                <small>{scramble}</small>
              </div>
            )}
          </section>
          {source && (
            <section className={s.card}>
              <h2>{tr("画面与导出", "Framing & export")}</h2>
              <div className={s.row}>
                <select
                  value={shape}
                  aria-label={tr("画幅", "Aspect ratio")}
                  onChange={(e) => setShape(e.target.value)}
                >
                  <option value="original">{tr("原比例", "Original")}</option>
                  <option value="landscape">16:9</option>
                  <option value="portrait">9:16</option>
                </select>
                <select
                  value={fill ? "fill" : "fit"}
                  aria-label={tr("取景", "Framing")}
                  onChange={(e) => setFill(e.target.value === "fill")}
                >
                  <option value="fit">{tr("适应", "Fit")}</option>
                  <option value="fill">{tr("填充", "Fill")}</option>
                </select>
              </div>
              <label>
                {tr("缩放", "Zoom")} · {Math.round(zoom * 100)}%
                <input
                  type="range"
                  min={1}
                  max={2}
                  step={0.01}
                  value={zoom}
                  onChange={(e) => setZoom(e.target.valueAsNumber)}
                />
              </label>
              <div className={s.row}>
                <label className={s.toggle}>
                  <input type="checkbox" checked={showPanel} onChange={(e) => setShowPanel(e.target.checked)} />
                  {tr("计时与阶段", "Timer & phases")}
                </label>
                <label className={s.toggle}>
                  <input
                    type="checkbox"
                    checked={showModel}
                    disabled={!showPanel}
                    onChange={(e) => setShowModel(e.target.checked)}
                  />
                  {tr("魔方状态", "Puzzle state")}
                </label>
              </div>
              <label className={s.toggle}>
                <input type="checkbox" checked={keepAudio} onChange={(e) => setKeepAudio(e.target.checked)} />
                {tr("导出时保留原声", "Keep original audio on export")}
              </label>
              <div className={s.row}>
                <input
                  ref={projectInput}
                  hidden
                  type="file"
                  accept="application/json,.json"
                  onChange={(e) => {
                    void loadProject(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <button disabled={!selected || progress !== null} onClick={saveProject}>
                  {tr("保存复盘", "Save review")}
                </button>
                <button onClick={() => projectInput.current?.click()}>{tr("载入复盘", "Load review")}</button>
              </div>
              <small>
                {tr(
                  "复盘文件保存打乱、区间、手动记录、字幕与画幅。先打开原片，再载入 JSON。",
                  "Save the scramble, timing, edits, captions and framing. Open the original video before loading the JSON file.",
                )}
              </small>
              <button className={s.primary} disabled={progress !== null || !!points} onClick={save}>
                {tr("导出复盘视频", "Export video")}
              </button>
              <button
                onClick={() =>
                  download(new Blob([srt(scene, source.duration)], { type: "text/plain;charset=utf-8" }), "review.srt")
                }
              >
                {t("videoReview.downloadCaptions")}
              </button>
              <small>
                {tr(
                  "另存带字幕的视频，优先使用 MP4，编码器不可用时使用 WebM。原文件保持不变。",
                  "Save a new video with captions in MP4, or WebM if required. The source stays intact.",
                )}
              </small>
            </section>
          )}
        </aside>
      </fieldset>
      {exporting !== null && (
        <div role="status" className={s.progress}>
          {tr("正在导出", "Exporting")} · {exporting}% <progress value={exporting} max={100} />{" "}
          <button onClick={() => exporter.current?.abort()}>{tr("取消", "Cancel")}</button>
        </div>
      )}
    </div>
  );
}
