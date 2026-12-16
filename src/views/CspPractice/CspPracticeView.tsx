"use client";

import {
  Box,
  Badge,
  Button,
  Card,
  Checkbox,
  Flex,
  HStack,
  Heading,
  IconButton,
  Input,
  SegmentGroup,
  SimpleGrid,
  Spinner,
  Text,
  VStack,
} from "@chakra-ui/react";
import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type SetStateAction } from "react";
import { LuPencil, LuStar } from "react-icons/lu";

import { toaster } from "@/components/ui/toaster";
import { useAuth } from "@/contexts/AuthProvider";
import { getFormulaProficiency, setFormulaProficiency, type ProficiencyLevel } from "@/services/cubing-pro/algs/formulaPracticeProficiency";
import { useI18n } from "@/contexts/I18nProvider";
import type { AlgClassDetail } from "@/services/cubing-pro/algs/algs";
import { getAlgCubeClass } from "@/services/cubing-pro/algs/algs";
import { getUserKv, USER_KV_KEYS } from "@/services/cubing-pro/user/user_kv";
import AlgsCubeDiagram from "@/views/Algs/components/AlgsCubeDiagram";
import { matchesCspName, translateCspCaseName, translateCspCaseVariant } from "@/views/CspPractice/caseNames";

import type { CspScrambleRequest } from "./scramble";

