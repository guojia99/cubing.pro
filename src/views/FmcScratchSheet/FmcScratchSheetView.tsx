"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button, Heading } from "@chakra-ui/react";
import { LuArrowUpRight, LuFileDown, LuImageDown, LuPrinter, LuRectangleHorizontal, LuRectangleVertical } from "react-icons/lu";

import { PageHeader, Surface } from "@/components/ui/page";
import { useI18n } from "@/contexts/I18nProvider";
import { FmError, type FmErrorCode } from "@/services/333-fm";
import { ScratchOutput, ScratchPreview } from "./ScratchSheet";
import { SourcePicker } from "./SourcePicker";
import { createScratchBatch, type ImportRequest, type ScratchBatch, type ScratchScramble } from "./scrambles";
import { corners, orientations, defaultSheetSettings, examSheetLayout, loadSheetSettings, notationLineOptions, saveSheetSettings, sheetModes, sheetSizeLimits, writingBoxOptions, writingBoxPositions, type SheetSettings } from "./settings";
import styles from "./FmcScratchSheet.module.css";

const sizeFields = [
  { key: "notationFontSize", labelKey: "fmc.notationFontSize", unit: "pt" },
  { key: "titleFontSize", labelKey: "fmc.titleFontSize", unit: "pt" },
  { key: "diagramWidth", labelKey: "fmc.diagramWidth", unit: "mm" },
] as const;

type OutputAction = "print" | "png" | "pdf";

function SizeSlider({ field, label, value, unit, onChange }: {
  field: keyof typeof sheetSizeLimits;
  label: string;
  value: number;
  unit: string;
  onChange: (value: number) => void;
}) {
  const id = `fmc-${field}`;
  return (
    <div className={styles.sizeField}>
      <div className={styles.sizeLabel}>
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id}>{value} {unit}</output>
      </div>
      <input type="range" id={id} {...sheetSizeLimits[field]} value={value}
        aria-valuetext={`${value} ${unit}`} onChange={event => onChange(Number(event.target.value))} />
    </div>
  );
}

type PaperSettingsProps = {
  settings: SheetSettings;
  onChange: (settings: SheetSettings) => void;
  disabled: boolean;
};

