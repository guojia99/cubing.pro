import { Box, Checkbox, Flex, IconButton, NativeSelect, Text, VStack } from "@chakra-ui/react";
import { useId, type ReactNode } from "react";
import { LuRotateCcw } from "react-icons/lu";
import { useI18n } from "@/contexts/I18nProvider";
import { DEFAULT_SCRAMBLE_PREVIEW, SCRAMBLE_PREVIEW_SCALE, type ScramblePreviewSettings } from "./scramblePreview";

type Timing = ScramblePreviewSettings & { inspection: boolean; holdMs: 0 | 300 | 550 };

export default function TimerOptions<T extends Timing>({ settings, preview, children, onChange }: {
  settings: T;
  preview: ReactNode;
  children?: ReactNode;
  onChange: (next: T) => void;
}) {
  const { t } = useI18n();
  const sizeId = useId();
  const setScale = (scramblePreviewScale: number) => onChange({ ...settings, scramblePreviewScale });
  const resetLabel = t("csp.practice.resetScramblePreviewScale");
  return <>
    <Flex align="center" gap="3">
      <VStack align="stretch" flex="1" minW="0" gap="4">
        <Checkbox.Root colorPalette="brand" checked={settings.showScramblePreview}
          onCheckedChange={({ checked }) => onChange({ ...settings, showScramblePreview: checked === true })}>
          <Checkbox.HiddenInput />
          <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
          <Checkbox.Label>{t("csp.practice.showScramblePreview")}</Checkbox.Label>
        </Checkbox.Root>
        {settings.showScramblePreview && <Box ps="6">
          <Flex align="center" justify="space-between" gap="2">
            <label htmlFor={sizeId}>{t("csp.practice.scramblePreviewScale")}</label>
            <Text as="span" fontWeight="medium" whiteSpace="nowrap">{settings.scramblePreviewScale}%</Text>
          </Flex>
          <Flex align="center" gap="2">
            <input id={sizeId} type="range" {...SCRAMBLE_PREVIEW_SCALE} value={settings.scramblePreviewScale}
              aria-valuetext={`${settings.scramblePreviewScale}%`} onChange={event => setScale(event.target.valueAsNumber)}
              style={{ flex: 1, minWidth: 0, height: 36, cursor: "pointer", accentColor: "var(--accent)" }} />
            <IconButton size="xs" variant="ghost" aria-label={resetLabel} title={resetLabel}
              disabled={settings.scramblePreviewScale === DEFAULT_SCRAMBLE_PREVIEW.scramblePreviewScale}
              onClick={() => setScale(DEFAULT_SCRAMBLE_PREVIEW.scramblePreviewScale)}><LuRotateCcw /></IconButton>
          </Flex>
        </Box>}
        {children}
      </VStack>
      {preview && <Flex align="center" justify="center" flexShrink="0" w={{ base: "76px", sm: "100px" }} aspectRatio="1 / 2" p="1" bg="bg.subtle" borderRadius="md">
        <Box w={`${settings.scramblePreviewScale / SCRAMBLE_PREVIEW_SCALE.max * 100}%`}>{preview}</Box>
      </Flex>}
    </Flex>
    <Checkbox.Root colorPalette="brand" checked={settings.inspection}
      onCheckedChange={({ checked }) => onChange({ ...settings, inspection: checked === true })}>
      <Checkbox.HiddenInput />
      <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
      <Checkbox.Label>{t("algs.practice.inspectionOption")}</Checkbox.Label>
    </Checkbox.Root>
    <Flex align="center" justify="space-between" gap="3">
      <Text as="span">{t("algs.practice.holdOption")}</Text>
      <NativeSelect.Root size="sm" w="auto">
        <NativeSelect.Field aria-label={t("algs.practice.holdOption")} value={settings.holdMs}
          onChange={event => onChange({ ...settings, holdMs: Number(event.target.value) as Timing["holdMs"] })}>
          <option value={0}>{t("algs.practice.holdOff")}</option>
          <option value={300}>{t("algs.practice.hold300")}</option>
          <option value={550}>{t("algs.practice.hold550")}</option>
        </NativeSelect.Field>
        <NativeSelect.Indicator />
      </NativeSelect.Root>
    </Flex>
  </>;
}
