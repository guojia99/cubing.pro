import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { LuFileText } from "react-icons/lu";
import type { SheetSettings } from "./settings";
import styles from "./FmcScratchSheet.module.css";

const a4 = {
  landscape: { width: 297, height: 210 },
  portrait: { width: 210, height: 297 },
};

export type SheetContent = { title: string; scramble: string; image: string };
type SheetProps = { settings: SheetSettings; content: SheetContent };

export function ScratchSheet({ settings, content }: SheetProps) {
  const { orientation, corner, notationFontSize, notationBold, titleFontSize, diagramWidth } = settings;
  const { width, height } = a4[orientation];
  const notation = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    const line = notation.current;
    const context = document.createElement("canvas").getContext("2d");
    if (!line || !context) return;
    let disposed = false;
    const fitNotation = () => {
      if (disposed) return;
      line.style.fontSize = `${notationFontSize}pt`;
      const font = getComputedStyle(line);
      context.font = `${font.fontWeight} ${font.fontSize} ${font.fontFamily}`;
      const availableWidth = (width - 20) * 96 / 25.4;
      const textWidth = context.measureText(content.scramble).width;
      const scale = Math.min(1, (availableWidth - 1) / textWidth);
      line.style.fontSize = `${notationFontSize * scale}pt`;
    };
    fitNotation();
    void document.fonts.ready.then(fitNotation);
    return () => { disposed = true; };
  }, [width, notationFontSize, notationBold, content.scramble]);

  const sheetStyle = {
    width: `${width}mm`, height: `${height}mm`,
    "--fmc-notation-font-weight": notationBold ? 700 : 400,
    "--fmc-title-font-size": `${titleFontSize}pt`,
    "--fmc-diagram-width": `${diagramWidth}mm`,
  } as CSSProperties;

  return (
    <article className={styles.sheet} data-fmc-sheet data-orientation={orientation} data-corner={corner}
      style={sheetStyle}>
      <div className={styles.sheetContent} data-fmc-sheet-content>
        <p className={styles.sheetNotation} ref={notation}><span>{content.scramble}</span></p>
        {/* The worker returns an in-memory SVG with the stickers in their scrambled positions. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={styles.sheetDiagram} src={content.image} alt="" width={396} height={296} />
        <h3 className={styles.sheetTitle}>{content.title}</h3>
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
      <div className={styles.previewFrame} data-fmc-preview data-orientation={settings.orientation} ref={frame} style={frameStyle}>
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
