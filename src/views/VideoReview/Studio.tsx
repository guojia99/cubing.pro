"use client";

import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { LuArrowLeft, LuArrowRight, LuShieldCheck, LuBox, LuChevronRight, LuDownload, LuFileUp, LuPictureInPicture2, LuTriangleAlert } from "react-icons/lu";
import { useI18n } from "@/contexts/I18nProvider";
import { CubesCn } from "@/components/CubeIcon/cube";
import { reviewFormats } from "./measurements";
import { Methods, SourceLabel, Steps, Upload, type Method, type Step } from "./Workflow";
import { Competition } from "./Competition";
import { InitialPanel } from "./InitialPanel";
import { reconstructInitial } from "./initialState";
import { Timeline } from "./Timeline";
import { corroborateTurns } from "./turnEvidence";
import { ActionTimeline, HoldingSummary } from "./ActionTimeline";
import { reviewHolding } from "./holding";
import { CameraPanel } from "./CameraPanel";
import { DebugPanel } from "./DebugPanel";
import { analysisLog, occludedCells, occlusionAlerts, previewSample, type RunEvent, type RecordEvent } from "./diagnostics";
import { markOcclusion } from "./motion";
import { recognizeCamera } from "./cameraSearch";
import type { CameraFrame } from "./cameraEvidence";
import { maxAlignmentVideo } from "./alignment";
import { firstLayerTurn } from "./turnStart";
import { solveHandUsage, turnHandUsage } from "./handUsage";
import { videoPickup } from "./solveMotion";
import { StatePanel } from "./StatePanel";
import { StatsPanel } from "./StatsPanel";
import { analyzeSolve, phaseAt } from "./statistics";
import { byTime, events, readProject, turnCount, fitsRange, type Project, type ReplayPosition } from "./project";
import { prepareReplay } from "./replay";
import { inspectionView } from "./inspectionView";
import { TitlePreview } from "./TitlePreview";
import { adjacentFrame, averageFps, checkFrameRate, frameIndex } from "./frameRate";
import {
  sourceBox,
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
import {
  clipFootage,
  drawHands,
  drawGuide,
  drawOcclusion,
  scanFrame,
  framing,
  paint,
  panelPosition,
  srt,
  type Scene,
  type Renderer,
} from "./overlay";
import { handModelUrl, readHandModel } from "./hands";
import { readCorners, type Box, type Point, type Observation } from "./vision";
import s from "./studio.module.css";

const empty: Observation[] = [];
const noTimes: number[] = [];
const noMoves: TimedMove[] = [];
const initial: Range = { inspection: 0, start: 0, end: 0 };
function failureText(failure: Failure, tr: Translate) {
  return {
    visibility: tr("魔方在画率低于 98%，请检查识别区域和计时区间。", "Less than 98% in frame. Check the crop and timing."),
    clarity: tr("清晰帧不足 70%，请使用更清晰的近景。", "Under 70% clear frames. Try a sharper close-up."),
    interference: tr("检测到持续干扰，请框选单颗魔方。", "Possible competing objects. Crop to a single cube."),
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
  const { decimal, timestamp, preciseSeconds, percent } = reviewFormats(locale);
  const tr = useCallback<Translate>((cn, en) => (locale === "zh-CN" || locale === "yue-Hant-HK" ? cn : en), [locale]);
  const projectInput = useRef<HTMLInputElement>(null);
  const modelInput = useRef<HTMLInputElement>(null);
  const [handModel, setHandModel] = useState<Uint8Array>();
  const [modelError, setModelError] = useState(false);
  const studio = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null),
    video = useRef<HTMLVideoElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const [step, setStep] = useState<Step>("upload");
  const [method, setMethod] = useState<Method>();
  const [tool, setTool] = useState<"scramble" | "timeline" | "correction">("scramble");
  // Visiting setup or export must not restart the decoder or discard corrections.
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
  const [confirmed, setConfirmed] = useState<{ moves: string; name: string; event: string }>(),
    [manual, setManual] = useState("");
  const [timing, setTiming] = useState<{ range: Range; pendingStart: boolean } | null>(null),
    [customMoves, setMoves] = useState<TimedMove[] | null>(null),
    [customSetup, setSetup] = useState<string>(),
    [customMarkers, setMarkers] = useState<Marker[] | null>(null),
    [notes, setNotes] = useState<Note[]>([]);
  const [shape, setShape] = useState("original"),
    [zoom, setZoom] = useState(1),
    [fill, setFill] = useState(false),
    [guide, setGuide] = useState(false),
    [skeleton, setSkeleton] = useState(false),
    [tracks, setTracks] = useState(false),
    [points, setPoints] = useState<Point[] | null>(null);
  const [region, setRegion] = useState<Box>(),
    [regionStart, setRegionStart] = useState<Point | null | false>(false);
  const [limited, setLimited] = useState(false);
  const customRange = timing?.range;
  const scanFrom = limited && customRange ? Math.max(0, customRange.inspection - 0.1) : 0;
  const scanTo = limited && customRange && source ? Math.min(source.duration, customRange.end + 0.1) : source?.duration;
  const [keepAudio, setKeepAudio] = useState(true);
  const [replayPosition, setReplayPosition] = useState<ReplayPosition>();
  const [showModel, setShowModel] = useState(true),
    [showPanel, setShowPanel] = useState(true);
  const [evidence, setEvidence] = useState<{ scan: Scan; frames: CameraFrame[] }>();
  const camera = evidence && evidence.scan === result ? evidence.frames : undefined;
  const motionSamples = result?.samples ?? empty;
  const samples = camera ?? motionSamples,
    scramble = confirmed?.moves ?? "";
  const size = cubeSize(event || confirmed?.event || detected);
  const pickup = useMemo(() => videoPickup(motionSamples, size, scanFrom, scanTo ?? 0), [motionSamples, size, scanFrom, scanTo]);
  const firstTurn = useMemo(() => camera ? undefined : firstLayerTurn(motionSamples, size), [camera, motionSamples, size]);
  const estimated = useMemo(
    () => (source ? camera ? { ...initial, end: source.duration } : suggestRange(samples, source.duration, size, scramble, firstTurn ?? null) : initial),
    [samples, source, size, scramble, camera, firstTurn],
  );
  const range = customRange ?? estimated;
  const inspectionFrom = customRange?.inspection ?? scanFrom;
  const inspectionTo = customRange?.start ?? firstTurn ?? pickup?.start;
  const recovered = useMemo(
    () => size && samples.length ? reconstructInitial(size, samples, inspectionFrom, inspectionTo) : undefined,
    [size, samples, inspectionFrom, inspectionTo],
  );
  const usage = useMemo(
    () => {
      if (size !== 3) return;
      if (customRange) return solveHandUsage(motionSamples, customRange.start, customRange.end, undefined, true);
      if (firstTurn != null) return turnHandUsage(motionSamples, firstTurn, estimated.end);
      if (pickup) return solveHandUsage(motionSamples, scanFrom, scanTo ?? 0, pickup);
    },
    [motionSamples, size, customRange, firstTurn, estimated.end, scanFrom, scanTo, pickup],
  );
  const selected = event || confirmed?.event || (size === 3 && result ? usage?.event ?? "333" : detected);
  const mode = scanMode(selected);
  // Keep the inferred event (and its competition selection) during a rescan.
  useEffect(() => {
    if (result && !event && !confirmed && selected !== detected) setDetected(selected);
  }, [result, event, confirmed, selected, detected]);
  const times = sourceTimes?.length ? sourceTimes : (result?.frameTimes ?? noTimes);
  const fps = averageFps(times);
  const rate = useMemo(() => checkFrameRate(selected, result?.frameTimes ?? noTimes, range), [selected, result, range]);
  const required = rate.minimum;
  const rawCamera = useMemo(
    () => (camera ? recognizeCamera(selected, customMoves ? "" : scramble, camera, range) : undefined),
    [selected, scramble, camera, range, customMoves],
  );
  const rawRecognition = useMemo(
    () =>
      customMoves || !size || !scramble || !samples.length
        ? undefined
        : (rawCamera ?? recognize(size, scramble, samples, range, rate)),
    [size, scramble, samples, range, customMoves, rate, rawCamera],
  );
  const holding = useMemo(
    () =>
      size === 3 && samples.length && !customMoves
        ? reviewHolding(
            samples,
            scramble,
            rawRecognition?.failure ? noMoves : (rawRecognition?.moves ?? noMoves),
            range,
          )
        : undefined,
    [size, samples, scramble, rawRecognition, customMoves, range],
  );
  const held = holding?.replay;
  const recognition = useMemo(
    () => (held && rawRecognition ? { ...rawRecognition, moves: held.moves } : rawRecognition),
    [held, rawRecognition],
  );
  const cameraReport = useMemo(() => {
    if (!held || !rawCamera) return rawCamera;
    const notation = new Map(held.moves.map((m) => [m.time, m.move]));
    return {
      ...rawCamera,
      moves: held.moves,
      steps: rawCamera.steps.map((s) => ({ ...s, move: notation.get(s.time)! })),
    };
  }, [held, rawCamera]);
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
      cameraReport && !customMoves ? cameraReport.anchor : scramble && mode
        ? rankScrambles(
            mode,
            [{ moves: scramble, extra: false, number: 0, group: "" }],
            samples,
            range.inspection,
            inspectionEnd(mode, range),
          )[0]
        : null,
    [mode, scramble, samples, range, cameraReport, customMoves],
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
  const unconfirmedStart = timing ? timing.pendingStart : firstTurn == null;
  const pendingStart = unconfirmedStart && !complete && !(customMoves && turnCount(customMoves));
  // Recorded grip/turns already rotate the model. Only estimate the view
  // while inspecting a scramble without a recorded orientation or solution.
  const viewDuringInspection = useMemo(
    () => model && !setup && !moves.length && showPanel && showModel
      ? inspectionView(model, samples, range)
      : undefined,
    [model, setup, moves, samples, range, showPanel, showModel],
  );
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
      inspectionView: viewDuringInspection,
      moves,
      notes,
      markers,
      scan: camera && result ? { ...result, samples: camera } : result,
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
    viewDuringInspection,
    moves,
    notes,
    markers,
    result,
    camera,
    tr,
    showModel,
    showPanel,
    auto,
    analysis,
    complete,
    pendingStart,
  ]);
  const debugScan = scene.scan ?? preview;
  // Imported camera quads can use a different grid and corner order. Keep
  // occlusion evidence on the original scan, even while displaying those quads.
  const localScan = result ?? preview;
  const isScanning = progress !== null;
  const corroborations = useMemo(() => camera ? [] : corroborateTurns(size, samples), [camera, size, samples]);
  const alerts = useMemo(() => occlusionAlerts(localScan?.samples ?? empty), [localScan]);
  const log = useMemo(() => source && analysisLog({
    source, event: selected, fps, from: scanFrom, to: scanTo ?? source.duration, range, rate, firstTurn, scan: localScan, occlusions: alerts.windows,
    camera, cameraReport, corroborations, recognition, holding, manual: !!customMoves, readable, events: runEvents, scanning: isScanning,
  }), [source, selected, fps, scanFrom, scanTo, range, rate, firstTurn, localScan, alerts, camera, cameraReport, corroborations, recognition, holding, customMoves, readable, runEvents, isScanning]);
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
  // A later crop or interval change must keep the scramble on that puzzle.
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
    setModelError(false);
    setPreview(undefined);
    setProgress(0);
    setError("");
    setEvidence(undefined);
    setResult(undefined);
    scan(source, scanType, controller.signal, (value) => {
      if (!controller.signal.aborted) setProgress(value);
    }, {
      region,
      handModel,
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
  }, [source, scanStarted, event, restart, region, scanFrom, scanTo, handModel, record]);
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
      points || regionStart !== false ? { ...scene, showPanel: false } : scene,
      v.currentTime,
      renderer,
      (x, y, w, h) => c.drawImage(v, x, y, w, h),
    );
    if (!reviewing) return;
    c.save();
    clipFootage(c, scene);
    if (regionStart) {
      const f = framing(scene);
      c.fillStyle = "#4debd5";
      c.beginPath();
      c.arc(f.x + regionStart.x * f.w, f.y + regionStart.y * f.h, 7, 0, 2 * Math.PI);
      c.fill();
    } else if (regionStart === false && (guide || points || skeleton || tracks)) {
      const layer = preview ? { ...scene, scan: preview } : scene;
      const sample = previewSample(layer.scan, times, v.currentTime);
      if (guide || points) drawGuide(c, layer, sample, points);
      if (!points && sample) drawHands(c, layer, sample, skeleton, tracks);
      if (guide && !points) {
        const local = previewSample(localScan, times, v.currentTime);
        if (local && alerts.times.has(local.time)) drawOcclusion(c, layer, local);
      }
    }
    c.restore();
  }, [configuring, reviewing, scene, preview, localScan, alerts, times, guide, skeleton, tracks, points, regionStart, renderer]);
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
    if (!v || !source || exporting !== null) return;
    setPoints(null);
    if (v.paused) {
      v.playbackRate = speed;
      void v.play().catch(() => setError("play"));
    } else v.pause();
  }
  function reset() {
    setConfirmed(undefined);
    setManual("");
    setMoves(null);
    setSetup(undefined);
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
    setPoints(null);
    setRegionStart(false);
    setStep(next);
  }
  function changeTool(next: typeof tool) {
    if (tool === next) return;
    setPoints(null);
    setRegionStart(false);
    setTool(next);
  }
  function changeEvent(next: string) {
    reset();
    setResult(undefined);
    setDetected("");
    setEvent(next);
    setPoints(null);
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
    setMethod(undefined);
    setTool("scramble");
    setEvent("");
    setEvidence(undefined);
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
    setGuide(false);
    setSpeed(1);
    setDetected("");
    setTime(0);
    setPlayingFrom(undefined);
    setResult(undefined);
    setTiming(null);
    setRegionStart(false);
    setRegion(undefined);
    setLimited(false);
    setPoints(null);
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
  function confirm(moves: string, name: string) {
    try {
      const cleaned = moves.replace(/[’′]/g, "'").trim();
      prepareModel(selected, cleaned, []);
      if (cleaned !== scramble) reset();
      setError("");
      setConfirmed({ moves: cleaned, name, event: selected });
      setManual("");
      setMethod("scramble");
      return true;
    } catch {
      setError("scramble");
      return false;
    }
  }
  function footagePoint(clientX: number, clientY: number) {
    if (!canvas.current) return;
    const rect = canvas.current.getBoundingClientRect();
    const x = ((clientX - rect.left) * scene.width) / rect.width;
    const y = ((clientY - rect.top) * scene.height) / rect.height;
    const box = scene.replay?.video;
    if (box && (x >= box.w || y >= box.h)) return;
    return { x, y };
  }
  function markRegion(clientX: number, clientY: number) {
    const point = footagePoint(clientX, clientY);
    if (regionStart === false || !point) return;
    const f = framing(scene);
    const x = Math.min(1, Math.max(0, (point.x - f.x) / f.w));
    const y = Math.min(1, Math.max(0, (point.y - f.y) / f.h));
    if (!regionStart) return setRegionStart({ x, y });
    const w = Math.abs(x - regionStart.x),
      h = Math.abs(y - regionStart.y);
    if (w < 0.05 || h < 0.05) return;
    setRegion({ x: Math.min(x, regionStart.x), y: Math.min(y, regionStart.y), w, h });
    setRegionStart(false);
    setGuide(true);
  }
  function markCorner(clientX: number, clientY: number) {
    const point = footagePoint(clientX, clientY);
    if (!points || !point || !result || !video.current || !source) return;
    const { x, y, w, h } = scanFrame(scene);
    const p = {
      x: ((point.x - x) * result.width) / w,
      y: ((point.y - y) * result.height) / h,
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
    const pixels = c.getImageData(0, 0, frame.width, frame.height);
    const faces = readCorners(pixels, size, next);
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
    const prior = samples.find((v) => Math.abs(v.time - at) <= 0.000001);
    const marked = { time: at, faces, marked: true, hands: prior?.hands, activity: prior?.activity };
    markOcclusion(pixels, marked, size);
    setResult({
      ...result,
      samples: [
        ...samples
          .filter((v) => v !== prior)
          .map((v) =>
            v.contactTime === prior?.time && prior
              ? { ...v, contacts: undefined, contactTime: undefined, flow: undefined }
              : v,
          ),
        marked,
      ].sort(byTime),
    });
  }
  const changeMoves = useCallback(
    (next: TimedMove[] | null) => {
      try {
        if (next) prepareModel(selected, modelScramble, next);
        setSetup(next?.length ? setup : undefined);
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
    setTiming(next ? { range: next, pendingStart: pending } : null);
    if (!next) setLimited(false);
  }
  function saveProject() {
    const project: Project = {
      version: 1,
      event: selected,
      scramble,
      setup: setup || undefined,
      range,
      pendingStart: pendingStart || undefined,
      moves: customMoves ?? ((cameraReport || scene.replay || held) && complete ? moves : null),
      markers: customMarkers ? markers : null,
      notes,
      view: { region, shape, zoom, fill, showModel, showPanel, replayPosition: replay },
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
      setRegionStart(false);
      setRegion(view.region);
      setLimited(project.range.end - project.range.inspection < source.duration - 5);
      setMoves(project.moves);
      setSetup(project.setup);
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
    range: tr("新区间会排除已校正的转动，请先调整记录。", "Edit the moves outside this interval first."),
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
        onPlay={(e) => setPlayingFrom(currentFrame?.time ?? e.currentTarget.currentTime)}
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
              <div role="status" className={s.occlusionNotice}>
                {reviewing && (covered > 0 || recentlyCovered) && (
                  <>
                    <LuTriangleAlert aria-hidden="true" />
                    {playing
                      ? tr("检测到魔方遮挡", "Cube occlusion detected")
                      : tr(`魔方被遮挡 · ${covered} 格`, `Cube obscured · ${covered} sticker${covered === 1 ? "" : "s"}`)}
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
                      disabled={!!points || regionStart !== false}
                      title={tr("暂停并定位到遮挡格数最多的帧", "Pause at the most obscured frame in the next interval")}
                      onClick={() => {
                        const next = occlusions.find((w) => w.peakTime > time + 1e-6) ?? occlusions[0];
                        seekStat(next.peakTime);
                      }}
                    >
                      <LuTriangleAlert aria-hidden="true" />
                      {occlusions.length === 1
                        ? tr("定位遮挡", "Find occlusion")
                        : tr(`${occlusions.length} 处遮挡 · 下一处`, `${occlusions.length} occlusions · Next`)}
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
                  selecting={!!points || regionStart !== false}
                  seek={seekStat}
                />}
              </section>
              {(confirmed || holding || !!samples.length) && (
                <section className={s.card}>
                  <h2>{tr("复盘结果", "Review results")}</h2>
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
                          {!cameraReport && recognition.failure === "low-fps" && recognition.visual && (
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
                          {cameraReport ? tr("视觉复盘 · 正反回放通过", "Camera review · Replay verified both ways") : tr("自动识别 100% · 全程核验通过", "Automatic review 100% · Full sequence verified")}
                        </strong>
                      )}
                      <small>
                        {cameraReport ? tr("时间取动作窗口估计值，推断步骤可跳回原片核对。", "Move times are estimated. Seek to inferred turns to review them.") : tr(
                          "百分比表示整段核验是否通过。手动录入可单独复盘。",
                          "The percentage indicates pass or fail for the entire sequence. Manual review is separate.",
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
                  {!!size && !!samples.length && !camera && (
                    <ActionTimeline
                      key={source.url}
                      {...{ samples, size, range, scramble, time, tr, preciseSeconds, scanFrom, pickup, record, corroborations }}
                      scanTo={scanTo ?? source.duration}
                      manualRange={!!customRange}
                      video={!limited && samples.length === result?.frameTimes?.length ? source.file : undefined}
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
                          : tr("可读帧不足，请选四角校正。", "Too few readable frames. Mark four corners.")
                        : tr("无法识别阶数，请手动选择二至七阶。", "Order unknown. Select a 2×2–7×7 cube.")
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
              {handUnavailable && tool !== "correction" && (
                <button onClick={() => changeTool("correction")}>
                  {tr("手部模型不可用，前往识别校正", "Hand model unavailable. Open calibration")} <LuChevronRight aria-hidden />
                </button>
              )}
            </section>
            <div className={s.tools} hidden={!reviewing} role="group" aria-label={tr("复盘工具", "Review tools")}>
              <button aria-pressed={tool === "scramble"} onClick={() => changeTool("scramble")}>{tr("项目与打乱", "Scramble")}</button>
              <button aria-pressed={tool === "timeline"} onClick={() => changeTool("timeline")}>{tr("时间轴", "Timeline")}</button>
              <button aria-pressed={tool === "correction"} onClick={() => changeTool("correction")}>{tr("识别校正", "Calibration")}</button>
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
                {!!result && !camera && (!customRange && firstTurn != null ? (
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
                  {recovered && <InitialPanel {...{ tr, size, confirm }} initial={recovered} />}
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
                              {tr("初态朝向已校准", "Initial pose calibrated")}{" "}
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
                key={selected + source.url}
                {...{
                  event: selected,
                  tr,
                  time,
                  range,
                  pendingStart,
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
                setRange={(next, key) => changeRange(next, key !== "start" && unconfirmedStart)}
                resetRange={() => changeRange(null)}
                setMoves={changeMoves}
              />
            </div>
            <section className={s.card} hidden={!reviewing || tool !== "correction"}>
              <h2>{tr("识别校正", "Calibration")}</h2>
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
                      if (e.target.checked && !customRange) setTiming({ range, pendingStart: unconfirmedStart });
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
              {!!result && !!size && !camera && (
                <div className={s.row}>
                  <button
                    onClick={() => {
                      video.current?.pause();
                      setRegionStart(false);
                      setPoints(points ? null : []);
                    }}
                  >
                    {points ? tr("取消", "Cancel") : tr("手选四角", "Mark four corners")}
                  </button>
                  {points && (
                    <small>
                      {tr("顺时针点选同一面的四个外角", "Select the four outer corners of one face clockwise")} ·{" "}
                      {points.length}/4
                    </small>
                  )}
                </div>
              )}
              {handUnavailable && (
                <div className={s.row}>
                  <small role="status">
                    {modelError
                      ? tr("模型校验失败，请选择原版 float16/1。", "Invalid model. Select the original float16/1 file.")
                      : tr("手部模型未加载或中断。", "Hand model unavailable or interrupted.")}
                  </small>
                  <input
                    hidden
                    type="file"
                    accept=".task"
                    ref={modelInput}
                    aria-label={tr("手部模型文件", "Hand model file")}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      const signal = scanning.current?.signal;
                      try {
                        const model = await readHandModel(file);
                        if (signal?.aborted) return;
                        setModelError(false);
                        setPoints(null);
                        setHandModel(model);
                      } catch {
                        if (signal?.aborted) return;
                        record("model-rejected");
                        setModelError(true);
                      }
                    }}
                  />
                  <button type="button" onClick={() => modelInput.current?.click()}>
                    <LuFileUp /> {tr("导入手部模型", "Load hand model")}
                  </button>
                  <small>
                    <a href={handModelUrl} target="_blank" rel="noopener noreferrer">
                      {tr("从 Google 下载模型", "Download model from Google")}
                    </a>
                  </small>
                </div>
              )}
              {size === 3 && result && scanFrom === 0 && scanTo === source.duration && !points && source.file.size <= maxAlignmentVideo &&
                !!samples.length && samples.length === result.frameTimes?.length && (
                <CameraPanel
                  {...{ source, tr, percent, preciseSeconds, record }}
                  scan={result}
                  report={cameraReport}
                  issue={!recognition && cameraReport?.quality.failure ? failureText(cameraReport.quality.failure, tr) : undefined}
                  seek={seekStat}
                  change={(frames) => setEvidence(frames ? { scan: result, frames } : undefined)}
                />
              )}
            </section>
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
                    {scene.width} × {scene.height} · {tr("打乱片头", "Scramble intro")} {scene.replay.duration}s · {tr("总时长", "Total")} {preciseSeconds(source.duration + scene.replay.duration)}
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
              <label className={s.toggle}>
                <input type="checkbox" checked={keepAudio} onChange={(e) => setKeepAudio(e.target.checked)} />
                {tr("导出时保留原声", "Keep original audio on export")}
              </label>
              <button className={`${s.primary} ${s.exportVideo}`} disabled={progress !== null || !!points || (!!replay && !scene.replay)} onClick={save}>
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