import CspLayerFilter from "./CspLayerFilter";
import CspNameEditor from "./CspNameEditor";
import CspTrainer from "./CspTrainer";
import {
  cloudSettings, createCspTimer, CSP_SCOPE, DEFAULT_SETTINGS, filterPracticeItems, parseSettings, rememberCloudSync, SETTINGS_KEY,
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
        const parity = item.name.match(PARITY_SUFFIX)?.[1].toLowerCase();
        const shapeName = item.name.replace(PARITY_SUFFIX, "").trim();
        const reference = item.scrambles?.find((scramble) => typeof scramble === "string" && scramble.trim());
        if (!reference) continue;
        items.push({
          id: `${group.groupId ?? group.name}:${item.caseId ?? item.name}`,
          shapeName,
          variant: parity === "odd" ? "Odd" : parity === "even" ? "Even" : "",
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

function CaseSwitch<T extends string>({ label, value, options, onChange, disabled, action }: {
  label: string;
  action?: ReactNode;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <VStack gap="1.5" align="stretch" minW={0}>
      <HStack justify="center" gap="1" minH="6">
        <Text as="span" textAlign="center" fontSize="xs" color="fg.muted" fontWeight="medium">{label}</Text>
        {action}
      </HStack>
      <SegmentGroup.Root
        aria-label={label}
        value={value}
        disabled={disabled}
        onValueChange={({ value }) => {
          const option = options.find((item) => item.value === value);
          if (option) onChange(option.value);
        }}
        size={{ base: "sm", md: "xs", lg: "sm" }}
        flex="1"
        minW={0}
        borderRadius="lg"
        p="1"
      >
        <SegmentGroup.Indicator bg="segment.indicator" borderRadius="md" />
        {options.map((item) => (
          <SegmentGroup.Item
            key={item.value}
            value={item.value}
            flex="1"
            minW={0}
            px="1"
            minH="8"
            h="auto"
            cursor="pointer"
            _checked={{ color: "segment.fg.selected", fontWeight: "semibold" }}
          >
            <SegmentGroup.ItemText overflowWrap="anywhere">{item.label}</SegmentGroup.ItemText>
            <SegmentGroup.ItemHiddenInput />
          </SegmentGroup.Item>
        ))}
      </SegmentGroup.Root>
    </VStack>
  );
}

function groupSelection(group: CspCaseGroup, selectedIds: Set<string>) {
  const count = group.items.filter((item) => selectedIds.has(item.id)).length;
  const checked: boolean | "indeterminate" = count === 0 || count === group.items.length ? count > 0 : "indeterminate";
  return { count, checked };
}

const CasePreview = memo(function CasePreview({ item }: { item: CspPracticeItem }) {
  return (
    <Box w="full" pointerEvents="none" aria-hidden="true">
      <AlgsCubeDiagram
        cube="sq1"
        classId="CSP"
        setName={item.setName}
        groupName={item.groupName}
        imageSvg={item.alg.image}
        scramble={item.reference}
        stateSource="scramble"
        hideSetupDetails
        maxWidth={116}
        maxHeight={108}
      />
    </Box>
  );
});

const CaseCard = memo(function CaseCard({ item, group, label, detail, rating, checked, onToggle }: {
  group?: CspCaseGroup;
  item: CspPracticeItem;
  label: string;
  detail: string;
  rating?: string;
  checked: boolean | "indeterminate";
  onToggle: (items: CspPracticeItem[]) => void;
}) {
  return (
    <Checkbox.Root
      checked={checked}
      onCheckedChange={() => onToggle(group?.items ?? [item])}
      colorPalette="brand"
      cursor="pointer"
      flexDirection="column"
      alignItems="center"
      gap="2"
      minW={0}
      p="2.5"
      borderWidth="1px"
      borderRadius="lg"
      borderColor={checked ? "brand.solid" : "border"}
      bg={checked ? "brand.subtle" : "bg.elevated"}
      _hover={{ borderColor: "brand.solid" }}
      transition="border-color 0.15s, background-color 0.15s"
    >
      <Checkbox.HiddenInput />
      <Checkbox.Control position="absolute" top="2.5" left="2.5"><Checkbox.Indicator /></Checkbox.Control>
      <CasePreview item={item} />
      {rating && <Badge size="sm" colorPalette="brand"><LuStar aria-hidden />{rating}</Badge>}
      <Checkbox.Label textAlign="center" overflowWrap="anywhere" fontWeight="semibold" fontSize="sm">
        {label}
      </Checkbox.Label>
      <Text as="span" mt="auto" fontSize="xs" color="fg.muted">{detail}</Text>
    </Checkbox.Root>
  );
});

export function CspPracticeView() {
  const { locale, t, tf } = useI18n();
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
  const [timer] = useState(createCspTimer);
  const locked = useSyncExternalStore(timer.subscribe, () => timer.isBlocked(), () => false);
  const [levels, setLevels] = useState<Record<string, ProficiencyLevel>>({});
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [drawnQuestion, setQuestion] = useState<PracticeQuestion | null>(null);
  const [scrambleStatus, setScrambleStatus] = useState<ScrambleStatus>("idle");
  const generating = scrambleStatus === "new" || scrambleStatus === "repeat";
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
    () => groupItems(practiceItems, (item) => item.shapeName).sort((a, b) => a.name.localeCompare(b.name)),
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

  const requestScramble = useCallback((item: CspPracticeItem, action: "new" | "repeat") => {
    // Only one outstanding request, including Space presses before React re-renders.
    if (timer.isBlocked() || worker.current?.onmessage) return;
    setSyncOnEntry(false);
    setScrambleStatus(action);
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
      instance.postMessage({ reference: item.reference, previous: question?.scramble } satisfies CspScrambleRequest);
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
    requestScramble(item, "new");
  }, [question, requestScramble, selectedItems]);

  return (
    <VStack align="stretch" gap="4" minW={0}>
      <Box as="header">
        <Heading as="h1" size={{ base: "xl", md: "2xl" }}>{t("csp.practice.title")}</Heading>
        <Text fontSize="sm" color="fg.muted" mt="1">{t("csp.practice.subtitle")}</Text>
      </Box>

      <CspTrainer
        timer={timer} items={items} settings={settings} levels={levels} rate={rate}
        question={question} loading={loading} selectedItems={selectedItems}
        status={scrambleStatus} newScramble={newScramble}
        repeat={(item) => requestScramble(item, "repeat")}
        displayCaseName={displayCaseName}
        onOpenOptions={() => setSyncOnEntry(false)}
        onSettingsChange={(next, restored) => {
          if (restored) setQuestion(null);
          setSettings(next);
        }}
      />

      <Card.Root variant="outline" borderRadius="xl" inert={locked || generating}>
        <Card.Header gap="4" p={{ base: "4", md: "5" }}>
          <Flex align="center" justify="space-between" gap="2" flexWrap="wrap">
            <Text as="span" fontSize="lg" fontWeight="semibold">{t("csp.practice.chooseCases")}</Text>
            <Text as="span" aria-live="polite" fontSize="sm" color="fg.muted">
              {tf("csp.practice.selected", { count: selectedCount, total: displayedTotal })}
            </Text>
          </Flex>
          <SimpleGrid templateColumns={{ base: "1fr", md: "1fr 1fr 1.3fr" }} w="full" maxW={{ base: "22rem", md: "58rem" }} mx="auto" gap={{ base: "2", md: "4" }}>
            <CaseSwitch<CspSettings["mode"]>
              label={t("csp.practice.classification")}
              value={mode}
              onChange={mode => setSettings({ ...settings, mode })}
              options={[
                { value: "slices", label: t("csp.practice.bySlices") },
                { value: "shapes", label: t("csp.practice.byShape") },
              ]}
            />
            <CaseSwitch<CspSettings["parity"]>
              label={t("csp.practice.parity")}
              value={parity}
              disabled={generating}
              onChange={parity => setSettings({ ...settings, parity })}
              options={[
                { value: "all", label: t("csp.practice.parityAll") },
                { value: "Odd", label: t("csp.practice.parityOdd") },
                { value: "Even", label: t("csp.practice.parityEven") },
              ]}
            />
            <CaseSwitch<CspSettings["caseNameStyle"]>
              label={t("csp.practice.caseNameStyle")}
              value={caseNameStyle}
              disabled={!items.length}
              action={<IconButton aria-label={t("csp.practice.editNames")} title={t("csp.practice.editNames")}
                size="2xs" variant="ghost" disabled={!items.length} onClick={editNames}><LuPencil /></IconButton>}
              onChange={caseNameStyle => {
                if (caseNameStyle === "custom" && !Object.keys(customNames).length) editNames();
                else setSettings({ ...settings, caseNameStyle });
              }}
              options={[
                { value: "original", label: t("csp.practice.caseNameOriginal") },
                { value: "translated", label: t("csp.practice.caseNameTranslated") },
                { value: "custom", label: t("csp.practice.caseNameCustom") },
              ]}
            />
          </SimpleGrid>
          {mode === "shapes" && items.length > 0 && (
            <CspLayerFilter items={items} selected={layerFilters} displayName={displayCaseName}
              onChange={layerFilters => setSettings({ ...settings, layerFilters })} />
          )}
          <Flex justify="center" align="center" gap="3" flexWrap="wrap" fontSize="sm">
            <HStack justify="center" gap="2" flexWrap="wrap">
              <Button size="sm" variant="outline" onClick={() => updateSelection(visibleItems, "all")} disabled={!visibleItems.length}>
                {t("csp.practice.selectAll")}
              </Button>
              <Button size="sm" variant="outline" onClick={() => updateSelection(visibleItems, "invert")} disabled={!visibleItems.length}>
                {t("csp.practice.invertSelection")}
              </Button>
              <Button size="sm" variant="outline" onClick={() => updateSelection(visibleItems, "none")} disabled={!visibleItems.some((item) => selectedIds.has(item.id))}>
                {t("csp.practice.selectNone")}
              </Button>
            </HStack>
            {mode === "shapes" && (
              <Input
                type="search"
                size="sm"
                w="full"
                maxW={{ base: "22rem", md: "16rem" }}
                value={search}
                onChange={(event) => setSettings({ ...settings, search: event.target.value })}
                placeholder={t("csp.practice.searchShapes")}
                aria-label={t("csp.practice.searchShapes")}
              />
            )}
          </Flex>
        </Card.Header>
        <Card.Body pt="0" px={{ base: "1.5", sm: "3", md: "5" }} gap="4">
          {loading ? (
            <Flex justify="center" py="10"><Spinner aria-label={t("csp.practice.loading")} /></Flex>
          ) : loadFailed ? (
            <Text role="alert" color="signal.destructive">{t("csp.practice.loadError")}</Text>
          ) : (
            <>
              {mode === "slices" && (
                <Flex justify="center" gap="2" flexWrap="wrap">
                  {sliceGroups.map((group) => {
                    const { checked, count } = groupSelection(group, selectedIds);
                    return (
                      <Checkbox.Root
                        key={group.id}
                        colorPalette="brand"
                        checked={checked}
                        onCheckedChange={() => updateSelection(group.items)}
                        cursor="pointer"
                        size="sm"
                        bg={checked ? "brand.subtle" : "bg.subtle"}
                        borderRadius="md"
                        w={{ base: "calc(50% - 0.25rem)", sm: "auto" }}
                        justifyContent="center"
                        gap={{ base: "1", sm: "2" }}
                        px={{ base: "0", sm: "2" }}
                        py="2"
                      >
                        <Checkbox.HiddenInput />
                        <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
                        <Checkbox.Label fontSize={{ base: "xs", sm: "sm" }}>{displayCaseName(group.name)}</Checkbox.Label>
                        <Text as="span" fontSize="xs" color="fg.muted">{count}/{group.items.length}</Text>
                      </Checkbox.Root>
                    );
                  })}
                </Flex>
              )}
              {visibleItems.length === 0 ? (
                <Text textAlign="center" color="fg.muted">{t("csp.practice.noMatches")}</Text>
              ) : (
                <SimpleGrid
                  key={mode}
                  columns={{ base: 2, sm: 3, md: 4, lg: 5, xl: 6 }}
                  gap={{ base: "2", md: "3" }}
                  maxH="clamp(340px, 62vh, 640px)"
                  overflowY="auto"
                  alignContent="start"
                  px="1"
                >
                  {mode === "slices" ? visibleItems.map((item) => (
                    <CaseCard
                      key={item.id}
                      item={item}
                      label={displayCaseName(item.shapeName, item.variant)}
                      detail={displayCaseName(item.groupName)}
                      rating={rating(item)}
                      checked={selectedIds.has(item.id)}
                      onToggle={updateSelection}
                    />
                  )) : filteredShapeGroups.map((group) => (
                    <CaseCard
                      key={group.id}
                      item={group.items[0]}
                      label={displayCaseName(group.name)}
                      rating={group.items.length === 1 ? rating(group.items[0]) : undefined}
                      detail={tf("csp.practice.caseCount", { count: group.items.length })}
                      checked={groupSelection(group, selectedIds).checked}
                      group={group}
                      onToggle={updateSelection}
                    />
                  ))}
                </SimpleGrid>
              )}
            </>
          )}
        </Card.Body>
      </Card.Root>
      <CspNameEditor open={editingNames} names={customNames} items={items} onClose={() => setEditingNames(false)}
        onSave={names => {
          setSettings({ ...settings, customNames: names, caseNameStyle: "custom" });
          setEditingNames(false);
        }} />
    </VStack>
  );
}
