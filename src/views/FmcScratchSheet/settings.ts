export const orientations = ["landscape", "portrait"] as const;
export const corners = ["top-left", "top-right", "bottom-left", "bottom-right"] as const;
export type Orientation = (typeof orientations)[number];
export type Corner = (typeof corners)[number];

export type SheetSettings = {
  orientation: Orientation;
  corner: Corner;
  notationFontSize: number;
  notationBold: boolean;
  titleFontSize: number;
  diagramWidth: number;
};

export const SHEET_SETTINGS_KEY = "cubing-pro:fmc-scratch-sheet:v1";
export const defaultSheetSettings: SheetSettings = {
  orientation: "landscape",
  corner: "top-left",
  notationFontSize: 10.5,
  notationBold: false,
  titleFontSize: 10,
  diagramWidth: 42,
};

export const sheetSizeLimits = {
  notationFontSize: { min: 7, max: 18, step: 0.5 },
  titleFontSize: { min: 6, max: 20, step: 0.5 },
  diagramWidth: { min: 24, max: 70, step: 1 },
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
    orientation: orientations.find(value => value === stored.orientation) ?? defaultSheetSettings.orientation,
    corner: corners.find(value => value === stored.corner) ?? defaultSheetSettings.corner,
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
