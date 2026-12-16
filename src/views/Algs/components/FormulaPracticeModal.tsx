"use client";

import { Button, CloseButton, Dialog } from "@chakra-ui/react";
import { LuArrowLeft, LuChevronLeft, LuChevronRight, LuEye, LuEyeOff, LuHistory, LuInfo, LuMaximize2, LuMinimize2, LuSlidersHorizontal, LuStar, LuTimer, LuTrash2 } from "react-icons/lu";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { displayPracticeScramble } from "@/components/puzzles/practiceSetup";
import { useI18n } from "@/contexts/I18nProvider";
import { translatePuzzleExtra as extra } from "@/i18n/messages/puzzle-extra";
import type { MessageKey } from "@/i18n";
import { useReleaseOverlayOnUnmount } from "@/lib/overlayCleanup";
import {
  appendFormulaPracticeRecord, clearFormulaPracticeHistory,
  createPracticeSession, deleteFormulaPracticeRecord, getFormulaPracticeHistoryPage,
  getFormulaPracticeHistorySummary, PAGE_SIZE, type FormulaPracticeRecord,
  type FormulaPracticeHistorySummary, type HistoryPageResult,
} from "@/services/cubing-pro/algs/formulaPracticeHistory";
import { getFormulaPracticeConfig, saveFormulaPracticeConfig } from "@/services/cubing-pro/algs/formulaPracticeConfig";
import { buildGroupKey, getFormulaPracticeSelection, saveFormulaPracticeSelection } from "@/services/cubing-pro/algs/formulaPracticeSelection";
import { getFormulaProficiency, getProficiencyLevel, PROFICIENCY_WEIGHTS, setFormulaProficiency, type ProficiencyLevel } from "@/services/cubing-pro/algs/formulaPracticeProficiency";
import type { FormulaItem, FormulaPracticeMode } from "../types";
import { formulaKey, formatPracticeTime, PracticeTimer, snapshotIdentity, type PreparedQuestion, type PracticeSnapshot } from "./formulaPracticeTimer";
import PracticeConfiguration, { PRACTICE_MODES } from "./PracticeConfiguration";
import PracticeStats from "./PracticeStats";
import PracticeTimerPanel from "./PracticeTimerPanel";
import AlgsCubeDiagram from "./AlgsCubeDiagram";
import FormulaWithAuf from "./FormulaWithAuf";
import { useFormulaSetup } from "../utils/formulaSetup";
import { splitInitialAuf } from "../utils/initialAuf";
import { getFormulaCaseName, groupFormulaItemsByCase, legacyFormulaKey } from "../utils/formulaPracticeCases";
import { buildAlgsKey, getAlgsSelection } from "../utils/storage";
import { getCustomAlgs } from "@/services/cubing-pro/algs/customAlgs";
import "./formulaPracticeModal.css";

export type { FormulaPracticeMode, FormulaItem } from "../types";
interface Props {
  open: boolean;
  onClose: () => void;
  cube: string;
  classId: string;
  flatAlgs: FormulaItem[];
  removeInitialAuf?: boolean;
  refreshVersion?: number;
}
type View = "config" | "main" | "history" | "detail" | "confirm";
type PracticeDetail =
  | { kind: "record"; value: FormulaPracticeRecord }
  | { kind: "question"; value: Omit<FormulaPracticeRecord, "id" | "createdAt" | "timeMs"> };
const PROFICIENCY_LABELS: Record<ProficiencyLevel, MessageKey> = {
  unknown: "algs.formulaPractice.proficiency.unknown", unskilled: "algs.formulaPractice.proficiency.unskilled",
  average: "algs.formulaPractice.proficiency.average", skilled: "algs.formulaPractice.proficiency.skilled", mastered: "algs.formulaPractice.proficiency.mastered",
};
const LEVELS = Object.keys(PROFICIENCY_LABELS) as ProficiencyLevel[];

function PracticeProficiency({ value, onChange, disabled }: { value: ProficiencyLevel; onChange: (level: ProficiencyLevel) => void; disabled?: boolean }) {
  const { t } = useI18n();
  return <div className="fp-proficiency" role="group" aria-label={t("algs.formulaPractice.proficiencyRemindTitle")}>
    <span className="fp-proficiency-current">{t(PROFICIENCY_LABELS[value])}</span>
    <div className="fp-proficiency-scale">
      {LEVELS.map(level => {
        const label = t(PROFICIENCY_LABELS[level]);
        return <button key={level} type="button" disabled={disabled} aria-pressed={value === level} title={label} onClick={() => onChange(level)}>
          <LuStar aria-hidden /><span>{label}</span>
        </button>;
      })}
    </div>
  </div>;
}

