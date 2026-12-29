import { getIntlLocale, type Locale } from "@/i18n/locales";

// Only format values for display. Project files, numeric inputs and move lists use decimal points.
function createFormats(locale: Locale) {
  const language = getIntlLocale(locale);
  const fixed = (digits: number, options?: Intl.NumberFormatOptions) =>
    new Intl.NumberFormat(language, {
      useGrouping: false,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
      ...options,
    }).format;
  const seconds = { style: "unit", unit: "second", unitDisplay: "narrow" } as const;
  return {
    decimal: fixed(2),
    timestamp: fixed(3),
    seconds: fixed(2, seconds),
    preciseSeconds: fixed(3, seconds),
    milliseconds: fixed(0, { style: "unit", unit: "millisecond", unitDisplay: "short" }),
    percent: fixed(1, { style: "percent" }),
  };
}

// Playback and timeline rows share the same formatters across frames.
const formats = new Map<Locale, ReturnType<typeof createFormats>>();
export function reviewFormats(locale: Locale) {
  let result = formats.get(locale);
  if (!result) {
    result = createFormats(locale);
    formats.set(locale, result);
  }
  return result;
}
