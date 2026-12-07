import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { PDFDocument } from "pdf-lib";

// Run against a running Next app or its static export with FMC_SCRATCH_SHEET_URL.
// Public API responses are fixtures. The page, worker, csTimer and print CSS run normally.
const url = process.env.FMC_SCRATCH_SHEET_URL ?? "http://127.0.0.1:3000/tools/fmc-scratch-sheet/";
const artifacts = process.env.FMC_ARTIFACTS ?? await mkdtemp(join(tmpdir(), "fmc-scratch-sheet-"));
await mkdir(artifacts, { recursive: true });
const { getImage } = createRequire(import.meta.url)("cstimer_module");
const scrambles = [
  "R' U' F U2 L2 F2 L' U2 R' B2 D2 U2 R2 F2 R B L' D R D' L' U R B' R' U' F",
  "R' U' F L2 D' R2 B U F2 D L' U2 B2 R F2 U' L D2 R' U' F",
  "R' U' F B2 R U2 L2 B' D2 F2 U' R2 D L' B U2 R' U' F",
];
const competition = (name, url, count = 3) => ({
  name, url, scrambles: scrambles.slice(0, count).map((scramble, index) => ({ id: 101 + index, number: index + 1, scramble })),
});
const practice = competition("Practice #14", "/practice/2018GUOZ01/14");
const daily = competition("Daily 2026-12-05", "/daily/2026-12-05", 1);
const weekly = competition("Weekly 2026-49", "/weekly/2026-49");
const league = competition("League S13 Week 5", "/league/13/week/5");
const fixtures = new Map([
  ["/profile/2018GUOZ01", { id: 682, wcaId: "2018GUOZ01" }],
  ["/profile/682", { id: 682, wcaId: "2018GUOZ01" }],
  ["/practice/practice-682-14", practice],
  ["/practice/2018GUOZ01/competitions", { created: [{ ...practice, status: 2 }], joined: [] }],
  ["/practice/682/competitions", { created: [{ ...practice, status: 2 }], joined: [] }],
  ["/league/seasons", [{ number: 13, title: "FMC League S13" }]],
  ["/league/season/13", { competitions: [{ ...league, status: 1 }, { name: "League S13 Week 6", url: "/league/13/week/6", status: 0 }] }],
  ["/league/season/13/5", league],
  ["/league/season/13/6", { name: "League S13 Week 6", scrambles: [] }],
  ["/daily/2026-12-05", daily], ["/daily/on-going", daily],
  ["/weekly/2026-49", weekly], ["/weekly/on-going", weekly],
  ["/daily/2026-12-03", { ...daily, scrambles: [{ id: 100, number: 1, scramble: "R invalid U" }] }],
]);

const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH
  ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, timezoneId: "Asia/Shanghai", colorScheme: "light" });
const page = await context.newPage();
page.setDefaultTimeout(10_000);
const pageErrors = [];
const requests = [];
const checks = [];
page.on("pageerror", error => pageErrors.push(error.message));
await context.addCookies([{ name: "fmc-test-session", value: "must-be-omitted", domain: "api.333.fm", path: "/", secure: true }]);
let releaseHeld;
const held = new Promise(resolve => { releaseHeld = resolve; });
await page.route("https://api.333.fm/**", async route => {
  const request = route.request();
  const path = new URL(request.url()).pathname;
  requests.push({ path, headers: request.headers() });
  if (path === "/daily/2026-11-30") await held;
  const data = path === "/daily/2026-11-30" ? { ...daily, name: "Delayed daily" } : fixtures.get(path);
  try {
    await route.fulfill({ status: data ? 200 : 404, contentType: "application/json", body: JSON.stringify(data ?? {}) });
  } catch (error) {
    if (!request.failure()) throw error;
  }
});

const preview = () => page.locator("[data-fmc-preview]");
const printedSheets = () => page.locator("#fmc-print-root [data-fmc-sheet]");
const printedPages = () => page.locator("#fmc-print-root [data-fmc-page]");
const importButton = () => page.getByRole("button", { name: "导入打乱", exact: true });
const printButton = () => page.getByRole("button", { name: "打印", exact: true });
const pdfButton = () => page.getByRole("button", { name: "导出 PDF", exact: true });
const imagesButton = () => page.getByRole("button", { name: "导出 PNG", exact: true });
const settingsKey = "cubing-pro:fmc-scratch-sheet:v1";

async function setSize(name, value, target = page) {
  const slider = target.getByRole("slider", { name, exact: true });
  await slider.evaluate((input, value) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, String(value));
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, value);
  assert.equal(await slider.inputValue(), String(value));
}

