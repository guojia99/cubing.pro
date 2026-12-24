"use client";

import Link from "next/link";
import { LuArrowRight } from "react-icons/lu";
import { Box, Button, Flex, Heading, VStack, useBreakpointValue } from "@chakra-ui/react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type SetStateAction } from "react";

import { toaster } from "@/components/ui/toaster";
import { useAuth } from "@/contexts/AuthProvider";
import { getFormulaProficiency, setFormulaProficiency, type ProficiencyLevel } from "@/services/cubing-pro/algs/formulaPracticeProficiency";
import { useI18n } from "@/contexts/I18nProvider";
import type { AlgClassDetail } from "@/services/cubing-pro/algs/algs";
import { getAlgCubeClass } from "@/services/cubing-pro/algs/algs";
import { cspPracticeKey } from "@/services/cubing-pro/algs/cspCatalog";
import { getUserKv, USER_KV_KEYS } from "@/services/cubing-pro/user/user_kv";
import { compareCspShapes, matchesCspName, translateCspCaseName, translateCspCaseVariant } from "@/views/CspPractice/caseNames";

import type { CspScrambleRequest } from "./scramble";

import CspCaseSelection from "./CspCaseSelection";
import CspNameEditor from "./CspNameEditor";
import { createSq1Timer } from "../Sq1Practice/timer";
import CspTrainer from "./CspTrainer";
import {
  cloudSettings, CSP_SCOPE, DEFAULT_SETTINGS, filterPracticeItems, parseSettings, rememberCloudSync, SETTINGS_KEY,
  type CspPracticeItem, type CspSettings, type PracticeQuestion, type ScrambleStatus,
} from "./practice";

type CspCaseGroup = {
  id: string;
  name: string;
  items: CspPracticeItem[];
};

const PARITY_SUFFIX = /\s*\((Odd|Even)\)\s*$/i;

function flattenCspData(data: AlgClassDetail): CspPracticeItem[] {
  const items: CspPracticeItem[] = [];
  for (const set of data.sets ?? []) {
    for (const group of set.groups ?? []) {
      for (const item of group.algs ?? []) {
        const shapeName = item.name.replace(PARITY_SUFFIX, "").trim();
        const index = item.solutionZ2?.indexOf(false) ?? -1;
        const reference = item.scrambles?.[index];
        if (!reference || !item.parity || !item.cspCaseNumber) continue;
        items.push({
          id: cspPracticeKey(group, item),
          shapeName,
          variant: item.parity,
          groupName: group.name,
          setName: set.name,
          alg: item,
          algIdx: items.length,
          reference,
        });
      }
    }
  }
  return items;
}

function groupItems(items: CspPracticeItem[], getGroup: (item: CspPracticeItem) => string): CspCaseGroup[] {
  const groups = new Map<string, CspPracticeItem[]>();
  for (const item of items) {
    const name = getGroup(item);
    const groupItems = groups.get(name) ?? [];
    groupItems.push(item);
    groups.set(name, groupItems);
  }
  return [...groups.entries()].map(([name, groupItems]) => ({ id: name, name, items: groupItems }));
}

