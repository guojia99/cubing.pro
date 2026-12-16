"use client";

import { Button, CloseButton, Dialog, HStack, IconButton, Portal, Text } from "@chakra-ui/react";
import { useEffect, useRef, useState } from "react";
import { LuDownload, LuFileText, LuImage } from "react-icons/lu";
import { useI18n } from "@/contexts/I18nProvider";
import { translatePuzzleExtra as extra } from "@/i18n/messages/puzzle-extra";
import type { ExportOptions } from "../utils/formulaExport";

export default function FormulaExportDialog(options: ExportOptions) {
  const { locale, groups } = options;
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [progress, setProgress] = useState("");
  const [failed, setFailed] = useState(false);
  const job = useRef<AbortController | null>(null);
  const count = groups.reduce((n, group) => n + group.algs.length, 0);
  const title = extra(locale, "puzzleExtra.exportFormulas");
  useEffect(() => () => job.current?.abort(), []);

  function close() {
    job.current?.abort();
    job.current = null;
    setOpen(false);
    setFailed(false);
    setProgress("");
  }

  async function start(format: "pdf" | "png") {
    if (job.current) return;
    const controller = new AbortController();
    job.current = controller;
    setFailed(false);
    setProgress("…");
    try {
      const { exportFormulas } = await import("../utils/formulaExport");
      controller.signal.throwIfAborted();
      await exportFormulas(options, format, (page, total) => setProgress(`${page} / ${total}`), controller.signal);
      if (!controller.signal.aborted) close();
    } catch {
      if (controller.signal.aborted) return;
      job.current = null;
      setFailed(true);
      setProgress("");
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={({ open }) => open ? setOpen(true) : close()} size="sm" placement="center" lazyMount>
      <Dialog.Trigger asChild>
        <IconButton size="sm" variant="outline" disabled={!count} aria-label={title} title={title}><LuDownload /></IconButton>
      </Dialog.Trigger>
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content mx={3}>
            <Dialog.Header><Dialog.Title>{title}</Dialog.Title></Dialog.Header>
            <Dialog.CloseTrigger asChild><CloseButton size="sm" /></Dialog.CloseTrigger>
            <Dialog.Body>
              <Text fontSize="sm">{extra(locale, "puzzleExtra.exportScope", { count })}</Text>
              {progress && <Text mt={3} role="status">{progress}</Text>}
              {failed && <Text mt={3} role="alert" color="fg.error">{extra(locale, "puzzleExtra.exportError")}</Text>}
            </Dialog.Body>
            <Dialog.Footer>
              <HStack width="full">
                <Button flex={1} disabled={!!progress} colorPalette="brand" onClick={() => void start("pdf")}><LuFileText />{t("algs.detail.exportPdf")}</Button>
                <Button flex={1} disabled={!!progress} variant="outline" onClick={() => void start("png")}><LuImage />{t("algs.modal.downloadPng")}</Button>
              </HStack>
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
