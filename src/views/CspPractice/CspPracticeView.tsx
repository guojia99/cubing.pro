"use client";

import {
  Box,
  Button,
  Card,
  Checkbox,
  CloseButton,
  Dialog,
  Flex,
  HStack,
  Input,
  SegmentGroup,
  SimpleGrid,
  Spinner,
  Text,
  VStack,
} from "@chakra-ui/react";
import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LuEye, LuRefreshCw, LuShuffle } from "react-icons/lu";

import { PageHeader } from "@/components/ui/page";
import { useI18n } from "@/contexts/I18nProvider";
import type { AlgClassDetail } from "@/services/cubing-pro/algs/algs";
import { getAlgCubeClass } from "@/services/cubing-pro/algs/algs";
import AlgsCubeDiagram from "@/views/Algs/components/AlgsCubeDiagram";
import { normalizeCspSearch, translateCspCaseName, translateCspCaseVariant } from "@/views/CspPractice/caseNames";

import type { CspScrambleRequest } from "./scramble";

type CspPracticeMode = "slices" | "shapes";
type CspParityFilter = "all" | "Odd" | "Even";
type CspCaseNameStyle = "original" | "translated";

type CspPracticeItem = {
  id: string;
  shapeName: string;
  variant: string;
  groupName: string;
  setName: string;
  image?: string;
  reference: string;
};

type CspCaseGroup = {
  id: string;
  name: string;
  items: CspPracticeItem[];
};

type PracticeQuestion = {
  item: CspPracticeItem;
  scramble: string;
};

const SETTINGS_KEY = "cubing.pro.csp-practice.settings.v1";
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
          image: item.image,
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

// Keep each (top, bottom) / together when a long scramble wraps on mobile.
function ScrambleText({ scramble }: { scramble: string }) {
  return (
    <Text as="code" textAlign="center" fontSize="sm" fontFamily="mono" lineHeight="tall">
      {scramble.split("/ ").map((step, i, steps) => (
        <Fragment key={i}>
          {i > 0 && " "}
          <Box as="span" whiteSpace="nowrap">{step}{i < steps.length - 1 && "/"}</Box>
        </Fragment>
      ))}
    </Text>
  );
}

function CaseSwitch<T extends string>({ label, value, options, onChange, disabled }: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <VStack gap="1.5" align="stretch" minW={0}>
      <Text as="span" textAlign="center" fontSize="xs" color="fg.muted" fontWeight="medium">{label}</Text>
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
            <SegmentGroup.ItemText>{item.label}</SegmentGroup.ItemText>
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
        imageSvg={item.image}
        scramble={item.reference}
        stateSource="scramble"
        hideSetupDetails
        maxWidth={116}
        maxHeight={108}
      />
    </Box>
  );
});

function CaseCard({ item, label, detail, checked, onToggle }: {
  item: CspPracticeItem;
  label: string;
  detail: string;
  checked: boolean | "indeterminate";
  onToggle: () => void;
}) {
  return (
    <Checkbox.Root
      checked={checked}
      onCheckedChange={onToggle}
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
      <Checkbox.Label textAlign="center" overflowWrap="anywhere" fontWeight="semibold" fontSize="sm">
        {label}
      </Checkbox.Label>
      <Text as="span" mt="auto" fontSize="xs" color="fg.muted">{detail}</Text>
    </Checkbox.Root>
  );
}