function initialSelection(cube: string, classId: string, cases: FormulaItem[]): Set<string> {
  const saved = getFormulaPracticeSelection(cube, classId);
  // An explicitly empty selection is distinct from no saved selection. Older
  // preferences were stored per Alg, so selecting any former variant selects
  // its whole case after the upgrade.
  if (!saved) return new Set(cases.map(formulaKey));
  const savedKeys = new Set(saved.selectedFormulas);
  return new Set(cases.filter((item) => savedKeys.has(formulaKey(item)) ||
    (item.variants ?? []).some((variant) => savedKeys.has(legacyFormulaKey(variant)))).map(formulaKey));
}

function weakestProficiency(levels: Array<ProficiencyLevel | undefined>): ProficiencyLevel | undefined {
  return levels.filter((level): level is ProficiencyLevel => level !== undefined)
    .sort((a, b) => PROFICIENCY_WEIGHTS[b] - PROFICIENCY_WEIGHTS[a])[0];
}

function caseProficiency(item: FormulaItem | undefined, key: string, levels: Record<string, ProficiencyLevel>): ProficiencyLevel {
  if (levels[key]) return levels[key];
  const previous = weakestProficiency((item?.variants ?? []).map(legacyFormulaKey).map((legacyKey) => levels[legacyKey]));
  return previous ?? "average";
}

export default function FormulaPracticeModal(props: Props) {
  // Keep each library's pending save and session isolated when the parent changes libraries.
  const [timers] = useState(() => new Map<string, PracticeTimer>());
  const key = JSON.stringify([props.cube, props.classId]);
  let timer = timers.get(key);
  if (!timer) {
    timer = new PracticeTimer({
      now: () => performance.now(), random: Math.random,
      weight: (formula, item) => {
        const levels = getFormulaProficiency(props.cube, props.classId);
        const fallback = weakestProficiency((item?.variants ?? []).map(legacyFormulaKey).map((legacyKey) => levels[legacyKey]));
        return PROFICIENCY_WEIGHTS[levels[formula] ?? fallback ?? getProficiencyLevel(props.cube, props.classId, formula)];
      },
      create: (snapshot) => createPracticeSession(snapshot.cube, snapshot.classId, { mode: snapshot.mode, selectedFormulas: snapshot.algs.map(formulaKey) }),
      append: (snapshot, sessionId, input) => appendFormulaPracticeRecord(snapshot.cube, snapshot.classId, sessionId, input),
      clear: (snapshot) => clearFormulaPracticeHistory(snapshot.cube, snapshot.classId),
    });
    timers.set(key, timer);
  }
  return <PracticeLibrary key={key} {...props} timer={timer} />;
}

