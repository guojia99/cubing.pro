"use client";

import { Badge, Box, Button, Card, Checkbox, CloseButton, Dialog, Flex, HStack, IconButton, Input, Portal, SegmentGroup, SimpleGrid, Spinner, Text, VStack } from "@chakra-ui/react";
import Link from "next/link";
import { memo, type ReactNode, useCallback, useState } from "react";
import { LuArrowRight, LuPencil, LuStar } from "react-icons/lu";
import { useI18n } from "@/contexts/I18nProvider";
import { cspFormulaLink, type CspPracticeItem, type CspSettings } from "./practice";
import CspSolutionLabel from "@/views/Algs/components/CspSolutionLabel";
import { orderedSolutions, useCspSolutions } from "./useCspSolutions";
import CspCasePreview from "./CspCasePreview";
import CspLayerFilter from "./CspLayerFilter";

type CspCaseGroup = {
  id: string;
  name: string;
  items: CspPracticeItem[];
};

type SelectionAction = "toggle" | "all" | "invert" | "none";
type UpdateSelection = (targets: CspPracticeItem[], action?: SelectionAction) => void;

type Props = {
  items: CspPracticeItem[];
  settings: CspSettings;
  sliceGroups: CspCaseGroup[];
  filteredShapeGroups: CspCaseGroup[];
  visibleItems: CspPracticeItem[];
  selectedCount: number;
  displayedTotal: number;
  loading: boolean;
  loadFailed: boolean;
  disabled: boolean;
  displayCaseName: (name: string, variant?: string) => string;
  rating: (item: CspPracticeItem) => string | undefined;
  updateSettings: (patch: Partial<CspSettings>) => void;
  updateSelection: UpdateSelection;
  editNames: () => void;
  presentation?: "inline" | "dialog";
};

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

const CaseCard = memo(function CaseCard({ item, group, label, detail, rating, checked, onToggle, onViewFormula }: {
  group?: CspCaseGroup;
  item: CspPracticeItem;
  label: string;
  detail: string;
  rating?: string;
  checked: boolean | "indeterminate";
  onToggle: (items: CspPracticeItem[]) => void;
  onViewFormula: (items: CspPracticeItem[], title: string) => void;
}) {
  const { t } = useI18n();
  const formulaItems = (group?.items ?? [item]).filter((entry) => entry.alg.algs.some((formula) => formula.trim()));

  return (
    <Box
      display="flex"
      flexDirection="column"
      minW={0}
      borderWidth="1px"
      borderRadius="lg"
      borderColor={checked ? "brand.solid" : "border"}
      bg={checked ? "brand.subtle" : "bg.elevated"}
      _hover={{ borderColor: "brand.solid" }}
      transition="border-color 0.15s, background-color 0.15s"
    >
      <Checkbox.Root
        checked={checked}
        onCheckedChange={() => onToggle(group?.items ?? [item])}
        colorPalette="brand"
        cursor="pointer"
        flex="1"
        flexDirection="column"
        alignItems="center"
        gap="2"
        minW={0}
        w="full"
        p="2.5"
      >
        <Checkbox.HiddenInput />
        <Checkbox.Control position="absolute" top="2.5" left="2.5"><Checkbox.Indicator /></Checkbox.Control>
        <CspCasePreview item={item} />
        {rating && <Badge size="sm" colorPalette="brand"><LuStar aria-hidden />{rating}</Badge>}
        <Checkbox.Label textAlign="center" overflowWrap="anywhere" fontWeight="semibold" fontSize="sm">
          {label}
        </Checkbox.Label>
        <Text as="span" mt="auto" fontSize="xs" color="fg.muted">{detail}</Text>
      </Checkbox.Root>
      {formulaItems.length > 0 && <Button size="xs" minH="8" variant="ghost" colorPalette="brand" mx="auto" mb="1.5"
        onClick={() => onViewFormula(formulaItems, label)}>
        {t("csp.practice.viewFormula")}
      </Button>}
    </Box>
  );
});

