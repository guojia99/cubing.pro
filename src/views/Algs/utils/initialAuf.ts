import { normalizeSquare1Notation, splitSquare1Annotation } from "@/components/puzzles/square1Notation";
import { MOVE_RE } from "@/vendor/puzzle-drawing/shared/src/alg_notation";

export interface InitialAufParts {
  formula: string;
  beforeAuf: string;
  leadingAuf: string;
  afterAuf: string;
}

function splitAt(source: string, start: number, end: number): InitialAufParts {
  const beforeAuf = source.slice(0, start);
  const leadingAuf = source.slice(start, end).trimEnd();
  const afterAuf = source.slice(start + leadingAuf.length);
  const formula = [beforeAuf.trim(), source.slice(end).trim()].filter(Boolean).join(" ");
  return { formula, beforeAuf, leadingAuf, afterAuf };
}

const squarePunctuation: Readonly<Record<string, string>> = { "（": "(", "）": ")", "，": "," };
const squarePair = /^(?:(?:\(\s*[+-]?\d+\s*,\s*[+-]?\d+\s*\)|[+-]?\d+\s*,\s*[+-]?\d+)\s*)+(?=[/\\])/;

function splitSquare1(source: string): InitialAufParts | null {
  try {
    const { annotation, formula } = splitSquare1Annotation(source);
    const asciiSource = source.replace(/[（），]/g, (character) => squarePunctuation[character]);
    const normalized = normalizeSquare1Notation(asciiSource);
    const slash = normalized.indexOf("/");
    if (slash < 0 || !normalized.slice(0, slash).trim()) return null;

    const start = source.length - formula.trimStart().length;
    const rawPrefix = squarePair.exec(asciiSource.slice(start));
    if (rawPrefix) {
      const parts = splitAt(source, start, start + rawPrefix[0].length);
      const normalizedPrefix = annotation ? `${annotation} ` : "";
      return { ...parts, formula: normalizedPrefix + normalized.slice(slash) };
    }

    // Karnaukh aliases can encode a layer turn and slice in the same symbol.
    const canonical = annotation ? `${annotation} ${normalized}` : normalized;
    const offset = canonical.length - normalized.length;
    return splitAt(canonical, offset, offset + slash);
  } catch {
    return null;
  }
}

function aufMoveLength(source: string): number {
  const match = MOVE_RE.exec(source);
  if (!match || match[1] || match[2] !== "U" || match[3]) return 0;
  const rest = source.slice(match[0].length);
  if (/^[a-zA-Z]/.test(rest) && !MOVE_RE.test(rest)) return 0;
  // Accept the imported library's alternate U'2 spelling and grip marks.
  const curlyPrime = /^[‘’′]/.test(rest);
  const primeLength = curlyPrime ? 1 : 0;
  const alternateAmount = !match[4] && (match[5] || curlyPrime)
    ? /^\d+/.exec(rest.slice(primeLength))?.[0].length ?? 0
    : 0;
  const end = match[0].length + primeLength + alternateAmount;
  return end + (/^[↑↓·]+/.exec(source.slice(end))?.[0].length ?? 0);
}

function aufGroupLength(source: string): number {
  const group = /^\(([^()]*)\)\d*[‘’′']?/.exec(source);
  if (!group) return 0;
  let inside = group[1].trim();
  if (!inside) return 0;
  while (inside) {
    const length = aufMoveLength(inside);
    if (!length) return 0;
    inside = inside.slice(length).trimStart();
  }
  return group[0].length;
}

function splitUps(source: string): InitialAufParts | null {
  const start = /^\s*(?:y(?:[‘’′']\d+|\d*[‘’′']?)[↑↓·]*\s*)*/.exec(source)![0].length;
  let end = start;
  while (end < source.length) {
    const rest = source.slice(end);
    const length = aufMoveLength(rest) || aufGroupLength(rest);
    if (!length) break;
    end += rest.length - rest.slice(length).trimStart().length;
  }
  return end > start && source.slice(end).trim() ? splitAt(source, start, end) : null;
}

export function splitInitialAuf(cube: string, classId: string, rawFormula: string, removeInitialAuf = true): InitialAufParts {
  const unchanged = { formula: rawFormula, beforeAuf: "", leadingAuf: "", afterAuf: rawFormula };
  if (!removeInitialAuf) return unchanged;

  const puzzle = cube.toLowerCase().replace(/[\s_-]/g, "");
  const category = classId.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (puzzle === "sq1" || puzzle === "square1") return splitSquare1(rawFormula) ?? unchanged;

  // Last-slot turns can move the pieces being inserted. Keep them executable.
  const lastSlot = /^(?:f2l|advancedf2l|advf2l|psf2l|pseudoslotting|zbls|vls|sbls|cls|wv|sv|ls\d*|eg[12]ls|egls[12]?)$/;
  if (lastSlot.test(category)) return unchanged;

  const topLayer = /^(?:2x2(?:x2)?|3x3(?:x3)?(?:oh)?|([4-7])x\1(?:x\1)?|222|333(?:oh)?|444|555|666|777|bigcube|minx|megaminx)$/;
  return topLayer.test(puzzle) ? splitUps(rawFormula) ?? unchanged : unchanged;
}
