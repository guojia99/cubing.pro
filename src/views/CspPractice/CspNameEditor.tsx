"use client";

import { Box, Button, CloseButton, Dialog, Flex, Input, Portal, SimpleGrid, Text } from "@chakra-ui/react";
import { useMemo, useState } from "react";
import { useI18n } from "@/contexts/I18nProvider";
import { renderSq1ScrambleSvg, SQ1_FACE_KEYS } from "@/vendor/puzzle-drawing/puzzle-render-core/src/sq1-svg";
import { cspLayers, CUSTOM_NAME_LIMIT, matchesCspName, translateCspCaseName, type CspCustomNames } from "./caseNames";
import { cleanCustomNames, type CspPracticeItem } from "./practice";

const white = Object.fromEntries(SQ1_FACE_KEYS.map(face => [face, "#fff"]));

function layerPreviews(items: CspPracticeItem[]) {
  const layers = new Map<string, { image: string; position: string }>();
  for (const item of items) {
    const ids = cspLayers(item.shapeName);
    if (ids.every(id => layers.has(id))) continue;
    // Crop one face from the same monochrome SQ-1 drawing used by the cards.
    let image = "";
    try {
      const svg = renderSq1ScrambleSvg(item.reference, white, { sideBySide: true }, false);
      image = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
    } catch {
      // An invalid reference should not prevent editing the name.
    }
    ids.forEach((id, index) => {
      if (!layers.has(id)) layers.set(id, { image, position: index ? "right" : "left" });
    });
  }
  return [...layers].sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }));
}

type Props = {
  items: CspPracticeItem[];
  names: CspCustomNames;
  onSave: (names: CspCustomNames) => void;
};

function NameFields({ items, names, onSave }: Props) {
  const { locale, t } = useI18n();
  const [draft, setDraft] = useState(names);
  const [search, setSearch] = useState("");
  const layers = useMemo(() => layerPreviews(items), [items]);
  // Search the saved names so typing in a matching field never hides it.
  const visible = layers.filter(([id]) => matchesCspName(id, search, locale, names));
  return <>
    <Dialog.Header flexDirection="column" gap="2" p={{ base: "3", sm: "5" }}>
      <Dialog.Title fontSize="md" pe="8">{t("csp.practice.editNames")}</Dialog.Title>
      <Dialog.Description>{t("csp.practice.customHint")}</Dialog.Description>
      <Input type="search" size="sm" value={search} onChange={event => setSearch(event.target.value)}
        placeholder={t("csp.practice.searchShapes")} aria-label={t("csp.practice.searchShapes")} />
      <Dialog.CloseTrigger asChild><CloseButton size="sm" /></Dialog.CloseTrigger>
    </Dialog.Header>
    <Dialog.Body px={{ base: "3", sm: "5" }} py="1">
      {!visible.length && <Text textAlign="center" py="4" color="fg.muted">{t("csp.practice.noMatches")}</Text>}
      <SimpleGrid columns={{ base: 1, sm: 2 }} gap="2">
        {visible.map(([id, { image, position }]) => {
          const translated = translateCspCaseName(id, locale);
          return <Flex as="label" key={id} gap="3" align="center" borderWidth="1px" borderRadius="lg" p="2" minW="0">
            <Box aria-hidden boxSize="14" flexShrink={0} bgRepeat="no-repeat" bgSize="auto 100%"
              style={{ backgroundImage: image, backgroundPosition: position }} />
            <Box flex="1" minW="0">
              <Text as="span" display="block" fontSize="xs" fontWeight="semibold" mb="1" overflowWrap="anywhere">
                {translated}{translated !== id && <Text as="span" color="fg.muted" fontWeight="normal"> · {id}</Text>}
              </Text>
              <Input size="sm" aria-label={id} maxLength={CUSTOM_NAME_LIMIT} value={draft[id] ?? ""}
                autoComplete="off" placeholder={translated} onChange={event => setDraft({ ...draft, [id]: event.target.value })} />
            </Box>
          </Flex>;
        })}
      </SimpleGrid>
    </Dialog.Body>
    <Dialog.Footer flexWrap="wrap" gap="2" p={{ base: "3", sm: "5" }}>
      <Button size="sm" variant="ghost" me="auto" onClick={() => setDraft({})}>{t("draws.reset")}</Button>
      <Dialog.ActionTrigger asChild><Button size="sm" variant="outline">{t("algs.practice.cancel")}</Button></Dialog.ActionTrigger>
      <Button size="sm" colorPalette="brand" onClick={() => onSave(cleanCustomNames(draft, items))}>{t("settings.save")}</Button>
    </Dialog.Footer>
  </>;
}

export default function CspNameEditor({ open, onClose, ...props }: Props & { open: boolean; onClose: () => void }) {
  return <Dialog.Root open={open} onOpenChange={({ open }) => { if (!open) onClose(); }}
    placement="center" size="lg" scrollBehavior="inside" motionPreset="none" lazyMount unmountOnExit>
    <Portal>
      <Dialog.Backdrop />
      <Dialog.Positioner p="2">
        <Dialog.Content borderRadius="xl" maxH="calc(100dvh - 2rem)">
          <NameFields {...props} />
        </Dialog.Content>
      </Dialog.Positioner>
    </Portal>
  </Dialog.Root>;
}
