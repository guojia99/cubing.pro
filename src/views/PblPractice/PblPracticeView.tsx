"use client";

import { Box, Button, Card, Checkbox, CloseButton, Dialog, Flex, Heading, Portal, Separator, Spinner, Text, VStack, useBreakpointValue } from "@chakra-ui/react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { LuArrowRight, LuEye, LuHistory, LuListFilter, LuRefreshCw, LuShuffle, LuSlidersHorizontal } from "react-icons/lu";
import { UserCloudKvPanel } from "@/components/UserData/UserCloudKvPanel";
import { puzzleFaceColors, usePuzzlePreferences } from "@/components/puzzles/preferences";
import { toaster } from "@/components/ui/toaster";
import { useAuth } from "@/contexts/AuthProvider";
import { useI18n } from "@/contexts/I18nProvider";
import { getAlgCubeClass } from "@/services/cubing-pro/algs/algs";
import { USER_KV_KEYS } from "@/services/cubing-pro/user/user_kv";
import { formatPracticeTime, type PreparedQuestion } from "@/views/Algs/components/formulaPracticeTimer";
import PracticeTimerPanel from "@/views/Algs/components/PracticeTimerPanel";
import CaseSwitch from "../Sq1Practice/CaseSwitch";
import ScrambleText from "../Sq1Practice/ScrambleText";
import Sq1History, { Averages, useSq1Records } from "../Sq1Practice/Sq1History";
import TimerOptions from "../Sq1Practice/TimerOptions";
import { createSq1Timer } from "../Sq1Practice/timer";
import { useScramblePreview } from "../Sq1Practice/useScramblePreview";
import { restoreBackup, savePblSettings, uploadPayload } from "./backup";
import PblCaseSelection from "./PblCaseSelection";
import PblDiagram from "./PblDiagram";
import {
  defaultSettings, drawQuestion, makeQuestion, parseSettings, pblCatalog, PBL_SCOPE, SETTINGS_KEY,
  type PblItem, type PblSettings, type Question,
} from "./practice";
import "@/views/Algs/components/formulaPracticeModal.css";
import "../CspPractice/cspTrainer.css";

const Square1Player = dynamic(() => import("@/components/puzzles/Square1Player"), { ssr: false });

