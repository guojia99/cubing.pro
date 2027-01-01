"use client";

import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { LuArrowLeft, LuArrowRight, LuShieldCheck, LuBox, LuChevronRight, LuDownload, LuPictureInPicture2, LuTriangleAlert } from "react-icons/lu";
import { useI18n } from "@/contexts/I18nProvider";
import { CubesCn } from "@/components/CubeIcon/cube";
import { reviewFormats } from "./measurements";
import { Methods, SourceLabel, Steps, Upload, type Method, type Step } from "./Workflow";
import { Competition } from "./Competition";
import { InitialPanel } from "./InitialPanel";
import { reconstructInitial } from "./initialState";
import { Timeline } from "./Timeline";
import { calibrateTiming, type TimingAnchor } from "./solveTiming";
import { corroborateTurns } from "./turnEvidence";
import { ActionTimeline, HoldingSummary } from "./ActionTimeline";
import { reviewHolding } from "./holding";
import { DebugPanel } from "./DebugPanel";
import { OcclusionSheet } from "./OcclusionSheet";
import { analysisLog, occludedCells, occlusionAlerts, previewSample, type RunEvent, type RecordEvent } from "./diagnostics";
import { firstLayerTurn } from "./turnStart";
import { solveHandUsage, turnHandUsage } from "./handUsage";
import { videoAttempts, videoPickup } from "./solveMotion";
import { StatePanel } from "./StatePanel";
import { StatsPanel } from "./StatsPanel";
import { analyzeSolve, phaseAt } from "./statistics";
import { events, readProject, packViews, unpackViews, turnCount, fitsRange, type Project, type ReplayPosition } from "./project";
import { pageSeconds, prepareReplay } from "./replay";
import { finishPageAt } from "./finish";
import { inspectionView, replayView, type ViewKey } from "./inspectionView";
import { TitlePreview } from "./TitlePreview";
import { adjacentFrame, averageFps, checkFrameRate, frameIndex } from "./frameRate";
import {
  sourceFrameTimes,
  scan,
  download,
  exportVideo,
  type Scan,
  type Source,
} from "./media";
import {
  recognize,
  verifySolution,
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
import {
  clipFootage,
  drawHands,
  drawGuide,
  drawOcclusion,
  paint,
  panelPosition,
  prepareFinish,
  srt,
  type Scene,
  type Renderer,
} from "./overlay";
import type { Observation } from "./vision";
import s from "./studio.module.css";

const empty: Observation[] = [];
const noTimes: number[] = [];
const noMoves: TimedMove[] = [];
const initial: Range = { inspection: 0, start: 0, end: 0 };
function failureText(failure: Failure, tr: Translate) {
  return {
    visibility: tr("可连续核对的多面色格不足。", "Not enough consistent multi-face readings."),
    clarity: tr("清晰可读的色格不足。", "Too few clearly readable stickers."),
    interference: tr("检测到持续干扰，无法锁定同一颗魔方。", "Could not consistently track the same cube."),
    "low-fps": tr("原片帧率不足，请使用更高帧率的原始录像。", "Use an original recording with a higher frame rate."),
    "unknown-fps": tr("无法核实计时区间的原始帧率。", "Cannot verify the frame rate of this solve."),
    initial: tr("无法从起手画面确定打乱朝向。", "No unique scramble pose at the start."),
    gap: tr("连续画面不足。", "Tracking was interrupted."),
    ambiguous: tr("有多种转动或朝向符合画面。", "More than one turn or pose fits."),
    conflict: tr("画面与合法转动不一致。", "No legal turn matches the frame."),
    unfinished: tr("无法从还原终态逐步核对至打乱。", "The solved state could not be verified back to the scramble."),
  }[failure];
}

export default function Studio() {
  const { locale, t, tf } = useI18n();
  const { decimal, timestamp, preciseSeconds, percent } = reviewFormats(locale);
  const tr = useCallback<Translate>((cn, en) => (locale === "zh-CN" || locale === "yue-Hant-HK" ? cn : en), [locale]);
  const projectInput = useRef<HTMLInputElement>(null);
  const studio = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null),
    video = useRef<HTMLVideoElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const [step, setStep] = useState<Step>("upload");
  const [method, setMethod] = useState<Method>();
  const [tool, setTool] = useState<"scramble" | "timeline">("scramble");
  // Visiting setup or export must not restart the decoder or discard edits.
  const [scanStarted, setScanStarted] = useState(false);
  const configuring = step === "method";
  const reviewing = step === "review";
  useEffect(() => {
    const page = studio.current;
    if (page && page.getBoundingClientRect().top < 0) page.scrollIntoView({ block: "start" });
  }, [step]);
  const [source, setSource] = useState<Source>(),
    [sourceTimes, setSourceTimes] = useState<number[]>(),
    [event, setEvent] = useState(""),
    [detected, setDetected] = useState(""),
    [result, setResult] = useState<Scan>();
  const [time, setTime] = useState(0),
    [playingFrom, setPlayingFrom] = useState<number>(),
    [speed, setSpeed] = useState(1);
  const playing = playingFrom !== undefined;
  const [progress, setProgress] = useState<number | null>(null),
    [exporting, setExporting] = useState<number | null>(null),
    [error, setError] = useState("");
  const scanning = useRef<AbortController | null>(null),
    exporter = useRef<AbortController | null>(null);
  const [preview, setPreview] = useState<Scan>();
  const [runEvents, setRunEvents] = useState<RunEvent[]>([]);
  const started = useRef(0);
  const record = useCallback<RecordEvent>((code, data) => {
    const elapsedMs = Math.round(performance.now() - started.current);
    setRunEvents((entries) => [...entries, { code, elapsedMs, ...data }]);
  }, []);
  const [restart, setRestart] = useState(0),
    [renderer, setRenderer] = useState<Renderer>();
  const [confirmed, setConfirmed] = useState<{ moves: string; name: string; event: string; derived?: boolean }>(),
    [manual, setManual] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [timing, setTiming] = useState<{ range: Range; pendingStart: boolean; evidence?: Range } | null>(null),
    [customMoves, setMoves] = useState<TimedMove[] | null>(null),
    [customSetup, setSetup] = useState<string>(),
    [customViews, setViews] = useState<ViewKey[]>(),
    [customMarkers, setMarkers] = useState<Marker[] | null>(null),
    [notes, setNotes] = useState<Note[]>([]);
  const [shape, setShape] = useState("original"),
    [zoom, setZoom] = useState(1),
    [fill, setFill] = useState(false),
    [guide, setGuide] = useState(false),
    [skeleton, setSkeleton] = useState(false),
    [tracks, setTracks] = useState(false);
  const customRange = timing?.range;
  const scanFrom = 0;
  const scanTo = source?.duration;
  const [keepAudio, setKeepAudio] = useState(true);
  const [replayPosition, setReplayPosition] = useState<ReplayPosition>();
  const [showModel, setShowModel] = useState(true),
    [showPanel, setShowPanel] = useState(true),
    [showFinish, setShowFinish] = useState(false);
  const [finishPreview, setFinishPreview] = useState<number>();
  const motionSamples = result?.samples ?? empty;
  const samples = motionSamples,
    scramble = confirmed?.moves ?? "";
  const size = cubeSize(event || confirmed?.event || detected);
  const attempts = useMemo(() => videoAttempts(samples, size, scanTo ?? 0), [samples, size, scanTo]);
  const current = attempts[attempt] ?? attempts[0];
  const pickup = useMemo(() => current ?? videoPickup(samples, size, scanFrom, scanTo ?? 0), [current, samples, size, scanFrom, scanTo]);
  const firstTurn = useMemo(() => firstLayerTurn(current ? samples.filter((s) => s.time >= (current.execution ?? current.inspection) && s.time <= current.end) : samples, size), [samples, size, current]);
  const estimated = useMemo(
    () => current ?? (source ? suggestRange(samples, source.duration, size, scramble, firstTurn ?? null) : initial),
    [current, samples, source, size, scramble, firstTurn],
  );
  const range = customRange ?? estimated;
  const inspectionFrom = customRange?.inspection ?? estimated.inspection;
  const inspectionTo = range.execution ?? customRange?.start ?? pickup?.start ?? firstTurn;
  const openingEnd = pickup && !customRange ? pickup.end ?? scanTo : undefined;
  const recovered = useMemo(
    () => size && samples.length ? reconstructInitial(size, samples, inspectionFrom, inspectionTo, openingEnd) : undefined,
    [size, samples, inspectionFrom, inspectionTo, openingEnd],
  );
  const usage = useMemo(
    () => {
      if (size !== 3) return;
      if (customRange) return solveHandUsage(motionSamples, customRange.start, customRange.end, undefined, true);
      if (pickup) return solveHandUsage(motionSamples, inspectionFrom, scanTo ?? 0, pickup);
      if (firstTurn != null) return turnHandUsage(motionSamples, firstTurn, estimated.end);
    },
    [motionSamples, size, customRange, firstTurn, estimated.end, inspectionFrom, scanTo, pickup],
  );
  const selected = event || confirmed?.event || (range.execution != null ? "333bf" : size === 3 && result ? usage?.event ?? "333" : detected);
  const mode = scanMode(selected);
  // Keep the inferred event (and its competition selection) during a rescan.
  useEffect(() => {
    if (result && !event && !confirmed && selected !== detected) setDetected(selected);
  }, [result, event, confirmed, selected, detected]);
  const times = sourceTimes?.length ? sourceTimes : (result?.frameTimes ?? noTimes);
  const fps = averageFps(times);
  // The frames that verified a solution can include the settled cube after
  // the actual stop. Re-timing that solve must not cut off those frames.
  const evidence = timing?.evidence ?? range;
  const trackingRate = useMemo(() => checkFrameRate(selected, result?.frameTimes ?? noTimes, evidence), [selected, result, evidence]);
  const rate = useMemo(
    () => evidence === range ? trackingRate : checkFrameRate(selected, result?.frameTimes ?? noTimes, range),
    [selected, result, evidence, range, trackingRate],
  );
  const required = rate.minimum;
  const rawRecognition = useMemo(
    () =>
      customMoves || !size || !scramble || !samples.length
        ? undefined
        : recognize(size, scramble, samples, evidence, trackingRate),
    [size, scramble, samples, evidence, customMoves, trackingRate],
  );
  const holding = useMemo(
    () =>
      size === 3 && samples.length && !customMoves
        ? reviewHolding(
            samples,
            scramble,
            rawRecognition?.failure ? noMoves : (rawRecognition?.moves ?? noMoves),
            evidence,
          )
        : undefined,
    [size, samples, scramble, rawRecognition, customMoves, evidence],
  );
  const held = holding?.replay;
  const recognition = useMemo(
    () => (held && rawRecognition ? { ...rawRecognition, moves: held.moves } : rawRecognition),
    [held, rawRecognition],
  );
  const moves = customMoves ?? recognition?.moves ?? noMoves;
  const setup = customMoves ? customSetup : held?.setup;
  const modelScramble = setup ? `${scramble} ${setup}` : scramble;
  const model = useMemo(
    () => (scramble ? prepareModel(selected, modelScramble, moves) : undefined),
    [selected, scramble, modelScramble, moves],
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
          sample.faces.some(
            (f) => f.quality >= 0.65 && new Set(f.cells.filter((c) => c >= 0)).size >= Math.min(3, size),
          ),
      ).length,
    [samples, size],
  );
  const handUnavailable = !!size && !!samples.length && !samples.at(-1)?.hands;
  const replay = size ? replayPosition : undefined;
  // A provisional range still lets us search for a scramble. Editing its
  // other bounds, saving it or recording a regrip does not confirm a turn.
  const unconfirmedStart = timing ? timing.pendingStart : firstTurn == null && !pickup;
  const pendingStart = unconfirmedStart && !complete && !(customMoves && turnCount(customMoves));
  const viewKeys = customMoves ? customViews : holding?.keys;
  const modelView = useMemo(() => {
    if (model?.kind !== "cube") return;
    if (complete && viewKeys?.length) return replayView(viewKeys, model, moves.length, setup);
    if (!setup && !moves.length && showPanel && showModel) return inspectionView(model, samples, range);
  }, [model, complete, viewKeys, setup, moves, samples, range, showPanel, showModel]);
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
      modelView,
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
      pendingStart,
    };
    if (replay) next.replay = prepareReplay(next, scramble, replay, setup);
    if (next.replay) next.showPanel = true;
    else next.panel = panelPosition(next);
    if (showFinish) next.finish = prepareFinish(next);
    return next;
  }, [
    source,
    replay,
    scramble,
    setup,
    shape,
    fill,
    zoom,
    range,
    model,
    modelView,
    moves,
    notes,
    markers,
    result,
    tr,
    showModel,
    showPanel,
    showFinish,
    auto,
    analysis,
    complete,
    pendingStart,
  ]);
  const finish = scene.finish;
  const finishIndex = finish ? finishPageAt(finish, finishPreview ?? time) : -1;
  const hold = Math.max(0, (finish?.end ?? 0) - (source?.duration ?? 0));
  const exportDuration = (source?.duration ?? 0) + hold + (scene.replay?.duration ?? 0);
  const debugScan = scene.scan ?? preview;
  const localScan = result ?? preview;
  const isScanning = progress !== null;
  const corroborations = useMemo(() => corroborateTurns(size, samples), [size, samples]);
  const alerts = useMemo(() => occlusionAlerts(localScan?.samples ?? empty), [localScan]);
  const log = useMemo(() => source && analysisLog({
    source, event: selected, fps, from: scanFrom, to: scanTo ?? source.duration, range, rate, firstTurn, scan: localScan, occlusions: alerts.windows,
    corroborations, recognition, holding, manual: !!customMoves, readable, events: runEvents, scanning: isScanning,
  }), [source, selected, fps, scanFrom, scanTo, range, rate, firstTurn, localScan, alerts, corroborations, recognition, holding, customMoves, readable, runEvents, isScanning]);
  const occlusions = log?.scan?.occlusions;
  const currentFrame = previewSample(localScan, times, time);
  const covered = currentFrame && alerts.times.has(currentFrame.time) ? occludedCells(currentFrame) : 0;
  // Hold confirmed alerts across display refreshes, never across seeks.
  const hitTimes = useMemo(() => Array.from(alerts.times), [alerts]);
  const lastHit = hitTimes[frameIndex(hitTimes, time)];
  const recentlyCovered = playing && currentFrame && lastHit <= time && lastHit >= Math.max(playingFrom, time - 0.4 * speed);
  const renderCube = !!scene.replay || (scene.showPanel && scene.showModel && !!scene.model);
  useEffect(() => {
    if (!renderCube) return;
    let disposed = false,
      instance: Renderer;
    void import("../Wca/Summary/threePuzzle")
      .then(({ createPuzzleRenderer }) => {
        if (!disposed) {
          instance = createPuzzleRenderer(undefined, { resolution: 512, cubeRotation: [0.45, -0.62, 0] });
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
  }, [renderCube]);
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
  // A later rescan must keep the scramble on that puzzle.
  const confirmedMode = useRef<ReturnType<typeof scanMode> | null>(null);
  useEffect(() => {
    confirmedMode.current = confirmed ? scanMode(confirmed.event) : null;
  }, [confirmed]);
  useEffect(() => {
    if (!source || !scanStarted) return;
    const controller = new AbortController();
    scanning.current = controller;
    started.current = performance.now();
    setRunEvents([{ code: "start", elapsedMs: 0 }]);
    const scanType = event ? scanMode(event) : confirmedMode.current;
    if (scanType === null) record("probe");
    let measured: boolean | undefined, milestone = 0;
    setPreview(undefined);
    setProgress(0);
    setError("");
    setTiming((prev) => prev?.evidence ? { ...prev, evidence: undefined } : prev);
    setResult(undefined);
    scan(source, scanType, controller.signal, (value) => {
      if (!controller.signal.aborted) setProgress(value);
    }, {
      from: scanFrom,
      to: scanTo,
      onPreview: (snapshot, percent) => {
        if (controller.signal.aborted) return;
        setPreview(snapshot);
        const samples = snapshot.samples.length;
        const last = snapshot.samples[samples - 1];
        if (samples === 1 && snapshot.size) record(snapshot.frameTimes?.length ? "native" : "fallback");
        if (snapshot.size && measured !== !!last.hands) {
          record(last.hands ? "hand-ready" : measured ? "hand-lost" : "hand-unavailable", { time: last.time });
          measured = !!last.hands;
        }
        if (percent < 100 && Math.floor(percent / 25) > milestone) {
          milestone = Math.floor(percent / 25);
          record("progress", { samples, progress: percent, time: last.time });
        }
      },
    })
      .then((data) => {
        if (controller.signal.aborted) return;
        // Keep the current event and round while the same file is rescanned.
        // A different detection takes effect only with its own observations.
        const next = data.size ? String(data.size).repeat(3) : "";
        if (!event && confirmedMode.current !== null && scanMode(next) !== confirmedMode.current) {
          setRestart((v) => v + 1);
          return;
        }
        setDetected(next);
        setResult(data);
        record("complete", { samples: data.samples.length });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setError("scan");
        record("scan-error");
      })
      .finally(() => {
        if (controller.signal.aborted) return;
        setPreview(undefined);
        setProgress(null);
      });
    return () => controller.abort();
  }, [source, scanStarted, event, restart, scanFrom, scanTo, record]);
  const render = useCallback(() => {
    const v = video.current,
      c = canvas.current?.getContext("2d");
    if (!v || !c || v.seeking || v.readyState < 2) return;
    if (configuring) {
      c.drawImage(v, 0, 0, c.canvas.width, c.canvas.height);
      return;
    }
    paint(
      c,
      scene,
      scene.finish && v.paused && finishPreview !== undefined ? finishPreview : v.currentTime,
      renderer,
      (x, y, w, h) => c.drawImage(v, x, y, w, h),
    );
    if (!reviewing) return;
    c.save();
    clipFootage(c, scene);
    if (guide || skeleton || tracks) {
      const layer = preview ? { ...scene, scan: preview } : scene;
      const sample = previewSample(layer.scan, times, v.currentTime);
      if (guide) drawGuide(c, layer, sample);
      if (sample) drawHands(c, layer, sample, skeleton, tracks);
      if (guide) {
        const local = previewSample(localScan, times, v.currentTime);
        if (local && alerts.times.has(local.time)) drawOcclusion(c, layer, local);
      }
    }
    c.restore();
  }, [configuring, reviewing, scene, finishPreview, preview, localScan, alerts, times, guide, skeleton, tracks, renderer]);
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
      setFinishPreview(undefined);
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
  function previewFinish(index: number) {
    if (!finish) return;
    // On a short recording all later pages share the last decoded frame.
    // Never move the editing timeline past the end of the original file.
    const target = finish.start + index * pageSeconds;
    seekStat(target);
    setFinishPreview(target);
  }
  function toggle() {
    const v = video.current;
    if (!v || !source || exporting !== null) return;
    if (v.paused) {
      v.playbackRate = speed;
      void v.play().catch(() => setError("play"));
    } else v.pause();
  }
  function reset() {
    setTiming((prev) => prev?.evidence ? { ...prev, evidence: undefined } : prev);
    setConfirmed(undefined);
    setManual("");
    setMoves(null);
    setSetup(undefined);
    setViews(undefined);
    setMarkers(null);
    setError("");
  }
  function navigate(next: Step) {
    if (next === "upload") {
      input.current?.click();
      return;
    }
    if (next === step) return;
    video.current?.pause();
    setFinishPreview(undefined);
    setStep(next);
  }
  function changeTool(next: typeof tool) {
    if (tool === next) return;
    setTool(next);
  }
  function changeEvent(next: string) {
    reset();
    setResult(undefined);
    setDetected("");
    setAttempt(0);
    setEvent(next);
    if (configuring) setScanStarted(false);
  }
  function chooseMethod(next: Method) {
    if (method === next) return;
    setMethod(next);
    setError("");
    // Switching cards is a preview, not permission to discard an edited solve.
    if (next === "video" && !scanStarted && !confirmed && !manual.trim()) changeEvent("");
    if (next === "scramble" && !selected) changeEvent("333");
  }
  function startReview() {
    if (method === "scramble" && manual.trim() && !confirm(manual, tr("手动输入", "Manual"))) return;
    if (method === "video") {
      if (confirmed) reset();
      else setManual("");
    }
    if (!scanStarted) setTool("scramble");
    setScanStarted(true);
    navigate("review");
  }
  function open(file?: File) {
    const v = video.current;
    if (!file || !v || exporting !== null) return;
    scanning.current?.abort();
    setScanStarted(false);
    setStep("upload");
    setAttempt(0);
    setMethod(undefined);
    setTool("scramble");
    setEvent("");
    setRunEvents([]);
    setPreview(undefined);
    setProgress(null);
    setSource(undefined);
    setSourceTimes(undefined);
    setReplayPosition(undefined);
    setShape("original");
    setZoom(1);
    setFill(false);
    setShowModel(true);
    setShowPanel(true);
    setShowFinish(false);
    setFinishPreview(undefined);
    setGuide(false);
    setSpeed(1);
    setDetected("");
    setTime(0);
    setPlayingFrom(undefined);
    setResult(undefined);
    setTiming(null);
    setNotes([]);
    reset();
    v.pause();
    const url = URL.createObjectURL(file);
    v.onloadedmetadata = () => {
      if (!Number.isFinite(v.duration) || v.duration <= 0 || !v.videoWidth) {
        URL.revokeObjectURL(url);
        setError("play");
        return;
      }
      setStep("method");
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
  function confirm(moves: string, name: string, derived = false) {
    try {
      const cleaned = moves.replace(/[’′]/g, "'").trim();
      prepareModel(selected, cleaned, []);
      if (cleaned !== scramble) reset();
      setError("");
      setConfirmed({ moves: cleaned, name, event: selected, derived });
      setManual("");
      setMethod("scramble");
      return true;
    } catch {
      setError("scramble");
      return false;
    }
  }
  const changeMoves = useCallback(
    (next: TimedMove[] | null) => {
      try {
        if (next) prepareModel(selected, modelScramble, next);
        setSetup(next?.length ? setup : undefined);
        setViews(undefined);
        setMoves(next);
        return true;
      } catch {
        return false;
      }
    },
    [selected, modelScramble, setup],
  );
  function changeRange(next: Range | null, pending = false) {
    if (customMoves?.some((m) => !fitsRange(selected, m, next ?? estimated))) {
      setError("range");
      return;
    }
    setError("");
    setViews(undefined);
    setTiming(next ? { range: next, pendingStart: pending } : null);
  }
  function applySolveTime(seconds: number, anchor: TimingAnchor) {
    if (!source || (pendingStart && anchor !== "end")) return false;
    const next = calibrateTiming(selected, range, source.duration, seconds, anchor, moves, customMarkers ? markers : []);
    if (!next) return false;
    setError("");
    setTiming({ range: next, pendingStart: false, evidence: auto && complete ? evidence : undefined });
    return true;
  }
  function saveProject() {
    const project: Project = {
      version: 1,
      event: selected,
      scramble,
      setup: setup || undefined,
      range,
      pendingStart: pendingStart || undefined,
      attitude: complete ? packViews(viewKeys?.filter((key) => key.time >= range.inspection && key.time <= range.end)) : undefined,
      moves: customMoves ?? ((timing?.evidence || scene.replay || scene.finish || held || viewKeys?.length) && complete ? moves : null),
      markers: customMarkers ? markers : null,
      notes,
      view: { shape, zoom, fill, showModel, showPanel, showFinish: showFinish || undefined, replayPosition: replay },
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
      setScanStarted(true);
      setMethod(project.scramble ? "scramble" : "video");
      changeTool("scramble");
      navigate("review");
      if (project.event !== event) setResult(undefined);
      setEvent(project.event);
      setTiming({ range: project.range, pendingStart: project.pendingStart === true });
      setMoves(project.moves);
      setSetup(project.setup);
      setViews(unpackViews(project.attitude));
      setMarkers(project.markers);
      setNotes(project.notes);
      setManual("");
      setConfirmed(
        project.scramble
          ? { event: project.event, moves: project.scramble, name: tr("复盘文件", "Saved review") }
          : undefined,
      );
      setZoom(view.zoom);
      setFill(view.fill);
      setShowModel(view.showModel);
      setShowPanel(view.showPanel);
      setShowFinish(view.showFinish === true);
      setReplayPosition(view.replayPosition);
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
  const removingScramble = method === "video" && !!confirmed;
  const canStart = method === "video" || (method === "scramble" && (!!confirmed || !!manual.trim()));
  const canResume = scanStarted && canStart && !removingScramble && !manual.trim();
  const available: Step = !source ? "upload"
    : !scanStarted || (configuring && !canResume) ? "method"
    : progress !== null ? "review" : "export";
  const errors: Record<string, string> = {
    audio: tr(
      "浏览器无法导出此音轨，请取消保留原声后重试。",
      "Audio export is unavailable. Turn off original audio to retry.",
    ),
    project: tr("无法读取复盘文件，请检查文件格式及视频时长。", "Check the review format and video duration."),
    range: tr("新区间会排除已记录的转动，请先调整记录。", "Edit the moves outside this interval first."),
    play: tr("浏览器无法播放此文件，请尝试 H.264 MP4。", "Cannot play this file. Try H.264 MP4."),
    scan: tr("无法自动读取画面，仍可手动标注。", "Frame analysis failed. Manual editing is available."),
    scramble: tr("打乱无效，请检查项目和转动记号。", "Invalid scramble. Check the event and notation."),
    corner: tr("无法读出这一面，请重选清晰帧。", "Cannot read this face. Try a clearer frame."),
    export: tr(
      "导出失败。请使用支持 WebCodecs 的新版浏览器，或先下载字幕。",
      "Export failed. Try a WebCodecs browser or download captions.",
    ),
  };
  return (
    <div className={s.studio} ref={studio}>
      <header className={s.header}>
        <h1>{t("shell.route.tool-video-review")}</h1>
        <span className={s.privacy}>
          <LuShieldCheck aria-hidden />
          {tr("视频仅在本机处理，加载模型和比赛打乱需要联网。", "Video stays on this device. Models and competition data require internet.")}
        </span>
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
      <Steps {...{ tr, step, available, navigate }} locked={exporting !== null || progress !== null} />
      <video
        className={s.decoder}
        aria-hidden="true"
        muted
        preload="auto"
        playsInline
        ref={video}
        onPlay={(e) => {
          setFinishPreview(undefined);
          setPlayingFrom(currentFrame?.time ?? e.currentTarget.currentTime);
        }}
        onPause={() => {
          setPlayingFrom(undefined);
          setTime(video.current?.currentTime ?? 0);
        }}
        onSeeked={(e) => {
          if (!e.currentTarget.paused) setPlayingFrom(e.currentTarget.currentTime);
          setTime(e.currentTarget.currentTime);
          render();
        }}
        onLoadedData={render}
      />
      {error && error !== "scramble" && (
        <div role="alert" className={s.warning}>
          {errors[error]}
        </div>
      )}
      {!source ? (
        <Upload {...{ tr, open }} rateRequirements={t("videoReview.rateRequirements")} browse={() => input.current?.click()} />
      ) : (
        <fieldset disabled={exporting !== null} className={s.layout} data-step={step}>
          <div className={s.left}>
            <div className={s.player}>
              <canvas
                ref={canvas}
                width={configuring ? source.width : scene.width}
                height={configuring ? source.height : scene.height}
                style={{ cursor: "pointer" }}
                aria-label={tr("复盘画面", "Review preview")}
                onClick={toggle}
              />
              <div role="status" className={s.occlusionNotice}>
                {reviewing && (covered > 0 || recentlyCovered) && (
                  <>
                    <LuTriangleAlert aria-hidden="true" />
                    {playing
                      ? tr("疑似指尖遮挡", "Possible fingertip occlusion")
                      : tr(`疑似指尖遮挡 · ${covered} 格`, `Possible fingertip occlusion · ${covered} sticker${covered === 1 ? "" : "s"}`)}
                  </>
                )}
              </div>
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
                  {reviewing && occlusions?.map(({ start, end }) => (
                    <span
                      key={start}
                      aria-hidden="true"
                      style={{
                        left: `${(start / source.duration) * 100}%`,
                        width: `${((end - start) / source.duration) * 100}%`,
                      }}
                    />
                  ))}
                  {!configuring && markers.map((m, i) => (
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
                  {reviewing && !!occlusions?.length && (
                    <button
                      className={s.occlusionJump}
                      title={tr("本次分析的总数。点击定位，查看下方遮挡帧对照", "Total for this scan. Jump to the next event and see the frame comparison below.")}
                      onClick={() => {
                        const next = occlusions.find((w) => w.peakTime > time + 1e-6) ?? occlusions[0];
                        seekStat(next.peakTime);
                      }}
                    >
                      <LuTriangleAlert aria-hidden="true" />
                      {occlusions.length === 1
                        ? tr("共 1 处遮挡 · 定位", "1 occlusion · Find")
                        : tr(`共 ${occlusions.length} 处遮挡 · 下一处`, `${occlusions.length} occlusions · Next`)}
                      <LuChevronRight aria-hidden="true" />
                    </button>
                  )}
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
                {!configuring && finish && finish.pages.length > 1 && finishIndex >= 0 && (
                  <div className={`${s.row} ${s.finishPages}`}>
                    <button disabled={!finishIndex} onClick={() => previewFinish(finishIndex - 1)}>
                      {tr("上一页", "Previous page")}
                    </button>
                    <span aria-live="polite">{tr("分段解法", "Solve splits")} · {finishIndex + 1} / {finish.pages.length}</span>
                    <button disabled={finishIndex === finish.pages.length - 1} onClick={() => previewFinish(finishIndex + 1)}>
                      {tr("下一页", "Next page")}
                    </button>
                  </div>
                )}
              </div>
            </div>
            <section className={s.fileInfo}>
              <div className={s.row}>
                <SourceLabel name={source.file.name} />
                <small>
                  {source.width} × {source.height} ·{" "}
                  {fps
                    ? tf("videoReview.sourceRate", { rate: decimal(fps) })
                    : sourceTimes
                      ? t("videoReview.unknownRate")
                      : t("videoReview.readingRate")}
                </small>
              </div>
              <div className={s.projectActions}>
                <input
                  ref={projectInput}
                  aria-label={tr("复盘工程文件", "Review project file")}
                  hidden
                  type="file"
                  accept="application/json,.json"
                  onChange={(e) => {
                    void loadProject(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                {!configuring && (
                  <button disabled={!selected || progress !== null} onClick={saveProject}>
                    {tr("保存复盘", "Save review")}
                  </button>
                )}
                {step !== "export" && (
                  <button onClick={() => projectInput.current?.click()}>{tr("载入复盘", "Load review")}</button>
                )}
              </div>
            </section>
            <div className={s.panels} hidden={!reviewing}>
              <section className={s.card}>
                {log && <DebugPanel
                  {...{ log, tr, percent, preciseSeconds, time, times, guide, setGuide, skeleton, setSkeleton, tracks, setTracks, failureText }}
                  scan={debugScan}
                  progress={progress}
                  seek={seekStat}
                />}
              </section>
              {reviewing && result && alerts.windows.length > 0 && (
                <OcclusionSheet {...{ source, alerts, range, seek, seekStat, tr }} scan={result} time={currentFrame?.time} />
              )}
              {(confirmed || holding || !!samples.length) && (
                <section className={s.card}>
                  <h2>{tr("复盘结果", "Review results")}</h2>
                  {attempts.length > 1 && (!confirmed || confirmed.derived) && !customRange && !customMoves && !customMarkers && !manual.trim() && (
                    <div className={s.row} role="group" aria-label={tr("自动分段", "Detected solves")}>
                      {attempts.map((clip, i) => (
                        <button key={clip.start} aria-pressed={clip === current} onClick={() => {
                          if (clip !== current) {
                            reset();
                            setMethod("video");
                            setAttempt(i);
                          }
                          seekStat(clip.start);
                        }}>
                          {tr(`第 ${i + 1} 把`, `Solve ${i + 1}`)} · {preciseSeconds(clip.start)}
                        </button>
                      ))}
                    </div>
                  )}
                  {confirmed && moves.length > 0 && (
                    <strong>
                      {turnCount(moves)} {tr("步", "moves")} ·{" "}
                      {complete ? tr("模型已还原", "Solved in simulation") : tr("尚未验证还原", "Solve unverified")}
                    </strong>
                  )}
                  {recognition && (
                    <div className={s.hint} role="status">
                      {recognition.failure ? (
                        <>
                          <strong>{tr("全程核验未通过", "Full sequence not verified")}</strong>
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
                          {tr("自动识别 · 全程核验通过", "Automatic review · Full sequence verified")}
                        </strong>
                      )}
                      <small>
                        {tr(
                          "核验检查六面终态及逆向回放，不代表逐步准确率。",
                          "Checks the final six faces and reverse replay, not per-move accuracy.",
                        )}
                      </small>
                      {size === 3 && !recognition.failure && !held && (
                        <small>{tr("持握方位无法全程确认，复盘沿用打乱坐标。", "Grip not tracked throughout. Replay uses scramble notation.")}</small>
                      )}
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
                  {holding && <HoldingSummary {...{ holding, tr, preciseSeconds }} seek={seekStat} />}
                  {customMoves && setup && <small>{tr("起始摆放", "Initial grip")} · {setup}</small>}
                  {!!size && !!samples.length && (
                    <ActionTimeline
                      key={source.url}
                      {...{ samples, size, range, scramble, time, tr, preciseSeconds, scanFrom, pickup, corroborations }}
                      scanTo={scanTo ?? source.duration}
                      manualRange={!!customRange}
                      seek={seekStat}
                    />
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
              {confirmed && analysis && (
                <StatsPanel
                  key={selected + source.url + scramble}
                  analysis={analysis}
                  tr={tr}
                  seek={seekStat}
                  active={phaseAt(analysis, time)}
                />
              )}
            </div>
          </div>
          <aside className={s.panels}>
            <section className={s.card} hidden={!reviewing}>
              <div className={s.row}>
                <h2>{tr("视频分析", "Video analysis")}</h2>
                <button className={s.primary} disabled={progress !== null} onClick={() => navigate("export")}>
                  {tr("去导出", "Export options")} <LuArrowRight aria-hidden />
                </button>
              </div>
              {progress !== null ? (
                <div className={s.row} role="status">
                  <span>
                    {tr("分析画面", "Analyzing")} {progress}%
                  </span>
                  <progress max={100} value={progress} />
                  <button
                    onClick={() => {
                      scanning.current?.abort();
                      record("cancelled", { progress, samples: preview?.samples.length ?? 0 });
                      setPreview(undefined);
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
                          : tr("可读帧不足，未能确定魔方位置。", "Too few readable frames to locate the cube.")
                        : tr("无法识别阶数，请手动选择二至七阶。", "Order unknown. Select a 2×2–7×7 cube.")
                      : tr("未分析", "Not analyzed")}
                  </span>
                  <button
                    onClick={() => {
                      setResult(undefined);
                      setRestart(restart + 1);
                    }}
                  >
                    {tr("重新分析", "Analyze again")}
                  </button>
                </div>
              )}
              {!!required && result && (
                <div className={s.row} role="status">
                  <small>{tf("videoReview.trackingMinimum", { rate: required })}</small>
                  {rate.fps == null ? (
                    <b>{t("videoReview.unverifiedRate")}</b>
                  ) : rate.failure ? (
                    <b>{tf("videoReview.lowRate", { rate: decimal(rate.fps) })}</b>
                  ) : rate.dropped ? (
                    <small>{tr("单帧缺失 · 最慢区间", "One dropped frame · slowest window")} {decimal(rate.fps)} fps</small>
                  ) : (
                    <small>{tf("videoReview.sufficientRate", { rate: decimal(rate.fps) })}</small>
                  )}
                  {rate.failure && (
                    <small>
                      {tr(
                        "仍可比对打乱、手动录入和导出。",
                        "Scramble matching, manual editing and export are still available.",
                      )}
                    </small>
                  )}
                </div>
              )}
              {handUnavailable && (
                <small>{tr("手部模型不可用，继续使用画面跟踪。", "Hands unavailable. Using visual tracking only.")}</small>
              )}
            </section>
            <div className={s.tools} hidden={!reviewing} role="group" aria-label={tr("复盘工具", "Review tools")}>
              <button aria-pressed={tool === "scramble"} onClick={() => changeTool("scramble")}>{tr("项目与打乱", "Scramble")}</button>
              <button aria-pressed={tool === "timeline"} onClick={() => changeTool("timeline")}>{tr("时间轴", "Timeline")}</button>
            </div>
            <section className={s.card} hidden={!configuring && !(reviewing && tool === "scramble")}>
              {configuring && (
                <>
                  <h2>{tr("选择分析方式", "How do you want to analyze this solve?")}</h2>
                  <Methods {...{ tr, method }} choose={chooseMethod} />
                </>
              )}
              <div className={s.panels} hidden={configuring && !method}>
                <label>
                  {tr("项目", "Event")}
                  <select
                    aria-label={tr("项目", "Event")}
                    value={event}
                    onChange={(e) => changeEvent(e.target.value)}
                  >
                    {(!configuring || method !== "scramble" || !event) && (
                      <option value="">
                        {tr("自动识别项目", "Detect puzzle")}
                        {!event && selected ? ` · ${CubesCn(selected, locale)}` : ""}
                      </option>
                    )}
                    {events.map((id) => (
                      <option key={id} value={id}>
                        {CubesCn(id, locale)}
                      </option>
                    ))}
                  </select>
                </label>
                {!!result && (range.execution != null ? (
                  <small>{tr("记忆开始（估计）", "Memorisation (estimated)")} · <button onClick={() => seekStat(range.start)}>{preciseSeconds(range.start)}</button>
                    {" · "}{tr("执行开始（估计）", "Execution (estimated)")} · <button onClick={() => seekStat(range.execution!)}>{preciseSeconds(range.execution)}</button></small>
                ) : !customRange && pickup && estimated.start === pickup.start ? (
                  <small>{tr("拿起魔方（估计）", "Pickup (estimated)")} · <button onClick={() => seekStat(pickup.start)}>{preciseSeconds(pickup.start)}</button></small>
                ) : !customRange && firstTurn != null ? (
                  <small>{tr("首次转层（估计）", "First layer turn (estimated)")} · <button onClick={() => seekStat(firstTurn)}>{preciseSeconds(firstTurn)}</button></small>
                ) : pendingStart && (
                  <small>{tr("尚未确认首次转层。请在时间轴上标记还原起点。", "No confirmed layer turn. Set the solve start on the timeline.")}</small>
                ))}
                {size === 3 && !!samples.length && !handUnavailable && (
                  <small>
                    {usage?.reliable
                      ? `${tr("还原时单手占比", "One-handed time")} ${percent(usage.ratio)} · ${tr("有效覆盖", "Coverage")} ${percent(usage.coverage)}`
                      : tr("手部证据不足，请核对还原起止点和项目。", "Insufficient hand evidence. Check solve times and event.")}
                  </small>
                )}
                {!!required && !result && <small>{tf("videoReview.trackingMinimum", { rate: required })}</small>}
                <div className={s.panels} hidden={configuring && method !== "scramble"}>
                  {recovered && <InitialPanel {...{ tr, size, confirm }} initial={recovered}
                    automatic={reviewing && method === "video" && !confirmed && !manual.trim() && !customMoves && !customMarkers && !customRange} />}
                  <Competition
                    {...{ tr, event: selected, samples, range, confirm, progress }}
                    pause={() => video.current?.pause()}
                    seek={(time) => {
                      navigate("review");
                      seekStat(time);
                    }}
                    scanVideo={() => {
                      if (scanStarted) setRestart((v) => v + 1);
                      setScanStarted(true);
                      setTool("scramble");
                      navigate("review");
                    }}
                    recovered={recovered?.state}
                    duration={source.duration}
                    selectInspection={!confirmed ? changeRange : undefined}
                  />
                  <label>
                    {tr("或手动输入打乱", "Or enter a scramble")}
                    <textarea
                      disabled={!selected}
                      rows={3}
                      placeholder={
                        selected
                          ? tr("粘贴完整打乱公式", "Paste a full scramble")
                          : tr("请先选择项目", "Choose an event first")
                      }
                      value={manual}
                      onChange={(e) => {
                        if (error === "scramble") setError("");
                        setManual(e.target.value);
                      }}
                    />
                  </label>
                  {reviewing && (
                    <button disabled={!selected || !manual.trim()} onClick={() => confirm(manual, tr("手动输入", "Manual"))}>
                      {tr("使用输入的打乱", "Use entered scramble")}
                    </button>
                  )}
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
                              {tr("打乱与画面匹配", "Scramble matched")}{" "}
                              · {check.frames} {tr("帧", "frames")}
                            </small>
                            <button
                              onClick={() => {
                                setGuide(true);
                                seekStat(check.bestTime!);
                              }}
                            >
                              {tr("查看匹配帧", "View match")}
                            </button>
                          </div>
                        ) : (
                          <small>
                            {tr(
                              "没有足够的画面与打乱匹配。",
                              "Too few frames match this scramble.",
                            )}
                          </small>
                        ))}
                      {scramble.length > 280 ? <textarea readOnly rows={3} aria-label={tr("已确认打乱", "Confirmed scramble")} value={scramble} /> : <small>{scramble}</small>}
                    </div>
                  )}
                </div>
              </div>
              {configuring && removingScramble && (
                <small role="status">
                  {tr("继续将清除已确认的打乱、转动和阶段。切回「提供打乱公式」可保留。", "Continuing clears the scramble, moves and phases. Switch back to keep them.")}
                </small>
              )}
              {configuring && (
                <button className={s.primary} disabled={!canStart} onClick={startReview}>
                  {canResume ? tr("返回复盘", "Resume review") : tr("开始分析", "Start analysis")} <LuArrowRight aria-hidden />
                </button>
              )}
            </section>
            <div hidden={!reviewing || tool !== "timeline"}>
              <Timeline
                key={selected + source.url + attempt}
                {...{
                  event: selected,
                  tr,
                  time,
                  range,
                  pendingStart,
                  applySolveTime,
                  duration: source.duration,
                  seek,
                  markers,
                  setMarkers,
                  moves,
                  notes,
                  setNotes,
                  confirmed: !!confirmed,
                  auto: !customMoves,
                }}
                setRange={(next, key) => changeRange(next, key !== "start" && unconfirmedStart)}
                resetRange={() => changeRange(null)}
                setMoves={changeMoves}
              />
            </div>
            <section className={s.card} hidden={step !== "export"}>
              <div className={s.row}>
                <h2>{tr("画面与导出", "Framing & export")}</h2>
                <button onClick={() => navigate("review")}><LuArrowLeft aria-hidden /> {tr("返回复盘", "Back to review")}</button>
              </div>
              {!!size && (
                <div className={s.formats} role="group" aria-label={tr("视频样式", "Video style")}>
                  <button aria-pressed={!replay} onClick={() => setReplayPosition(undefined)}>
                    <LuPictureInPicture2 aria-hidden /> {tr("简洁叠加", "Overlay")}
                  </button>
                  <button aria-pressed={!!replay} onClick={() => setReplayPosition(replay ?? "auto")}>
                    <LuBox aria-hidden /> {tr("3D 复盘", "3D replay")}
                  </button>
                </div>
              )}
              {replay && (scene.replay ? (
                <>
                  <div className={s.row}>
                    <select
                      value={replay}
                      aria-label={tr("复盘栏位置", "Replay position")}
                      onChange={(e) => setReplayPosition(e.target.value as ReplayPosition)}
                    >
                      <option value="auto">{scene.replay.side === "bottom" ? tr("自动 · 下方", "Auto · Bottom") : tr("自动 · 右侧", "Auto · Right")}</option>
                      <option value="bottom">{tr("下方", "Bottom")}</option>
                      <option value="right">{tr("右侧", "Right")}</option>
                    </select>
                    <TitlePreview scene={scene} renderer={renderer} pause={() => video.current?.pause()} />
                  </div>
                  <small>
                    {scene.width} × {scene.height} · {tr("打乱片头", "Scramble intro")} {scene.replay.duration}s · {tr("总时长", "Total")} {preciseSeconds(exportDuration)}
                  </small>
                </>
              ) : (
                <small role="status">{tr("需要已确认的打乱和已核验或手动录入的转动。", "Requires a confirmed scramble and verified or entered turns.")}</small>
              ))}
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
              {!replay && <div className={s.row}>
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
                  {tr("3D 魔方", "3D cube")}
                </label>
              </div>}
              <div className={s.row}>
                <label className={s.toggle}>
                  <input
                    type="checkbox"
                    checked={!!finish}
                    disabled={!analysis?.complete || pendingStart}
                    onChange={(e) => {
                      setShowFinish(e.target.checked);
                      setFinishPreview(undefined);
                    }}
                  />
                  {tr("片尾分段解法与 TPS", "Solve splits & TPS at finish")}
                </label>
                {finish && <button onClick={() => previewFinish(0)}>{tr("预览片尾", "Preview finish")}</button>}
              </div>
              {finish ? (
                <small>
                  {tr(`停表后显示 ${finish.pages.length} 页，每页 ${pageSeconds} 秒`, `At timer stop: ${finish.pages.length} page(s), ${pageSeconds}s each`)}
                  {hold > 0 && ` · ${tr("导出时定格末帧", "Hold last frame on export")} ${preciseSeconds(hold)}`}
                  {!scene.replay && ` · ${tr("总时长", "Total")} ${preciseSeconds(exportDuration)}`}
                </small>
              ) : !analysis?.complete && (
                <small>{tr("解法通过全程核验后可用。", "Available after the full solve is verified.")}</small>
              )}
              <label className={s.toggle}>
                <input type="checkbox" checked={keepAudio} onChange={(e) => setKeepAudio(e.target.checked)} />
                {tr("导出时保留原声", "Keep original audio on export")}
              </label>
              <button className={`${s.primary} ${s.exportVideo}`} disabled={progress !== null || (!!replay && !scene.replay)} onClick={save}>
                <LuDownload aria-hidden />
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
          </aside>
        </fieldset>
      )}
      {exporting !== null && (
        <div role="status" className={s.progress}>
          {tr("正在导出", "Exporting")} · {exporting}% <progress value={exporting} max={100} />{" "}
          <button onClick={() => exporter.current?.abort()}>{tr("取消", "Cancel")}</button>
        </div>
      )}
    </div>
  );
}