async function verifySheetLayout({ lines = 1, boxes = 0, inverted = false, margin, boxSize = 5, boxPosition = "below-image" } = {}) {
  const layouts = await page.locator("[data-fmc-sheet]").evaluateAll((sheets, expectedPosition) => sheets
    .filter(sheet => sheet.getBoundingClientRect().width > 0)
    .map(sheet => {
      const notation = sheet.querySelector("p");
      const diagram = sheet.querySelector("img").getBoundingClientRect();
      const title = sheet.querySelector("h3");
      const titleBounds = title.getBoundingClientRect();
      const line = notation.getBoundingClientRect();
      const textLines = Array.from(notation.children, span => span.getBoundingClientRect());
      const boxRow = sheet.querySelector("[data-fmc-writing-boxes]");
      const row = boxRow?.getBoundingClientRect();
      const cells = Array.from(boxRow?.children ?? [], cell => cell.getBoundingClientRect());
      const alignment = sheet.dataset.corner.endsWith("right") ? "right" : "left";
      const positions = row && {
        "below-notation": row.top >= line.bottom - .1 && row.bottom <= diagram.top + .1,
        "beside-image": (alignment === "left" ? row.left >= diagram.right : row.right <= diagram.left)
          && Math.abs(row.top + row.bottom - diagram.top - diagram.bottom) < .2,
        "below-image": row.top >= titleBounds.bottom - .1,
      };
      return {
        lineCount: textLines.length,
        nowrap: getComputedStyle(notation).whiteSpace === "nowrap",
        fitsWidth: textLines.every(text => text.left >= line.left - .1 && text.right <= line.right + .1),
        titleBelowDiagram: titleBounds.top >= diagram.bottom,
        notationAboveDiagram: line.bottom <= diagram.top,
        cornerAlignment: getComputedStyle(notation).textAlign === alignment && getComputedStyle(title).textAlign === alignment,
        colors: [getComputedStyle(sheet).backgroundColor, getComputedStyle(notation).color],
        margin: parseFloat(getComputedStyle(sheet).paddingLeft),
        boxCount: cells.length,
        boxSize: boxRow ? parseFloat(getComputedStyle(boxRow.firstElementChild).width) : null,
        boxesPositioned: !positions || positions[expectedPosition],
        boxesWithinContent: !row || (row.left >= line.left - .1 && row.right <= line.right + .1),
        squareBoxes: cells.every(cell => Math.abs(cell.width - cell.height) < .1),
        splitBoxes: cells.length === 4 && cells[1].left > cells[0].right && cells[2].left <= cells[1].right + .1 && cells[3].left <= cells[2].right + .1,
        connectedBoxes: cells.length === 3 && cells.slice(1).every((cell, index) => cell.left <= cells[index].right + .1),
      };
    }), boxPosition);
  assert.ok(layouts.length > 0);
  for (const { margin: actualMargin, boxSize: actualBoxSize, ...layout } of layouts) {
    assert.deepEqual(layout, {
      lineCount: lines, nowrap: true, fitsWidth: true, titleBelowDiagram: true, notationAboveDiagram: true, cornerAlignment: true,
      colors: inverted ? ["rgb(0, 0, 0)", "rgb(255, 255, 255)"] : ["rgb(255, 255, 255)", "rgb(17, 17, 17)"],
      boxCount: boxes, boxesPositioned: true, boxesWithinContent: true,
      squareBoxes: true, splitBoxes: boxes === 4, connectedBoxes: boxes === 3,
    });
    if (margin !== undefined) assert.ok(Math.abs(actualMargin - margin * 96 / 25.4) < .1);
    if (boxes > 0) assert.ok(Math.abs(actualBoxSize - boxSize * 96 / 25.4) < .1);
  }
}

async function check(name, run) {
  await run();
  checks.push(name);
  console.log(`PASS ${name}`);
}

async function waitTitle(title) {
  await page.waitForFunction(title => document.querySelector("[data-fmc-preview] h3")?.textContent === title, title);
}

async function importFinished() {
  await page.waitForFunction(() => Array.from(document.querySelectorAll("button"))
    .find(button => button.textContent === "导入打乱")?.disabled === false);
}

async function importLink(link, title) {
  await page.getByRole("radio", { name: "粘贴链接", exact: true }).check();
  await page.getByLabel("333.fm 详情页链接").fill(link);
  await importButton().click();
  if (title) await waitTitle(title);
}

async function verifyDiagrams() {
  const sheets = await printedSheets().evaluateAll(sheets => sheets.map(sheet => ({
    scramble: sheet.querySelector("[data-fmc-notation]").textContent,
    image: sheet.querySelector("img").getAttribute("src"),
  })));
  for (const sheet of sheets) {
    const actual = decodeURIComponent(sheet.image.slice(sheet.image.indexOf(",") + 1));
    assert.equal(actual, getImage(sheet.scramble, "333fm"));
    assert.equal((actual.match(/<polygon /g) ?? []).length, 54);
  }
}

async function exportPdf(name, count, orientation, layout) {
  await page.emulateMedia({ media: "print" });
  await verifySheetLayout(layout);
  await page.evaluate(async () => {
    await Promise.all([document.fonts.ready, ...Array.from(document.querySelectorAll("#fmc-print-root img"), image => image.decode())]);
  });
  const pdf = await page.pdf({ path: join(artifacts, `${name}.pdf`), format: "A4", preferCSSPageSize: true, printBackground: true });
  const source = pdf.toString("latin1");
  assert.equal((source.match(/\/Type\s*\/Page\b/g) ?? []).length, count, name);
  const boxes = [...source.matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g)];
  assert.equal(boxes.length, count);
  for (const [, width, height] of boxes) {
    assert.ok(Math.abs(+width - (orientation === "landscape" ? 841.89 : 595.28)) < 1);
    assert.ok(Math.abs(+height - (orientation === "landscape" ? 595.28 : 841.89)) < 1);
  }
  await page.emulateMedia({ media: "screen" });
}

async function downloadFiles(button, count = 1) {
  const files = [];
  await Promise.all([
    page.waitForEvent("download", file => {
      files.push(file);
      return files.length === count;
    }),
    button.click(),
  ]);
  return Promise.all(files.map(async file => {
    const filename = file.suggestedFilename();
    const path = join(artifacts, filename);
    await file.saveAs(path);
    return { filename, bytes: await readFile(path) };
  }));
}

async function verifyPngDownloads(numbers) {
  const files = await downloadFiles(imagesButton(), numbers.length);
  assert.deepEqual(files.map(file => file.filename).sort(), numbers.map(number => `${number}-2018GUOZ01练习14-${number}.png`));
  for (const file of files) checkPng(file.bytes, "portrait");
}

function checkPng(bytes, orientation) {
  const png = Buffer.from(bytes);
  assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  const expected = orientation === "portrait" ? [2480, 3508] : [3508, 2480];
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], expected);
}

