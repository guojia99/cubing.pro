"use client";

import { Box, Button, Flex, SimpleGrid, Text } from "@chakra-ui/react";
import { useMemo, useState } from "react";
import { LuCheck, LuChevronDown, LuChevronUp } from "react-icons/lu";
import { useI18n } from "@/contexts/I18nProvider";
import { layerGroup } from "./caseNames";
import { CspLayerPreview, layerPreviews } from "./CspLayerPreview";
import type { CspPracticeItem } from "./practice";

const COLLAPSED_COUNT = 8;

export default function CspLayerFilter({ items, selected, displayName, onChange }: {
  items: CspPracticeItem[];
  selected: string[];
  displayName: (id: string) => string;
  onChange: (ids: string[]) => void;
}) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const layers = useMemo(() => layerPreviews(items), [items]);
  const visible = expanded ? layers : layers.filter(([id], index) => index < COLLAPSED_COUNT || selected.includes(id));
  const groups = new Map<number, typeof visible>();
  for (const layer of visible) {
    const key = layerGroup(layer[0]);
    const group = groups.get(key);
    if (group) group.push(layer);
    else groups.set(key, [layer]);
  }
  const label = t("csp.practice.layerFilter");
  return <Box role="group" aria-label={label} w="full" maxW="80rem" mx="auto">
    <Flex align="center" justify="center" gapX="2" gapY="1" flexWrap="wrap" mb="2" textAlign="center">
      <Text as="span" color="fg.muted" fontSize="sm">{label}</Text>
      <Flex justify="center" gap="1" flexWrap="wrap">
        {layers.length > COLLAPSED_COUNT && <Button size="xs" fontSize="xs" variant="ghost" aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}>
          {expanded ? t("csp.practice.collapseLayers") : t("csp.practice.expandLayers")}
          {expanded ? <LuChevronUp /> : <LuChevronDown />}
        </Button>}
        <Button size="xs" fontSize="xs" variant="ghost" colorPalette="brand" aria-label={t("csp.practice.selectAllLayers")}
          disabled={layers.every(([id]) => selected.includes(id))} onClick={() => onChange(layers.map(([id]) => id))}>
          {t("csp.practice.selectAll")}
        </Button>
        <Button size="xs" fontSize="xs" variant="ghost" colorPalette="brand" aria-label={t("csp.practice.clearLayers")}
          disabled={!selected.length} onClick={() => onChange([])}>
          {t("algs.practice.cancel")}
        </Button>
      </Flex>
    </Flex>
    {Array.from(groups, ([key, group], index) => <SimpleGrid key={key} columns={{ base: 2, sm: 3, md: 4, lg: 6, xl: 8 }} gap="2"
      borderTopWidth={index ? "1px" : 0} mt={index ? "3" : 0} pt={index ? "3" : 0}>
      {group.map(([id, preview]) => {
        const pressed = selected.includes(id);
        const name = displayName(id);
        return <Button key={id} size="sm" variant="outline" aria-pressed={pressed} title={id}
          borderColor={pressed ? "brand.solid" : "border"} bg={pressed ? "brand.subtle" : "bg.elevated"}
          _hover={{ borderColor: "brand.solid" }} borderRadius="lg" whiteSpace="normal" minW="0" h="auto" p="1" gap="1"
          onClick={() => onChange(pressed ? selected.filter(layer => layer !== id) : [...selected, id])}>
          <CspLayerPreview {...preview} small />
          <Text as="span" overflowWrap="anywhere" fontSize="xs">{name}</Text>
          {pressed && <Box as="span" position="absolute" top="-1" right="-1" rounded="full" bg="brand.solid" color="brand.contrast">
            <LuCheck aria-hidden />
          </Box>}
        </Button>;
      })}
    </SimpleGrid>)}
  </Box>;
}