function PaperSettings({ settings, onChange, disabled }: PaperSettingsProps) {
  const { t } = useI18n();
  return (
    <Surface as="section" aria-labelledby="fmc-settings-heading" className={`${styles.panel} ${styles.settingsPanel}`}
      data-mode={settings.mode} p="0">
      <Heading as="h2" size="md" id="fmc-settings-heading" className={styles.settingsHeading}>{t("fmc.paperSettings")}</Heading>
      <div className={styles.settingsScroll} role="group" aria-labelledby="fmc-settings-heading" tabIndex={0}>
        <fieldset disabled={disabled}>
          <legend className={styles.legend}>{t("fmc.sheetMode")}</legend>
          <div className={styles.sheetModes}>
            {sheetModes.map(value => (
              <label key={value} className={styles.option}>
                <input type="radio" name="fmc-sheet-mode" value={value} checked={settings.mode === value} onChange={() => onChange({ ...settings, mode: value })} />
                <span>{t(`fmc.sheetMode.${value}`)}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {settings.mode === "exam"
          ? <p className={styles.hint}>{t("fmc.examHint")}</p>
          : <ScratchOptions settings={settings} onChange={onChange} disabled={disabled} />}
        <p className={styles.hint}>{t("fmc.settingsHint")}</p>
      </div>
    </Surface>
  );
}

function ScratchOptions({ settings, onChange, disabled }: PaperSettingsProps) {
  const { t } = useI18n();
  return (
    <>
      {settings.mode === "slip" && <p className={styles.hint}>{t("fmc.slipHint")}</p>}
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
        <legend className={styles.legend}>{t("fmc.pageAppearance")}</legend>
        <SizeSlider field="margin" label={t("fmc.margin")} value={settings.margin} unit="mm"
          onChange={margin => onChange({ ...settings, margin })} />
        <label className={styles.checkOption}>
          <input type="checkbox" checked={settings.inverted} onChange={event => onChange({ ...settings, inverted: event.target.checked })} />
          {t("fmc.inverted")}
        </label>
      </fieldset>
      <fieldset disabled={disabled} className={styles.sizeSettings}>
        <legend className={styles.legend}>{t("fmc.writingBoxes")}</legend>
        <div className={styles.writingBoxOptions}>
          {writingBoxOptions.map(value => (
            <label key={value} className={styles.option}>
              <input type="radio" name="fmc-writing-boxes" value={value} checked={settings.writingBoxes === value} onChange={() => onChange({ ...settings, writingBoxes: value })} />
              <span>{t(`fmc.writingBoxes.${value}`)}</span>
            </label>
          ))}
        </div>
        {settings.writingBoxes > 0 && (
          <>
            <SizeSlider field="writingBoxSize" label={t("fmc.writingBoxSize")} value={settings.writingBoxSize} unit="mm"
              onChange={writingBoxSize => onChange({ ...settings, writingBoxSize })} />
            <fieldset>
              <legend className={styles.legend}>{t("fmc.writingBoxPosition")}</legend>
              <div className={styles.writingBoxOptions}>
                {writingBoxPositions.map(value => (
                  <label key={value} className={styles.option}>
                    <input type="radio" name="fmc-writing-box-position" value={value} checked={settings.writingBoxPosition === value}
                      onChange={() => onChange({ ...settings, writingBoxPosition: value })} />
                    <span>{t(`fmc.writingBoxPosition.${value}`)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </>
        )}
      </fieldset>
      <fieldset disabled={disabled}>
        <legend className={styles.legend}>{t("fmc.notationLines")}</legend>
        <div className={styles.paperOptions}>
          {notationLineOptions.map(value => (
            <label key={value} className={styles.option}>
              <input type="radio" name="fmc-notation-lines" value={value} checked={settings.notationLines === value} onChange={() => onChange({ ...settings, notationLines: value })} />
              <span>{t(`fmc.notationLines.${value}`)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset disabled={disabled} className={styles.sizeSettings}>
        <legend className={styles.legend}>{t("fmc.contentSize")}</legend>
        <label className={styles.checkOption}>
          <input type="checkbox" checked={settings.notationBold} onChange={event => onChange({ ...settings, notationBold: event.target.checked })} />
          {t("fmc.notationBold")}
        </label>
        {sizeFields.map(({ key, labelKey, unit }) => (
          <SizeSlider key={key} field={key} label={t(labelKey)} value={settings[key]} unit={unit}
            onChange={value => onChange({ ...settings, [key]: value })} />
        ))}
      </fieldset>
    </>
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
  const [output, setOutput] = useState<OutputAction | null>(null);
  const [outputError, setOutputError] = useState<OutputAction | null>(null);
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
      setOutputError(null);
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
    setOutputError(null);
  }

  const sheets = batch?.scrambles.map(item => ({ ...item, title: sheetTitle(batch, item, tf) })) ?? [];
  const active = sheets.find(({ id }) => id === activeId);
  const selectedSheets = sheets.filter(({ id }) => selected.has(id));
  const allSelected = selectedSheets.length === sheets.length;
  const outputDisabled = selectedSheets.length === 0 || importing || output !== null;
  const outputSettings = settings.mode === "exam" ? { ...settings, ...examSheetLayout } : settings;

  async function produceOutput(action: OutputAction) {
    const root = printRoot.current;
    if (!root || !batch || outputDisabled) return;
    setOutput(action);
    setOutputError(null);
    try {
      const images = Array.from(root.querySelectorAll("img"));
      await Promise.all([document.fonts.ready, ...images.map(image => image.decode())]);
      // Allow font measurements and slip pagination to settle before capturing or printing.
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      if (!root.isConnected) return;
      if (action === "print") {
        window.print();
      } else {
        const { exportSheets } = await import("./exportSheets");
        await exportSheets(action, root, selectedSheets, outputSettings.orientation, batch.name);
      }
    } catch {
      setOutputError(action);
    } finally {
      setOutput(null);
    }
  }

  return (
    <>
      <PageHeader title={t("shell.route.tool-fmc-scratch-sheet")} description={t("fmc.description")} />
      <div className={styles.workspace}>
        <SourcePicker importing={importing} error={importError} disabled={output !== null} onImport={importScrambles} onCancel={cancelImport} />
        <PaperSettings settings={settings} onChange={setSettings} disabled={output !== null} />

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
              <div className={styles.outputActions}>
                <Button type="button" size="sm" variant="outline" colorPalette="accent" disabled={outputDisabled} loading={output === "png"} onClick={() => produceOutput("png")}>
                  <LuImageDown aria-hidden="true" />{t("fmc.exportPng")}
                </Button>
                <Button type="button" size="sm" variant="outline" colorPalette="accent" disabled={outputDisabled} loading={output === "pdf"} onClick={() => produceOutput("pdf")}>
                  <LuFileDown aria-hidden="true" />{t("fmc.exportPdf")}
                </Button>
                <Button type="button" size="sm" colorPalette="accent" disabled={outputDisabled} loading={output === "print"} onClick={() => produceOutput("print")}>
                  <LuPrinter aria-hidden="true" />{t("fmc.print")}
                </Button>
              </div>
            </div>
            {batch && (
              <div className={styles.selection}>
                <div className={styles.selectionInfo}>
                  <p className={styles.hint} role="status">{tf("fmc.selected", { selected: selectedSheets.length, total: sheets.length })}</p>
                  <Button type="button" size="xs" variant="ghost" disabled={output !== null} onClick={() => {
                    setSelected(new Set(allSelected ? [] : sheets.map(({ id }) => id)));
                    setOutputError(null);
                  }}>
                    {t(allSelected ? "fmc.clearSelection" : "fmc.selectAll")}
                  </Button>
                </div>
                <div className={styles.scrambleOptions} role="group" aria-label={t("fmc.scrambleSelection")}>
                  {sheets.map(item => (
                    <div key={item.id} className={styles.scrambleOption} data-active={item.id === activeId}>
                      <input type="checkbox" checked={selected.has(item.id)} disabled={output !== null} onChange={event => toggleScramble(item.id, event.target.checked)}
                        aria-label={tf("fmc.includeScramble", { number: item.number })} />
                      <button type="button" disabled={output !== null} aria-pressed={item.id === activeId} onClick={() => setActiveId(item.id)}>
                        {tf("fmc.scrambleNumber", { number: item.number })}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {outputError && <p role="alert" className={styles.error}>{t(outputError === "print" ? "fmc.error.printFailed" : "fmc.error.exportFailed")}</p>}
          </div>
          <ScratchPreview settings={outputSettings} content={active} emptyLabel={t("fmc.emptyPreview")} />
        </Surface>
      </div>
      {selectedSheets.length > 0 && createPortal(
        <ScratchOutput settings={outputSettings} sheets={selectedSheets} rootRef={printRoot} />,
        document.body,
      )}
    </>
  );
}
