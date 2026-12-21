"use client";

import { Checkbox, Flex, NativeSelect, Separator, Text, VStack } from "@chakra-ui/react";
import { useEffect, useRef } from "react";
import { UserCloudKvPanel } from "@/components/UserData/UserCloudKvPanel";
import { useAuth } from "@/contexts/AuthProvider";
import { useI18n } from "@/contexts/I18nProvider";
import { ClientMessageError } from "@/services/cubing-pro/clientError";
import { USER_KV_KEYS } from "@/services/cubing-pro/user/user_kv";
import { cloudSettings, parseSettings, rememberCloudSync, type CspPracticeItem, type CspSettings } from "./practice";

export default function CspOptions({ settings, items, onChange }: {
  settings: CspSettings;
  items: CspPracticeItem[];
  onChange: (settings: CspSettings, restored?: boolean) => void;
}) {
  const { currentUser } = useAuth();
  const { t } = useI18n();
  const open = useRef(false);
  useEffect(() => {
    open.current = true;
    return () => { open.current = false; };
  }, []);
  return <VStack align="stretch" gap="4" fontSize="sm">
    <Checkbox.Root colorPalette="brand" checked={settings.showScramblePreview}
      onCheckedChange={({ checked }) => onChange({ ...settings, showScramblePreview: checked === true })}>
      <Checkbox.HiddenInput />
      <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
      <Checkbox.Label>{t("csp.practice.showScramblePreview")}</Checkbox.Label>
    </Checkbox.Root>
    <Checkbox.Root colorPalette="brand" checked={settings.showParity}
      onCheckedChange={({ checked }) => onChange({ ...settings, showParity: checked === true })}>
      <Checkbox.HiddenInput />
      <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
      <Checkbox.Label>{t("csp.practice.showParity")}</Checkbox.Label>
    </Checkbox.Root>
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
          onChange={event => onChange({ ...settings, holdMs: Number(event.target.value) as CspSettings["holdMs"] })}>
          <option value={0}>{t("algs.practice.holdOff")}</option>
          <option value={300}>{t("algs.practice.hold300")}</option>
          <option value={550}>{t("algs.practice.hold550")}</option>
        </NativeSelect.Field>
        <NativeSelect.Indicator />
      </NativeSelect.Root>
    </Flex>
    <Separator />
    <Text fontWeight="semibold">{t("algs.cloud.title")}</Text>
    {currentUser?.id && <Text color="fg.muted">{t("csp.practice.cloudHint")}</Text>}
    <Text color="fg.muted">{t("csp.practice.localOnly")}</Text>
    {currentUser?.id ? <UserCloudKvPanel
      embedded kvKey={USER_KV_KEYS.csp_practice_config}
      uploadButtonText={t("algs.cloud.upload")} syncButtonText={t("algs.cloud.sync")}
      getPayloadForUpload={() => JSON.stringify(cloudSettings(settings))}
      onUploaded={raw => rememberCloudSync(currentUser.id, raw)}
      applyCloudPayload={raw => {
        // Don't replace a new question if the user left settings during a download.
        if (!open.current) throw new ClientMessageError("shared.cloud.syncFailed");
        const restored = parseSettings(raw, items, settings);
        rememberCloudSync(currentUser.id, raw);
        onChange(restored, true);
      }}
    /> : <Text color="fg.muted">{t("algs.cloud.loginHint")}</Text>}
  </VStack>;
}