try {
  assert.equal((await page.goto(url, { waitUntil: "networkidle" })).status(), 200);
  await check("static route loads with landscape and top-left defaults", async () => {
    assert.equal(await page.getByRole("heading", { level: 1 }).innerText(), "最少步草稿纸");
    assert.equal(await page.getByRole("radio", { name: "A4 草稿纸", exact: true }).isChecked(), true);
    assert.equal(await page.getByRole("radio", { name: "横向", exact: true }).isChecked(), true);
    assert.equal(await page.getByRole("radio", { name: "左上", exact: true }).isChecked(), true);
    assert.equal(await printButton().isDisabled(), true);
    assert.equal(await pdfButton().isDisabled(), true);
    assert.equal(await imagesButton().isDisabled(), true);
    assert.equal(await page.getByRole("slider", { name: "打乱字号", exact: true }).inputValue(), "10.5");
    assert.equal(await page.getByRole("checkbox", { name: "打乱字体加粗", exact: true }).isChecked(), false);
    assert.equal(await page.getByRole("slider", { name: "名称字号", exact: true }).inputValue(), "10");
    assert.equal(await page.getByRole("slider", { name: "打乱图宽度", exact: true }).inputValue(), "42");
    assert.equal(await page.getByRole("slider", { name: "页边距", exact: true }).inputValue(), "6");
    assert.equal(await page.getByRole("radio", { name: "1 行", exact: true }).isChecked(), true);
    assert.equal(await page.getByRole("radio", { name: "无", exact: true }).isChecked(), true);
    assert.equal(await page.getByRole("checkbox", { name: "反色（黑底白字）", exact: true }).isChecked(), false);
  });

  await check("the tools menu links to the scratch-sheet page", async () => {
    await page.locator('[id="menu:app-header-nav-tools:trigger"]').click();
    const link = page.getByRole("menuitem", { name: "最少步草稿纸", exact: true });
    assert.match(await link.getAttribute("href"), /^\/tools\/fmc-scratch-sheet\/?$/);
    await link.click();
    await page.getByRole("heading", { level: 1, name: "最少步草稿纸", exact: true }).waitFor();
  });

  await check("desktop source spans both columns and paper settings scroll independently", async () => {
    const source = page.getByRole("region", { name: "打乱来源", exact: true });
    const settings = page.getByRole("region", { name: "纸张设置", exact: true });
    const printPreview = page.getByRole("region", { name: "打印预览", exact: true });
    const [sourceBounds, settingsBounds, previewBounds] = await Promise.all([
      source.boundingBox(), settings.boundingBox(), printPreview.boundingBox(),
    ]);
    assert.ok(sourceBounds.y + sourceBounds.height < settingsBounds.y);
    assert.ok(Math.abs(sourceBounds.x - settingsBounds.x) < 1);
    assert.ok(Math.abs(sourceBounds.x + sourceBounds.width - previewBounds.x - previewBounds.width) < 1);
    assert.ok(settingsBounds.x + settingsBounds.width < previewBounds.x);
    assert.ok(Math.abs(settingsBounds.y - previewBounds.y) < 1);

    await settings.getByRole("radio", { name: "4 格", exact: true }).check();
    assert.equal((await settings.boundingBox()).height, settingsBounds.height);
    const scrollArea = settings.getByRole("group", { name: "纸张设置", exact: true });
    const heading = settings.getByRole("heading", { name: "纸张设置", exact: true });
    await scrollArea.focus();
    const headingTop = (await heading.boundingBox()).y;
    const previewTop = (await printPreview.boundingBox()).y;
    await scrollArea.press("End");
    await page.waitForFunction(() => {
      const area = document.activeElement;
      return area.scrollTop > 0 && area.scrollHeight - area.clientHeight - area.scrollTop <= 1;
    });
    assert.equal((await heading.boundingBox()).y, headingTop);
    assert.equal((await printPreview.boundingBox()).y, previewTop);
    await settings.getByRole("radio", { name: "无", exact: true }).check();
  });

  await check("practice URL imports three matching diagrams with original names", async () => {
    await importLink("https://333.fm/practice/2018GUOZ01/14", "2018GUOZ01练习14-1");
    assert.deepEqual(await printedSheets().locator("h3").allTextContents(), ["2018GUOZ01练习14-1", "2018GUOZ01练习14-2", "2018GUOZ01练习14-3"]);
    assert.equal(await preview().locator("p").innerText(), scrambles[0]);
    await verifyDiagrams();
    await verifySheetLayout();
    await page.screenshot({ path: join(artifacts, "desktop.png"), fullPage: true });
  });

  await check("bold scrambles fit one line in the preview and every printed sheet", async () => {
    await setSize("打乱字号", 18);
    await page.getByRole("radio", { name: "竖向", exact: true }).check();
    const boldOption = page.getByRole("checkbox", { name: "打乱字体加粗", exact: true });
    for (const bold of [true, false, true]) {
      await boldOption.setChecked(bold);
      const weights = await page.locator("[data-fmc-sheet] p").evaluateAll(lines => lines.map(line => getComputedStyle(line).fontWeight));
      assert.deepEqual(weights, Array(4).fill(bold ? "700" : "400"));
      await verifySheetLayout();
    }
    await exportPdf("portrait-bold-scrambles", 3, "portrait");
    await page.screenshot({ path: join(artifacts, "bold-scrambles.png"), fullPage: true });
  });

  await check("content sizes adjust independently and long scrambles fit one line at both size extremes", async () => {
    await setSize("打乱字号", 18);
    await setSize("名称字号", 20);
    await setSize("打乱图宽度", 70);
    await page.getByRole("radio", { name: "竖向", exact: true }).check();
    await page.getByRole("radio", { name: "右下", exact: true }).check();
    const sizes = await preview().evaluate(preview => ({
      diagram: parseFloat(getComputedStyle(preview.querySelector("img")).width),
      name: parseFloat(getComputedStyle(preview.querySelector("h3")).fontSize),
      scramble: parseFloat(getComputedStyle(preview.querySelector("p")).fontSize),
    }));
    assert.ok(Math.abs(sizes.diagram - 70 * 96 / 25.4) < .1);
    assert.ok(Math.abs(sizes.name - 20 * 96 / 72) < .1);
    assert.ok(sizes.scramble > 0 && sizes.scramble < 18 * 96 / 72);
    assert.equal(await printedSheets().first().locator("p").getAttribute("style"), await preview().locator("p").getAttribute("style"));
    await exportPdf("portrait-largest-sizes", 3, "portrait");
    await page.getByRole("checkbox", { name: "打乱字体加粗", exact: true }).uncheck();
    await setSize("打乱字号", 7);
    await setSize("名称字号", 6);
    await setSize("打乱图宽度", 24);
    await page.getByRole("radio", { name: "横向", exact: true }).check();
    await page.getByRole("radio", { name: "左上", exact: true }).check();
    await exportPdf("landscape-smallest-sizes", 3, "landscape");
  });

  await check("the browser restores paper position, bold text and all content sizes after reloading", async () => {
    await setSize("打乱字号", 13.5);
    await setSize("名称字号", 9);
    await setSize("打乱图宽度", 51);
    await page.getByRole("radio", { name: "竖向", exact: true }).check();
    await page.getByRole("radio", { name: "右下", exact: true }).check();
    await page.getByRole("checkbox", { name: "打乱字体加粗", exact: true }).check();
    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), settingsKey);
    assert.deepEqual(saved, {
      mode: "a4", orientation: "portrait", corner: "bottom-right", notationFontSize: 13.5, notationBold: true,
      titleFontSize: 9, diagramWidth: 51, margin: 6, inverted: false, writingBoxes: 0, notationLines: 1,
      writingBoxSize: 5, writingBoxPosition: "below-image",
    });
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await page.getByRole("radio", { name: "竖向", exact: true }).isChecked(), true);
    assert.equal(await page.getByRole("radio", { name: "右下", exact: true }).isChecked(), true);
    assert.equal(await page.getByRole("slider", { name: "打乱字号", exact: true }).inputValue(), "13.5");
    assert.equal(await page.getByRole("slider", { name: "名称字号", exact: true }).inputValue(), "9");
    assert.equal(await page.getByRole("slider", { name: "打乱图宽度", exact: true }).inputValue(), "51");
    assert.equal(await page.getByRole("checkbox", { name: "打乱字体加粗", exact: true }).isChecked(), true);
    await importLink("https://333.fm/practice/2018GUOZ01/14", "2018GUOZ01练习14-1");
    assert.equal(await preview().locator("p").evaluate(line => getComputedStyle(line).fontWeight), "700");
    await verifySheetLayout();
    await page.getByRole("checkbox", { name: "打乱字体加粗", exact: true }).uncheck();
    await setSize("打乱字号", 10.5);
    await setSize("名称字号", 10);
    await setSize("打乱图宽度", 42);
    await page.getByRole("radio", { name: "横向", exact: true }).check();
    await page.getByRole("radio", { name: "左上", exact: true }).check();
  });

  await check("all eight orientation and corner combinations print exactly three A4 pages", async () => {
    for (const [orientation, orientationLabel] of [["landscape", "横向"], ["portrait", "竖向"]]) {
      await page.getByRole("radio", { name: orientationLabel, exact: true }).check();
      for (const [corner, cornerLabel] of [["top-left", "左上"], ["top-right", "右上"], ["bottom-left", "左下"], ["bottom-right", "右下"]]) {
        await page.getByRole("radio", { name: cornerLabel, exact: true }).check();
        const screenContent = await preview().locator("[data-fmc-sheet-content]").innerHTML();
        assert.equal(await printedSheets().first().locator("[data-fmc-sheet-content]").innerHTML(), screenContent);
        await page.emulateMedia({ media: "print" });
        const edges = await printedSheets().first().evaluate(sheet => {
          const paper = sheet.getBoundingClientRect();
          const content = sheet.querySelector("[data-fmc-sheet-content]").getBoundingClientRect();
          return { left: content.left - paper.left, right: paper.right - content.right, top: content.top - paper.top, bottom: paper.bottom - content.bottom };
        });
        assert.ok(Math.abs(edges[corner.endsWith("right") ? "right" : "left"] - 6 * 96 / 25.4) < .1);
        assert.ok(Math.abs(edges[corner.startsWith("bottom") ? "bottom" : "top"] - 6 * 96 / 25.4) < .1);
        await exportPdf(`${orientation}-${corner}-3`, 3, orientation);
        await page.emulateMedia({ media: "screen" });
      }
    }
  });

  await check("an empty box after the sheets does not add a blank page", async () => {
    // A trailing empty block can leave a named page and start a page in the printer's default orientation.
    const trailingBox = await page.addStyleTag({
      content: '@media print { body::after { content: ""; display: block; } }',
    });
    try {
      for (const [orientation, label] of [["landscape", "横向"], ["portrait", "竖向"]]) {
        await page.getByRole("radio", { name: label, exact: true }).check();
        await exportPdf(`${orientation}-no-trailing-page`, 3, orientation);
      }
    } finally {
      await trailingBox.evaluate(style => style.remove());
    }
  });

  await check("printer margins leave exactly one page per selected scramble in both orientations", async () => {
    const margins = await page.addStyleTag({
      content: "@page fmc-landscape { margin: 6mm; } @page fmc-portrait { margin: 6mm; }",
    });
    await setSize("打乱字号", 18);
    await page.getByRole("checkbox", { name: "打乱字体加粗", exact: true }).check();
    for (const [orientation, label] of [["landscape", "横向"], ["portrait", "竖向"]]) {
      await page.getByRole("radio", { name: label, exact: true }).check();
      await exportPdf(`${orientation}-printer-margins`, 3, orientation);
    }
    await margins.evaluate(style => style.remove());
    await page.getByRole("checkbox", { name: "打乱字体加粗", exact: true }).uncheck();
    await setSize("打乱字号", 10.5);
  });

  await check("layout options persist and work for every selected sheet in print and downloads", async () => {
    await page.getByRole("radio", { name: "3 格", exact: true }).check();
    assert.equal(await page.getByRole("radio", { name: "图片下方", exact: true }).isChecked(), true);
    assert.equal(await page.getByRole("slider", { name: "格子边长", exact: true }).inputValue(), "5");
    await verifySheetLayout({ boxes: 3 });
    await page.getByRole("radio", { name: "打乱下方", exact: true }).check();
    await setSize("格子边长", 3);
    await verifySheetLayout({ boxes: 3, boxSize: 3, boxPosition: "below-notation" });
    await page.getByRole("radio", { name: "4 格", exact: true }).check();
    await page.getByRole("radio", { name: "图片旁边", exact: true }).check();
    await setSize("格子边长", 15);
    await page.getByRole("radio", { name: "2 行", exact: true }).check();
    await page.getByRole("checkbox", { name: "反色（黑底白字）", exact: true }).check();
    await setSize("页边距", 4);
    await setSize("打乱字号", 18);
    const layout = { lines: 2, boxes: 4, boxSize: 15, boxPosition: "beside-image", inverted: true, margin: 4 };
    await verifySheetLayout(layout);
    assert.equal((await preview().locator("[data-fmc-notation] span").allTextContents()).join(" "), scrambles[0]);
    await page.screenshot({ path: join(artifacts, "inverted-preview.png"), fullPage: true });
    await exportPdf("portrait-inverted-print", 3, "portrait", layout);

    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await page.getByRole("radio", { name: "4 格", exact: true }).isChecked(), true);
    assert.equal(await page.getByRole("radio", { name: "图片旁边", exact: true }).isChecked(), true);
    assert.equal(await page.getByRole("slider", { name: "格子边长", exact: true }).inputValue(), "15");
    assert.equal(await page.getByRole("radio", { name: "2 行", exact: true }).isChecked(), true);
    assert.equal(await page.getByRole("checkbox", { name: "反色（黑底白字）", exact: true }).isChecked(), true);
    assert.equal(await page.getByRole("slider", { name: "页边距", exact: true }).inputValue(), "4");
    await importLink("https://333.fm/practice/2018GUOZ01/14", "2018GUOZ01练习14-1");
    await verifySheetLayout(layout);

    await verifyPngDownloads([1, 2, 3]);
    await page.getByRole("checkbox", { name: "选中打乱 2", exact: true }).uncheck();
    await verifyPngDownloads([1, 3]);
    const [pdfFile] = await downloadFiles(pdfButton());
    assert.match(pdfFile.filename, /\.pdf$/);
    const pdf = await PDFDocument.load(pdfFile.bytes);
    assert.equal(pdf.getPageCount(), 2);
    for (const sheet of pdf.getPages()) {
      assert.ok(Math.abs(sheet.getWidth() - 210 * 72 / 25.4) < .01);
      assert.ok(Math.abs(sheet.getHeight() - 297 * 72 / 25.4) < .01);
    }

    await page.getByRole("radio", { name: "横向", exact: true }).check();
    await page.getByRole("radio", { name: "左上", exact: true }).check();
    await page.getByRole("checkbox", { name: "反色（黑底白字）", exact: true }).uncheck();
    await page.getByRole("radio", { name: "3 格", exact: true }).check();
    await setSize("页边距", 0);
    await verifySheetLayout({ lines: 2, boxes: 3, boxSize: 15, boxPosition: "beside-image", margin: 0 });
    await page.getByRole("checkbox", { name: "选中打乱 1", exact: true }).uncheck();
    const [png] = await downloadFiles(imagesButton());
    assert.equal(png.filename, "FMC-2018GUOZ01练习14-3.png");
    checkPng(png.bytes, "landscape");

    await page.getByRole("radio", { name: "竖向", exact: true }).check();
    await page.getByRole("radio", { name: "右下", exact: true }).check();
    await page.getByRole("radio", { name: "1 行", exact: true }).check();
    await page.getByRole("radio", { name: "无", exact: true }).check();
    assert.equal(await page.getByRole("slider", { name: "格子边长", exact: true }).count(), 0);
    await page.getByRole("radio", { name: "3 格", exact: true }).check();
    assert.equal(await page.getByRole("radio", { name: "图片旁边", exact: true }).isChecked(), true);
    assert.equal(await page.getByRole("slider", { name: "格子边长", exact: true }).inputValue(), "15");
    await page.getByRole("radio", { name: "无", exact: true }).check();
    await setSize("页边距", 6);
    await setSize("打乱字号", 10.5);
    await page.getByRole("button", { name: "全选", exact: true }).click();
  });

  await check("batch selection preserves numbers and supports zero, one and two pages", async () => {
    await page.getByRole("checkbox", { name: "选中打乱 2", exact: true }).uncheck();
    assert.deepEqual(await printedSheets().locator("h3").allTextContents(), ["2018GUOZ01练习14-1", "2018GUOZ01练习14-3"]);
    await exportPdf("portrait-subset-1-3", 2, "portrait");
    await page.getByRole("button", { name: "打乱 3", exact: true }).click();
    await waitTitle("2018GUOZ01练习14-3");
    await page.getByRole("checkbox", { name: "选中打乱 1", exact: true }).uncheck();
    await exportPdf("portrait-single-3", 1, "portrait");
    await page.getByRole("checkbox", { name: "选中打乱 3", exact: true }).uncheck();
    assert.equal(await printButton().isDisabled(), true);
    assert.equal(await pdfButton().isDisabled(), true);
    assert.equal(await imagesButton().isDisabled(), true);
    assert.equal(await printedSheets().count(), 0);
    await page.getByRole("button", { name: "全选", exact: true }).click();
    assert.equal(await printedSheets().count(), 3);
    await page.getByRole("button", { name: "取消全选", exact: true }).click();
    assert.equal(await printedSheets().count(), 0);
    await page.getByRole("button", { name: "全选", exact: true }).click();
  });

  await check("compact slips crop the preview and individual PNGs while batching print and PDF with cutting lines", async () => {
    await page.getByRole("radio", { name: "小纸条", exact: true }).check();
    await page.getByRole("radio", { name: "左上", exact: true }).check();
    await page.getByRole("radio", { name: "2 行", exact: true }).check();
    await page.getByRole("radio", { name: "4 格", exact: true }).check();
    await page.getByRole("radio", { name: "图片旁边", exact: true }).check();
    await setSize("格子边长", 15);
    await page.getByRole("button", { name: "打乱 1", exact: true }).click();
    await page.waitForFunction(() => document.querySelectorAll("#fmc-print-root [data-fmc-page]").length === 1
      && document.querySelectorAll("#fmc-print-root [data-fmc-cut-line]").length === 2);
    await page.waitForFunction(() => {
      const preview = document.querySelector("[data-fmc-preview]")?.getBoundingClientRect();
      const sheet = document.querySelector("#fmc-print-root [data-fmc-sheet]")?.getBoundingClientRect();
      return preview && sheet && Math.abs(preview.height / preview.width - sheet.height / sheet.width) < .01;
    });
    const layout = { lines: 2, boxes: 4, boxSize: 15, boxPosition: "beside-image", margin: 6 };
    await verifySheetLayout(layout);
    const sizes = await printedSheets().evaluateAll(sheets => sheets.map(sheet => {
      const { width, height } = sheet.getBoundingClientRect();
      return { width, height };
    }));
    for (const size of sizes) {
      // The diagram and boxes govern the width when the scramble is split across two lines.
      assert.ok(Math.abs(size.width - (12 + 42 + 2.5 + 4 * 15 + 2 - 2 * .3) * 96 / 25.4) < .2);
      assert.ok(size.height < 70 * 96 / 25.4);
    }
    const previewSize = await preview().boundingBox();
    assert.ok(Math.abs(previewSize.height / previewSize.width - sizes[0].height / sizes[0].width) < .01);
    const cuttingLines = await page.locator("#fmc-print-root [data-fmc-cut-line]").evaluateAll(lines => lines.map(line => getComputedStyle(line, "::before").borderTopStyle));
    assert.deepEqual(cuttingLines, ["dashed", "dashed"]);
    await preview().screenshot({ path: join(artifacts, "compact-slip-preview.png") });
    await exportPdf("compact-batch-print", 1, "portrait", layout);
    const files = await downloadFiles(imagesButton(), 3);
    assert.deepEqual(files.map(file => file.filename).sort(), [1, 2, 3].map(number => `${number}-2018GUOZ01练习14-${number}.png`));
    for (const file of files) {
      const size = sizes[Number(file.filename[0]) - 1];
      assert.deepEqual([file.bytes.readUInt32BE(16), file.bytes.readUInt32BE(20)],
        [Math.round(size.width * 300 / 96), Math.round(size.height * 300 / 96)]);
    }
    const [batchPdf] = await downloadFiles(pdfButton());
    await writeFile(join(artifacts, "compact-batch-export.pdf"), batchPdf.bytes);
    const pdf = await PDFDocument.load(batchPdf.bytes);
    assert.equal(pdf.getPageCount(), 1);
    assert.ok(Math.abs(pdf.getPage(0).getWidth() - 210 * 72 / 25.4) < .01);
    assert.ok(Math.abs(pdf.getPage(0).getHeight() - 297 * 72 / 25.4) < .01);

    await page.getByRole("checkbox", { name: "选中打乱 2", exact: true }).uncheck();
    await page.getByRole("checkbox", { name: "选中打乱 1", exact: true }).uncheck();
    assert.equal(await page.locator("#fmc-print-root [data-fmc-cut-line]").count(), 0);
    const [singlePdf] = await downloadFiles(pdfButton());
    const single = await PDFDocument.load(singlePdf.bytes);
    assert.equal(single.getPageCount(), 1);
    assert.ok(Math.abs(single.getPage(0).getWidth() - sizes[2].width * 72 / 96) < .01);
    assert.ok(Math.abs(single.getPage(0).getHeight() - sizes[2].height * 72 / 96) < .01);
    const [png] = await downloadFiles(imagesButton());
    assert.equal(png.filename, "FMC-2018GUOZ01练习14-3.png");
    assert.equal(png.bytes.readUInt32BE(20), Math.round(sizes[2].height * 300 / 96));

    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await page.getByRole("radio", { name: "小纸条", exact: true }).isChecked(), true);
    await importLink("https://333.fm/practice/2018GUOZ01/14", "2018GUOZ01练习14-1");
    await page.waitForFunction(() => document.querySelectorAll("#fmc-print-root [data-fmc-cut-line]").length === 2);
  });

  await check("large inverted slips paginate whole rows without trailing blank pages or separators at page boundaries", async () => {
    await page.getByRole("radio", { name: "横向", exact: true }).check();
    await page.getByRole("radio", { name: "右下", exact: true }).check();
    await page.getByRole("radio", { name: "4 格", exact: true }).check();
    await page.getByRole("radio", { name: "图片下方", exact: true }).check();
    await setSize("格子边长", 9);
    await page.getByRole("radio", { name: "2 行", exact: true }).check();
    await page.getByRole("checkbox", { name: "反色（黑底白字）", exact: true }).check();
    await page.getByRole("checkbox", { name: "打乱字体加粗", exact: true }).check();
    await setSize("页边距", 25);
    await setSize("打乱字号", 18);
    await setSize("名称字号", 20);
    await setSize("打乱图宽度", 70);
    await page.waitForFunction(() => document.querySelectorAll("#fmc-print-root [data-fmc-page]").length === 3);
    assert.equal(await page.locator("#fmc-print-root [data-fmc-cut-line]").count(), 0);
    const layout = { lines: 2, boxes: 4, boxSize: 9, inverted: true, margin: 25 };
    await exportPdf("compact-large-landscape", 3, "landscape", layout);

    await page.getByRole("radio", { name: "竖向", exact: true }).check();
    await page.waitForFunction(() => document.querySelectorAll("#fmc-print-root [data-fmc-page]").length === 2);
    assert.deepEqual(await printedPages().evaluateAll(pages => pages.map(page => page.querySelectorAll("[data-fmc-sheet]").length)), [2, 1]);
    assert.equal(await page.locator("#fmc-print-root [data-fmc-cut-line]").count(), 1);
    const overflow = await printedPages().evaluateAll(pages => pages.some(page => Array.from(page.querySelectorAll("[data-fmc-sheet]"))
      .some(sheet => sheet.getBoundingClientRect().top < page.getBoundingClientRect().top - .1
        || sheet.getBoundingClientRect().bottom > page.getBoundingClientRect().bottom + .1)));
    assert.equal(overflow, false);
    await exportPdf("compact-large-portrait", 2, "portrait", layout);
    const [file] = await downloadFiles(pdfButton());
    await writeFile(join(artifacts, "compact-large-export.pdf"), file.bytes);
    assert.equal((await PDFDocument.load(file.bytes)).getPageCount(), 2);

    await page.getByRole("radio", { name: "A4 草稿纸", exact: true }).check();
    await page.getByRole("radio", { name: "无", exact: true }).check();
    await page.getByRole("radio", { name: "1 行", exact: true }).check();
    await page.getByRole("checkbox", { name: "反色（黑底白字）", exact: true }).uncheck();
    await page.getByRole("checkbox", { name: "打乱字体加粗", exact: true }).uncheck();
    await setSize("页边距", 6);
    await setSize("打乱字号", 10.5);
    await setSize("名称字号", 10);
    await setSize("打乱图宽度", 42);
    await exportPdf("a4-after-compact", 3, "portrait");
  });

  await check("exam sheets reuse each title and print or download one portrait page per selection", async () => {
    await page.getByRole("radio", { name: "横向", exact: true }).check();
    const title = await preview().locator("h3").innerText();
    await page.getByRole("radio", { name: "A4 试卷", exact: true }).check();
    assert.equal(await preview().getAttribute("data-orientation"), "portrait");
    assert.equal(await preview().locator("h3").innerText(), title);
    assert.equal(await page.getByRole("slider", { name: "页边距", exact: true }).count(), 0);
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key))?.mode === "exam", settingsKey);

    await page.getByRole("button", { name: "打乱 3", exact: true }).click();
    await waitTitle("2018GUOZ01练习14-3");
    await page.getByRole("checkbox", { name: "选中打乱 2", exact: true }).uncheck();
    assert.deepEqual(await printedSheets().locator("h3").allTextContents(), ["2018GUOZ01练习14-1", "2018GUOZ01练习14-3"]);
    assert.deepEqual(await printedSheets().locator("[data-fmc-notation]").allTextContents(), [scrambles[0], scrambles[2]]);
    assert.equal(await printedPages().count(), 2);
    await verifyDiagrams();
    const slots = await printedSheets().locator("[data-fmc-exam-answers]").evaluateAll(grids => grids.map(grid => {
      const bars = [...grid.children].map(bar => bar.getBoundingClientRect());
      return [bars.length, new Set(bars.map(bar => bar.x)).size, new Set(bars.map(bar => bar.y)).size];
    }));
    assert.deepEqual(slots, [[80, 10, 8], [80, 10, 8]]);
    await preview().screenshot({ path: join(artifacts, "exam-preview.png") });

    await page.emulateMedia({ media: "print" });
    const nativePdf = await page.pdf({ path: join(artifacts, "exam-print.pdf"), preferCSSPageSize: true, printBackground: true });
    await page.emulateMedia({ media: "screen" });
    const [file] = await downloadFiles(pdfButton());
    await writeFile(join(artifacts, "exam-export.pdf"), file.bytes);
    for (const bytes of [nativePdf, file.bytes]) {
      const pdf = await PDFDocument.load(bytes);
      assert.equal(pdf.getPageCount(), 2);
      for (const sheet of pdf.getPages()) {
        assert.ok(Math.abs(sheet.getWidth() - 210 * 72 / 25.4) < 1);
        assert.ok(Math.abs(sheet.getHeight() - 297 * 72 / 25.4) < 1);
      }
    }

    await page.getByRole("checkbox", { name: "选中打乱 1", exact: true }).uncheck();
    const [png] = await downloadFiles(imagesButton());
    assert.equal(png.filename, "FMC-2018GUOZ01练习14-3.png");
    checkPng(png.bytes, "portrait");
    await page.getByRole("button", { name: "全选", exact: true }).click();
    await page.getByRole("radio", { name: "A4 草稿纸", exact: true }).check();
    assert.equal(await page.getByRole("radio", { name: "横向", exact: true }).isChecked(), true);
    await page.getByRole("radio", { name: "竖向", exact: true }).check();
  });

  await check("printing waits for image decoding and recovers from preparation failure", async () => {
    await page.evaluate(() => {
      const originalDecode = HTMLImageElement.prototype.decode;
      window.fmcPrintCalls = [];
      window.print = () => window.fmcPrintCalls.push(Array.from(document.querySelectorAll("#fmc-print-root h3"), heading => heading.textContent));
      const ready = new Promise(resolve => { window.finishFmcDecode = resolve; });
      HTMLImageElement.prototype.decode = function () { return originalDecode.call(this).then(() => ready); };
      window.restoreFmcDecode = () => { HTMLImageElement.prototype.decode = originalDecode; };
    });
    await printButton().click();
    assert.equal(await printButton().isDisabled(), true);
    assert.equal(await page.evaluate(() => window.fmcPrintCalls.length), 0);
    await page.evaluate(() => window.finishFmcDecode());
    await page.waitForFunction(() => window.fmcPrintCalls.length === 1);
    assert.equal((await page.evaluate(() => window.fmcPrintCalls[0])).length, 3);
    await page.evaluate(() => {
      HTMLImageElement.prototype.decode = () => Promise.reject(new Error("test decode failure"));
    });
    await printButton().click();
    await page.getByText("无法准备打印，请重试。", { exact: true }).waitFor();
    await page.evaluate(() => window.restoreFmcDecode());
    await printButton().click();
    await page.waitForFunction(() => window.fmcPrintCalls.length === 2);
  });

  await check("practice form supports numeric and case-insensitive WCA IDs", async () => {
    await page.getByRole("radio", { name: "练习本", exact: true }).check();
    for (const id of ["682", "2018guoz01"]) {
      await page.getByLabel("WCA ID 或 333.fm 数字 ID").fill(id);
      await page.getByRole("button", { name: "查找练习本", exact: true }).click();
      await page.getByLabel("选择练习").waitFor();
      await importButton().click();
      await waitTitle("2018GUOZ01练习14-1");
      await importFinished();
    }
  });

  await check("league selectors import the ongoing week and preserve the batch on unpublished weeks", async () => {
    await page.getByRole("radio", { name: "联赛", exact: true }).check();
    await page.getByLabel("联赛周次").waitFor();
    assert.equal(await page.getByLabel("联赛周次").inputValue(), "https://333.fm/league/13/week/5");
    await importButton().click();
    await waitTitle("League S13 Week 5 · #1");
    await page.getByLabel("联赛周次").selectOption("https://333.fm/league/13/week/6");
    await importButton().click();
    await page.getByText("打乱尚未公布。", { exact: true }).waitFor();
    await waitTitle("League S13 Week 5 · #1");
    assert.equal(await printedSheets().count(), 3);
  });

  await check("daily and weekly forms and current shortcuts preserve event names", async () => {
    await page.getByRole("radio", { name: "日赛", exact: true }).check();
    await page.getByLabel("比赛日期").fill("2026-12-05");
    await importButton().click();
    await waitTitle("Daily 2026-12-05");
    assert.equal(await printedSheets().count(), 1);
    await Promise.all([
      page.waitForResponse("https://api.333.fm/daily/on-going"),
      page.getByRole("button", { name: "导入当前日赛", exact: true }).click(),
    ]);
    await importFinished();
    await page.getByRole("radio", { name: "周赛", exact: true }).check();
    await page.getByLabel("年份", { exact: true }).fill("2026");
    await page.getByLabel("周次", { exact: true }).fill("49");
    await importButton().click();
    await waitTitle("Weekly 2026-49 · #1");
    await Promise.all([
      page.waitForResponse("https://api.333.fm/weekly/on-going"),
      page.getByRole("button", { name: "导入当前周赛", exact: true }).click(),
    ]);
    await importFinished();
    assert.equal(await printedSheets().count(), 3);
  });

  await check("failed links, requests and diagrams preserve the last successful batch", async () => {
    for (const [link, message] of [
      ["https://example.com/daily/2026-12-05", "请填写 333.fm 的练习、联赛、日赛或周赛详情页链接。"],
      ["https://333.fm/daily/2026-12-02", "333.fm 上没有找到对应的练习或比赛。"],
      ["https://333.fm/daily/2026-12-03", "无法读取 333.fm 返回的数据或打乱。"],
    ]) {
      await importLink(link);
      await page.getByText(message, { exact: true }).waitFor();
      await waitTitle("Weekly 2026-49 · #1");
      assert.equal(await printedSheets().count(), 3);
    }
  });

  await check("editing a pending source cancels it and delayed responses cannot overwrite a newer import", async () => {
    await Promise.all([
      page.waitForRequest("https://api.333.fm/daily/2026-11-30"),
      importLink("https://333.fm/daily/2026-11-30"),
    ]);
    assert.equal(await printButton().isDisabled(), true);
    await importLink("https://333.fm/practice/2018GUOZ01/14", "2018GUOZ01练习14-1");
    releaseHeld();
    await page.waitForTimeout(150);
    await waitTitle("2018GUOZ01练习14-1");
    assert.equal(await printedSheets().count(), 3);
  });

  await check("random 333fm generation produces a matching local unfolded cube", async () => {
    await page.getByRole("radio", { name: "随机打乱", exact: true }).check();
    await page.getByRole("button", { name: "生成随机打乱", exact: true }).click();
    await page.waitForFunction(() => document.querySelector("[data-fmc-preview] h3")?.textContent?.startsWith("csTimer 333fm"));
    assert.equal(await printedSheets().count(), 1);
    const scramble = await preview().locator("p").innerText();
    assert.match(scramble, /^R' U' F .* R' U' F$/);
    await verifyDiagrams();
  });

  await check("mobile preview and seven locales remain usable", async () => {
    const headings = {
      "zh-CN": "最少步草稿纸", "en-US": "FMC scratch sheets", ja: "最少手数の下書き用紙",
      "yue-Hant-HK": "最少步草稿紙", ko: "최소 회전 연습지", fr: "Feuilles de brouillon FMC", es: "Hojas de borrador FMC",
    };
    await page.getByRole("radio", { name: "小纸条", exact: true }).check();
    await page.getByRole("radio", { name: "3 格", exact: true }).check();
    await page.getByRole("radio", { name: "图片旁边", exact: true }).check();
    await page.setViewportSize({ width: 375, height: 812 });
    const [source, settings, printPreview] = await Promise.all(["打乱来源", "纸张设置", "打印预览"].map(name =>
      page.getByRole("region", { name, exact: true }).boundingBox()));
    assert.ok(source.y + source.height < settings.y && settings.y + settings.height < printPreview.y);
    assert.equal(source.width, settings.width);
    assert.equal(settings.width, printPreview.width);
    await page.getByRole("radio", { name: "A4 试卷", exact: true }).check();
    for (const [locale, title] of Object.entries(headings)) {
      await page.evaluate(locale => {
        localStorage.setItem("cubing_pro_locale", locale);
        dispatchEvent(new StorageEvent("storage", { key: "cubing_pro_locale" }));
      }, locale);
      await page.waitForFunction(locale => document.documentElement.lang === locale, locale);
      assert.equal(await page.getByRole("heading", { level: 1 }).innerText(), title);
      assert.doesNotMatch(await page.locator("main").innerText(), /\bfmc\.|shell\.route/);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.ok(await preview().locator("[data-fmc-exam-answers]").evaluate(grid =>
        grid.clientHeight > .35 * grid.closest("[data-fmc-sheet]").clientHeight));
      const bounds = await preview().boundingBox();
      assert.ok(bounds.width > 200 && bounds.x >= 0 && bounds.x + bounds.width <= 375);
    }
    await page.screenshot({ path: join(artifacts, "mobile-es.png"), fullPage: true });
  });

  await check("imports omit session credentials and the page has no runtime errors", async () => {
    assert.ok(requests.length > 10);
    for (const { headers } of requests) {
      assert.equal(headers.cookie, undefined);
      assert.equal(headers.authorization, undefined);
    }
    assert.deepEqual(pageErrors, []);
  });

  await check("corrupt or unavailable local storage keeps the controls usable with default sizes", async () => {
    await page.evaluate(key => {
      localStorage.setItem("cubing_pro_locale", "zh-CN");
      localStorage.setItem(key, "{invalid json");
    }, settingsKey);
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await page.getByRole("slider", { name: "打乱图宽度", exact: true }).inputValue(), "42");
    assert.equal(await page.getByRole("radio", { name: "横向", exact: true }).isChecked(), true);
    assert.equal(await page.getByRole("checkbox", { name: "打乱字体加粗", exact: true }).isChecked(), false);
    const blockedPage = await context.newPage();
    blockedPage.on("pageerror", error => pageErrors.push(error.message));
    await blockedPage.addInitScript(key => {
      for (const method of ["getItem", "setItem"]) {
        const original = Storage.prototype[method];
        Storage.prototype[method] = function (itemKey, ...args) {
          if (itemKey === key) throw new DOMException("Storage disabled", "SecurityError");
          return original.call(this, itemKey, ...args);
        };
      }
    }, settingsKey);
    await blockedPage.goto(url, { waitUntil: "networkidle" });
    assert.equal(await blockedPage.getByRole("slider", { name: "名称字号", exact: true }).inputValue(), "10");
    await setSize("名称字号", 15, blockedPage);
    await blockedPage.getByRole("checkbox", { name: "打乱字体加粗", exact: true }).check();
    assert.equal(await blockedPage.getByRole("checkbox", { name: "打乱字体加粗", exact: true }).isChecked(), true);
    await setSize("打乱图宽度", 60, blockedPage);
    assert.equal(await blockedPage.getByRole("slider", { name: "打乱图宽度", exact: true }).inputValue(), "60");
    await blockedPage.close();
    assert.deepEqual(pageErrors, []);
  });
  await writeFile(join(artifacts, "report.json"), JSON.stringify({ checks, requests, pageErrors }, null, 2));
  console.log(`${checks.length} browser checks passed. Artifacts saved to ${artifacts}`);
} catch (error) {
  await page.screenshot({ path: join(artifacts, "failure.png"), fullPage: true }).catch(() => {});
  await writeFile(join(artifacts, "report.json"), JSON.stringify({ checks, requests, pageErrors, error: error.stack }, null, 2));
  console.error(`Artifacts saved to ${artifacts}`);
  throw error;
} finally {
  releaseHeld();
  await browser.close();
}
