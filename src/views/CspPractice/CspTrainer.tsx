"use client";

import { Box, Button, Card, CloseButton, Dialog, Flex, HStack, Portal, Spinner, Text, VStack } from "@chakra-ui/react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { LuEye, LuHistory, LuMaximize2, LuMinimize2, LuRefreshCw, LuShuffle, LuSlidersHorizontal } from "react-icons/lu";
import { useI18n } from "@/contexts/I18nProvider";
import type { MessageKey } from "@/i18n";
import type { FormulaPracticeRecord } from "@/services/cubing-pro/algs/formulaPracticeHistory";
import type { ProficiencyLevel } from "@/services/cubing-pro/algs/formulaPracticeProficiency";
import AlgsCubeDiagram from "@/views/Algs/components/AlgsCubeDiagram";
import { formatPracticeTime, type PracticeTimer, type PreparedQuestion } from "@/views/Algs/components/formulaPracticeTimer";
import PracticeProficiency from "@/views/Algs/components/PracticeProficiency";
import PracticeTimerPanel from "@/views/Algs/components/PracticeTimerPanel";
import { usePracticeFullscreen } from "@/views/Algs/components/usePracticeFullscreen";
import CspHistory, { Averages, useCspRecords } from "./CspHistory";
import CspOptions from "./CspOptions";
import { CSP_SCOPE, type CspPracticeItem, type CspSettings, type PracticeQuestion, type ScrambleStatus } from "./practice";
import ScrambleText from "./ScrambleText";
import "@/views/Algs/components/formulaPracticeModal.css";
import "./cspTrainer.css";

type Props = {
  timer: PracticeTimer;
  question: PracticeQuestion | null;
  items: CspPracticeItem[];
  settings: CspSettings;
  levels: Record<string, ProficiencyLevel>;
  rate: (key: string, level: ProficiencyLevel) => void;
  loading: boolean;
  canDraw: boolean;
  status: ScrambleStatus;
  newScramble: () => void;
  repeat: (item: CspPracticeItem) => void;
  displayCaseName: (name: string, variant?: string) => string;
  onOpenOptions: () => void;
  onSettingsChange: (settings: CspSettings, restored?: boolean) => void;
};

