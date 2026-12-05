import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultSheetSettings, normalizeSheetSettings } from "./settings";

test("missing and malformed sheet preferences use printable defaults", () => {
  for (const value of [undefined, null, false, "invalid", [], {}]) {
    assert.deepEqual(normalizeSheetSettings(value), defaultSheetSettings);
  }
});

test("saved sheet preferences retain orientation, corner, bold text and independent content sizes", () => {
  const settings = {
    orientation: "portrait", corner: "bottom-right", notationFontSize: 14.5, notationBold: true, titleFontSize: 9, diagramWidth: 54,
  };
  assert.deepEqual(normalizeSheetSettings(settings), settings);
  assert.deepEqual(normalizeSheetSettings({ diagramWidth: 36 }), { ...defaultSheetSettings, diagramWidth: 36 });
  assert.deepEqual(normalizeSheetSettings({ ...settings, notationBold: undefined }), { ...settings, notationBold: false });
});

test("invalid and out-of-range preferences cannot produce unusable print dimensions", () => {
  assert.deepEqual(normalizeSheetSettings({
    orientation: "square", corner: "center", notationFontSize: Infinity, notationBold: "true", titleFontSize: "12", diagramWidth: NaN,
  }), defaultSheetSettings);
  assert.deepEqual(normalizeSheetSettings({ notationFontSize: -5, titleFontSize: 200, diagramWidth: 0 }), {
    ...defaultSheetSettings, notationFontSize: 7, titleFontSize: 20, diagramWidth: 24,
  });
  assert.deepEqual(normalizeSheetSettings({ notationFontSize: 99, titleFontSize: -1, diagramWidth: 999 }), {
    ...defaultSheetSettings, notationFontSize: 18, titleFontSize: 6, diagramWidth: 70,
  });
});
