import { Checkbox, Flex, NativeSelect, Text } from "@chakra-ui/react";
import { useI18n } from "@/contexts/I18nProvider";

type Timing = { inspection: boolean; holdMs: 0 | 300 | 550 };

export default function TimerOptions<T extends Timing>({ settings, onChange }: { settings: T; onChange: (next: T) => void }) {
  const { t } = useI18n();
  return <>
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
