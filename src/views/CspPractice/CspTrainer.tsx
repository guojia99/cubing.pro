"use client";

import { Badge, Box, Button, Card, CloseButton, Dialog, Flex, HStack, Portal, Spinner, Text, VStack } from "@chakra-ui/react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { LuCalculator, LuChartColumn, LuEye, LuHistory, LuListFilter, LuMaximize2, LuMinimize2, LuRefreshCw, LuShuffle, LuSlidersHorizontal } from "react-icons/lu";
import { useI18n } from "@/contexts/I18nProvider";
import type { MessageKey } from "@/i18n";
import type { FormulaPracticeRecord } from "@/services/cubing-pro/algs/formulaPracticeHistory";
import { cspParity, playCspMoves } from "@/services/cubing-pro/algs/csp";
import type { ProficiencyLevel } from "@/services/cubing-pro/algs/formulaPracticeProficiency";
import AlgsCubeDiagram from "@/views/Algs/components/AlgsCubeDiagram";
import { formatPracticeTime, type PracticeTimer, type PreparedQuestion } from "@/views/Algs/components/formulaPracticeTimer";
import PracticeProficiency from "@/views/Algs/components/PracticeProficiency";
import PracticeTimerPanel from "@/views/Algs/components/PracticeTimerPanel";
import { DEFAULT_SQ1_COLORS, renderSq1Svg } from "@/vendor/puzzle-drawing/puzzle-render-core/src/sq1-svg";
import { usePracticeFullscreen } from "@/views/Algs/components/usePracticeFullscreen";
import Sq1History, { Averages, useSq1Records } from "../Sq1Practice/Sq1History";
import CspOptions from "./CspOptions";
import CspProficiencyStats from "./CspProficiencyStats";
import CspTracePanel from "./CspTracePanel";
import { CSP_SCOPE, type CspPracticeItem, type CspSettings, type PracticeQuestion, type ScrambleStatus } from "./practice";
import { answersForGrip, useCspSolutions } from "./useCspSolutions";
import ScrambleText from "../Sq1Practice/ScrambleText";
import "@/views/Algs/components/formulaPracticeModal.css";
import "./cspTrainer.css";

