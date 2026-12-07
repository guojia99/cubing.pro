export const sheetModes = ["a4", "slip", "exam"] as const;
export const orientations = ["landscape", "portrait"] as const;
export const corners = ["top-left", "top-right", "bottom-left", "bottom-right"] as const;
export const notationLineOptions = [1, 2] as const;
export const writingBoxOptions = [0, 3, 4] as const;
export const writingBoxPositions = ["below-notation", "beside-image", "below-image"] as const;
export type SheetMode = (typeof sheetModes)[number];
export type Orientation = (typeof orientations)[number];
export type Corner = (typeof corners)[number];
export type NotationLines = (typeof notationLineOptions)[number];
export type WritingBoxes = (typeof writingBoxOptions)[number];
export type WritingBoxPosition = (typeof writingBoxPositions)[number];

export const a4 = {
  landscape: { width: 297, height: 210 },
  portrait: { width: 210, height: 297 },
} as const;

export type SheetSettings = {
  mode: SheetMode;
  orientation: Orientation;
  corner: Corner;
  margin: number;
  inverted: boolean;
  writingBoxes: WritingBoxes;
  writingBoxSize: number;
  writingBoxPosition: WritingBoxPosition;
  notationLines: NotationLines;
  notationFontSize: number;
  notationBold: boolean;
  titleFontSize: number;
  diagramWidth: number;
};

export const SHEET_SETTINGS_KEY = "cubing-pro:fmc-scratch-sheet:v1";
export const defaultSheetSettings: SheetSettings = {
  mode: "a4",
  orientation: "landscape",
  corner: "top-left",
  margin: 6,
  inverted: false,
  writingBoxes: 0,
  writingBoxSize: 5,
  writingBoxPosition: "below-image",
  notationLines: 1,
  notationFontSize: 10.5,
  notationBold: false,
  titleFontSize: 10,
  diagramWidth: 42,
};

export const examSheetLayout = {
  orientation: "portrait",
  corner: "top-left",
  margin: 12,
  inverted: false,
} as const;

export const sheetSizeLimits = {
  margin: { min: 0, max: 25, step: 1 },
  notationFontSize: { min: 7, max: 18, step: 0.5 },
  titleFontSize: { min: 6, max: 20, step: 0.5 },
  diagramWidth: { min: 24, max: 70, step: 1 },
  writingBoxSize: { min: 3, max: 15, step: 0.5 },
};

function sizeInRange(value: unknown, limits: { min: number; max: number }, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(limits.max, Math.max(limits.min, value))
    : fallback;
}

export function normalizeSheetSettings(value: unknown): SheetSettings {
  if (!value || typeof value !== "object") return { ...defaultSheetSettings };
  const stored = value as Partial<SheetSettings>;
  return {
    mode: sheetModes.find(value => value === stored.mode) ?? defaultSheetSettings.mode,
    orientation: orientations.find(value => value === stored.orientation) ?? defaultSheetSettings.orientation,
    corner: corners.find(value => value === stored.corner) ?? defaultSheetSettings.corner,
    margin: sizeInRange(stored.margin, sheetSizeLimits.margin, defaultSheetSettings.margin),
    inverted: typeof stored.inverted === "boolean" ? stored.inverted : defaultSheetSettings.inverted,
    writingBoxes: writingBoxOptions.find(value => value === stored.writingBoxes) ?? defaultSheetSettings.writingBoxes,
    writingBoxSize: sizeInRange(stored.writingBoxSize, sheetSizeLimits.writingBoxSize, defaultSheetSettings.writingBoxSize),
    writingBoxPosition: writingBoxPositions.find(value => value === stored.writingBoxPosition) ?? defaultSheetSettings.writingBoxPosition,
    notationLines: notationLineOptions.find(value => value === stored.notationLines) ?? defaultSheetSettings.notationLines,
    notationFontSize: sizeInRange(stored.notationFontSize, sheetSizeLimits.notationFontSize, defaultSheetSettings.notationFontSize),
    notationBold: typeof stored.notationBold === "boolean" ? stored.notationBold : defaultSheetSettings.notationBold,
    titleFontSize: sizeInRange(stored.titleFontSize, sheetSizeLimits.titleFontSize, defaultSheetSettings.titleFontSize),
    diagramWidth: sizeInRange(stored.diagramWidth, sheetSizeLimits.diagramWidth, defaultSheetSettings.diagramWidth),
  };
}

export function loadSheetSettings(): SheetSettings {
  try {
    return normalizeSheetSettings(JSON.parse(localStorage.getItem(SHEET_SETTINGS_KEY) ?? "null"));
  } catch {
    return { ...defaultSheetSettings };
  }
}

export function saveSheetSettings(settings: SheetSettings): void {
  try {
    localStorage.setItem(SHEET_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Browser storage can be disabled or full. The current page settings still apply.
  }
}
