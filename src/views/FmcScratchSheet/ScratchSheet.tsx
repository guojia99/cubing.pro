import { Fragment, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { LuFileText } from "react-icons/lu";
import { ExamSheet } from "./ExamSheet";
import { a4, type NotationLines, type SheetSettings } from "./settings";
import { pixelsPerMm, slipPageCounts, slipSeparatorMm } from "./slipLayout";
import styles from "./FmcScratchSheet.module.css";

export type SheetContent = { title: string; scramble: string; image: string };
type SheetProps = { settings: SheetSettings; content: SheetContent };
const writingBoxSideGapMm = 2.5;

function scrambleLines(scramble: string, count: NotationLines): string[] {
  if (count === 1) return [scramble.replace(/\s+/g, " ")];
  const moves = scramble.split(/\s+/);
  if (moves.length < 2) return moves;
  const midpoint = (moves.join(" ").length + 1) / 2;
  let split = 1;
  let firstLineLength = moves[0].length + 1;
  while (split < moves.length - 1) {
    const nextLength = firstLineLength + moves[split].length + 1;
    if (Math.abs(nextLength - midpoint) > Math.abs(firstLineLength - midpoint)) break;
    firstLineLength = nextLength;
    split++;
  }
  return [moves.slice(0, split).join(" "), moves.slice(split).join(" ")];
}

function ScratchSheet({ settings, content }: SheetProps) {
  const { mode, orientation, corner, margin, inverted, writingBoxes, writingBoxSize, writingBoxPosition, notationLines, notationFontSize, notationBold, titleFontSize, diagramWidth } = settings;
  const { width, height } = a4[orientation];
  const lines = useMemo(() => scrambleLines(content.scramble, notationLines), [content.scramble, notationLines]);
  const notation = useRef<HTMLParagraphElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const boxes = useRef<HTMLDivElement>(null);
  const [slipWidth, setSlipWidth] = useState<number>(width);

  useLayoutEffect(() => {
    const line = notation.current;
    const context = document.createElement("canvas").getContext("2d");
    if (!line || !context) return;
    let disposed = false;
    const fitNotation = () => {
      if (disposed) return;
      const fontSize = notationFontSize * 96 / 72;
      const font = getComputedStyle(line);
      context.font = `${font.fontWeight} ${fontSize}px ${font.fontFamily}`;
      const textWidth = Math.max(...lines.map(text => context.measureText(text).width));
      if (mode === "slip" && title.current) {
        context.font = getComputedStyle(title.current).font;
        const titleWidth = context.measureText(content.title).width;
        const boxesWidth = boxes.current ? parseFloat(getComputedStyle(boxes.current).width) : 0;
        const diagramWidthPx = diagramWidth * pixelsPerMm;
        const diagramRowWidth = writingBoxPosition === "beside-image" && boxesWidth > 0
          ? diagramWidthPx + writingBoxSideGapMm * pixelsPerMm + boxesWidth : diagramWidthPx;
        const contentWidth = Math.max(textWidth + 1, titleWidth + 1, diagramRowWidth, boxesWidth);
        setSlipWidth(Math.min(width, contentWidth / pixelsPerMm + margin * 2));
      }
      if (textWidth > 0) line.style.setProperty("--fmc-notation-width-ratio", String(fontSize / textWidth));
    };
    fitNotation();
    void document.fonts.ready.then(fitNotation);
    return () => { disposed = true; };
  }, [mode, width, margin, notationFontSize, notationBold, lines, content.title, titleFontSize, diagramWidth, writingBoxes, writingBoxSize, writingBoxPosition]);

  const sheetStyle = {
    "--fmc-paper-width": `${mode === "slip" ? slipWidth : width}mm`,
    "--fmc-paper-height": `${height}mm`,
    "--fmc-paper-margin": `${margin}mm`,
    "--fmc-notation-font-size": `${notationFontSize}pt`,
    "--fmc-notation-font-weight": notationBold ? 700 : 400,
    "--fmc-title-font-size": `${titleFontSize}pt`,
    "--fmc-diagram-width": `${diagramWidth}mm`,
    "--fmc-writing-box-size": `${writingBoxSize}mm`,
    "--fmc-writing-box-side-gap": `${writingBoxSideGapMm}mm`,
  } as CSSProperties;

  return (
    <article className={styles.sheet} data-fmc-sheet data-mode={mode} data-orientation={orientation} data-corner={corner} data-inverted={inverted}
      style={sheetStyle}>
      <div className={styles.sheetContent} data-fmc-sheet-content data-box-position={writingBoxes > 0 ? writingBoxPosition : undefined}>
        <p className={styles.sheetNotation} data-fmc-notation ref={notation}>
          {lines.map((line, index) => <span key={index}>{line}</span>)}
        </p>
        {/* The worker returns an in-memory SVG with the stickers in their scrambled positions. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={styles.sheetDiagram} src={content.image} alt="" width={396} height={296} />
        <h3 className={styles.sheetTitle} ref={title}>{content.title}</h3>
        {writingBoxes > 0 && (
          <div className={styles.writingBoxes} data-fmc-writing-boxes={writingBoxes} ref={boxes} aria-hidden="true">
            {Array.from({ length: writingBoxes }, (_, index) => <span key={index} />)}
          </div>
        )}
      </div>
    </article>
  );
}

function PrintableSheet({ settings, content }: SheetProps) {
  return settings.mode === "exam" ? <ExamSheet {...content} /> : <ScratchSheet settings={settings} content={content} />;
}

export function ScratchPreview({ settings, content, emptyLabel }: Omit<SheetProps, "content"> & {
  content?: SheetContent;
  emptyLabel: string;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [frameWidth, setFrameWidth] = useState(0);
  const [sheetSize, setSheetSize] = useState<{ width: number; height: number }>();
  const { width, height } = a4[settings.orientation];
  const hasContent = Boolean(content);
  useLayoutEffect(() => {
    if (!frame.current) return;
    const sheet = frame.current.querySelector<HTMLElement>("[data-fmc-sheet]");
    const observer = new ResizeObserver(entries => {
      for (const entry of entries) {
        if (entry.target === frame.current) setFrameWidth(entry.contentRect.width);
        else {
          const size = entry.borderBoxSize[0];
          setSheetSize({ width: size.inlineSize, height: size.blockSize });
        }
      }
    });
    observer.observe(frame.current);
    if (sheet) observer.observe(sheet);
    else setSheetSize(undefined);
    return () => observer.disconnect();
  }, [hasContent, settings.mode]);

  const previewWidth = sheetSize?.width ?? width * pixelsPerMm;
  const previewHeight = sheetSize?.height ?? (settings.mode === "slip" ? 60 : height) * pixelsPerMm;
  const frameStyle = {
    aspectRatio: `${previewWidth} / ${previewHeight}`,
    "--fmc-preview-scale": frameWidth / previewWidth,
  } as CSSProperties;

  return (
    <div className={styles.previewStage}>
      <div className={styles.previewFrame} data-fmc-preview data-mode={settings.mode} data-orientation={settings.orientation} data-inverted={settings.inverted} ref={frame} style={frameStyle}>
        {content ? <PrintableSheet settings={settings} content={content} /> : (
          <div className={styles.previewEmpty}>
            <LuFileText aria-hidden="true" />
            <p>{emptyLabel}</p>
          </div>
        )}
      </div>
    </div>
  );
}

export function ScratchOutput({ settings, sheets, rootRef }: {
  settings: SheetSettings;
  sheets: readonly (SheetContent & { id: number })[];
  rootRef: RefObject<HTMLDivElement | null>;
}) {
  const [pageCounts, setPageCounts] = useState<number[]>([]);
  const { width, height } = a4[settings.orientation];
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || settings.mode !== "slip") return;
    const elements = Array.from(root.querySelectorAll<HTMLElement>("[data-fmc-sheet]"));
    const paginate = () => {
      const heights = elements.map(element => element.getBoundingClientRect().height);
      const next = slipPageCounts(heights, height * pixelsPerMm - 1, slipSeparatorMm * pixelsPerMm);
      setPageCounts(previous => previous.length === next.length && previous.every((count, index) => count === next[index])
        ? previous : next);
    };
    const observer = new ResizeObserver(paginate);
    elements.forEach(element => observer.observe(element));
    paginate();
    return () => observer.disconnect();
  }, [settings.mode, height, sheets, rootRef, pageCounts]);

  const paginatedCount = pageCounts.reduce((sum, count) => sum + count, 0);
  const slipCounts = paginatedCount === sheets.length ? pageCounts : [sheets.length];
  const counts = settings.mode === "slip" ? slipCounts : sheets.map(() => 1);
  let start = 0;
  const pages = counts.map(count => {
    const page = sheets.slice(start, start + count);
    start += count;
    return page;
  });
  const pageStyle = {
    "--fmc-paper-width": `${width}mm`,
    "--fmc-paper-height": `${height}mm`,
    "--fmc-cut-gap": `${slipSeparatorMm}mm`,
  } as CSSProperties;
  return (
    <div id="fmc-print-root" className={styles.printRoot} data-mode={settings.mode} data-orientation={settings.orientation} ref={rootRef} aria-hidden="true">
      {pages.map((page, index) => (
        <div key={index} className={styles.printPage} data-fmc-page data-mode={settings.mode} data-corner={settings.corner} data-inverted={settings.inverted} style={pageStyle}>
          {page.map((sheet, index) => (
            <Fragment key={sheet.id}>
              {index > 0 && <div className={styles.cutLine} data-fmc-cut-line />}
              <PrintableSheet settings={settings} content={sheet} />
            </Fragment>
          ))}
        </div>
      ))}
    </div>
  );
}
