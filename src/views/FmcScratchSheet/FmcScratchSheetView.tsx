"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button, Heading } from "@chakra-ui/react";
import { LuArrowUpRight, LuPrinter, LuRectangleHorizontal, LuRectangleVertical } from "react-icons/lu";

import { PageHeader, Surface } from "@/components/ui/page";
import { useI18n } from "@/contexts/I18nProvider";
import { FmError, type FmErrorCode } from "@/services/333-fm";
import { ScratchPreview, ScratchSheet } from "./ScratchSheet";
import { SourcePicker } from "./SourcePicker";
import { createScratchBatch, type ImportRequest, type ScratchBatch, type ScratchScramble } from "./scrambles";
import { corners, orientations, defaultSheetSettings, loadSheetSettings, saveSheetSettings, sheetSizeLimits, type SheetSettings } from "./settings";
import styles from "./FmcScratchSheet.module.css";

const sizeFields = [
  { key: "notationFontSize", labelKey: "fmc.notationFontSize", unit: "pt" },
  { key: "titleFontSize", labelKey: "fmc.titleFontSize", unit: "pt" },
  { key: "diagramWidth", labelKey: "fmc.diagramWidth", unit: "mm" },
] as const;

function PaperSettings({ settings, onChange, disabled }: {
  settings: SheetSettings;
  onChange: (settings: SheetSettings) => void;
  disabled: boolean;
}) {
  const { t } = useI18n();
  return (
    <Surface as="section" aria-labelledby="fmc-settings-heading" className={styles.panel}>
      <Heading as="h2" size="md" id="fmc-settings-heading">{t("fmc.paperSettings")}</Heading>
      <fieldset disabled={disabled}>
        <legend className={styles.legend}>{t("fmc.orientation")}</legend>
        <div className={styles.paperOptions}>
          {orientations.map(value => {
            const Icon = value === "landscape" ? LuRectangleHorizontal : LuRectangleVertical;
            return (
              <label key={value} className={styles.option}>
                <input type="radio" name="fmc-orientation" value={value} checked={settings.orientation === value} onChange={() => onChange({ ...settings, orientation: value })} />
                <span><Icon aria-hidden="true" />{t(`fmc.orientation.${value}`)}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <fieldset disabled={disabled}>
        <legend className={styles.legend}>{t("fmc.position")}</legend>
        <div className={styles.paperOptions}>
          {corners.map(value => (
            <label key={value} className={styles.option}>
              <input type="radio" name="fmc-corner" value={value} checked={settings.corner === value} onChange={() => onChange({ ...settings, corner: value })} />
              <span><i className={styles.cornerIcon} data-corner={value} aria-hidden="true" />{t(`fmc.corner.${value}`)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset disabled={disabled} className={styles.sizeSettings}>
        <legend className={styles.legend}>{t("fmc.contentSize")}</legend>
        <label className={styles.boldOption}>
          <input type="checkbox" checked={settings.notationBold} onChange={event => onChange({ ...settings, notationBold: event.target.checked })} />
          <span>{t("fmc.notationBold")}</span>
        </label>
        {sizeFields.map(({ key, labelKey, unit }) => (
          <div key={key} className={styles.sizeField}>
            <div className={styles.sizeLabel}>
              <label htmlFor={`fmc-${key}`}>{t(labelKey)}</label>
              <output htmlFor={`fmc-${key}`}>{settings[key]} {unit}</output>
            </div>
            <input type="range" id={`fmc-${key}`} {...sheetSizeLimits[key]} value={settings[key]}
              aria-valuetext={`${settings[key]} ${unit}`} onChange={event => onChange({ ...settings, [key]: Number(event.target.value) })} />
          </div>
        ))}
      </fieldset>
      <p className={styles.hint}>{t("fmc.settingsHint")}</p>
    </Surface>
  );
}

function sheetTitle(batch: ScratchBatch, item: ScratchScramble, tf: ReturnType<typeof useI18n>["tf"]): string {
  const { source, name } = batch;
  switch (source.kind) {
    case "practice":
      return tf("fmc.title.practice", { user: source.userId, practice: source.practice, number: item.number });
    case "random":
      return tf("fmc.title.random", { name, date: source.date });
    case "daily":
      if (batch.scrambles.length === 1) return name;
      return tf("fmc.title.numbered", { name, number: item.number });
    default:
      return tf("fmc.title.numbered", { name, number: item.number });
  }
}

export function FmcScratchSheetView() {
  const { t, tf } = useI18n();
  const [batch, setBatch] = useState<ScratchBatch | null>(null);
  const [selected, setSelected] = useState<Set<number>>(() => new Set());
  const [activeId, setActiveId] = useState<number>();
  const [settings, setSettings] = useState<SheetSettings>(defaultSheetSettings);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<FmErrorCode | null>(null);
  const [printing, setPrinting] = useState(false);
  const [printError, setPrintError] = useState(false);
  const pendingImport = useRef<AbortController | null>(null);
  const printRoot = useRef<HTMLDivElement>(null);

  useEffect(() => () => pendingImport.current?.abort(), []);
  useEffect(() => {
    setSettings(loadSheetSettings());
    setSettingsLoaded(true);
  }, []);
  useEffect(() => {
    if (settingsLoaded) saveSheetSettings(settings);
  }, [settings, settingsLoaded]);

  function cancelImport() {
    pendingImport.current?.abort();
    pendingImport.current = null;
    setImporting(false);
    setImportError(null);
  }

  async function importScrambles(request: ImportRequest) {
    cancelImport();
    const controller = new AbortController();
    pendingImport.current = controller;
    setImporting(true);
    try {
      const next = await createScratchBatch(request, controller.signal);
      if (controller.signal.aborted) return;
      setBatch(next);
      setSelected(new Set(next.scrambles.map(({ id }) => id)));
      setActiveId(next.scrambles[0].id);
      setPrintError(false);
    } catch (error) {
      if (!controller.signal.aborted) setImportError(error instanceof FmError ? error.code : "diagramFailed");
    } finally {
      if (pendingImport.current === controller) {
        pendingImport.current = null;
        setImporting(false);
      }
    }
  }

  function toggleScramble(id: number, checked: boolean) {
    setSelected(previous => {
      const next = new Set(previous);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
    setPrintError(false);
  }

  async function print() {
    const root = printRoot.current;
    if (!root || printing || importing) return;
    setPrinting(true);
    setPrintError(false);
    try {
      const images = Array.from(root.querySelectorAll("img"));
      await Promise.all([document.fonts.ready, ...images.map(image => image.decode())]);
      if (root.isConnected) window.print();
    } catch {
      setPrintError(true);
    } finally {
      setPrinting(false);
    }
  }

  const sheets = batch?.scrambles.map(item => ({ ...item, title: sheetTitle(batch, item, tf) })) ?? [];
  const active = sheets.find(({ id }) => id === activeId);
  const printSheets = sheets.filter(({ id }) => selected.has(id));
  const allSelected = printSheets.length === sheets.length;

  return (
    <>
      <PageHeader title={t("shell.route.tool-fmc-scratch-sheet")} description={t("fmc.description")} />
      <div className={styles.workspace}>
        <div className={styles.controls}>
          <SourcePicker importing={importing} error={importError} disabled={printing} onImport={importScrambles} onCancel={cancelImport} />
          <PaperSettings settings={settings} onChange={setSettings} disabled={printing} />
        </div>

        <Surface as="section" aria-labelledby="fmc-preview-heading" className={styles.previewPanel} overflow="hidden" p="0">
          <div className={styles.previewToolbar}>
            <div className={styles.previewTop}>
              <div className={styles.previewInfo}>
                <Heading as="h2" size="md" id="fmc-preview-heading">{t("fmc.preview")}</Heading>
                {batch?.url && (
                  <a className={styles.sourceLink} href={batch.url} target="_blank" rel="noreferrer">
                    {t("fmc.openSource")}<LuArrowUpRight aria-hidden="true" />
                  </a>
                )}
              </div>
              <Button type="button" size="sm" colorPalette="accent" disabled={!printSheets.length || importing || printing} onClick={print}>
                <LuPrinter aria-hidden="true" />{t("fmc.print")}
              </Button>
            </div>
            {batch && (
              <div className={styles.selection}>
                <div className={styles.selectionInfo}>
                  <p className={styles.hint} role="status">{tf("fmc.selected", { selected: printSheets.length, total: sheets.length })}</p>
                  <Button type="button" size="xs" variant="ghost" disabled={printing} onClick={() => {
                    setSelected(new Set(allSelected ? [] : sheets.map(({ id }) => id)));
                    setPrintError(false);
                  }}>
                    {t(allSelected ? "fmc.clearSelection" : "fmc.selectAll")}
                  </Button>
                </div>
                <div className={styles.scrambleOptions} role="group" aria-label={t("fmc.scrambleSelection")}>
                  {sheets.map(item => (
                    <div key={item.id} className={styles.scrambleOption} data-active={item.id === activeId}>
                      <input type="checkbox" checked={selected.has(item.id)} disabled={printing} onChange={event => toggleScramble(item.id, event.target.checked)}
                        aria-label={tf("fmc.includeScramble", { number: item.number })} />
                      <button type="button" disabled={printing} aria-pressed={item.id === activeId} onClick={() => setActiveId(item.id)}>
                        {tf("fmc.scrambleNumber", { number: item.number })}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {printError && <p role="alert" className={styles.error}>{t("fmc.error.printFailed")}</p>}
          </div>
          <ScratchPreview settings={settings} content={active} emptyLabel={t("fmc.emptyPreview")} />
        </Surface>
      </div>
      {printSheets.length > 0 && createPortal(
        <div id="fmc-print-root" className={styles.printRoot} ref={printRoot}>
          {printSheets.map(item => <ScratchSheet key={item.id} settings={settings} content={item} />)}
        </div>,
        document.body,
      )}
    </>
  );
}
