import { translate, translateWithParams, type Locale, type MessageKey } from "@/i18n";

export type CspCustomNames = Record<string, string>;
export const CUSTOM_NAME_LIMIT = 32;

export function cspLayers(name: string): string[] {
  return name.split("/").map(part => part.trim());
}

// Use the SQ-1 drawing presets for the same shapes. The CSP catalog calls
// Mushroom “Muffin” and Paw “Pawn”; these are aliases, not different shapes.
const SHAPE_KEYS = new Map<string, MessageKey>([
  ["Paired Edges", "csp.practice.shape.pairedEdges"],
  ["Perpendicular Edges", "csp.practice.shape.perpendicularEdges"],
  ["Parallel Edges", "csp.practice.shape.parallelEdges"],
  ["Scallop", "tutorialExtra.sq1.scallop"],
  ["Shield", "tutorialExtra.sq1.shield"],
  ["Left Fist", "tutorialExtra.sq1.leftFist"],
  ["Right Fist", "tutorialExtra.sq1.rightFist"],
  ["Muffin", "tutorialExtra.sq1.mushroom"],
  ["Kite", "tutorialExtra.sq1.kite"],
  ["Barrel", "tutorialExtra.sq1.barrel"],
  ["Left Pawn", "tutorialExtra.sq1.leftPaw"],
  ["Right Pawn", "tutorialExtra.sq1.rightPaw"],
  ["Square", "tutorialExtra.sq1.square"],
  ["Star", "tutorialExtra.sq1.star"],
]);

function translatePart(part: string, locale: Locale): string {
  if (locale === "en-US") return part;
  const key = SHAPE_KEYS.get(part);
  if (key) return translate(locale, key);
  // Only the direction changes for numeric shapes such as Left 4-2.
  const match = part.match(/^(Left|Right)\s+(\d+(?:-\d+)*)$/);
  if (!match) return part;
  const direction = match[1] === "Left" ? "csp.practice.left" : "csp.practice.right";
  return translateWithParams(locale, direction, { shape: match[2] });
}

/** Translate the catalog's compound `top shape / bottom shape` CSP labels. */
export function translateCspCaseName(name: string, locale: Locale, customNames?: CspCustomNames): string {
  const sliceGroup = name.match(/^(\d+) Slices?$/i);
  if (sliceGroup) return translateWithParams(locale, "csp.practice.slices", { count: Number(sliceGroup[1]) });
  return cspLayers(name).map(part => {
    const alias = customNames?.[part];
    return typeof alias === "string" && alias ? alias : translatePart(part, locale);
  }).join(" / ");
}

export function normalizeCspSearch(search: string): string {
  const query = search.trim().toLowerCase().replace(/\s*\/\s*/g, " / ");
  // L and I are SQ-1 shape codes, not substrings of IDs like Left Fist.
  if (query === "l") return "perpendicular edges";
  if (query === "i") return "parallel edges";
  return query;
}

export function matchesCspName(name: string, search: string, locale: Locale, customNames: CspCustomNames): boolean {
  const query = normalizeCspSearch(search);
  if (!query || name.toLowerCase().includes(query) || translateCspCaseName(name, locale).toLowerCase().includes(query)) return true;
  // A single-letter alias can also be a shape code (L or I).
  const alias = search.trim().toLowerCase();
  if (alias === "l" || alias === "i") {
    return cspLayers(name).some(part => customNames[part]?.toLowerCase() === alias);
  }
  return translateCspCaseName(name, locale, customNames).toLowerCase().includes(query);
}

export function translateCspCaseVariant(variant: string, locale: Locale): string {
  if (variant === "Odd") return translate(locale, "csp.practice.odd");
  if (variant === "Even") return translate(locale, "csp.practice.even");
  return variant;
}
