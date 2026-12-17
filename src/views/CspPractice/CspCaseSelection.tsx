"use client";

import { Badge, Box, Button, Card, Checkbox, Flex, HStack, IconButton, Input, SegmentGroup, SimpleGrid, Spinner, Text, VStack } from "@chakra-ui/react";
import { memo, type ReactNode } from "react";
import { LuExternalLink, LuPencil, LuStar } from "react-icons/lu";
import { useI18n } from "@/contexts/I18nProvider";
import { cspFormulaLink, type CspPracticeItem, type CspSettings } from "./practice";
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

const CaseCard = memo(function CaseCard({ item, group, label, detail, rating, checked, onToggle, displayCaseName }: {
  group?: CspCaseGroup;
  item: CspPracticeItem;
  label: string;
  detail: string;
  rating?: string;
  checked: boolean | "indeterminate";
  onToggle: (items: CspPracticeItem[]) => void;
  displayCaseName: (name: string, variant?: string) => string;
}) {
  const { t } = useI18n();
  const formulaItems = (group?.items ?? [item]).filter((entry) => cspFormulaLink(entry));
  const multipleVariants = formulaItems.length > 1;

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
      {formulaItems.length > 0 && <HStack justify="center" gap="1" flexWrap="wrap" px="1" pb="2">
        {formulaItems.map((entry) => {
          const href = cspFormulaLink(entry);
          if (!href) return null;
          const isParity = multipleVariants && (entry.variant === "Odd" || entry.variant === "Even");
          const formulaLabel = isParity
            ? t(entry.variant === "Odd" ? "csp.practice.parityOdd" : "csp.practice.parityEven")
            : t("csp.practice.viewFormula");
          const accessibleName = `${displayCaseName(entry.shapeName, entry.variant)} · ${t("csp.practice.viewFormula")}`;
          return (
            <Button key={entry.id} asChild size="xs" minH="7" variant="ghost" colorPalette="brand" px="2">
              <a href={href} target="_blank" rel="noopener noreferrer" aria-label={accessibleName} title={accessibleName}>
                <LuExternalLink aria-hidden />{formulaLabel}
              </a>
            </Button>
          );
        })}
      </HStack>}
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

  return (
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
                    displayCaseName={displayCaseName}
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
                    displayCaseName={displayCaseName}
                  />
                ))}
              </SimpleGrid>
            )}
          </>
        )}
      </Card.Body>
    </Card.Root>
  );
}
