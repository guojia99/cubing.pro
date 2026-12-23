import { preparePuzzle, resolvePuzzle, isCubePuzzle, isTwoLayerPBL } from "@/components/puzzles/model";
import { renderCubeDiagram, renderCubeNetDiagram } from "@/components/puzzles/cubeDiagrams";
import { renderSpecialDiagram } from "@/components/puzzles/specialDiagrams";
import { catalogStageSetup } from "@/components/puzzles/practiceSetup";
import { puzzleFaceColors, readPuzzlePreferences } from "@/components/puzzles/preferences";
import { downloadBlob } from "@/lib/svgDownload";
import type { Locale } from "@/i18n";
import type { AlgItem } from "@/services/cubing-pro/algs/algs";
import { getAlgDisplayName, getAlgGroupName } from "./algDisplayName";
import { sanitizeFilename } from "./diagramDownload";
import { splitInitialAuf } from "./initialAuf";
import { selectedFormula } from "./selectedFormula";

export interface ExportOptions {
  cube: string;
  classId: string;
  title: string;
  groups: readonly { setName: string; groupName: string; algs: readonly AlgItem[] }[];
  locale: Locale;
  removeInitialAuf: boolean;
}

function entries({ cube, classId, groups, locale, removeInitialAuf }: ExportOptions) {
  return groups.flatMap(({ setName, groupName, algs }) => algs.map((alg) => {
    const personal = cube === "personal";
    const { formula, scramble } = personal ? { formula: alg.algs[0], scramble: alg.scrambles?.[0] ?? "" } : selectedFormula(cube, classId, setName, groupName, alg);
    return {
      setName, groupName, scramble, exact: personal && alg.scrambles !== undefined,
      name: getAlgDisplayName(alg, locale, setName),
      formula: splitInitialAuf(cube, classId, formula, removeInitialAuf).formula,
    };
  }));
}

type Entry = ReturnType<typeof entries>[number];
const width = 1240, height = 1754, margin = 60, diagramSize = 154;
const bodyX = margin + diagramSize + 36, bodyWidth = width - margin - bodyX;
const formulaFont = '500 27px "Arial", sans-serif';

function wrap(context: CanvasRenderingContext2D, text: string) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.trim().split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (context.measureText(next).width <= bodyWidth) { line = next; continue; }
    if (line) lines.push(line);
    line = "";
    // Unspaced notation and long custom formulas must remain readable too.
    for (const char of word) {
      if (context.measureText(line + char).width > bodyWidth) { lines.push(line); line = ""; }
      line += char;
    }
  }
  lines.push(line);
  return lines;
}

function paginate(items: Entry[], context: CanvasRenderingContext2D) {
  type Row = { item: Entry; lines: string[]; y: number; height: number };
  const pages: Row[][] = [[]];
  context.font = formulaFont;
  let y = 146;
  for (const item of items) {
    const lines = wrap(context, item.formula);
    if (item.exact && item.scramble) lines.unshift(...wrap(context, item.scramble + " →"));
    // Repeat the name and diagram if a single formula needs another page.
    for (let start = 0; start < lines.length; start += 39) {
      const part = lines.slice(start, start + 39);
      const rowHeight = Math.max(192, 112 + 35 * part.length);
      if (y + rowHeight > height - 66) { pages.push([]); y = 146; }
      pages[pages.length - 1].push({ item, lines: part, y, height: rowHeight });
      y += rowHeight;
    }
  }
  return pages;
}

