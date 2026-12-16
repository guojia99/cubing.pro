"use client";

import {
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
import { useCallback, useEffect, useMemo, useState } from "react";
import { LuEye, LuRefreshCw, LuShuffle } from "react-icons/lu";

import { PageHeader } from "@/components/ui/page";
import { useI18n } from "@/contexts/I18nProvider";
import type { AlgClassDetail, AlgItem } from "@/services/cubing-pro/algs/algs";
import { getAlgCubeClass } from "@/services/cubing-pro/algs/algs";
import AlgsCubeDiagram from "@/views/Algs/components/AlgsCubeDiagram";
import { translateCspCaseName, translateCspCaseVariant } from "@/views/CspPractice/caseNames";

type CspPracticeMode = "slices" | "shapes";
type CspCaseNameStyle = "original" | "translated";

type CspPracticeItem = {
  id: string;
  shapeName: string;
  variant: string;
  groupName: string;
  setName: string;
  scrambles: string[];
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

const PARITY_SUFFIX = /\s*\((Odd|Even)\)\s*$/i;

function flattenCspData(data: AlgClassDetail): CspPracticeItem[] {
  const items: CspPracticeItem[] = [];
  for (const set of data.sets ?? []) {
    for (const group of set.groups ?? []) {
      for (const item of group.algs ?? []) {
        const match = item.name.match(PARITY_SUFFIX);
        const shapeName = item.name.replace(PARITY_SUFFIX, "").trim();
        const caseItem: AlgItem = item;
        const scrambles = (caseItem.scrambles ?? []).filter((scramble) => typeof scramble === "string" && scramble.trim());
        if (!scrambles.length) continue;
        items.push({
          id: `${group.groupId ?? group.name}:${caseItem.caseId ?? caseItem.name}`,
          shapeName,
          variant: match?.[1] ?? "",
          groupName: group.name,
          setName: set.name,
          scrambles,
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

const SQ1_START_ROTATIONS = [0, 3, -3, 6] as const;

function rotationText(top: number, bottom: number): string {
  return top === 0 && bottom === 0 ? "" : `(${top}, ${bottom})`;
}

/**
 * Build a fresh scramble for the same catalog case by rotating the solved
 * square-square start and the case solution's initial orientation. These are
 * the same layer rotations used by Squanmate's case-by-case generator.
 */
function scrambleForCase(item: CspPracticeItem, previousScramble?: string): string {
  const candidates: string[] = [];
  for (const baseScramble of item.scrambles) {
    for (const startTop of SQ1_START_ROTATIONS) {
      for (const startBottom of SQ1_START_ROTATIONS) {
        for (const caseTop of SQ1_START_ROTATIONS) {
          for (const caseBottom of SQ1_START_ROTATIONS) {
            if (startTop === 0 && startBottom === 0 && caseTop === 0 && caseBottom === 0) continue;
            const parts = [
              rotationText(startTop, startBottom),
              baseScramble.trim(),
              rotationText(-caseTop, -caseBottom),
            ].filter(Boolean);
            candidates.push(parts.join(" "));
          }
        }
      }
    }
  }

  if (!candidates.length) return item.scrambles[0] ?? "";
  const startIndex = randomInt(0, candidates.length - 1);
  for (let offset = 0; offset < candidates.length; offset += 1) {
    const candidate = candidates[(startIndex + offset) % candidates.length];
    if (candidate !== previousScramble) return candidate;
  }
  return candidates[startIndex];
}

function GroupCheckbox({
  label,
  count,
  items,
  selectedIds,
  onToggle,
  detail,
}: {
  label: string;
  count: number;
  items: CspPracticeItem[];
  selectedIds: Set<string>;
  onToggle: (items: CspPracticeItem[]) => void;
  detail?: string;
}) {
  const selectedCount = items.filter((item) => selectedIds.has(item.id)).length;
  const checked = selectedCount === items.length && items.length > 0;
  const indeterminate = selectedCount > 0 && !checked;

  return (
    <Checkbox.Root
      checked={indeterminate ? "indeterminate" : checked}
      onCheckedChange={() => onToggle(items)}
      alignItems="flex-start"
      minW={0}
    >
      <Checkbox.HiddenInput />
      <Checkbox.Control mt="1px"><Checkbox.Indicator /></Checkbox.Control>
      <Checkbox.Label display="flex" minW={0} flex="1" alignItems="flex-start" justifyContent="space-between" gap="3">
        <Text minW={0} overflowWrap="anywhere">{label}</Text>
        <Text flexShrink={0} fontSize="xs" color="fg.muted">
          {detail ?? `${selectedCount}/${count}`}
        </Text>
      </Checkbox.Label>
    </Checkbox.Root>
  );
}

export function CspPracticeView() {
  const { t, tf } = useI18n();
  const [items, setItems] = useState<CspPracticeItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [mode, setMode] = useState<CspPracticeMode>("slices");
  const [caseNameStyle, setCaseNameStyle] = useState<CspCaseNameStyle>("original");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [question, setQuestion] = useState<PracticeQuestion | null>(null);
  const [inspectOpen, setInspectOpen] = useState(false);

  useEffect(() => {
    let active = true;
    void getAlgCubeClass("sq1", "CSP")
      .then((data) => {
        if (!active) return;
        const loadedItems = flattenCspData(data);
        setItems(loadedItems);
        setSelectedIds(new Set());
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

  const sliceGroups = useMemo(
    () => groupItems(items, (item) => item.groupName).sort((a, b) => sliceCount(a.name) - sliceCount(b.name)),
    [items],
  );
  const shapeGroups = useMemo(
    () => groupItems(items, (item) => item.shapeName).sort((a, b) => a.name.localeCompare(b.name)),
    [items],
  );
  const displayCaseName = useCallback((name: string, variant = "") => {
    const translated = caseNameStyle === "translated";
    const displayedName = translated ? translateCspCaseName(name) : name;
    const displayedVariant = translated ? translateCspCaseVariant(variant) : variant;
    return `${displayedName}${displayedVariant ? ` (${displayedVariant})` : ""}`;
  }, [caseNameStyle]);
  const normalizedSearch = search.trim().toLocaleLowerCase();
  const filteredShapeGroups = useMemo(
    () => normalizedSearch
      ? shapeGroups.filter((group) => (
        group.name.toLocaleLowerCase().includes(normalizedSearch)
        || translateCspCaseName(group.name).toLocaleLowerCase().includes(normalizedSearch)
      ))
      : shapeGroups,
    [normalizedSearch, shapeGroups],
  );
  const filteredSliceGroups = useMemo(
    () => sliceGroups,
    [sliceGroups],
  );
  const selectedCount = mode === "slices"
    ? items.filter((item) => selectedIds.has(item.id)).length
    : shapeGroups.filter((group) => group.items.some((item) => selectedIds.has(item.id))).length;
  const displayedTotal = mode === "slices" ? items.length : shapeGroups.length;

  const updateItemSelection = useCallback((groupItems: CspPracticeItem[]) => {
    const shouldSelect = !groupItems.every((item) => selectedIds.has(item.id));
    setSelectedIds((current) => {
      const next = new Set(current);
      for (const item of groupItems) {
        if (shouldSelect) next.add(item.id);
        else next.delete(item.id);
      }
      return next;
    });
  }, [selectedIds]);

  const selectAll = useCallback(() => setSelectedIds(new Set(items.map((item) => item.id))), [items]);
  const selectNone = useCallback(() => setSelectedIds(new Set()), []);

  const newScramble = useCallback(() => {
    const available = items.filter((item) => selectedIds.has(item.id) && item.scrambles.length > 0);
    if (!available.length) return;

    let candidates = available;
    if (question && available.length > 1) {
      const otherCases = available.filter((item) => item.id !== question.item.id);
      if (otherCases.length) candidates = otherCases;
    }

    const item = candidates[randomInt(0, candidates.length - 1)];
    setQuestion({ item, scramble: scrambleForCase(item, question?.scramble) });
    setInspectOpen(false);
  }, [items, question, selectedIds]);

  const repeatCase = useCallback(() => {
    if (!question) return;
    setQuestion({ ...question, scramble: scrambleForCase(question.item, question.scramble) });
    setInspectOpen(false);
  }, [question]);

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

  const toggleGroup = useCallback((groupItems: CspPracticeItem[]) => {
    const selected = groupItems.every((item) => selectedIds.has(item.id));
    setSelectedIds((current) => {
      const next = new Set(current);
      for (const item of groupItems) {
        if (selected) next.delete(item.id);
        else next.add(item.id);
      }
      return next;
    });
  }, [selectedIds]);

  const currentItem = question?.item;

  return (
    <VStack align="stretch" gap="6" minW={0}>
      <PageHeader
        eyebrow="Square-1"
        title={t("csp.practice.title")}
        description={t("csp.practice.subtitle")}
      />

      <Card.Root variant="outline" borderRadius="xl">
        <Card.Body gap="4">
          <Flex justify="space-between" align={{ base: "stretch", sm: "center" }} gap="4" direction={{ base: "column", sm: "row" }}>
            <VStack align="start" gap="1" minW={0}>
              <Text fontSize="xs" color="fg.muted" fontWeight="semibold" letterSpacing=".08em">
                {t("csp.practice.currentCase")}
              </Text>
              {currentItem ? (
                <Text fontSize={{ base: "lg", md: "xl" }} fontWeight="bold">
                  {t("csp.practice.caseReady")}
                </Text>
              ) : (
                <Text fontSize="sm" color="fg.muted">{t("csp.practice.chooseCases")}</Text>
              )}
            </VStack>
            <HStack flexWrap="wrap" gap="2">
              <Button colorPalette="brand" onClick={newScramble} disabled={loading || selectedIds.size === 0}>
                <LuShuffle aria-hidden="true" />{t("csp.practice.newScramble")}
              </Button>
              <Button variant="outline" onClick={repeatCase} disabled={!question}>
                <LuRefreshCw aria-hidden="true" />{t("csp.practice.repeatCase")}
              </Button>
              <Button variant="outline" onClick={() => setInspectOpen(true)} disabled={!question}>
                <LuEye aria-hidden="true" />{t("csp.practice.inspect")}
              </Button>
            </HStack>
          </Flex>

          {question ? (
            <Card.Root variant="subtle" bg="bg.subtle">
              <Card.Body gap="2">
                <Text fontSize="xs" color="fg.muted" fontWeight="semibold">{t("csp.practice.scramble")}</Text>
                <Text as="code" fontSize="sm" fontFamily="mono" overflowWrap="anywhere" whiteSpace="pre-wrap">
                  {question.scramble}
                </Text>
              </Card.Body>
            </Card.Root>
          ) : (
            <Text textAlign="center" fontSize="sm" color="fg.muted" py="3">
              {loading
                ? <><Spinner size="xs" mr="2" />{t("csp.practice.loading")}</>
                : selectedIds.size === 0
                  ? t("csp.practice.noSelection")
                  : t("csp.practice.spaceHint")}
            </Text>
          )}
        </Card.Body>
      </Card.Root>

      <Card.Root variant="outline" borderRadius="xl">
        <Card.Header gap="4">
          <Flex align="center" justify="space-between" gap="3" flexWrap="wrap">
            <Text fontSize="lg" fontWeight="semibold">{t("csp.practice.chooseCases")}</Text>
            <Text fontSize="sm" color="fg.muted">{tf("csp.practice.selected", { count: selectedCount, total: displayedTotal })}</Text>
          </Flex>
          <SegmentGroup.Root
            value={mode}
            onValueChange={({ value }) => { if (value === "slices" || value === "shapes") setMode(value); }}
            size="sm"
          >
            <SegmentGroup.Indicator />
            <SegmentGroup.Item value="slices">
              <SegmentGroup.ItemText>{t("csp.practice.bySlices")}</SegmentGroup.ItemText>
              <SegmentGroup.ItemHiddenInput />
            </SegmentGroup.Item>
            <SegmentGroup.Item value="shapes">
              <SegmentGroup.ItemText>{t("csp.practice.byShape")}</SegmentGroup.ItemText>
              <SegmentGroup.ItemHiddenInput />
            </SegmentGroup.Item>
          </SegmentGroup.Root>
          <HStack gap="3" flexWrap="wrap" align="center">
            <Text id="csp-case-name-style-label" fontSize="sm" color="fg.muted">
              {t("csp.practice.caseNameStyle")}
            </Text>
            <SegmentGroup.Root
              value={caseNameStyle}
              onValueChange={({ value }) => {
                if (value === "original" || value === "translated") setCaseNameStyle(value);
              }}
              size="sm"
              aria-labelledby="csp-case-name-style-label"
            >
              <SegmentGroup.Indicator />
              <SegmentGroup.Item value="original">
                <SegmentGroup.ItemText>{t("csp.practice.caseNameOriginal")}</SegmentGroup.ItemText>
                <SegmentGroup.ItemHiddenInput />
              </SegmentGroup.Item>
              <SegmentGroup.Item value="translated">
                <SegmentGroup.ItemText>{t("csp.practice.caseNameTranslated")}</SegmentGroup.ItemText>
                <SegmentGroup.ItemHiddenInput />
              </SegmentGroup.Item>
            </SegmentGroup.Root>
          </HStack>
          <HStack gap="2" flexWrap="wrap">
            <Button size="xs" variant="outline" onClick={selectAll} disabled={loading || items.length === 0}>{t("csp.practice.selectAll")}</Button>
            <Button size="xs" variant="outline" onClick={selectNone} disabled={loading || items.length === 0}>{t("csp.practice.selectNone")}</Button>
            {mode === "shapes" && <Input
              size="sm"
              maxW={{ base: "full", sm: "280px" }}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("csp.practice.searchShapes")}
              aria-label={t("csp.practice.searchShapes")}
            />}
          </HStack>
        </Card.Header>
        <Card.Body pt="0">
          {loading ? (
            <Flex justify="center" py="10"><Spinner aria-label={t("csp.practice.loading")} /></Flex>
          ) : loadFailed ? (
            <Text role="alert" color="signal.destructive">{t("csp.practice.loadError")}</Text>
          ) : mode === "slices" ? (
            <VStack align="stretch" gap="4">
              {filteredSliceGroups.map((group) => (
                <Card.Root key={group.id} variant="subtle" bg="bg.subtle">
                  <Card.Body gap="3">
                    <GroupCheckbox
                      label={displayCaseName(group.name)}
                      count={group.items.length}
                      items={group.items}
                      selectedIds={selectedIds}
                      onToggle={toggleGroup}
                    />
                    <SimpleGrid columns={{ base: 1, md: 2 }} gapX="5" gapY="2" pl="7">
                      {group.items.map((item) => (
                        <Checkbox.Root
                          key={item.id}
                          checked={selectedIds.has(item.id)}
                          onCheckedChange={() => updateItemSelection([item])}
                          alignItems="flex-start"
                          minW={0}
                        >
                          <Checkbox.HiddenInput />
                          <Checkbox.Control mt="1px"><Checkbox.Indicator /></Checkbox.Control>
                          <Checkbox.Label minW={0} fontSize="sm" overflowWrap="anywhere">
                            {displayCaseName(item.shapeName, item.variant)}
                          </Checkbox.Label>
                        </Checkbox.Root>
                      ))}
                    </SimpleGrid>
                  </Card.Body>
                </Card.Root>
              ))}
              {filteredSliceGroups.length === 0 && <Text color="fg.muted">{t("csp.practice.noMatches")}</Text>}
            </VStack>
          ) : (
            <SimpleGrid columns={{ base: 1, sm: 2, xl: 3 }} gap="3" maxH="560px" overflowY="auto" pr="1">
              {filteredShapeGroups.map((group) => (
                <Card.Root key={group.id} variant="subtle" bg="bg.subtle">
                  <Card.Body p="3">
                    <GroupCheckbox
                      label={displayCaseName(group.name)}
                      count={group.items.length}
                      items={group.items}
                      selectedIds={selectedIds}
                      onToggle={toggleGroup}
                      detail={tf("csp.practice.caseCount", { count: group.items.length })}
                    />
                  </Card.Body>
                </Card.Root>
              ))}
              {filteredShapeGroups.length === 0 && <Text color="fg.muted">{t("csp.practice.noMatches")}</Text>}
            </SimpleGrid>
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
                  <Text as="code" fontSize="sm" fontFamily="mono" overflowWrap="anywhere" whiteSpace="pre-wrap">
                    {question.scramble}
                  </Text>
                </VStack>
              </Dialog.Body>
            </Dialog.Content>
          </Dialog.Positioner>
        </Dialog.Root>
      )}
    </VStack>
  );
}