function PracticeLibrary({ open, onClose, cube, classId, flatAlgs, timer, removeInitialAuf = true, refreshVersion }: Props & { timer: PracticeTimer }) {
  useReleaseOverlayOnUnmount();
  const { t, tf, locale } = useI18n();
  const state = useSyncExternalStore(timer.subscribe, timer.getSnapshot, timer.getSnapshot);
  const [view, setView] = useState<View>(() => state.snapshot ? "main" : "config");
  const [mode, setMode] = useState<FormulaPracticeMode>(() => state.snapshot?.mode ?? "weightedRandom");
  const [selected, setSelected] = useState(() => initialSelection(cube, classId, groupFormulaItemsByCase(flatAlgs)));
  const [config, setConfig] = useState(() => getFormulaPracticeConfig(cube, classId));
  const [answerVisible, setAnswerVisible] = useState(false);
  const [detail, setDetail] = useState<PracticeDetail | null>(null);
  const [returnView, setReturnView] = useState<View>("main");
  const [confirmation, setConfirmation] = useState<FormulaPracticeRecord | "clear" | null>(null);
  const [confirmationReturn, setConfirmationReturn] = useState<View>("history");
  const [notice, setNotice] = useState<MessageKey | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const actionLock = useRef(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const timerButtonRef = useRef<HTMLButtonElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const ownsFullscreen = useRef(false);
  const fullscreenPending = useRef(false);
  const practiceOpen = useRef(open);
  practiceOpen.current = open;
  const [proficiencies, setProficiencies] = useState(() => getFormulaProficiency(cube, classId));
  const [dismissedReminder, setDismissedReminder] = useState<string | null>(null);
  const [summary, setSummary] = useState<FormulaPracticeHistorySummary | null>(null);
  const [page, setPage] = useState(1);
  const [history, setHistory] = useState<HistoryPageResult | null>(null);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [dataError, setDataError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [summaryBusy, setSummaryBusy] = useState(false);
  const summaryRequest = useRef(0);
  const historyRequest = useRef(0);
  const sourceAlgs = useMemo(() => {
    void refreshVersion;
    const preferredAlgs = !open ? flatAlgs : flatAlgs.map((item) => {
      const key = buildAlgsKey(cube, classId, item.setName, item.groupName, item.alg.name);
      const selection = getAlgsSelection(key, item.alg);
      const preferred = selection?.source === "custom"
        ? getCustomAlgs(key)[selection.index]
        : item.alg.algs[selection?.index ?? 0];
      if (!preferred?.trim() || preferred === item.alg.algs[0]) return item;
      const preferredIndex = item.alg.algs.indexOf(preferred);
      const remaining = item.alg.algs.map((formula, index) => ({ formula, index })).filter(({ formula }) => formula !== preferred);
      const solutionIds = item.alg.solutionIds
        ? [preferredIndex >= 0 ? item.alg.solutionIds[preferredIndex] ?? null : null, ...remaining.map(({ index }) => item.alg.solutionIds?.[index] ?? null)]
        : undefined;
      return { ...item, alg: { ...item.alg, algs: [preferred, ...remaining.map(({ formula }) => formula)], solutionIds } };
    });
    return groupFormulaItemsByCase(preferredAlgs);
  }, [open, cube, classId, flatAlgs, refreshVersion]);
  const selectedCases = useMemo(() => sourceAlgs.filter(item => selected.has(formulaKey(item))), [sourceAlgs, selected]);
  const draft: PracticeSnapshot = { cube, classId, algs: selectedCases, mode, ...config, removeStartingAuf: removeInitialAuf };
  const identity = snapshotIdentity(draft);
  const snapshotMatches = identity === state.identity;
  const locked = timer.isBlocked() || actionBusy;
  const slot = state.slots[state.index];
  const item = slot ? state.snapshot?.algs[slot.algIdx] : null;
  const { value: prepared, loading: setupBusy } = useFormulaSetup(open && snapshotMatches && view === "main" && Boolean(item), {
    cube, classId, groupName: item?.groupName, formulas: item?.alg.algs ?? [], scrambles: item?.alg.scrambles, removeInitialAuf,
  });
  const scramble = prepared?.setup ?? "";
  const answerParts = useMemo(() => item?.alg.algs.map((formula) => splitInitialAuf(cube, classId, formula, removeInitialAuf)).filter((parts) => parts.formula) ?? [], [cube, classId, item, removeInitialAuf]);
  const question: PreparedQuestion | null = prepared && item ? { scramble, algs: item.alg.algs.filter((formula) => formula.trim()) } : null;
  const running = state.phase === "running";
  const canTime = open && view === "main" && snapshotMatches && !actionBusy && question !== null;
  const controls = useRef({ canTime, question });
  controls.current = { canTime, question };

  useEffect(() => {
    if (!open) { timer.interrupt(); return; }
    const nextConfig = getFormulaPracticeConfig(cube, classId);
    setConfig(nextConfig);
    setSelected(initialSelection(cube, classId, groupFormulaItemsByCase(flatAlgs)));
    setMode(timer.getSnapshot().snapshot?.mode ?? "weightedRandom");
    setProficiencies(getFormulaProficiency(cube, classId));
    setNotice(null);
    setView(timer.getSnapshot().snapshot ? "main" : "config");
    // Re-read stored preferences on each open, not on a parent array reallocation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, cube, classId, timer]);

  useEffect(() => {
    if (!open || view !== "main" || snapshotMatches || !state.snapshot) return;
    timer.interrupt();
    if (!timer.getSnapshot().pending && !["loading", "saving", "clearing"].includes(timer.getSnapshot().phase)) {
      setView("config");
      setNotice("algs.practice.updated");
    }
  }, [open, view, snapshotMatches, identity, state.snapshot, state.phase, timer]);

  useEffect(() => {
    return () => { timer.interrupt(); };
  }, [timer]);

  useEffect(() => {
    if (!open) return;
    practiceOpen.current = true;
    const syncFullscreen = () => {
      if (ownsFullscreen.current) {
        const active = document.fullscreenElement === document.documentElement;
        ownsFullscreen.current = active;
        setFullscreen(active);
      }
      // Browser Escape/fullscreen transitions must never create a false result.
      timer.interrupt();
      if (controls.current.canTime) timerButtonRef.current?.focus({ preventScroll: true });
    };
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => {
      practiceOpen.current = false;
      document.removeEventListener("fullscreenchange", syncFullscreen);
      setFullscreen(false);
      if (ownsFullscreen.current && document.fullscreenElement === document.documentElement) {
        ownsFullscreen.current = false;
        void document.exitFullscreen().catch(() => {});
      }
    };
  }, [open, timer]);

  async function toggleFullscreen() {
    if (fullscreenPending.current || timer.isBlocked() || actionLock.current) return;
    fullscreenPending.current = true;
    try {
      if (fullscreen) {
        if (ownsFullscreen.current && document.fullscreenElement === document.documentElement) {
          await document.exitFullscreen();
        } else {
          setFullscreen(false);
        }
      } else {
        // CSS fullscreen is immediate and works in embedded browsers that block the
        // Fullscreen API. Native fullscreen is an enhancement when the browser allows it.
        setFullscreen(true);
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
          ownsFullscreen.current = true;
          await document.documentElement.requestFullscreen();
          if (!practiceOpen.current && document.fullscreenElement === document.documentElement) {
            ownsFullscreen.current = false;
            await document.exitFullscreen();
          }
        } else setNotice("algs.practice.fullscreenUnavailable");
      }
      if (fullscreen && notice === "algs.practice.fullscreenUnavailable") setNotice(null);
    } catch {
      if (document.fullscreenElement !== document.documentElement) ownsFullscreen.current = false;
      if (practiceOpen.current) setNotice(fullscreen ? "algs.practice.actionError" : "algs.practice.fullscreenUnavailable");
    } finally {
      fullscreenPending.current = false;
      if (controls.current.canTime) timerButtonRef.current?.focus({ preventScroll: true });
    }
  }

  useEffect(() => { setAnswerVisible(false); }, [state.index, state.sessionId, state.revision]);
  useEffect(() => { setNotice(null); }, [state.revision]);

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      if (view === "main") {
        if (!timer.isBlocked()) timerButtonRef.current?.focus({ preventScroll: true });
      } else contentRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [open, view, state.sessionId, state.revision, timer]);

  const effectiveTrim = state.snapshot?.trimRatio ?? config.trimRatio;
  useEffect(() => {
    if (!open) return;
    let active = true;
    const request = ++summaryRequest.current;
    setSummaryBusy(true);
    setDataError(false);
    getFormulaPracticeHistorySummary(cube, classId, effectiveTrim).then((result) => {
      if (active && request === summaryRequest.current) setSummary(result);
    }).catch(() => {
      if (active && request === summaryRequest.current) setDataError(true);
    }).finally(() => { if (active && request === summaryRequest.current) setSummaryBusy(false); });
    return () => { active = false; };
  }, [open, cube, classId, effectiveTrim, state.revision, refresh]);

  useEffect(() => {
    if (!open || view !== "history") return;
    let active = true;
    const request = ++historyRequest.current;
    setHistoryBusy(true);
    setHistory(null);
    setDataError(false);
    getFormulaPracticeHistoryPage(cube, classId, page, PAGE_SIZE).then((result) => {
      if (!active || request !== historyRequest.current) return;
      const max = Math.max(1, Math.ceil(result.total / result.pageSize));
      if (page > max) setPage(max);
      else setHistory(result);
    }).catch(() => { if (active && request === historyRequest.current) setDataError(true); })
      .finally(() => { if (active && request === historyRequest.current) setHistoryBusy(false); });
    return () => { active = false; };
  }, [open, view, page, cube, classId, state.revision, refresh]);


  function go(next: View) {
    if (timer.isBlocked() || actionLock.current) return;
    if (view === "config" && next === "main" && state.snapshot) {
      setMode(state.snapshot.mode);
      setConfig({ trimRatio: state.snapshot.trimRatio, remindProficiency: state.snapshot.remindProficiency, holdMs: state.snapshot.holdMs, inspection: state.snapshot.inspection });
      setSelected(new Set(state.snapshot.algs.map(formulaKey)));
    }
    controls.current.canTime = false;
    setNotice(null);
    setView(next);
  }
  function requestClose() {
    const current = timer.getSnapshot();
    if (current.pending || ["saving", "loading", "clearing"].includes(current.phase) || actionLock.current) {
      setNotice("algs.practice.pendingClose"); return;
    }
    if (current.phase === "running") { setNotice("algs.practice.runningClose"); return; }
    timer.interrupt();
    controls.current.canTime = false;
    onClose();
  }
  async function startPractice() {
    if (timer.isBlocked() || actionLock.current || !selectedCases.length) return;
    setNotice(null);
    let selectionStored = true;
    try {
      saveFormulaPracticeSelection(cube, classId, {
        selectedSets: [...new Set(selectedCases.map((alg) => alg.setName))],
        selectedGroups: [...new Set(selectedCases.map((alg) => buildGroupKey(alg.setName, alg.groupName)))],
        selectedFormulas: selectedCases.map(formulaKey),
      });
    } catch (error) {
      selectionStored = false;
      console.error("[FormulaPracticeModal] Could not save practice selection", error);
    }
    try {
      saveFormulaPracticeConfig(cube, classId, config);
    } catch (error) {
      selectionStored = false;
      console.error("[FormulaPracticeModal] Could not save practice settings", error);
    }
    try {
      if (!await timer.configure(draft)) {
        if (mounted.current && timer.getSnapshot().phase !== "error") setNotice("algs.practice.actionError");
        return;
      }
      if (!mounted.current) return;
      setView("main");
      if (!selectionStored) setNotice("algs.practice.preferencesNotSaved");
    } catch (error) {
      console.error("[FormulaPracticeModal] Could not start practice", error);
      if (mounted.current) setNotice("algs.practice.sessionError");
    }
  }
  function proficiency(key: string, level: ProficiencyLevel) {
    setFormulaProficiency(cube, classId, key, level);
    setProficiencies((previous) => ({ ...previous, [key]: level }));
    if (controls.current.canTime && timer.getSnapshot().phase === "ready") {
      timerButtonRef.current?.focus({ preventScroll: true });
    }
  }
  function showDetail(record: FormulaPracticeRecord, from: View) {
    if (timer.isBlocked() || actionLock.current) return;
    setDetail({ kind: "record", value: record }); setReturnView(from); go("detail");
  }
  function showQuestion() {
    if (timer.getSnapshot().phase !== "ready" || actionLock.current || !item || !prepared || !question) return;
    setDetail({ kind: "question", value: {
      formulaKey: formulaKey(item), formulaName: item.alg.name, setName: item.setName, groupName: item.groupName,
      scramble, scrambleIndex: 0, image: item.alg.image ?? "", algs: question.algs,
    } });
    setReturnView("main"); go("detail");
  }
  function confirmDelete(record: FormulaPracticeRecord | "clear", from: View) {
    setConfirmation(record); setConfirmationReturn(from); go("confirm");
  }
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  async function performDeletion() {
    if (actionLock.current || timer.isBlocked() || !confirmation) return;
    actionLock.current = true;
    setActionBusy(true);
    setNotice(null);
    try {
      if (confirmation === "clear") {
        if (!await timer.clearHistory()) { if (mounted.current) setNotice("algs.practice.actionError"); return; }
      } else await deleteFormulaPracticeRecord(cube, classId, confirmation.id);
      if (!mounted.current) return;
      setRefresh((value) => value + 1);
      setView(confirmationReturn === "detail" ? returnView : confirmationReturn);
      setConfirmation(null);
    } catch { if (mounted.current) setNotice("algs.practice.actionError"); }
    finally { actionLock.current = false; if (mounted.current) setActionBusy(false); }
  }

  const formulaImages = useMemo(() => {
    const images = new Map<string, string>();
    for (const item of groupFormulaItemsByCase(flatAlgs)) {
      const image = item.alg.image ?? "";
      images.set(formulaKey(item), image);
      for (const variant of item.variants ?? []) images.set(legacyFormulaKey(variant), image);
    }
    return images;
  }, [flatAlgs]);
  const records = summary?.recentRecords ?? [];
  const stats = <PracticeStats summary={summary} busy={summaryBusy} trim={effectiveTrim} />;
  const activeMode = PRACTICE_MODES[state.snapshot?.mode ?? mode];
  const progress = tf("algs.formulaPractice.formulaNavHint", { current: state.slots.length ? state.index + 1 : 0, total: state.slots.length });
  const active = timer.isActive();
  function focusClock() {
    timerButtonRef.current?.focus({ preventScroll: true });
  }
  function changeQuestion(delta: number) {
    timer.navigate(delta);
    focusClock();
  }
  const reminder = state.snapshot?.mode === "weightedRandom" && state.snapshot.remindProficiency && state.lastRecord && state.lastRecord.id !== dismissedReminder ? state.lastRecord : null;
  const detailItem = detail?.value;
  const detailAnswers = detail?.kind === "question" ? detailItem?.algs.map((alg) => splitInitialAuf(cube, classId, alg, removeInitialAuf)).filter((parts) => parts.formula) : null;
  const detailRecord = detail?.kind === "record" ? detail.value : null;
  const detailImage = detailItem ? detailItem.image || formulaImages.get(detailItem.formulaKey) || "" : "";
  const title = view === "config" ? t("algs.practice.config") : view === "history" ? t("algs.formulaPractice.fullHistory") : view === "detail" ? t(detailRecord ? "algs.practice.recordDetail" : "algs.practice.questionDetail") : t("algs.formulaPractice.title");

  function renderRecords(list: FormulaPracticeRecord[], from: View) {
    return list.map((record) => <div className="fp-record" key={record.id}>
      <button type="button" className="fp-record-open" onClick={() => showDetail(record, from)} disabled={locked}>
        {(record.algs[0] || record.scramble || record.image || formulaImages.get(record.formulaKey)) && <span className="fp-record-image" aria-hidden="true"><AlgsCubeDiagram cube={cube} classId={classId} setName={record.setName} groupName={record.groupName} formula={record.algs[0]} scramble={record.scramble} stateSource="scramble" interactive={false} imageSvg={record.image || formulaImages.get(record.formulaKey)} useVisualCube={Boolean(record.algs[0]?.trim() || record.scramble?.trim())} maxWidth={40} maxHeight={48} /></span>}
        <span className="fp-record-info"><strong>{getFormulaCaseName(record.formulaName)}</strong><small>{record.setName} / {record.groupName}</small></span>
        <span className="fp-record-time">{formatPracticeTime(record.timeMs)}</span>
      </button>
      <PracticeProficiency disabled={locked} value={caseProficiency(sourceAlgs.find((item) => formulaKey(item) === record.formulaKey || (item.variants ?? []).some((variant) => legacyFormulaKey(variant) === record.formulaKey)), record.formulaKey, proficiencies)} onChange={(level) => proficiency(record.formulaKey, level)} />
      <Button className="fp-delete" size="xs" variant="ghost" disabled={locked} aria-label={t("algs.practice.delete")}
        title={t("algs.practice.delete")} onClick={() => confirmDelete(record, from)}><LuTrash2 /></Button>
    </div>);
  }

  return <Dialog.Root open={open} onOpenChange={(event) => { if (!event.open) requestClose(); }} placement="center" size="xl" closeOnInteractOutside={false} closeOnEscape={false}
    onEscapeKeyDown={(event) => {
      event.preventDefault();
      if (timer.isActive()) timer.interrupt();
      else if (fullscreen) void toggleFullscreen();
      else if (view !== "main" && view !== "config") go(view === "confirm" ? confirmationReturn : view === "detail" ? returnView : "main");
      else requestClose();
    }}>
    <Dialog.Backdrop />
    <Dialog.Positioner className="fp-positioner">
      <Dialog.Content ref={contentRef} colorPalette="brand" className={`formula-practice-modal fp-dialog fp-view-${view} ${running ? "fp-running" : ""} ${active ? "fp-active" : ""} ${fullscreen ? "fp-fullscreen" : ""}`} aria-busy={setupBusy || state.phase === "loading" || actionBusy}>
        <Dialog.Header className="fp-header">
          <div className="fp-header-copy">
            {view !== "main" && state.sessionId ? <Button size="sm" variant="ghost" disabled={locked}
              aria-label={t("algs.practice.back")} title={t("algs.practice.back")}
              onClick={() => go(view === "confirm" ? confirmationReturn : view === "detail" ? returnView : "main")}><LuArrowLeft /></Button>
              : <span className="fp-brand-mark" aria-hidden><LuTimer /></span>}
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Description className="fp-meta">{cube} / {classId}</Dialog.Description>
          </div>
          <div className="fp-actions">
            {view === "main" && <Button size="sm" variant="ghost" disabled={locked} className="fp-settings"
              aria-label={t("algs.practice.config")} title={t("algs.practice.config")} onClick={() => go("config")}>
              <LuSlidersHorizontal /><span>{t("algs.practice.config")}</span>
            </Button>}
            <Button className="fp-fullscreen-toggle" size="sm" variant="ghost" disabled={locked} aria-label={t(fullscreen ? "algs.practice.exitFullscreen" : "algs.practice.fullscreen")} aria-pressed={fullscreen} onClick={toggleFullscreen}>
              {fullscreen ? <LuMinimize2 aria-hidden="true" /> : <LuMaximize2 aria-hidden="true" />}
              <span>{t(fullscreen ? "algs.practice.exitFullscreen" : "algs.practice.fullscreen")}</span>
            </Button>
            <CloseButton className="fp-close" size="sm" variant="ghost" aria-label={t("algs.practice.close")} title={t("algs.practice.close")} onClick={requestClose}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true" focusable="false"><path d="m6 6 12 12M18 6 6 18" /></svg>
            </CloseButton>
          </div>
        </Dialog.Header>
        <Dialog.Body className="fp-body" key={view}>
          {notice && !running && <div className="fp-notice" role="status">{t(notice)}</div>}
          {state.pending && <div className="fp-notice" role="status">
            <strong>{formatPracticeTime(state.pending.timeMs)} · {getFormulaCaseName(state.pending.formulaName)}</strong>
            <p>{t(state.phase === "saving" ? "algs.practice.saving" : "algs.practice.saveError")}</p>
            {state.phase === "error" && <Button size="sm" colorPalette="brand" onClick={() => timer.retry()}>{t("algs.practice.retry")}</Button>}
          </div>}
          {state.phase === "error" && !state.pending && <div className="fp-notice" role="alert">{t("algs.practice.sessionError")} <Button size="sm" disabled={setupBusy} onClick={startPractice}>{t("algs.practice.retry")}</Button></div>}
          {dataError && !active && <div className="fp-notice" role="status">{t("algs.practice.dataError")} <Button size="sm" variant="outline" onClick={() => setRefresh((value) => value + 1)}>{t("algs.practice.retry")}</Button></div>}

          {view === "config" && <PracticeConfiguration config={config} setConfig={setConfig} mode={mode} setMode={setMode}
            items={sourceAlgs} selected={selected} selectedCount={selectedCases.length} setSelected={setSelected} locked={locked} loading={setupBusy || state.phase === "loading"}
            resume={snapshotMatches && !!state.sessionId} onStart={startPractice} />}

          {view === "main" && <div className="fp-layout">
            <section className="fp-stage" aria-label={t("algs.formulaPractice.timerZone")}>
              <div className="fp-case-panel" aria-busy={setupBusy}>
                <button type="button" className="fp-scramble-figure" aria-label={t("algs.practice.questionDetail")}
                  title={t("algs.practice.questionDetail")} disabled={locked || !prepared} onClick={showQuestion}>
                  {item && prepared && <AlgsCubeDiagram cube={cube} classId={classId} setName={item.setName} groupName={item.groupName}
                    formula={prepared.parts.formula} scramble={scramble} stateSource="scramble" solvedSetup={!scramble} interactive={false}
                    imageSvg={item.alg.image} maxWidth={96} maxHeight={96} />}
                  <LuInfo className="fp-detail-icon" aria-hidden />
                </button>
                <div className="fp-question">
                  <div className="fp-question-caption">
                    <span className="fp-scramble-label">{t("algs.practice.scrambleLabel")}</span>
                    <span title={item ? `${item.setName} / ${item.groupName}` : ""}>{item?.alg.name}</span>
                  </div>
                  <p className="fp-scramble" aria-live="polite">{setupBusy ? extra(locale, "puzzleExtra.generatingScramble") : prepared ? displayPracticeScramble(scramble) || t("algs.modal.solvedCube") : t("algs.formulaPractice.noScramble")}</p>
                </div>
              </div>
              <div className="fp-timing-area">
                <div className="fp-session-overview fp-stage-top">
                  <span><activeMode.icon />{t(activeMode.labelKey)}</span>
                  <span>{progress}</span>
                </div>
                <PracticeTimerPanel timer={timer} state={state} open={open} controls={controls} buttonRef={timerButtonRef}
                  previousTime={records[0]?.id === state.lastRecord?.id ? records[1]?.timeMs : undefined} />
              </div>
              {answerVisible && item && !active && <div className="fp-answer-content" role="status">
                <h3>{t("algs.practice.answer")} · {item.alg.name}</h3>
                {answerParts.map((parts, index) => <p className="fp-alg" key={index}><FormulaWithAuf parts={parts} /></p>)}
              </div>}
              <div className="fp-controls">
                {state.interrupted && <p className="fp-interrupted" role="status">{t("algs.practice.interrupted")}</p>}
                {active ? <Button size="sm" variant="ghost" onClick={() => timer.interrupt()}>{t("algs.practice.interrupt")}</Button> :
                  <div className="fp-navigation">
                    <Button variant="ghost" disabled={locked} aria-label={t("algs.practice.previous")} onClick={() => changeQuestion(-1)}>
                      <LuChevronLeft /><span>{t("algs.practice.previous")}</span>
                    </Button>
                    <Button variant="ghost" className="fp-reveal" disabled={locked || !prepared} aria-expanded={answerVisible}
                      onClick={() => { setAnswerVisible(!answerVisible); focusClock(); }}>
                      {answerVisible ? <LuEyeOff /> : <LuEye />}{t(answerVisible ? "algs.practice.hideAnswer" : "algs.practice.showAnswer")}
                    </Button>
                    <Button variant="ghost" disabled={locked} aria-label={t("algs.practice.next")} onClick={() => changeQuestion(1)}>
                      <span>{t("algs.practice.next")}</span><LuChevronRight />
                    </Button>
                  </div>}
              </div>
            </section>
            <aside className="fp-sidebar" inert={active || undefined}>
              {stats}
              {reminder && <section className="fp-reminder" aria-label={t("algs.formulaPractice.proficiencyRemindTitle")}>
                <div className="fp-actions">
                  <p><span>{t("algs.formulaPractice.proficiencyRemindTitle")} · </span><strong>{getFormulaCaseName(reminder.formulaName)}</strong></p>
                  <Button size="xs" variant="ghost" onClick={() => { setDismissedReminder(reminder.id); focusClock(); }}>{t("algs.practice.skip")}</Button>
                </div>
                <PracticeProficiency disabled={locked} value={caseProficiency(sourceAlgs.find((item) => formulaKey(item) === reminder.formulaKey || (item.variants ?? []).some((variant) => legacyFormulaKey(variant) === reminder.formulaKey)), reminder.formulaKey, proficiencies)}
                  onChange={(level) => { proficiency(reminder.formulaKey, level); setDismissedReminder(reminder.id); }} />
              </section>}
              <section className="fp-recent">
                <div className="fp-history-heading">
                  <h3><LuHistory />{t("algs.formulaPractice.historyTitle")}</h3>
                  <Button size="sm" variant="ghost" disabled={locked} onClick={() => { setPage(1); go("history"); }}
                    aria-label={`${t("algs.formulaPractice.viewAllHistory")} (${summary?.total ?? 0})`}>
                    <span>{t("algs.formulaPractice.viewAllHistory")} ({summary?.total ?? 0})</span><LuChevronRight /><LuHistory className="fp-history-icon" />
                  </Button>
                </div>
                <div className="fp-recent-records">
                  {summaryBusy && !summary ? <p className="fp-empty">{t("algs.practice.loadingHistory")}</p> : !records.length ?
                    <div className="fp-empty"><LuHistory />{t("algs.formulaPractice.historyEmpty")}</div> : renderRecords(records.slice(0, 3), "main")}
                </div>
              </section>
            </aside>
          </div>}

          {view === "history" && <section className="fp-history" aria-busy={historyBusy}>
            {stats}
            <div className="fp-history-list">
            <div className="fp-history-heading"><p className="fp-meta">{tf("algs.formulaPractice.totalRecords", { total: history?.total ?? summary?.total ?? 0 })}</p><Button size="sm" variant="outline" disabled={locked || !(history?.total ?? summary?.total)} onClick={() => confirmDelete("clear", "history")}>{t("algs.formulaPractice.clearHistory")}</Button></div>
            {historyBusy ? <p role="status">{t("algs.practice.loadingHistory")}</p> : history && !history.records.length ? <p>{t("algs.formulaPractice.historyEmpty")}</p> : renderRecords(history?.records ?? [], "history")}
            {history && <nav className="fp-pagination" aria-label={t("algs.formulaPractice.fullHistory")}>
              <Button size="sm" variant="outline" disabled={locked || historyBusy || page <= 1} onClick={() => setPage((value) => value - 1)}>{t("algs.practice.previousPage")}</Button>
              <span className="fp-meta">{tf("algs.practice.page", { page: history.page, pages: Math.max(1, Math.ceil(history.total / PAGE_SIZE)), total: history.total })}</span>
              <Button size="sm" variant="outline" disabled={locked || historyBusy || page >= Math.ceil(history.total / PAGE_SIZE)} onClick={() => setPage((value) => value + 1)}>{t("algs.practice.nextPage")}</Button>
            </nav>}
            </div>
          </section>}
          {view === "detail" && detailItem && <section className="fp-detail">
            <div className="fp-history-heading"><div><h2>{getFormulaCaseName(detailItem.formulaName)}</h2><p className="fp-meta">{detailItem.setName} / {detailItem.groupName}</p></div>{detailRecord && <strong className="fp-mean">{formatPracticeTime(detailRecord.timeMs)}</strong>}</div>
            {detailRecord && <p className="fp-meta">{new Date(detailRecord.createdAt).toLocaleString(locale)}</p>}
            <p className="fp-scramble">{displayPracticeScramble(detailItem.scramble) || (detail?.kind === "question" ? t("algs.modal.solvedCube") : "")}</p>
            {detail?.kind === "question" || detailItem.algs[0] || detailItem.scramble || detailImage ? <AlgsCubeDiagram cube={cube} classId={classId} setName={detailItem.setName} groupName={detailItem.groupName} formula={detailItem.algs[0]} scramble={detailItem.scramble} stateSource="scramble" solvedSetup={detail?.kind === "question" && !detailItem.scramble} hideSetupDetails interactive imageSvg={detailImage} maxWidth={200} maxHeight={200} /> : <p className="fp-meta">{t("algs.practice.noImage")}</p>}
            <h3>{t("algs.practice.answer")}</h3>{detail?.kind === "question"
              ? detailAnswers?.map((parts, index) => <p className="fp-alg" key={index}><FormulaWithAuf parts={parts} /></p>)
              : detailItem.algs.map((alg, index) => <p className="fp-alg" key={index}>{alg}</p>)}
            <div className="fp-actions"><PracticeProficiency value={caseProficiency(sourceAlgs.find((item) => formulaKey(item) === detailItem.formulaKey || (item.variants ?? []).some((variant) => legacyFormulaKey(variant) === detailItem.formulaKey)), detailItem.formulaKey, proficiencies)} onChange={(level) => proficiency(detailItem.formulaKey, level)} />{detailRecord && <Button variant="outline" onClick={() => confirmDelete(detailRecord, "detail")}>{t("algs.practice.delete")}</Button>}</div>
          </section>}
          {view === "confirm" && <section className="fp-confirm" aria-busy={actionBusy}>
            <h2>{t(confirmation === "clear" ? "algs.formulaPractice.clearHistory" : "algs.practice.delete")}</h2>
            <p>{t(confirmation === "clear" ? "algs.practice.confirmClear" : "algs.formulaPractice.confirmDelete")}</p>
            <div className="fp-actions"><Button variant="outline" disabled={actionBusy} onClick={() => go(confirmationReturn)}>{t("algs.practice.cancel")}</Button><Button colorPalette="red" loading={actionBusy} disabled={actionBusy} onClick={performDeletion}>{t("algs.practice.confirmAction")}</Button></div>
          </section>}
        </Dialog.Body>
      </Dialog.Content>
    </Dialog.Positioner>
  </Dialog.Root>;
}
