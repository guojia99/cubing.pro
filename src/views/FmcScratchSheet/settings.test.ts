import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultSheetSettings, normalizeSheetSettings } from "./settings";

test("missing and malformed sheet preferences use printable defaults", () => {
  for (const value of [undefined, null, false, "invalid", [], {}]) {
    assert.deepEqual(normalizeSheetSettings(value), defaultSheetSettings);
  }
});

test("saved sheet preferences retain orientation, corner, bold text and independent content sizes", () => {
  const legacySettings = {
    orientation: "portrait", corner: "bottom-right", notationFontSize: 14.5, notationBold: true, titleFontSize: 9, diagramWidth: 54,
  };
  const settings = { ...legacySettings, margin: 4, inverted: true, writingBoxes: 4, notationLines: 2 };
  assert.deepEqual(normalizeSheetSettings(settings), settings);
  assert.deepEqual(normalizeSheetSettings(legacySettings), { ...defaultSheetSettings, ...legacySettings });
  assert.deepEqual(normalizeSheetSettings({ diagramWidth: 36 }), { ...defaultSheetSettings, diagramWidth: 36 });
  assert.deepEqual(normalizeSheetSettings({ ...settings, notationBold: undefined }), { ...settings, notationBold: false });
});

test("invalid and out-of-range preferences cannot produce unusable print dimensions", () => {
  assert.deepEqual(normalizeSheetSettings({
    orientation: "square", corner: "center", notationFontSize: Infinity, notationBold: "true", titleFontSize: "12", diagramWidth: NaN,
    inverted: 1, writingBoxes: 2, notationLines: 3, margin: "4",
  }), defaultSheetSettings);
  assert.deepEqual(normalizeSheetSettings({ notationFontSize: -5, titleFontSize: 200, diagramWidth: 0, margin: -5 }), {
    ...defaultSheetSettings, notationFontSize: 7, titleFontSize: 20, diagramWidth: 24, margin: 0,
  });
  assert.deepEqual(normalizeSheetSettings({ notationFontSize: 99, titleFontSize: -1, diagramWidth: 999, margin: 30 }), {
    ...defaultSheetSettings, notationFontSize: 18, titleFontSize: 6, diagramWidth: 70, margin: 25,
  });
});