function sliceCount(name: string): number {
  return Number(name.match(/\d+/)?.[0] ?? Number.MAX_SAFE_INTEGER);
}

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function CspPracticeView() {
  const { locale, t } = useI18n();
  const isMobile = useBreakpointValue({ base: true, md: false }, { fallback: "base" }) ?? true;
  const userId = useAuth().currentUser?.id;
  const [items, setItems] = useState<CspPracticeItem[]>([]);
  const [settings, restoreSettings] = useState(DEFAULT_SETTINGS);
  const { selectedIds, mode, parity, caseNameStyle, customNames, layerFilters, search } = settings;
  const [editingNames, setEditingNames] = useState(false);
  const [syncOnEntry, setSyncOnEntry] = useState(true);
  const loadedLocalSettings = useRef(false);
  const setSettings = useCallback((next: SetStateAction<CspSettings>) => {
    setSyncOnEntry(false);
    restoreSettings(next);
  }, []);
  const editNames = () => {
    setSyncOnEntry(false);
    setEditingNames(true);
  };
  const [timer] = useState(() => createSq1Timer(CSP_SCOPE));
  const locked = useSyncExternalStore(timer.subscribe, () => timer.isBlocked(), () => false);
  const [levels, setLevels] = useState<Record<string, ProficiencyLevel>>({});
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [drawnQuestion, setQuestion] = useState<PracticeQuestion | null>(null);
  const [scrambleStatus, setScrambleStatus] = useState<ScrambleStatus>("idle");
  const generating = scrambleStatus === "new";
  const worker = useRef<Worker | null>(null);

  useEffect(() => () => {
    worker.current?.terminate();
    worker.current = null;
    timer.interrupt();
  }, [timer]);

  useEffect(() => {
    let active = true;
    setLevels(getFormulaProficiency(...CSP_SCOPE));
    void getAlgCubeClass("sq1", "CSP")
      .then((data) => {
        if (!active) return;
        const loadedItems = flattenCspData(data);
        setItems(loadedItems);
        // Restore from the full catalog, including selections hidden by parity or search.
        try {
          const saved = localStorage.getItem(SETTINGS_KEY);
          if (saved) {
            restoreSettings(parseSettings(saved, loadedItems));
            loadedLocalSettings.current = true;
          }
        } catch {
          // Missing storage access or corrupt preferences should not block practice.
        }
        setLoadFailed(loadedItems.length === 0);
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!syncOnEntry || !userId || !items.length) return;
    // Restore once after both auth and the full catalog are ready. Local edits,
    // starting practice or leaving the page invalidate a slow response.
    let active = true;
    void getUserKv(USER_KV_KEYS.csp_practice_config).then(({ value }) => {
      if (!active || !value) return;
      const restored = parseSettings(value, items, settings);
      if (rememberCloudSync(userId, value) || !loadedLocalSettings.current) setSettings(restored);
    }).catch(() => {
      // No backup, offline or invalid backup: continue with the browser preferences.
    });
    return () => { active = false; };
  }, [userId, items, settings, syncOnEntry, setSettings]);

  useEffect(() => {
    // Never replace saved selections with the empty initial state or a failed catalog load.
    if (loading || loadFailed) return;
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...cloudSettings(settings), search: settings.search }));
    } catch {
      // Keep using the in-memory settings when storage is disabled or full.
    }
  }, [loadFailed, loading, settings]);

  const rate = (id: string, level: ProficiencyLevel) => {
    if (!setFormulaProficiency(...CSP_SCOPE, id, level)) {
      toaster.create({ type: "error", title: t("algs.practice.actionError") });
      return;
    }
    setLevels(current => ({ ...current, [id]: level }));
  };
  const rating = (item: CspPracticeItem) => levels[item.id] && t(`algs.formulaPractice.proficiency.${levels[item.id]}`);

  // The layer and parity filters scope both practice and selection. Search only narrows the card list.
  const practiceItems = useMemo(
    () => filterPracticeItems(items, { mode, parity, layerFilters }),
    [items, mode, parity, layerFilters],
  );
  const selectedItems = useMemo(
    () => practiceItems.filter((item) => selectedIds.has(item.id)),
    [practiceItems, selectedIds],
  );
  // Disable timing and repeat in the same render that filters out the question.
  const question = drawnQuestion && selectedItems.includes(drawnQuestion.item) ? drawnQuestion : null;
  useEffect(() => {
    if (drawnQuestion && !question) setQuestion(null);
  }, [drawnQuestion, question]);
  const sliceGroups = useMemo(
    () => groupItems(practiceItems, (item) => item.groupName).sort((a, b) => sliceCount(a.name) - sliceCount(b.name)),
    [practiceItems],
  );
  const shapeGroups = useMemo(
    () => groupItems(practiceItems, (item) => item.shapeName).sort((a, b) => compareCspShapes(a.name, b.name)),
    [practiceItems],
  );
  const displayCaseName = useCallback((name: string, variant = "") => {
    const translated = caseNameStyle !== "original";
    const displayedName = translated ? translateCspCaseName(name, locale, caseNameStyle === "custom" ? customNames : undefined) : name;
    const displayedVariant = translated ? translateCspCaseVariant(variant, locale) : variant;
    return `${displayedName}${displayedVariant ? ` (${displayedVariant})` : ""}`;
  }, [caseNameStyle, customNames, locale]);
  const filteredShapeGroups = useMemo(
    () => search.trim()
      ? shapeGroups.filter(group => matchesCspName(group.name, search, locale, customNames))
      : shapeGroups,
    [locale, customNames, search, shapeGroups],
  );
  const selectedCount = mode === "slices"
    ? selectedItems.length
    : shapeGroups.filter((group) => group.items.some((item) => selectedIds.has(item.id))).length;
  const displayedTotal = mode === "slices" ? practiceItems.length : shapeGroups.length;
  const visibleItems = useMemo(() => {
    const groups = mode === "slices" ? sliceGroups : filteredShapeGroups;
    return groups.flatMap((group) => group.items);
  }, [filteredShapeGroups, mode, sliceGroups]);

  const updateSelection = useCallback((
    targets: CspPracticeItem[],
    action: "toggle" | "all" | "invert" | "none" = "toggle",
  ) => {
    setSettings((prev) => {
      const current = prev.selectedIds;
      const next = new Set(current);
      const select = action === "all" || (action === "toggle" && !targets.every((item) => current.has(item.id)));
      for (const item of targets) {
        if (action === "invert" ? !current.has(item.id) : select) next.add(item.id);
        else next.delete(item.id);
      }
      return { ...prev, selectedIds: next };
    });
  }, [setSettings]);

  const updateSelectionSettings = (patch: Partial<CspSettings>) => {
    setSettings(current => ({ ...current, ...patch }));
  };

  const requestScramble = useCallback((item: CspPracticeItem) => {
    // Only one outstanding request, including Space presses before React re-renders.
    if (timer.isBlocked() || worker.current?.onmessage) return;
    setSyncOnEntry(false);
    setScrambleStatus("new");
    const fail = () => {
      worker.current?.terminate();
      worker.current = null;
      setScrambleStatus("error");
    };
    try {
      // Reuse csTimer's search tables between questions without blocking the UI.
      worker.current ??= new Worker(new URL("./scramble.worker.ts", import.meta.url), { type: "module" });
      const instance = worker.current;
      instance.onerror = fail;
      instance.onmessage = ({ data }: MessageEvent<string | null>) => {
        instance.onmessage = null;
        if (!data) return fail();
        setQuestion({ item, scramble: data });
        setScrambleStatus("idle");
      };
      instance.postMessage({
        caseNumber: item.alg.cspCaseNumber, solutionZ2: item.alg.solutionZ2,
        reference: item.reference, algs: item.alg.algs, parity: item.variant, previous: question?.scramble,
      } satisfies CspScrambleRequest);
    } catch {
      fail();
    }
  }, [question?.scramble, timer]);

  const newScramble = useCallback(() => {
    if (!selectedItems.length) return;
    const candidates = question && selectedItems.length > 1
      ? selectedItems.filter((item) => item.id !== question.item.id)
      : selectedItems;

    const item = candidates[randomInt(0, candidates.length - 1)];
    requestScramble(item);
  }, [question, requestScramble, selectedItems]);

  const caseSelectionPanel = <CspCaseSelection
    items={items} settings={settings} sliceGroups={sliceGroups} filteredShapeGroups={filteredShapeGroups}
    visibleItems={visibleItems} selectedCount={selectedCount} displayedTotal={displayedTotal}
    loading={loading} loadFailed={loadFailed} disabled={locked || generating}
    displayCaseName={displayCaseName} rating={rating} updateSettings={updateSelectionSettings}
    updateSelection={updateSelection} editNames={editNames} presentation={isMobile ? "dialog" : "inline"}
  />;

  return (
    <VStack align="stretch" gap="4" minW={0}>
      <Flex align="center" justify="space-between" wrap="wrap" gap="2">
        <Heading as="h1" size={{ base: "xl", md: "2xl" }}>{t("csp.practice.title")}</Heading>
        <Button asChild size="sm" colorPalette="brand" variant="ghost">
          <Link href="/tools/pbl-practice/">{t("shell.route.tool-pbl-practice")}<LuArrowRight /></Link>
        </Button>
      </Flex>

      <CspTrainer
        timer={timer} items={items} settings={settings} levels={levels} rate={rate}
        question={question} loading={loading} loadFailed={loadFailed} selectedItems={selectedItems}
        status={scrambleStatus} newScramble={newScramble}
        repeat={(record, item) => {
          setSyncOnEntry(false);
          if (timer.isBlocked() || worker.current?.onmessage || !record.scramble.trim()) return;
          setQuestion({ item, scramble: record.scramble, replayOf: record.id });
          setScrambleStatus("idle");
        }}
        displayCaseName={displayCaseName}
        caseSelection={caseSelectionPanel} showCaseSelectionButton={isMobile} selectedCount={selectedCount} displayedTotal={displayedTotal}
        onOpenOptions={() => setSyncOnEntry(false)}
        onSettingsChange={(next, restored) => {
          if (restored) setQuestion(null);
          setSettings(next);
        }}
      />

      {isMobile === false && <Box>{caseSelectionPanel}</Box>}
      <CspNameEditor open={editingNames} names={customNames} items={items} onClose={() => setEditingNames(false)}
        onSave={names => {
          setSettings({ ...settings, customNames: names, caseNameStyle: "custom" });
          setEditingNames(false);
        }} />
    </VStack>
  );
}
