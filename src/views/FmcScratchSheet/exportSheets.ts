import { saveAs } from "file-saver";
import { html2canvasWithColors } from "@/lib/html2canvasColors";
import { a4, type Orientation } from "./settings";

type ExportFormat = "png" | "pdf";
type ExportSheet = { number: number; title: string };

function filenamePart(value: string): string {
  return Array.from(value.trim().replace(/[\/\\:*?"<>|\p{Cc}]/gu, "-").replace(/^[. ]+|[. ]+$/g, ""))
    .slice(0, 55).join("");
}

async function renderPng(sheet: HTMLElement): Promise<Blob> {
  const { width, height } = sheet.getBoundingClientRect();
  const canvas = await html2canvasWithColors(sheet, {
    width: Math.round(width * 300 / 96) * 96 / 300,
    height: Math.round(height * 300 / 96) * 96 / 300,
    scale: 300 / 96,
    backgroundColor: sheet.dataset.inverted === "true" ? "#000" : "#fff",
    logging: false,
    onclone: (_doc, cloned) => {
      // Capture one cropped slip or one complete output page at its original size.
      const root = cloned.closest<HTMLElement>("#fmc-print-root")!;
      root.replaceChildren(cloned);
      root.style.display = "block";
      root.style.position = "static";
    },
  });
  try {
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Could not encode the scratch sheet")), "image/png");
    });
  } finally {
    canvas.width = canvas.height = 0;
  }
}

export async function exportSheets(
  format: ExportFormat,
  root: HTMLElement,
  sheets: readonly ExportSheet[],
  orientation: Orientation,
  batchName: string,
): Promise<void> {
  const elements = Array.from(root.querySelectorAll<HTMLElement>("[data-fmc-sheet]"));
  if (elements.length === 0 || elements.length !== sheets.length) throw new Error("No scratch sheets to export");
  const isSingle = sheets.length === 1;
  const exportTitle = isSingle ? sheets[0].title : batchName;
  const filename = `FMC-${filenamePart(exportTitle) || "scratch-sheets"}`;
  function checkAttached() {
    if (!root.isConnected) throw new Error("Scratch sheets were closed");
  }
  if (format === "pdf") {
    const { PDFDocument } = await import("pdf-lib");
    const pdf = await PDFDocument.create();
    const { width, height } = a4[orientation];
    const singleSlip = root.dataset.mode === "slip" && isSingle;
    const pages = singleSlip ? elements : Array.from(root.querySelectorAll<HTMLElement>("[data-fmc-page]"));
    pdf.setTitle(exportTitle);
    for (const element of pages) {
      checkAttached();
      const size = element.getBoundingClientRect();
      const pageSize: [number, number] = singleSlip
        ? [size.width * 72 / 96, size.height * 72 / 96]
        : [width * 72 / 25.4, height * 72 / 25.4];
      const png = await renderPng(element);
      const image = await pdf.embedPng(await png.arrayBuffer());
      const page = pdf.addPage(pageSize);
      page.drawImage(image, { x: 0, y: 0, width: pageSize[0], height: pageSize[1] });
      await image.embed();
    }
    const bytes = await pdf.save();
    checkAttached();
    saveAs(new Blob([bytes.slice().buffer], { type: "application/pdf" }), `${filename}.pdf`);
  } else {
    const files = [];
    for (const [index, element] of elements.entries()) {
      checkAttached();
      const { number, title } = sheets[index];
      const png = await renderPng(element);
      const name = isSingle ? filename : `${number}-${filenamePart(title) || "FMC"}`;
      files.push({ png, name: `${name}.png` });
    }
    checkAttached();
    for (const { png, name } of files) saveAs(png, name);
  }
}
