import { useI18n } from "@/contexts/I18nProvider";
import { SUPPORTED_LOCALES } from "@/i18n/locales";
import { messages } from "@/i18n/messages/formula-library";

export function useLibraryText() {
  const { locale } = useI18n();
  const index = SUPPORTED_LOCALES.findIndex((item) => item.key === locale);
  return (key: keyof typeof messages) => messages[key][index] ?? messages[key][1];
}
