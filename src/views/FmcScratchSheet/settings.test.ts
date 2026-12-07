import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultSheetSettings, normalizeSheetSettings } from "./settings";
import { slipPageCounts } from "./slipLayout";

test("missing and malformed sheet preferences use printable defaults", () => {
  for (const value of [undefined, null, false, "invalid", [], {}]) {
    assert.deepEqual(normalizeSheetSettings(value), defaultSheetSettings);
  }
});

test("saved sheet preferences retain orientation, corner, bold text and independent content sizes", () => {
  const legacySettings = {
    orientation: "portrait", corner: "bottom-right", notationFontSize: 14.5, notationBold: true, titleFontSize: 9, diagramWidth: 54,
  };
  const settings = {
    ...legacySettings, mode: "slip", margin: 4, inverted: true, writingBoxes: 4, notationLines: 2,
    writingBoxSize: 7.5, writingBoxPosition: "beside-image",
  };
  assert.deepEqual(normalizeSheetSettings(settings), settings);
  assert.deepEqual(normalizeSheetSettings({ ...settings, mode: "exam" }), { ...settings, mode: "exam" });
  assert.deepEqual(normalizeSheetSettings(legacySettings), { ...defaultSheetSettings, ...legacySettings });
  assert.deepEqual(normalizeSheetSettings({ writingBoxes: 3 }), { ...defaultSheetSettings, writingBoxes: 3 });
  assert.deepEqual(normalizeSheetSettings({ diagramWidth: 36 }), { ...defaultSheetSettings, diagramWidth: 36 });
  assert.deepEqual(normalizeSheetSettings({ ...settings, notationBold: undefined }), { ...settings, notationBold: false });
});

test("invalid and out-of-range preferences cannot produce unusable print dimensions", () => {
  assert.deepEqual(normalizeSheetSettings({
    orientation: "square", corner: "center", notationFontSize: Infinity, notationBold: "true", titleFontSize: "12", diagramWidth: NaN,
    mode: "invalid", inverted: 1, writingBoxes: 2, notationLines: 3, margin: "4",
    writingBoxSize: "9", writingBoxPosition: "above-notation",
  }), defaultSheetSettings);
  assert.deepEqual(normalizeSheetSettings({ notationFontSize: -5, titleFontSize: 200, diagramWidth: 0, margin: -5, writingBoxSize: 1 }), {
    ...defaultSheetSettings, notationFontSize: 7, titleFontSize: 20, diagramWidth: 24, margin: 0, writingBoxSize: 3,
  });
  assert.deepEqual(normalizeSheetSettings({ notationFontSize: 99, titleFontSize: -1, diagramWidth: 999, margin: 30, writingBoxSize: 99 }), {
    ...defaultSheetSettings, notationFontSize: 18, titleFontSize: 6, diagramWidth: 70, margin: 25, writingBoxSize: 15,
  });
});

test("compact slip pagination preserves order and keeps cutting lines between slips on each page", () => {
  assert.deepEqual(slipPageCounts([], 100, 4), []);
  assert.deepEqual(slipPageCounts([30], 100, 4), [1]);
  assert.deepEqual(slipPageCounts([30, 30, 30], 100, 4), [3]);
  assert.deepEqual(slipPageCounts([30, 30, 30], 97, 4), [2, 1]);
  assert.deepEqual(slipPageCounts([60, 40, 30, 25, 20], 100, 4), [1, 2, 2]);
  assert.deepEqual(slipPageCounts([120, 30], 100, 4), [1, 1]);
});