export function PblPracticeView() {
  const { t } = useI18n();
  const [catalog, setCatalog] = useState<{ items: PblItem[]; settings: PblSettings }>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (failed) return;
    let active = true;
    void getAlgCubeClass("sq1", "PBL").then(data => {
      if (!active) return;
      const items = pblCatalog(data);
      let settings = defaultSettings(items);
      try {
        const saved = localStorage.getItem(SETTINGS_KEY);
        if (saved) settings = parseSettings(JSON.parse(saved), items, "local");
      } catch {
        toaster.create({ type: "error", title: t("algs.practice.dataError") });
      }
      setCatalog({ items, settings });
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [failed, t]);
  return <VStack align="stretch" gap="4" minW="0">
    <Flex align="center" justify="space-between" wrap="wrap" gap="2">
      <Heading as="h1" size={{ base: "xl", md: "2xl" }}>{t("shell.route.tool-pbl-practice")}</Heading>
      <Button asChild size="sm" colorPalette="brand" variant="ghost">
        <Link href="/tools/csp-practice/">{t("shell.route.tool-csp-practice")}<LuArrowRight /></Link>
      </Button>
    </Flex>
    {catalog ? <Trainer items={catalog.items} initial={catalog.settings} /> : <VStack py="12">
      {failed ? <><Text role="alert">{t("pbl.practice.loadError")}</Text>
        <Button variant="outline" onClick={() => setFailed(false)}>{t("algs.practice.retry")}</Button></> : <Spinner />}
    </VStack>}
  </VStack>;
}

function Trainer({ items, initial }: { items: PblItem[]; initial: PblSettings }) {
  const { t, tf } = useI18n();
  const { currentUser } = useAuth();
  const preferences = usePuzzlePreferences();
  const colors = useMemo(() => puzzleFaceColors(preferences, "sq1"), [preferences]);
  const [settings, setSettings] = useState(initial);
  const [saveFailed, setSaveFailed] = useState(false);
  const { holdMs, inspection, selectedIds } = settings;
  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);
  const pool = useMemo(() => items.filter(item => selected.has(item.id)), [items, selected]);
  const [question, setQuestion] = useState(() => drawQuestion(pool));
  const { preview, previewStyle } = useScramblePreview(question?.scramble, settings, colors);
  const isMobile = useBreakpointValue({ base: true, md: false }, { fallback: "base" }) ?? true;
  // Keep the selector mounted behind a formula preview, including its scroll position.
  const [selecting, setSelecting] = useState(false);
  const [dialog, setDialog] = useState<"history" | "options" | Question | null>(null);
  const timerOpen = !selecting && !dialog;
  const [syncing, setSyncing] = useState(false);
  const [timer] = useState(() => createSq1Timer(PBL_SCOPE));
  const state = useSyncExternalStore(timer.subscribe, timer.getSnapshot, timer.getSnapshot);
  const active = timer.isActive();
  const locked = timer.isBlocked();
  const history = useSq1Records(PBL_SCOPE, state.revision);
  const records = history.data?.records ?? [];
  const last = records[0];
  const previous = last && pool.find(item => item.id === last.formulaKey);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const selectionButton = useRef<HTMLButtonElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const returnToTimer = useRef(false);
  const advanced = useRef<string | null>(null);
  const configure = useCallback(() => timer.configure({
    cube: PBL_SCOPE[0], classId: PBL_SCOPE[1], mode: "sequential", algs: items,
    inspection, holdMs, trimRatio: 0, remindProficiency: false,
  }), [timer, items, holdMs, inspection]);
  // Apply timer options together when closing the dialog, after any pending session.
  useEffect(() => {
    if (dialog !== "options" && state.phase === "ready" &&
      (state.snapshot?.holdMs !== holdMs || state.snapshot.inspection !== inspection)) void configure();
  }, [configure, dialog, state.phase, state.snapshot, holdMs, inspection]);
  useEffect(() => () => timer.interrupt(), [timer]);
  useEffect(() => {
    if (state.phase !== "ready" || !state.lastRecord || state.lastRecord.id === advanced.current) return;
    advanced.current = state.lastRecord.id;
    setQuestion(drawQuestion(pool, question));
  }, [pool, question, state.lastRecord, state.phase]);

  const prepared: PreparedQuestion | null = question && {
    scramble: question.scramble, algs: [question.answer], source: { algIdx: question.item.algIdx, key: question.item.id },
  };
  const canTime = !!question && timerOpen && !!state.sessionId && state.snapshot?.inspection === inspection &&
    state.snapshot.holdMs === holdMs && (!state.lastRecord || state.lastRecord.id === advanced.current);
  const controls = useRef({ canTime, question: prepared });
  controls.current = { canTime, question: prepared };
  const persist = (next: PblSettings) => {
    try {
      savePblSettings(next);
      setSaveFailed(false);
    } catch {
      setSaveFailed(true);
    }
  };
  const update = (patch: Partial<PblSettings>) => {
    const next = { ...settings, ...patch };
    if (patch.selectedIds && (!question || !patch.selectedIds.includes(question.item.id))) {
      const ids = new Set(patch.selectedIds);
      setQuestion(drawQuestion(items.filter(item => ids.has(item.id))));
    }
    setSettings(next);
    persist(next);
  };
  const focusClock = () => requestAnimationFrame(() => buttonRef.current?.focus({ preventScroll: true }));
  const count = tf("csp.practice.selected", { count: selected.size, total: items.length });
  const saveNotice = saveFailed && <Flex w="full" gap="2" align="center" justify="center">
    <Text role="alert" fontSize="sm" color="fg.error">{t("pbl.practice.unsaved")}</Text>
    <Button size="sm" variant="outline" onClick={() => persist(settings)}>{t("algs.practice.retry")}</Button>
  </Flex>;
  const selection = <PblCaseSelection items={items} settings={settings} selected={selected} colors={colors} onChange={update} disabled={locked}
    onPreview={item => setDialog(makeQuestion(item, item.alg.scrambles[0]))} inDialog={selecting} saveNotice={!dialog && saveNotice}
    onDone={() => {
      if (selecting) setSelecting(false);
      else { stage.current?.scrollIntoView(); focusClock(); }
    }} />;
  return <>
    <Card.Root ref={stage} scrollMarginTop="20" variant="outline" borderRadius="xl">
      <Box className={`csp-trainer ${active ? "fp-active" : ""}`} style={previewStyle} minH={{ base: "calc(100svh - 10rem)", md: "auto" }}
        css={{ "& :is(.fp-clock, .csp-idle)": { flexGrow: { base: 1, md: 0 } } }}>
        <Flex align="center" justify="space-between" gap="1" wrap="wrap" className="csp-tools" inert={active}>
          <Button size="sm" variant="ghost" disabled={locked} onClick={() => setDialog("history")}
            aria-label={`${t("algs.practice.history")} ${history.data?.total ?? 0}`}>
            <LuHistory /><span className="csp-tool-label">{t("algs.practice.history")}</span>
            <span className="csp-history-count">{history.data?.total ?? 0}</span>
          </Button>
          <Button ref={selectionButton} size="sm" variant="subtle" colorPalette="brand" disabled={locked} title={count}
            aria-haspopup={isMobile ? "dialog" : undefined}
            onClick={() => isMobile ? setSelecting(true) : document.getElementById("pbl-cases")?.scrollIntoView()}>
            <LuListFilter />{t("csp.practice.openSelection")} {selected.size}/{items.length}
          </Button>
          <Button size="sm" variant="ghost" disabled={locked} aria-label={t("pbl.practice.settings")} title={t("pbl.practice.settings")} onClick={() => setDialog("options")}>
            <LuSlidersHorizontal /><span className="csp-tool-label">{t("pbl.practice.settings")}</span>
          </Button>
        </Flex>
        {isMobile && timerOpen && !active && saveNotice}
        <div className="csp-setup">{question ? <ScrambleText scramble={question.scramble} /> :
          <Text fontSize="sm" color="fg.muted">{t("csp.practice.noSelection")}</Text>}</div>
        {question ? <PracticeTimerPanel timer={timer} state={state} controls={controls} buttonRef={buttonRef} open={timerOpen}
          previousTime={last?.id === state.lastRecord?.id ? records[1]?.timeMs : undefined} overlay={preview} /> :
          <button type="button" className="csp-idle" disabled>00<span>.00</span></button>}
        {state.phase === "error" && <Flex justify="center" gap="2" align="center" wrap="wrap">
          <Text role="alert" color="signal.destructive">{t(state.pending ? "algs.practice.saveError" : "algs.practice.sessionError")}</Text>
          <Button size="sm" variant="outline" onClick={() => state.pending ? timer.retry() : void configure()}>{t("algs.practice.retry")}</Button>
        </Flex>}
        {state.interrupted && <Text role="status" color="fg.muted">{t("algs.practice.interrupted")}</Text>}
        <Flex className="csp-actions" justify="center" gap="2" wrap="wrap">
          {active ? <Button size="sm" variant="ghost" onClick={() => timer.interrupt()}>{t("algs.practice.interrupt")}</Button> : <>
            <Button size="sm" colorPalette="brand" color="brand.contrast" disabled={locked || !pool.length}
              onClick={() => { setQuestion(drawQuestion(pool, question)); focusClock(); }}><LuShuffle />{t("csp.practice.newScramble")}</Button>
            <Button size="sm" variant="outline" disabled={locked || !question} onClick={() => setDialog(question)}>
              <LuEye />{t("csp.practice.viewFormula")}</Button>
          </>}
        </Flex>
        {!active && <div className="csp-results">
          {last && <Flex wrap="wrap" gap="2" align="center" justify="center">
            <Text as="span" color="fg.muted">{last.formulaName} · <strong>{formatPracticeTime(last.timeMs)}</strong></Text>
            {previous && <Button size="xs" variant="ghost" disabled={locked}
              onClick={() => { setQuestion(makeQuestion(previous, last.scramble)); focusClock(); }}><LuRefreshCw />{t("csp.practice.repeatCase")}</Button>}
          </Flex>}
          <Averages records={records} />
        </div>}
      </Box>
    </Card.Root>
    {!isMobile && !selecting && selection}
    <Dialog.Root open={selecting} onOpenChange={({ open }) => setSelecting(open)} size="full" scrollBehavior="inside" motionPreset="none"
      finalFocusEl={() => buttonRef.current ?? selectionButton.current}>
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content className="csp-dialog" h="100dvh" maxH="100dvh" pt="env(safe-area-inset-top)" pb="env(safe-area-inset-bottom)">
            {selecting && selection}
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
    <Dialog.Root open={!!dialog} placement="center" scrollBehavior="inside" motionPreset="none" size={dialog === "options" ? "md" : "lg"}
      finalFocusEl={() => returnToTimer.current ? buttonRef.current : null}
      onOpenChange={({ open }) => {
        if (open || syncing) return;
        returnToTimer.current = dialog === question || typeof dialog === "string";
        setDialog(null);
        history.setPage(1);
      }}>
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content className="csp-dialog" borderRadius="xl">
            <Dialog.Header>
              <Dialog.Title fontSize="md">{dialog === "options" ? t("pbl.practice.settings") : dialog === "history" ? t("algs.practice.history") : dialog?.item.id}</Dialog.Title>
              <Dialog.CloseTrigger asChild><CloseButton size="sm" disabled={syncing} aria-label={t("algs.modal.close")} /></Dialog.CloseTrigger>
            </Dialog.Header>
            <Dialog.Body>
              {dialog === "options" && <VStack gap="4" align="stretch" fontSize="sm">
                <VStack align="stretch" inert={syncing} gap="4">
                  {saveNotice}
                  <CaseSwitch<PblSettings["view"]> label={t("pbl.practice.view")} value={settings.view} onChange={view => update({ view })}
                    options={[{ value: "flat", label: t("pbl.practice.flat") }, { value: "3d", label: t("pbl.practice.threeD") }]} />
                  <Flex align="center" gap="3" direction={{ base: "column", sm: "row" }}>
                    <Box w="10rem" flexShrink={0}>
                      <PblDiagram scramble={items.find(item => item.id === "Aa/Jb")!.alg.scrambles[0]}
                        colors={colors} view={settings.view} showArrows={settings.showArrows} />
                    </Box>
                    <VStack align="stretch" gap="1.5">
                      <Checkbox.Root colorPalette="brand" cursor="pointer" checked={settings.showArrows}
                        onCheckedChange={({ checked }) => update({ showArrows: checked === true })}>
                        <Checkbox.HiddenInput />
                        <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
                        <Checkbox.Label>{t("pbl.practice.showArrows")}</Checkbox.Label>
                      </Checkbox.Root>
                      <Text fontSize="xs" color="fg.muted">{t("pbl.practice.arrowHint")}</Text>
                    </VStack>
                  </Flex>
                  <Separator />
                  <Text fontWeight="semibold">{t("algs.practice.timerOptions")}</Text>
                  <TimerOptions settings={settings} preview={preview} onChange={update} />
                </VStack>
                <Separator />
                <Text fontWeight="semibold">{t("algs.cloud.title")}</Text>
                <Text color="fg.muted">{t("pbl.practice.cloudHint")}</Text>
                {currentUser?.id ? <UserCloudKvPanel embedded kvKey={USER_KV_KEYS.algorithm_config} onBusyChange={setSyncing}
                  uploadButtonText={t("algs.cloud.upload")} syncButtonText={t("algs.cloud.sync")}
                  getPayloadForUpload={() => uploadPayload(settings)} applyCloudPayload={async raw => {
                    const restored = await restoreBackup(raw, items);
                    setSaveFailed(false);
                    setSettings(restored);
                    const ids = new Set(restored.selectedIds);
                    setQuestion(drawQuestion(items.filter(item => ids.has(item.id))));
                    timer.navigate(0);
                    history.reload();
                  }} /> : <Text color="fg.muted">{t("algs.cloud.loginHint")}</Text>}
              </VStack>}
              {dialog === "history" && <Sq1History history={history} name={record => record.formulaName}
                onRemove={id => { if (!id || id === state.lastRecord?.id) timer.navigate(0); }} />}
              {dialog && typeof dialog === "object" && <VStack gap="3" textAlign="center">
                <Box maxW="16rem" w="full">
                  <PblDiagram scramble={dialog.scramble} colors={colors} view={settings.view} showArrows={settings.showArrows} />
                </Box>
                <Text fontSize="sm" color="fg.muted">{t("algs.practice.answer")}</Text>
                <Box fontWeight="semibold" fontSize={{ base: "md", md: "lg" }}><ScrambleText scramble={dialog.answer} /></Box>
                <Box w="full"><Square1Player setup={dialog.scramble} alg={dialog.answer} colors={colors} height={260} /></Box>
                <Text fontSize="xs" color="fg.muted">{t("csp.practice.scramble")}</Text>
                <Box fontSize="sm"><ScrambleText scramble={dialog.scramble} /></Box>
              </VStack>}
            </Dialog.Body>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  </>;
}
