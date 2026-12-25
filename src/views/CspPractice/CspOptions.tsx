"use client";

import { Checkbox, Separator, Text, VStack } from "@chakra-ui/react";
import { useEffect, useRef, type ReactNode } from "react";
import TimerOptions from "../Sq1Practice/TimerOptions";
import { UserCloudKvPanel } from "@/components/UserData/UserCloudKvPanel";
import { useAuth } from "@/contexts/AuthProvider";
import { useI18n } from "@/contexts/I18nProvider";
import { ClientMessageError } from "@/services/cubing-pro/clientError";
import { USER_KV_KEYS } from "@/services/cubing-pro/user/user_kv";
import {
  cloudSettings, parseSettings, rememberCloudSync, type CspPracticeItem, type CspSettings,
} from "./practice";

export default function CspOptions({ settings, items, preview, onChange }: {
  settings: CspSettings;
  items: CspPracticeItem[];
  preview: ReactNode;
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
    <TimerOptions settings={settings} preview={preview} onChange={onChange}>
      <Checkbox.Root colorPalette="brand" checked={settings.showParity}
        onCheckedChange={({ checked }) => onChange({ ...settings, showParity: checked === true })}>
        <Checkbox.HiddenInput />
        <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
        <Checkbox.Label>{t("csp.practice.showParity")}</Checkbox.Label>
      </Checkbox.Root>
    </TimerOptions>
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