function RecordTrace({ scramble }: { scramble: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const state = scramble.trim() && playCspMoves(scramble);
  if (!state) return null;
  return <>
    <Button size="xs" variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
      <LuCalculator />{t("csp.trace.title")}
    </Button>
    {open && <CspTracePanel state={state} />}
  </>;
}

const solvedPreview = playCspMoves("");

const dialogTitles = {
  history: "algs.practice.history",
  proficiency: "csp.practice.proficiencyStats",
  options: "algs.practice.timerOptions",
  currentScramble: "csp.practice.currentScramble",
  previousScramble: "csp.practice.previousScramble",
  trace: "csp.trace.title",
  cases: "csp.practice.chooseCases",
} as const;

type Props = {
  timer: PracticeTimer;
  question: PracticeQuestion | null;
  items: CspPracticeItem[];
  settings: CspSettings;
  levels: Record<string, ProficiencyLevel>;
  rate: (key: string, level: ProficiencyLevel) => void;
  loading: boolean;
  loadFailed: boolean;
  selectedItems: CspPracticeItem[];
  status: ScrambleStatus;
  newScramble: () => void;
  repeat: (record: FormulaPracticeRecord, item: CspPracticeItem) => void;
  displayCaseName: (name: string, variant?: string) => string;
  caseSelection: ReactNode;
  showCaseSelectionButton: boolean;
  selectedCount: number;
  displayedTotal: number;
  onOpenOptions: () => void;
  onSettingsChange: (settings: CspSettings, restored?: boolean) => void;
};

export default function CspTrainer({
  timer, question, items, settings, levels, rate, loading, loadFailed, selectedItems, status,
  newScramble, repeat, displayCaseName, caseSelection, showCaseSelectionButton, selectedCount, displayedTotal, onOpenOptions, onSettingsChange,
}: Props) {
  const { t, tf } = useI18n();
  const state = useSyncExternalStore(timer.subscribe, timer.getSnapshot, timer.getSnapshot);
  const [dialog, setDialog] = useState<keyof typeof dialogTitles | null>(null);
  const [notice, setNotice] = useState<MessageKey | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const selectionButtonRef = useRef<HTMLButtonElement>(null);
  const history = useSq1Records(CSP_SCOPE, state.revision);
  const records = history.data?.records ?? [];
  const last = records[0];
  const canDraw = selectedItems.length > 0;
  const previous = last && items.find(item => item.id === last.formulaKey);
  const { preferred: lastPreferred } = useCspSolutions(previous);
  const previousAlgs = useMemo(() => {
    if (!last || !previous) return last?.algs ?? [];
    const position = playCspMoves(last.scramble);
    return position ? answersForGrip(position, previous, lastPreferred) : [];
  }, [last, previous, lastPreferred]);
  const lastItem = previous && previousAlgs.length && selectedItems.includes(previous) ? previous : undefined;
  const name = (record: FormulaPracticeRecord) => {
    const item = items.find(item => item.id === record.formulaKey);
    return item ? displayCaseName(item.shapeName, item.variant) : record.formulaName;
  };
  const active = timer.isActive();
  const generating = status === "new";
  const locked = timer.isBlocked() || generating;
  useEffect(() => {
    if (dialog === "cases" && !showCaseSelectionButton) setDialog(null);
  }, [dialog, showCaseSelectionButton]);
  const { inspection, holdMs } = settings;
  const scrambleState = useMemo(() => question ? playCspMoves(question.scramble) : null, [question]);
  const { preferred } = useCspSolutions(question?.item);
  const questionAlgs = useMemo(() => question && scrambleState
    ? answersForGrip(scrambleState, question.item, preferred) : [], [question, scrambleState, preferred]);
  const inspected = dialog === "currentScramble" && question ? {
    formulaName: displayCaseName(question.item.shapeName, question.item.variant),
    setName: question.item.setName, groupName: question.item.groupName,
    scramble: question.scramble, algs: questionAlgs,
  } : dialog === "previousScramble" && last ? { ...last, formulaName: name(last), algs: previousAlgs } : null;
  const currentParity = scrambleState ? cspParity(scrambleState) : null;
  const previewState = !question && dialog === "options" ? solvedPreview : scrambleState;
  const scrambleSvg = useMemo(() => previewState && settings.showScramblePreview
    ? renderSq1Svg(previewState, DEFAULT_SQ1_COLORS, undefined, false)
    : "", [previewState, settings.showScramblePreview]);
  const preview = scrambleSvg && <span className="csp-timer-scramble" aria-hidden="true" dangerouslySetInnerHTML={{ __html: scrambleSvg }} />;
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
  const prepared: PreparedQuestion | null = question && scrambleState && {
    scramble: question.scramble, algs: questionAlgs,
    source: { algIdx: question.item.algIdx, key: question.item.id },
  };
  const canTime = !!question && !!prepared && !!questionAlgs.length && !dialog && status === "idle" && !!state.sessionId && state.phase !== "error"
    && state.snapshot?.holdMs === holdMs && state.snapshot.inspection === inspection
    && (question.replayOf
      ? !state.lastRecord || question.replayOf === state.lastRecord.id
      : state.lastRecord?.scramble !== question.scramble);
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

  const stage = <div className={`csp-trainer ${fullscreen ? "csp-full" : ""} ${active ? "fp-active" : ""}`}
    style={{ "--preview-scale": preview ? settings.scramblePreviewScale / 100 : 0 } as CSSProperties}>
    <Flex justify="space-between" align="center" gap="1" className="csp-tools" inert={active}>
      <HStack gap="1" minW="0">
        <Button size="sm" variant="ghost" minW="0" flexShrink={1} disabled={locked} onClick={() => setDialog("history")}
          title={t("algs.practice.history")} aria-label={`${t("algs.practice.history")} ${history.data?.total ?? 0}`}>
          <LuHistory /><span className="csp-tool-label">{t("algs.practice.history")}</span>
          <span className="csp-tool-short">{t("algs.formulaRandom.history")}</span>
          <span className="csp-history-count">{history.data?.total ?? 0}</span>
        </Button>
        <Button size="sm" variant="ghost" aria-label={t("csp.practice.proficiencyStats")} title={t("csp.practice.proficiencyStats")}
          disabled={locked || !items.length} onClick={() => setDialog("proficiency")}>
          <LuChartColumn /><span className="csp-tool-label">{t("csp.practice.proficiencyStats")}</span>
          <span className="csp-tool-short">{t("algs.proficiency")}</span>
        </Button>
      </HStack>
      <HStack gap="1">
        {caseSelection && showCaseSelectionButton && <Button ref={selectionButtonRef} size="sm" variant="ghost" className="csp-selection-trigger"
          aria-label={`${t("csp.practice.openSelection")}: ${tf("csp.practice.selected", { count: selectedCount, total: displayedTotal })}`}
          title={t("csp.practice.openSelection")} disabled={locked || !items.length} onClick={() => setDialog("cases")}>
          <LuListFilter /><span className="csp-tool-label">{t("csp.practice.openSelection")}</span>
          <span className="csp-tool-short">{t("csp.practice.openSelection")}</span>
          <Badge size="sm" variant="subtle" className="csp-selection-count">{selectedCount}</Badge>
        </Button>}
        <Button size="sm" variant="ghost" aria-label={t("algs.practice.timerOptions")} title={t("algs.practice.timerOptions")}
          disabled={locked || !items.length} onClick={() => { onOpenOptions(); setDialog("options"); }}>
          <LuSlidersHorizontal /><Box as="span" hideBelow="lg">{t("algs.practice.timerOptions")}</Box>
        </Button>
        <Button size="sm" variant="ghost" aria-pressed={fullscreen} aria-label={t(fullscreen ? "algs.practice.exitFullscreen" : "algs.practice.fullscreen")}
          disabled={fullscreen ? active : locked || !canDraw} onClick={() => {
            if (!fullscreen && !question) newScramble();
            void toggleFullscreen();
          }}>
          {fullscreen ? <LuMinimize2 /> : <LuMaximize2 />}<Box as="span" hideBelow="md">{t(fullscreen ? "algs.practice.exitFullscreen" : "algs.practice.fullscreen")}</Box>
        </Button>
      </HStack>
    </Flex>
    {loadFailed && <Text role="alert" fontSize="sm" color="signal.destructive">{t("csp.practice.loadError")}</Text>}
    <div className="csp-setup">
      {question ? <ScrambleText scramble={question.scramble} /> : <Text fontSize="sm" color="fg.muted">
        {loading || generating ? <Spinner size="sm" aria-label={t("csp.practice.loading")} /> : canDraw ? <>
          <Box as="span" className="csp-touch-hint">{t("csp.practice.touchHint")}</Box>
          <Box as="span" className="csp-keyboard-hint">{t("csp.practice.spaceHint")}</Box>
        </> : t("csp.practice.noSelection")}
      </Text>}
    </div>
    {question ? <PracticeTimerPanel timer={timer} state={state} controls={controls} buttonRef={buttonRef}
      open={!dialog} previousTime={last?.id === state.lastRecord?.id ? records[1]?.timeMs : undefined}
      overlay={(preview || (settings.showParity && currentParity)) ? <div className="csp-timer-overlay">
        {preview}
        {settings.showParity && currentParity && <span aria-label={`${t("csp.practice.parity")}: ${t(currentParity === "Odd" ? "csp.practice.odd" : "csp.practice.even")}`}>
          {t(currentParity === "Odd" ? "csp.practice.odd" : "csp.practice.even")}
        </span>}
      </div> : undefined} /> :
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
        <Button size="sm" variant="outline" onClick={() => setDialog("currentScramble")} disabled={locked || !question}>
          <LuEye />{t(dialogTitles.currentScramble)}
        </Button>
        <Button size="sm" variant="outline" onClick={() => setDialog("trace")} disabled={locked || !scrambleState}>
          <LuCalculator />{t("csp.trace.title")}
        </Button>
      </>}
    </HStack>
    {last && !active && <div className="csp-results">
      <Flex gap="2" wrap="wrap" align="center" justify="center">
        <Text as="span" color="fg.muted" fontSize="xs">{t("algs.practice.lastSolve")}</Text>
        <strong>{formatPracticeTime(last.timeMs)}</strong>
        <span>{name(last)}</span>
        <PracticeProficiency value={levels[last.formulaKey]} disabled={locked} onChange={level => {
          rate(last.formulaKey, level);
          requestAnimationFrame(() => buttonRef.current?.focus({ preventScroll: true }));
        }} />
        <HStack gap="2" justify="center" flexWrap="wrap">
          <Button size="xs" variant="outline" onClick={() => setDialog("previousScramble")} disabled={locked || !last.scramble.trim()}>
            <LuEye />{t(dialogTitles.previousScramble)}
          </Button>
          {lastItem && <Button size="xs" variant="outline" disabled={locked || (!!state.lastRecord && state.lastRecord.id !== last.id)}
            onClick={() => repeat(last, lastItem)}>
            <LuRefreshCw />{t("csp.practice.repeatCase")}
          </Button>}
        </HStack>
      </Flex>
      {records.length > 1 && <Flex gap="3" align="center" justify="center" flexWrap="wrap">
        <HStack gap="3" color="fg.muted" fontSize="sm">
          {records.slice(0, 5).map(record => <span key={record.id}>{formatPracticeTime(record.timeMs)}</span>)}
        </HStack>
        <Averages records={records} />
      </Flex>}
    </div>}
    <Dialog.Root open={!!dialog} finalFocusEl={() => dialog === "cases" && showCaseSelectionButton ? selectionButtonRef.current : buttonRef.current} placement="center" motionPreset="none"
      scrollBehavior="inside"
      size={dialog === "cases" ? "full" : dialog === "trace" ? "xl" : dialog === "history" || dialog === "proficiency" ? "lg" : "md"}
      onOpenChange={({ open }) => {
        if (!open) {
          setDialog(null);
          history.setPage(1);
        }
      }}>
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner p={dialog === "cases" ? { base: "0", md: "4" } : undefined}>
          <Dialog.Content borderRadius={dialog === "cases" ? { base: "none", md: "xl" } : "xl"}
            className={`csp-dialog${dialog === "cases" ? " csp-case-dialog" : ""}`}
            w={dialog === "cases" ? { base: "100vw", md: "calc(100vw - 2rem)" } : undefined}
            maxW={dialog === "cases" ? "70rem" : dialog === "trace" ? "50rem" : undefined}
            h={dialog === "cases" ? { base: "100dvh", md: "calc(100dvh - 2rem)" } : undefined}
            maxH={dialog === "cases" ? "100dvh" : dialog === "trace" ? "calc(100dvh - 2rem)" : undefined}
            my={dialog === "trace" ? "4" : undefined}
            overflow={dialog === "cases" ? "hidden" : undefined}
            display={dialog === "cases" ? "flex" : undefined}
            flexDirection={dialog === "cases" ? "column" : undefined}
            style={dialog === "cases" ? { paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" } : undefined}>
            <Dialog.Header alignItems="center" justifyContent="space-between" flexShrink="0" pe={dialog === "cases" ? "12" : undefined}
              py={dialog === "cases" || dialog === "trace" ? "3" : undefined}>
              <Dialog.Title fontSize="md">{dialog && t(dialogTitles[dialog])}</Dialog.Title>
              {dialog === "trace" && question && <Text me="8" maxW="55%" lineClamp={2} fontSize="sm" color="fg.muted" textAlign="end">
                {displayCaseName(question.item.shapeName, question.item.variant)}
              </Text>}
              {dialog === "cases" && <Text ms="auto" me="2" fontSize="sm" color="fg.muted" aria-live="polite">
                {tf("csp.practice.selected", { count: selectedCount, total: displayedTotal })}
              </Text>}
              <Dialog.CloseTrigger asChild><CloseButton size="sm" aria-label={t("algs.modal.close")} /></Dialog.CloseTrigger>
            </Dialog.Header>
            <Dialog.Body px={dialog === "proficiency" || dialog === "trace" ? { base: "3", sm: "6" } : dialog === "cases" ? "0" : undefined}
              py={dialog === "cases" ? "0" : dialog === "trace" ? "2" : undefined} minH={dialog === "cases" ? "0" : undefined}
              flex={dialog === "cases" ? "1" : undefined} overflowY={dialog === "cases" ? "auto" : undefined}>
              {dialog === "options" && <CspOptions settings={settings} items={items} preview={preview} onChange={onSettingsChange} />}
              {dialog === "cases" && caseSelection}
              {dialog === "proficiency" && <CspProficiencyStats items={items} selectedItems={selectedItems} levels={levels}
                rate={rate} displayCaseName={displayCaseName} />}
              {dialog === "history" && <Sq1History history={history} name={name} hint={t("csp.practice.localOnly")}
                detail={record => <RecordTrace scramble={record.scramble} />}
                rating={record => <PracticeProficiency value={levels[record.formulaKey]} onChange={level => rate(record.formulaKey, level)} />}
                onRemove={id => { if (!id || id === state.lastRecord?.id) timer.navigate(0); }} />}
              {dialog === "trace" && question && scrambleState && <VStack gap="2" fontSize="sm">
                <ScrambleText scramble={question.scramble} />
                <CspTracePanel state={scrambleState} />
              </VStack>}
              {inspected && <VStack gap="3" fontSize="sm">
                <Text fontWeight="semibold" textAlign="center">{inspected.formulaName}</Text>
                <Flex w="full" justify="center" bg="bg.subtle" borderRadius="md" p="2">
                  <ScrambleText scramble={inspected.scramble} />
                </Flex>
                <AlgsCubeDiagram cube="sq1" classId="CSP" setName={inspected.setName} groupName={inspected.groupName}
                  scramble={inspected.scramble} stateSource="scramble" hideSetupDetails maxWidth={280} maxHeight={280} />
                {inspected.algs.length > 0 && <VStack w="full" gap="2" role="group" aria-label={t("algs.practice.answer")}>
                  <Text color="fg.muted" fontWeight="medium">{t("algs.practice.answer")}</Text>
                  <Box fontSize={{ base: "lg", sm: "xl" }} fontWeight="semibold" maxW="full" textAlign="center">
                    <ScrambleText scramble={inspected.algs[0]} />
                  </Box>
                  {inspected.algs.length > 1 && <details>
                    <Box as="summary" cursor="pointer" color="fg.muted" textAlign="center">
                      {tf("csp.practice.alternatives", { count: inspected.algs.length - 1 })}
                    </Box>
                    <VStack gap="2" mt="2">{inspected.algs.slice(1).map((alg, i) => <ScrambleText key={i} scramble={alg} />)}</VStack>
                  </details>}
                </VStack>}
              </VStack>}
            </Dialog.Body>
            {dialog === "cases" && <Dialog.Footer flexShrink="0" px="4" py="3">
              <Dialog.ActionTrigger asChild><Button colorPalette="brand" w="full">{t("csp.practice.done")}</Button></Dialog.ActionTrigger>
            </Dialog.Footer>}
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