export function CspPracticeView() {
  const { locale, t, tf } = useI18n();
  const [items, setItems] = useState<CspPracticeItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [mode, setMode] = useState<CspPracticeMode>("slices");
  const [parity, setParity] = useState<CspParityFilter>("all");
  const [caseNameStyle, setCaseNameStyle] = useState<CspCaseNameStyle>("original");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [question, setQuestion] = useState<PracticeQuestion | null>(null);
  const [inspectOpen, setInspectOpen] = useState(false);
  const [scrambleStatus, setScrambleStatus] = useState<"idle" | "new" | "repeat" | "error">("idle");
  const generating = scrambleStatus === "new" || scrambleStatus === "repeat";
  const worker = useRef<Worker | null>(null);

  useEffect(() => () => worker.current?.terminate(), []);

  useEffect(() => {
    let active = true;
    let savedIds = new Set<string>();
    try {
      const saved: Record<string, unknown> | null = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null");
      if (saved?.mode === "shapes") setMode(saved.mode);
      if (saved?.parity === "Odd" || saved?.parity === "Even") setParity(saved.parity);
      if (saved?.caseNameStyle === "translated") setCaseNameStyle(saved.caseNameStyle);
      if (typeof saved?.search === "string") setSearch(saved.search);
      if (Array.isArray(saved?.selectedIds)) savedIds = new Set(saved.selectedIds);
    } catch {
      // Missing storage access or corrupt preferences should not block practice.
    }

    void getAlgCubeClass("sq1", "CSP")
      .then((data) => {
        if (!active) return;
        const loadedItems = flattenCspData(data);
        setItems(loadedItems);
        // Restore from the full catalog, including selections hidden by parity or search.
        setSelectedIds(new Set(loadedItems.map((item) => item.id).filter((id) => savedIds.has(id))));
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
    // Never replace saved selections with the empty initial state or a failed catalog load.
    if (loading || loadFailed) return;
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({
        mode, parity, caseNameStyle, search, selectedIds: [...selectedIds],
      }));
    } catch {
      // Keep using the in-memory settings when storage is disabled or full.
    }
  }, [caseNameStyle, loadFailed, loading, mode, parity, search, selectedIds]);

  // Filter catalog variants before grouping: the same shape can have different slice counts for Odd and Even.
  const parityItems = useMemo(
    () => parity === "all" ? items : items.filter((item) => item.variant === parity),
    [items, parity],
  );
  const selectedItems = useMemo(
    () => parityItems.filter((item) => selectedIds.has(item.id)),
    [parityItems, selectedIds],
  );
  const sliceGroups = useMemo(
    () => groupItems(parityItems, (item) => item.groupName).sort((a, b) => sliceCount(a.name) - sliceCount(b.name)),
    [parityItems],
  );
  const shapeGroups = useMemo(
    () => groupItems(parityItems, (item) => item.shapeName).sort((a, b) => a.name.localeCompare(b.name)),
    [parityItems],
  );
  const displayCaseName = useCallback((name: string, variant = "") => {
    const translated = caseNameStyle === "translated";
    const displayedName = translated ? translateCspCaseName(name, locale) : name;
    const displayedVariant = translated ? translateCspCaseVariant(variant, locale) : variant;
    return `${displayedName}${displayedVariant ? ` (${displayedVariant})` : ""}`;
  }, [caseNameStyle, locale]);
  const normalizedSearch = normalizeCspSearch(search);
  const filteredShapeGroups = useMemo(
    () => normalizedSearch
      ? shapeGroups.filter((group) => (
        group.name.toLowerCase().includes(normalizedSearch)
        || translateCspCaseName(group.name, locale).toLowerCase().includes(normalizedSearch)
      ))
      : shapeGroups,
    [locale, normalizedSearch, shapeGroups],
  );
  const selectedCount = mode === "slices"
    ? selectedItems.length
    : shapeGroups.filter((group) => group.items.some((item) => selectedIds.has(item.id))).length;
  const displayedTotal = mode === "slices" ? parityItems.length : shapeGroups.length;
  const visibleItems = useMemo(() => {
    const groups = mode === "slices" ? sliceGroups : filteredShapeGroups;
    return groups.flatMap((group) => group.items);
  }, [filteredShapeGroups, mode, sliceGroups]);

  const updateSelection = useCallback((
    targets: CspPracticeItem[],
    action: "toggle" | "all" | "invert" | "none" = "toggle",
  ) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      const select = action === "all" || (action === "toggle" && !targets.every((item) => current.has(item.id)));
      for (const item of targets) {
        if (action === "invert" ? !current.has(item.id) : select) next.add(item.id);
        else next.delete(item.id);
      }
      return next;
    });
  }, []);

  const requestScramble = useCallback((item: CspPracticeItem, action: "new" | "repeat") => {
    // Only one outstanding request, including Space presses before React re-renders.
    if (worker.current?.onmessage) return;
    setInspectOpen(false);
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
  }, [question?.scramble]);

  const newScramble = useCallback(() => {
    if (!selectedItems.length) return;
    const candidates = question && selectedItems.length > 1
      ? selectedItems.filter((item) => item.id !== question.item.id)
      : selectedItems;

    const item = candidates[randomInt(0, candidates.length - 1)];
    requestScramble(item, "new");
  }, [question, requestScramble, selectedItems]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat) return;
      if (inspectOpen) return;
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (target.isContentEditable || target.closest("input, textarea, select, button, [role='checkbox'], [role='combobox']")) return;
      event.preventDefault();
      newScramble();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [inspectOpen, newScramble]);

  const currentItem = question?.item;

  return (
    <VStack align="stretch" gap="4" minW={0}>
      <PageHeader
        eyebrow="Square-1"
        title={t("csp.practice.title")}
        description={t("csp.practice.subtitle")}
      />

      <Card.Root variant="outline" borderRadius="xl">
        <Card.Body alignItems="center" gap="3" p={{ base: "4", md: "5" }}>
          {question && (
            <Text as="span" fontSize="lg" fontWeight="semibold">{t("csp.practice.caseReady")}</Text>
          )}
          <HStack
            justify="center"
            flexWrap="wrap"
            gap="2"
            fontSize="sm"
            css={{ "& > button": { px: { base: "2", sm: "3.5" }, gap: { base: "1", sm: "2" } } }}
          >
            <Button
              size="sm" colorPalette="brand" color="brand.contrast" onClick={newScramble}
              loading={scrambleStatus === "new"} disabled={generating || loading || selectedItems.length === 0}
            >
              <LuShuffle aria-hidden="true" />{t("csp.practice.newScramble")}
            </Button>
            <Button
              size="sm" variant="outline" onClick={() => question && requestScramble(question.item, "repeat")}
              loading={scrambleStatus === "repeat"} disabled={generating || !question}
            >
              <LuRefreshCw aria-hidden="true" />{t("csp.practice.repeatCase")}
            </Button>
            <Button size="sm" variant="outline" onClick={() => setInspectOpen(true)} disabled={generating || !question}>
              <LuEye aria-hidden="true" />{t("csp.practice.inspect")}
            </Button>
          </HStack>
          {scrambleStatus === "error" && (
            <Text role="alert" color="signal.destructive" fontSize="sm">{t("csp.practice.scrambleError")}</Text>
          )}
          {question ? (
            <VStack w="full" gap="1" bg="bg.subtle" borderRadius="lg" p="3">
              <Text as="span" fontSize="xs" color="fg.muted" fontWeight="semibold">
                {t("csp.practice.scramble")} · {tf("csp.practice.slices", { count: question.scramble.split("/").length - 1 })}
              </Text>
              <ScrambleText scramble={question.scramble} />
            </VStack>
          ) : (
            <Text as="span" textAlign="center" fontSize="sm" color="fg.muted">
              {loading
                ? <><Spinner size="xs" mr="2" />{t("csp.practice.loading")}</>
                : selectedItems.length === 0
                  ? t("csp.practice.noSelection")
                  : t("csp.practice.spaceHint")}
            </Text>
          )}
        </Card.Body>
      </Card.Root>

      <Card.Root variant="outline" borderRadius="xl">
        <Card.Header gap="4" p={{ base: "4", md: "5" }}>
          <Flex align="center" justify="space-between" gap="2" flexWrap="wrap">
            <Text as="span" fontSize="lg" fontWeight="semibold">{t("csp.practice.chooseCases")}</Text>
            <Text as="span" aria-live="polite" fontSize="sm" color="fg.muted">
              {tf("csp.practice.selected", { count: selectedCount, total: displayedTotal })}
            </Text>
          </Flex>
          <SimpleGrid columns={{ base: 1, md: 3 }} w="full" maxW={{ base: "22rem", md: "52rem" }} mx="auto" gap={{ base: "2", md: "4" }}>
            <CaseSwitch<CspPracticeMode>
              label={t("csp.practice.classification")}
              value={mode}
              onChange={setMode}
              options={[
                { value: "slices", label: t("csp.practice.bySlices") },
                { value: "shapes", label: t("csp.practice.byShape") },
              ]}
            />
            <CaseSwitch<CspParityFilter>
              label={t("csp.practice.parity")}
              value={parity}
              disabled={generating}
              onChange={(next) => {
                setParity(next);
                if (next !== "all" && question?.item.variant !== next) setQuestion(null);
              }}
              options={[
                { value: "all", label: t("csp.practice.parityAll") },
                { value: "Odd", label: t("csp.practice.parityOdd") },
                { value: "Even", label: t("csp.practice.parityEven") },
              ]}
            />
            <CaseSwitch<CspCaseNameStyle>
              label={t("csp.practice.caseNameStyle")}
              value={caseNameStyle}
              onChange={setCaseNameStyle}
              options={[
                { value: "original", label: t("csp.practice.caseNameOriginal") },
                { value: "translated", label: t("csp.practice.caseNameTranslated") },
              ]}
            />
          </SimpleGrid>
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
                onChange={(event) => setSearch(event.target.value)}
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
                      checked={selectedIds.has(item.id)}
                      onToggle={() => updateSelection([item])}
                    />
                  )) : filteredShapeGroups.map((group) => (
                    <CaseCard
                      key={group.id}
                      item={group.items[0]}
                      label={displayCaseName(group.name)}
                      detail={tf("csp.practice.caseCount", { count: group.items.length })}
                      checked={groupSelection(group, selectedIds).checked}
                      onToggle={() => updateSelection(group.items)}
                    />
                  ))}
                </SimpleGrid>
              )}
            </>
          )}
        </Card.Body>
      </Card.Root>

      {question && currentItem && (
        <Dialog.Root open={inspectOpen} onOpenChange={({ open }) => setInspectOpen(open)} size="md" placement="center">
          <Dialog.Backdrop />
          <Dialog.Positioner>
            <Dialog.Content borderRadius="xl" maxW="540px">
              <Dialog.Header display="flex" justifyContent="space-between" alignItems="center" gap="3">
                <Dialog.Title fontSize="md">{t("csp.practice.inspectTitle")}</Dialog.Title>
                <Dialog.CloseTrigger asChild><CloseButton size="sm" /></Dialog.CloseTrigger>
              </Dialog.Header>
              <Dialog.Body>
                <VStack align="stretch" gap="3">
                  <Text fontWeight="semibold">{displayCaseName(currentItem.shapeName, currentItem.variant)}</Text>
                  <AlgsCubeDiagram
                    cube="sq1"
                    classId="CSP"
                    setName={currentItem.setName}
                    groupName={currentItem.groupName}
                    scramble={question.scramble}
                    stateSource="scramble"
                    hideSetupDetails
                    maxWidth={280}
                    maxHeight={280}
                  />
                  <ScrambleText scramble={question.scramble} />
                </VStack>
              </Dialog.Body>
            </Dialog.Content>
          </Dialog.Positioner>
        </Dialog.Root>
      )}
    </VStack>
  );
}