export default function CspTrainer({
  timer, question, items, settings, levels, rate, loading, canDraw, status,
  newScramble, repeat, displayCaseName, onOpenOptions, onSettingsChange,
}: Props) {
  const { t, tf } = useI18n();
  const state = useSyncExternalStore(timer.subscribe, timer.getSnapshot, timer.getSnapshot);
  const [dialog, setDialog] = useState<"history" | "options" | "inspect" | null>(null);
  const [notice, setNotice] = useState<MessageKey | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const history = useCspRecords(state.revision);
  const records = history.data?.records ?? [];
  const last = records[0];
  const lastItem = last && items.find(item => item.id === last.formulaKey);
  const name = (record: FormulaPracticeRecord) => {
    const item = items.find(item => item.id === record.formulaKey);
    return item ? displayCaseName(item.shapeName, item.variant) : record.formulaName;
  };
  const active = timer.isActive();
  const generating = status === "new" || status === "repeat";
  const locked = timer.isBlocked() || generating;
  const { inspection, holdMs } = settings;
  const configure = useCallback(() => timer.configure({
    cube: CSP_SCOPE[0], classId: CSP_SCOPE[1], mode: "sequential", inspection, holdMs,
    trimRatio: 0, remindProficiency: true, algs: items,
  }), [timer, items, inspection, holdMs]);
  const needsSession = !!question && dialog !== "options";
  useEffect(() => {
    if (needsSession) void configure();
  }, [needsSession, configure]);

  // The worker, rather than the formula library's slot order, draws each case.
  // Bind its stable ID and exact scramble before arming, including during inspection.
  const prepared: PreparedQuestion | null = question && {
    scramble: question.scramble, algs: question.item.alg.algs,
    source: { algIdx: question.item.algIdx, key: question.item.id },
  };
  const canTime = !!question && !dialog && !generating && !!state.sessionId && state.phase !== "error"
    && state.snapshot?.holdMs === holdMs && state.snapshot.inspection === inspection
    && state.lastRecord?.scramble !== question.scramble;
  const controls = useRef({ canTime, question: prepared });
  controls.current = { canTime, question: prepared };
  const { fullscreen, toggleFullscreen } = usePracticeFullscreen(true, timer, controls, buttonRef, setNotice);
  const advanced = useRef<string | null>(null);
  useEffect(() => {
    if (state.phase !== "ready" || !state.lastRecord || advanced.current === state.lastRecord.id) return;
    advanced.current = state.lastRecord.id;
    newScramble();
  }, [newScramble, state.lastRecord, state.phase]);

  useEffect(() => {
    if (!question || dialog || !state.sessionId) return;
    const frame = requestAnimationFrame(() => buttonRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [question, state.sessionId, dialog, fullscreen]);

  useEffect(() => {
    if (question || dialog || !canDraw || locked) return;
    const draw = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target;
      if (!(target instanceof HTMLElement) || target.isContentEditable || target.closest("input, textarea, select, button, a, [role='dialog'], [role='checkbox'], [role='combobox']")) return;
      event.preventDefault();
      newScramble();
    };
    window.addEventListener("keydown", draw);
    return () => window.removeEventListener("keydown", draw);
  }, [canDraw, dialog, locked, question, newScramble]);

  const stage = <div className={`csp-trainer ${fullscreen ? "csp-full" : ""} ${active ? "fp-active" : ""}`}>
    <Flex justify="space-between" align="center" gap="1" className="csp-tools" inert={active}>
      <Button size="sm" variant="ghost" disabled={locked} onClick={() => setDialog("history")}>
        <LuHistory /><span className="csp-history-label">{t("algs.practice.history")}</span>
        <span className="csp-history-count">{history.data?.total ?? 0}</span>
      </Button>
      <HStack gap="1">
        <Button size="sm" variant="ghost" aria-label={t("algs.practice.timerOptions")} title={t("algs.practice.timerOptions")}
          disabled={locked || !items.length} onClick={() => { onOpenOptions(); setDialog("options"); }}>
          <LuSlidersHorizontal /><Box as="span" hideBelow="md">{t("algs.practice.timerOptions")}</Box>
        </Button>
        <Button size="sm" variant="ghost" aria-pressed={fullscreen} aria-label={t(fullscreen ? "algs.practice.exitFullscreen" : "algs.practice.fullscreen")}
          disabled={fullscreen ? active : locked || !canDraw} onClick={() => {
            if (!fullscreen && !question) newScramble();
            void toggleFullscreen();
          }}>
          {fullscreen ? <LuMinimize2 /> : <LuMaximize2 />}<Box as="span" hideBelow="sm">{t(fullscreen ? "algs.practice.exitFullscreen" : "algs.practice.fullscreen")}</Box>
        </Button>
      </HStack>
    </Flex>
    <div className="csp-setup">
      {question ? <>
        <Text fontSize="xs" color="fg.muted" fontWeight="medium" mb="1">
          {t("csp.practice.scramble")} · {tf("csp.practice.slices", { count: question.scramble.split("/").length - 1 })}
        </Text>
        <ScrambleText scramble={question.scramble} />
      </> : <Text fontSize="sm" color="fg.muted">
        {loading || generating ? <Spinner size="sm" aria-label={t("csp.practice.loading")} /> : t(canDraw ? "csp.practice.spaceHint" : "csp.practice.noSelection")}
      </Text>}
    </div>
    {question ? <PracticeTimerPanel timer={timer} state={state} controls={controls} buttonRef={buttonRef}
      open={!dialog} previousTime={last?.id === state.lastRecord?.id ? records[1]?.timeMs : undefined} /> :
      <button type="button" className="csp-idle" aria-label={t("algs.formulaPractice.timerZone")} disabled={!canDraw || locked} onClick={newScramble}>
        00<span>.00</span>
      </button>}
    {status === "error" && <Text role="alert" color="signal.destructive">{t("csp.practice.scrambleError")}</Text>}
    {state.phase === "error" && <Flex justify="center" align="center" gap="2" wrap="wrap">
      <Text role="alert" color="signal.destructive">{t(state.pending ? "algs.practice.saveError" : "algs.practice.sessionError")}</Text>
      <Button size="sm" variant="outline" onClick={() => state.pending ? timer.retry() : void configure()}>{t("algs.practice.retry")}</Button>
    </Flex>}
    {state.interrupted && <Text role="status" color="fg.muted">{t("algs.practice.interrupted")}</Text>}
    {notice && <Text role="status" color="fg.muted">{t(notice)}</Text>}
    <HStack justify="center" flexWrap="wrap" gap="2" className="csp-actions">
      {active ? <Button size="sm" variant="ghost" onClick={() => timer.interrupt()}>{t("algs.practice.interrupt")}</Button> : <>
        <Button size="sm" colorPalette="brand" color="brand.contrast" onClick={newScramble}
          loading={status === "new"} disabled={locked || loading || !canDraw}>
          <LuShuffle />{t("csp.practice.newScramble")}
        </Button>
        <Button size="sm" variant="outline" onClick={() => question && repeat(question.item)}
          loading={status === "repeat"} disabled={locked || !question}>
          <LuRefreshCw />{t("csp.practice.repeatCase")}
        </Button>
        <Button size="sm" variant="outline" onClick={() => setDialog("inspect")} disabled={locked || !question}>
          <LuEye />{t("csp.practice.inspect")}
        </Button>
      </>}
    </HStack>
    {last && !active && <div className="csp-results">
      <Flex gap="2" wrap="wrap" align="center" justify="center">
        <Text color="fg.muted" fontSize="xs">{t("algs.practice.lastSolve")}</Text>
        <strong>{formatPracticeTime(last.timeMs)}</strong>
        <span>{name(last)}</span>
        <PracticeProficiency value={levels[last.formulaKey]} disabled={locked} onChange={level => {
          rate(last.formulaKey, level);
          requestAnimationFrame(() => buttonRef.current?.focus({ preventScroll: true }));
        }} />
        {lastItem && settings.selectedIds.has(lastItem.id) && (settings.parity === "all" || settings.parity === lastItem.variant) &&
          <Button size="xs" variant="ghost" aria-label={t("csp.practice.repeatLast")} title={t("csp.practice.repeatLast")}
            disabled={locked} onClick={() => repeat(lastItem)}><LuRefreshCw /></Button>}
      </Flex>
      {records.length > 1 && <Flex gap="3" align="center" justify="center" flexWrap="wrap">
        <HStack gap="3" color="fg.muted" fontSize="sm">
          {records.slice(0, 5).map(record => <span key={record.id}>{formatPracticeTime(record.timeMs)}</span>)}
        </HStack>
        <Averages records={records} />
      </Flex>}
    </div>}
    <Dialog.Root open={!!dialog} finalFocusEl={() => buttonRef.current} placement="center" motionPreset="none" scrollBehavior="inside" size={dialog === "history" ? "lg" : "md"}
      onOpenChange={({ open }) => {
        if (!open) {
          setDialog(null);
          history.setPage(1);
        }
      }}>
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content borderRadius="xl" className="csp-dialog">
            <Dialog.Header alignItems="center" justifyContent="space-between">
              <Dialog.Title fontSize="md">{t(dialog === "history" ? "algs.practice.history" : dialog === "options" ? "algs.practice.timerOptions" : "csp.practice.inspectTitle")}</Dialog.Title>
              <Dialog.CloseTrigger asChild><CloseButton size="sm" /></Dialog.CloseTrigger>
            </Dialog.Header>
            <Dialog.Body>
              {dialog === "options" && <CspOptions settings={settings} items={items} onChange={onSettingsChange} />}
              {dialog === "history" && <CspHistory history={history} name={name} levels={levels} rate={rate}
                onRemove={id => { if (!id || id === state.lastRecord?.id) timer.navigate(0); }} />}
              {dialog === "inspect" && question && <VStack gap="3" fontSize="sm">
                <Text fontWeight="semibold">{displayCaseName(question.item.shapeName, question.item.variant)}</Text>
                <AlgsCubeDiagram cube="sq1" classId="CSP" setName={question.item.setName} groupName={question.item.groupName}
                  scramble={question.scramble} stateSource="scramble" hideSetupDetails maxWidth={280} maxHeight={280} />
                <ScrambleText scramble={question.scramble} />
                {question.item.alg.algs.map((alg, index) => <Text key={index} fontWeight="medium" textAlign="center">
                  {t("algs.practice.answer")} · {alg}
                </Text>)}
              </VStack>}
            </Dialog.Body>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  </div>;

  return <>
    {!fullscreen && <Card.Root variant="outline" borderRadius="xl">{stage}</Card.Root>}
    <Dialog.Root open={fullscreen} size="full" motionPreset="none" closeOnEscape={false} closeOnInteractOutside={false}
      initialFocusEl={() => buttonRef.current} onEscapeKeyDown={event => {
        event.preventDefault();
        if (timer.isActive()) timer.interrupt();
        else if (!dialog) void toggleFullscreen();
      }}>
      <Portal>
        <Dialog.Positioner padding="0">
          <Dialog.Content m="0" borderRadius="0" h="100dvh" overflowY="auto" aria-label={t("csp.practice.title")}>
            {fullscreen && stage}
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  </>;
}