async function drawDiagram(context: CanvasRenderingContext2D, options: ExportOptions, item: Entry, colors: Record<string, string>, y: number) {
  const { classId, cube } = options;
  const [kind, category] = item.setName.split(":");
  const puzzle = cube === "personal" ? resolvePuzzle(kind, category) : resolvePuzzle(cube, classId);
  if (!puzzle) return;
  const { groupName, setName, formula, scramble } = item;
  const solved = puzzle === "square1" && /CS Solved/i.test(groupName) && !formula.trim();
  const source = item.exact || catalogStageSetup(classId, scramble) ? "scramble" : "formula";
  const state = await preparePuzzle(puzzle, formula, scramble, source, solved || (item.exact && !scramble));
  // Render locally even for off-screen cards. A net includes both layers of LS/PBL.
  const svg = isTwoLayerPBL(puzzle, classId, setName, groupName)
    ? await renderCubeNetDiagram(puzzle, state, colors)
    : isCubePuzzle(puzzle)
      ? await renderCubeDiagram(puzzle, state, classId, setName, groupName, colors)
      : await renderSpecialDiagram(puzzle, state, classId, colors, setName);
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = diagramSize / Math.max(image.naturalWidth, image.naturalHeight);
    const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
    context.drawImage(image, margin + (diagramSize - w) / 2, y + (diagramSize - h) / 2, w, h);
  } finally { URL.revokeObjectURL(url); }
}

/** One reusable A4 canvas; only encoded pages are retained between iterations. */
export async function exportFormulas(options: ExportOptions, format: "pdf" | "png", progress: (done: number, total: number) => void, signal: AbortSignal) {
  const items = entries(options);
  if (!items.length) return;
  const colors = puzzleFaceColors(readPuzzlePreferences(), resolvePuzzle(options.cube, options.classId) ?? undefined);
  const base = sanitizeFilename(`${options.cube} ${options.title}`);
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas unavailable");
  await document.fonts.ready;
  const pages = paginate(items, context);
  const pdf = format === "pdf" ? await (await import("pdf-lib")).PDFDocument.create() : null;
  pdf?.setTitle(options.title);
  const images: Record<string, Uint8Array> = {};
  for (const [index, rows] of pages.entries()) {
    signal.throwIfAborted();
    progress(index + 1, pages.length);
    context.fillStyle = "white";
    context.fillRect(0, 0, width, height);
    context.fillStyle = "#0e7490";
    context.font = "bold 21px sans-serif";
    context.fillText(`CUBING.PRO   /   ${options.cube}`, margin, 58);
    context.fillStyle = "#122941";
    context.font = "bold 39px sans-serif";
    context.fillText(options.title, margin, 114, width - margin * 2 - 170);
    context.font = "23px sans-serif";
    context.fillText(`${index + 1} / ${pages.length}`, width - margin - 110, 112);
    for (const row of rows) {
      signal.throwIfAborted();
      const { item, lines, y } = row;
      context.fillStyle = "#d6e3ed";
      context.fillRect(margin, y, width - 2 * margin, 2);
      context.fillStyle = "#0e7490";
      context.font = "20px sans-serif";
      context.fillText(`${item.setName}  /  ${getAlgGroupName(options.locale, options.classId, item.groupName, item.setName)}`, bodyX, y + 36, bodyWidth);
      context.fillStyle = "#122941";
      context.font = "bold 26px sans-serif";
      context.fillText(item.name, bodyX, y + 73, bodyWidth);
      context.font = formulaFont;
      lines.forEach((line, i) => context.fillText(line, bodyX, y + 116 + 35 * i));
      try { await drawDiagram(context, options, item, colors, y + 18); }
      catch { /* Keep the text for unsupported notation, as on the card. */ }
    }
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
      value => value ? resolve(value) : reject(new Error("Image encoding failed")), pdf ? "image/jpeg" : "image/png", 0.94,
    ));
    signal.throwIfAborted();
    if (pdf) {
      const image = await pdf.embedJpg(await blob.arrayBuffer());
      const page = pdf.addPage([595.28, 841.89]);
      page.drawImage(image, { x: 0, y: 0, ...page.getSize() });
    } else if (pages.length === 1) {
      downloadBlob(blob, `${base}.png`);
      return;
    } else images[`${base}-${String(index + 1).padStart(3, "0")}.png`] = new Uint8Array(await blob.arrayBuffer());
  }
  const bytes = pdf ? await pdf.save() : (await import("fflate")).zipSync(images, { level: 0 });
  signal.throwIfAborted();
  downloadBlob(new Blob([new Uint8Array(bytes)], { type: pdf ? "application/pdf" : "application/zip" }), `${base}.${pdf ? "pdf" : "zip"}`);
}
