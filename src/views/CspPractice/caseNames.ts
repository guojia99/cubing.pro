import { translate, translateWithParams, type Locale } from "@/i18n";
import type { CspPracticeMessageKey } from "@/i18n/messages/csp-practice";

const SHAPE_KEYS = new Map<string, CspPracticeMessageKey>([
  ["Paired Edges", "csp.practice.shape.pairedEdges"],
  ["Perpendicular Edges", "csp.practice.shape.perpendicularEdges"],
  ["Parallel Edges", "csp.practice.shape.parallelEdges"],
  ["Scallop", "csp.practice.shape.scallop"],
  ["Shield", "csp.practice.shape.shield"],
  ["Fist", "csp.practice.shape.fist"],
  ["Muffin", "csp.practice.shape.muffin"],
  ["Kite", "csp.practice.shape.kite"],
  ["Barrel", "csp.practice.shape.barrel"],
  ["Pawn", "csp.practice.shape.pawn"],
  ["Square", "csp.practice.shape.square"],
  ["Star", "csp.practice.shape.star"],
]);

function translatePart(part: string, locale: Locale): string {
  const match = part.match(/^(Left|Right)\s+(.+)$/);
  const id = match?.[2] ?? part;
  const key = SHAPE_KEYS.get(id);
  // Numeric shapes such as 4-2 and unknown catalog IDs stay intact.
  const shape = key ? translate(locale, key) : id;
  if (!match) return shape;
  const direction = match[1] === "Left" ? "csp.practice.left" : "csp.practice.right";
  return translateWithParams(locale, direction, { shape });
}

/** Translate the catalog's compound `top shape / bottom shape` CSP labels. */
export function translateCspCaseName(name: string, locale: Locale): string {
  const sliceGroup = name.match(/^(\d+) Slices?$/i);
  if (sliceGroup) return translateWithParams(locale, "csp.practice.slices", { count: Number(sliceGroup[1]) });
  return name.split("/").map((part) => translatePart(part.trim(), locale)).join(" / ");
}

export function translateCspCaseVariant(variant: string, locale: Locale): string {
  if (variant === "Odd") return translate(locale, "csp.practice.odd");
  if (variant === "Even") return translate(locale, "csp.practice.even");
  return variant;
}
