import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { LuFileText } from "react-icons/lu";
import { a4, type NotationLines, type SheetSettings } from "./settings";
import styles from "./FmcScratchSheet.module.css";

export type SheetContent = { title: string; scramble: string; image: string };
type SheetProps = { settings: SheetSettings; content: SheetContent };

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

export function ScratchSheet({ settings, content }: SheetProps) {
  const { orientation, corner, margin, inverted, writingBoxes, notationLines, notationFontSize, notationBold, titleFontSize, diagramWidth } = settings;
  const { width, height } = a4[orientation];
  const lines = useMemo(() => scrambleLines(content.scramble, notationLines), [content.scramble, notationLines]);
  const notation = useRef<HTMLParagraphElement>(null);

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
      if (textWidth > 0) line.style.setProperty("--fmc-notation-width-ratio", String(fontSize / textWidth));
    };
    fitNotation();
    void document.fonts.ready.then(fitNotation);
    return () => { disposed = true; };
  }, [notationFontSize, notationBold, lines]);

  const sheetStyle = {
    "--fmc-paper-width": `${width}mm`,
    "--fmc-paper-height": `${height}mm`,
    "--fmc-paper-margin": `${margin}mm`,
    "--fmc-notation-font-size": `${notationFontSize}pt`,
    "--fmc-notation-font-weight": notationBold ? 700 : 400,
    "--fmc-title-font-size": `${titleFontSize}pt`,
    "--fmc-diagram-width": `${diagramWidth}mm`,
  } as CSSProperties;

  return (
    <article className={styles.sheet} data-fmc-sheet data-orientation={orientation} data-corner={corner} data-inverted={inverted}
      style={sheetStyle}>
      <div className={styles.sheetContent} data-fmc-sheet-content>
        <p className={styles.sheetNotation} data-fmc-notation ref={notation}>
          {lines.map((line, index) => <span key={index}>{line}</span>)}
        </p>
        {/* The worker returns an in-memory SVG with the stickers in their scrambled positions. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={styles.sheetDiagram} src={content.image} alt="" width={396} height={296} />
        <h3 className={styles.sheetTitle}>{content.title}</h3>
        {writingBoxes > 0 && (
          <div className={styles.writingBoxes} data-fmc-writing-boxes={writingBoxes} aria-hidden="true">
            {Array.from({ length: writingBoxes }, (_, index) => <span key={index} />)}
          </div>
        )}
      </div>
    </article>
  );
}

export function ScratchPreview({ settings, content, emptyLabel }: Omit<SheetProps, "content"> & {
  content?: SheetContent;
  emptyLabel: string;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [frameWidth, setFrameWidth] = useState(0);
  const { width, height } = a4[settings.orientation];
  useEffect(() => {
    if (!frame.current) return;
    const observer = new ResizeObserver(([entry]) => setFrameWidth(entry.contentRect.width));
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);

  const frameStyle = {
    aspectRatio: `${width} / ${height}`,
    "--fmc-preview-scale": frameWidth / (width * 96 / 25.4),
  } as CSSProperties;

  return (
    <div className={styles.previewStage}>
      <div className={styles.previewFrame} data-fmc-preview data-orientation={settings.orientation} data-inverted={settings.inverted} ref={frame} style={frameStyle}>
        {content ? <ScratchSheet settings={settings} content={content} /> : (
          <div className={styles.previewEmpty}>
            <LuFileText aria-hidden="true" />
            <p>{emptyLabel}</p>
          </div>
        )}
      </div>
    </div>
  );
}
