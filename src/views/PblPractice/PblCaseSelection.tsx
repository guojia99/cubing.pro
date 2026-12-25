import { Box, Button, Card, Checkbox, CloseButton, Dialog, Flex, Input, SimpleGrid, Text } from "@chakra-ui/react";
import { useState, type ReactNode } from "react";
import { LuChevronLeft, LuChevronRight } from "react-icons/lu";
import { useI18n } from "@/contexts/I18nProvider";
import CaseSwitch from "../Sq1Practice/CaseSwitch";
import PblDiagram, { PblLayerDiagram } from "./PblDiagram";
import { LAYERS, type PblItem, type PblSettings } from "./practice";

const PAGE_SIZE = 24;

export default function PblCaseSelection({ items, settings, selected, colors, onChange, onPreview, onDone, disabled, inDialog, saveNotice }: {
  items: PblItem[];
  settings: PblSettings;
  selected: Set<string>;
  colors: Record<string, string>;
  onChange: (patch: Partial<PblSettings>) => void;
  onPreview: (item: PblItem) => void;
  onDone: () => void;
  disabled: boolean;
  inDialog: boolean;
  saveNotice: ReactNode;
}) {
  const { t, tf } = useI18n();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const { by, layer, view, showArrows } = settings;
  const family = LAYERS.P.includes(layer) ? "P" : "nP";
  const query = search.toLowerCase().replace(/\s/g, "");
  const matches = items.filter(item => query ? item.id.toLowerCase().includes(query) : item[by] === layer);
  const pages = Math.ceil(matches.length / PAGE_SIZE);
  const counts = new Map<string, number>();
  for (const item of items) if (selected.has(item.id)) counts.set(item[by], (counts.get(item[by]) ?? 0) + 1);
  const groupSelected = matches.every(item => selected.has(item.id));
  const toggle = (targets: PblItem[], invert = false) => {
    const next = new Set(selected);
    const clear = targets.every(item => next.has(item.id));
    for (const { id } of targets) {
      if (invert ? next.has(id) : clear) next.delete(id);
      else next.add(id);
    }
    onChange({ selectedIds: [...next] });
  };
  const swapped = new Set([...selected].map(id => id.split("/").reverse().join("/")));
  const browse = (patch: Partial<PblSettings>) => {
    setSearch("");
    setPage(0);
    onChange(patch);
  };
  const title = t("csp.practice.chooseCases");
  const count = tf("csp.practice.selected", { count: selected.size, total: items.length });
  const footer = <>
    {saveNotice}
    <Text fontSize="sm" color="fg.muted" aria-live={inDialog ? "polite" : undefined}>{count}</Text>
    <Button colorPalette="brand" color="brand.contrast" size={inDialog ? "md" : "sm"} onClick={onDone}>{t("csp.practice.done")}</Button>
  </>;
  const cases = <Card.Root id="pbl-cases" variant="outline" borderRadius={inDialog ? "none" : "xl"} borderWidth={inDialog ? "0" : undefined}
    minW="0" inert={disabled} scrollMarginTop="20">
    <Card.Header gap="4" p={{ base: "3", md: "5" }}>
      <Flex align="center" justify={inDialog ? "center" : "space-between"} wrap="wrap" gap="2">
        {!inDialog && <Box>
          <Text fontSize="lg" fontWeight="semibold">{title}</Text>
          <Text fontSize="sm" color="fg.muted" aria-live="polite">{count}</Text>
        </Box>}
        <Flex gap="2" wrap="wrap" justify="center">
          <Button size="sm" variant="outline" disabled={selected.size === items.length} onClick={() => toggle(items)}>{t("csp.practice.selectAll")}</Button>
          <Button size="sm" variant="outline" disabled={!selected.size} onClick={() => onChange({ selectedIds: [] })}>{t("csp.practice.selectNone")}</Button>
          <Button size="sm" variant="outline" disabled={[...swapped].every(id => selected.has(id))}
            onClick={() => onChange({ selectedIds: [...new Set([...selected, ...swapped])] })}>{t("pbl.practice.addReverse")}</Button>
        </Flex>
      </Flex>
      <SimpleGrid columns={{ base: 1, md: 2 }} w="full" maxW="38rem" mx="auto" gap={{ base: "1", md: "4" }}>
        <CaseSwitch<PblSettings["by"]> label={t("csp.practice.classification")} value={by} onChange={by => browse({ by })}
          options={[{ value: "top", label: t("pbl.practice.byTop") }, { value: "bottom", label: t("pbl.practice.byBottom") }]} />
        <CaseSwitch<keyof typeof LAYERS> label={t("pbl.practice.layerParity")} value={family} onChange={key => browse({ layer: LAYERS[key][0] })}
          options={[{ value: "nP", label: t("pbl.practice.even") }, { value: "P", label: t("pbl.practice.odd") }]} />
      </SimpleGrid>
      <SimpleGrid role="group" aria-label={t(by === "top" ? "pbl.practice.byTop" : "pbl.practice.byBottom")}
        templateColumns={{ base: "repeat(auto-fill, minmax(3.625rem, 1fr))", lg: "repeat(11, minmax(0, 1fr))" }}
        gap="1.5" w="full" maxW="64rem" mx="auto">
        {LAYERS[family].map(key => {
          const pressed = !query && key === layer;
          const count = counts.get(key) ?? 0;
          return <Button key={key} aria-pressed={pressed} size="sm" h="auto" minW={0} px="0.5" py="1.5" gap="1" flexDirection="column"
            color={pressed ? "brand.contrast" : undefined}
            variant={pressed ? "solid" : count ? "subtle" : "outline"} colorPalette={pressed || count ? "brand" : "gray"}
            onClick={() => browse({ layer: key })}>
            <PblLayerDiagram name={key} by={by} view={view} showArrows={showArrows} colors={colors} />
            <Flex as="span" align="center" gap="1" fontSize={{ base: "xs", lg: "sm" }} lineHeight="short">
              {key}<Text as="span" fontSize="2xs" fontWeight="normal" color="inherit">{count}/{key === "-" ? 21 : 22}</Text>
            </Flex>
          </Button>;
        })}
      </SimpleGrid>
      <Flex align="center" justify="center" wrap="wrap" gap="2">
        <Input type="search" w={{ base: "full", sm: "16rem" }} size="sm" fontSize={inDialog ? "md" : undefined} borderRadius="md" value={search}
          aria-label={t("pbl.practice.search")} placeholder={t("pbl.practice.search")} onChange={event => { setPage(0); setSearch(event.target.value); }} />
        <Button size="sm" variant="outline" disabled={!matches.length} onClick={() => toggle(matches)}>
          {t(groupSelected && matches.length ? "pbl.practice.clearGroup" : "pbl.practice.selectGroup")} ({matches.length})
        </Button>
        <Button size="sm" variant="outline" disabled={!matches.length} onClick={() => toggle(matches, true)}>{t("csp.practice.invertSelection")}</Button>
        {pages > 1 && <Flex align="center" gap="2" fontSize="sm">
          <Button size="xs" variant="ghost" disabled={page === 0} aria-label={t("algs.practice.previousPage")} onClick={() => setPage(page - 1)}><LuChevronLeft /></Button>
          {page + 1} / {pages}
          <Button size="xs" variant="ghost" disabled={page + 1 === pages} aria-label={t("algs.practice.nextPage")} onClick={() => setPage(page + 1)}><LuChevronRight /></Button>
        </Flex>}
      </Flex>
      <Text textAlign="center" color="fg.muted" fontSize="xs">{t("pbl.practice.hint")}</Text>
    </Card.Header>
    <Box>
      <Card.Body pt="0" px={{ base: "3", md: "5" }}>
        {!matches.length && <Text color="fg.muted" textAlign="center">{t("csp.practice.noMatches")}</Text>}
        <SimpleGrid columns={{ base: 2, sm: 3, md: 4, lg: 5, xl: 6 }} gap={{ base: "2", md: "3" }}>
          {matches.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(item => {
            const checked = selected.has(item.id);
            return <Box key={item.id} minW={0} borderWidth="1px" borderRadius="lg" textAlign="center"
              borderColor={checked ? "brand.solid" : "border"} bg={checked ? "brand.subtle" : "bg.elevated"} _hover={{ borderColor: "brand.solid" }}>
              <Checkbox.Root checked={checked} onCheckedChange={() => toggle([item])} w="full" cursor="pointer" colorPalette="brand"
                display="flex" flexDirection="column" p="2" pb="0" alignItems="center">
                <Checkbox.HiddenInput />
                <Flex gap="2" align="center"><Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
                  <Checkbox.Label fontWeight="semibold">{item.id}</Checkbox.Label></Flex>
                <PblDiagram scramble={item.alg.scrambles[0]} view={view} showArrows={showArrows} colors={colors} />
              </Checkbox.Root>
              <Button size="xs" variant="ghost" colorPalette="brand" mb="1" onClick={() => onPreview(item)}>{t("csp.practice.viewFormula")}</Button>
            </Box>;
          })}
        </SimpleGrid>
      </Card.Body>
      {!inDialog && <Card.Footer position="sticky" bottom="0" zIndex="1" bg="bg.panel" borderTopWidth="1px" borderBottomRadius="xl" py="3" px="4" justifyContent="space-between" flexWrap="wrap">
        {footer}
      </Card.Footer>}
    </Box>
  </Card.Root>;
  if (!inDialog) return cases;
  return <>
    <Dialog.Header position="relative" py="3" ps="4" pe="14" borderBottomWidth="1px">
      <Dialog.Title fontSize="md">{title}</Dialog.Title>
      <Dialog.CloseTrigger asChild><CloseButton size="sm" aria-label={t("algs.modal.close")} /></Dialog.CloseTrigger>
    </Dialog.Header>
    <Dialog.Body p="0" minH="0" overscrollBehavior="contain">{cases}</Dialog.Body>
    <Dialog.Footer py="3" px="4" borderTopWidth="1px" justifyContent="space-between" flexWrap="wrap">{footer}</Dialog.Footer>
  </>;
}