export default function CspCaseSelection({
  items, settings, sliceGroups, filteredShapeGroups, visibleItems, selectedCount, displayedTotal,
  loading, loadFailed, disabled, displayCaseName, rating, updateSettings, updateSelection, editNames,
  presentation = "inline",
}: Props) {
  const { t, tf } = useI18n();
  const { selectedIds, mode, parity, caseNameStyle, customNames, layerFilters, search } = settings;
  const inDialog = presentation === "dialog";
  const [formulaPreview, setFormulaPreview] = useState<{ items: CspPracticeItem[]; title: string } | null>(null);
  // Keep the memoized cards out of live timer preference updates, e.g. dragging the size slider.
  const viewFormula = useCallback((items: CspPracticeItem[], title: string) => setFormulaPreview({ items, title }), []);

  return (
    <>
    <Card.Root variant="outline" borderWidth={inDialog ? "0" : undefined} borderRadius={inDialog ? "none" : "xl"}
      bg={inDialog ? "transparent" : undefined} minW={0} inert={disabled}>
      <Card.Header gap="4" p={inDialog ? { base: "3", sm: "4" } : { base: "4", md: "5" }}>
        {!inDialog && <Flex align="center" justify="space-between" gap="2" flexWrap="wrap">
          <Text as="span" fontSize="lg" fontWeight="semibold">{t("csp.practice.chooseCases")}</Text>
          <Text as="span" aria-live="polite" fontSize="sm" color="fg.muted">
            {tf("csp.practice.selected", { count: selectedCount, total: displayedTotal })}
          </Text>
        </Flex>}
        <SimpleGrid templateColumns={{ base: "1fr", md: "1fr 1fr 1.3fr" }} w="full" maxW={{ base: "22rem", md: "58rem" }} mx="auto" gap={{ base: "2", md: "4" }}>
          <CaseSwitch<CspSettings["mode"]>
            label={t("csp.practice.classification")}
            value={mode}
            onChange={mode => updateSettings({ mode })}
            options={[
              { value: "slices", label: t("csp.practice.bySlices") },
              { value: "shapes", label: t("csp.practice.byShape") },
            ]}
          />
          <CaseSwitch<CspSettings["parity"]>
            label={t("csp.practice.parity")}
            value={parity}
            disabled={disabled}
            onChange={parity => updateSettings({ parity })}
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
              else updateSettings({ caseNameStyle });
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
            onChange={layerFilters => updateSettings({ layerFilters })} />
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
              onChange={(event) => updateSettings({ search: event.target.value })}
              placeholder={t("csp.practice.searchShapes")}
              aria-label={t("csp.practice.searchShapes")}
            />
          )}
        </Flex>
      </Card.Header>
      <Card.Body pt="0" px={inDialog ? { base: "3", sm: "4" } : { base: "1.5", sm: "3", md: "5" }} gap="4">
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
                maxH={inDialog ? undefined : "clamp(340px, 62vh, 640px)"}
                overflowY={inDialog ? undefined : "auto"}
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
                    onViewFormula={viewFormula}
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
                    onViewFormula={viewFormula}
                  />
                ))}
              </SimpleGrid>
            )}
          </>
        )}
      </Card.Body>
    </Card.Root>
    <Dialog.Root open={!!formulaPreview} onOpenChange={({ open }) => { if (!open) setFormulaPreview(null); }}
      placement="center" size="lg" scrollBehavior="inside" motionPreset="none">
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner p={{ base: "3", md: "6" }}>
          <Dialog.Content borderRadius="xl" maxH="calc(100dvh - 2rem)">
            <Dialog.Header alignItems="center" justifyContent="space-between" gap="3" pe="12">
              <Dialog.Title fontSize="md" overflowWrap="anywhere">{formulaPreview?.title}</Dialog.Title>
              <Dialog.CloseTrigger asChild><CloseButton size="sm" aria-label={t("algs.modal.close")} /></Dialog.CloseTrigger>
            </Dialog.Header>
            <Dialog.Body pt="0">
              <VStack align="stretch" gap="5" w="full" minW={0}>
                {formulaPreview?.items.map((entry) => <VStack key={entry.id} align="stretch" gap="2" w="full" minW={0}>
                  <HStack gap="3" align="center" w="full" minW={0}>
                    <Box w="116px" flexShrink={0}>
                      <CspCasePreview item={entry} />
                    </Box>
                    <Text flex="1" minW={0} fontWeight="semibold" overflowWrap="anywhere">
                      {displayCaseName(entry.shapeName, entry.variant)}
                    </Text>
                  </HStack>
                  <SolutionChoices entry={entry} />
                </VStack>)}
              </VStack>
            </Dialog.Body>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
    </>
  );
}

function SolutionChoices({ entry }: { entry: CspPracticeItem }) {
  const { t } = useI18n();
  const { preferred, choose } = useCspSolutions(entry);
  return orderedSolutions(entry, preferred).map(index => {
    const href = cspFormulaLink(entry, index);
    const formula = entry.alg.algs[index];
    if (!href) return null;
    const active = preferred === index;
    return <Box key={index} borderWidth="1px" borderColor={active ? "formula.selected.border" : "border"} borderRadius="lg" p="3">
      <HStack justify="space-between" mb="2">
        <Badge><CspSolutionLabel moves={formula} z2={entry.alg.solutionZ2?.[index]} /></Badge>
        <Button size="xs" variant={active ? "solid" : "outline"} aria-pressed={active} colorPalette="brand" onClick={() => choose(index)}>
          <LuStar />{t(active ? "csp.practice.preferred" : "csp.practice.choosePreferred")}
        </Button>
      </HStack>
      <Text as="code" display="block" overflowWrap="anywhere" fontSize="sm" textAlign="center">{formula}</Text>
      <Button asChild size="sm" variant="ghost" colorPalette="brand" mt="2" w="full">
        <Link href={href}><LuArrowRight aria-hidden />{t("csp.practice.goToFormula")}</Link>
      </Button>
    </Box>;
  });
}
