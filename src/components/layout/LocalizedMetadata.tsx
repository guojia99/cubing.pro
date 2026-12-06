"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { matchRoute } from "@/config/routes";
import { useI18n } from "@/contexts/I18nProvider";
import { getShellRouteKey, translateShell } from "@/i18n/messages/shell";

// These views own document.title (including async results and locale changes).
// Never write a generic title here, even before their data has loaded.
const PAGE_OWNED_TITLES = new Set(["competition-detail", "player-detail", "wca-player"]);

/** Mount once inside I18nProvider. Only title/description change; URLs stay intact. */
export function LocalizedMetadata() {
  const pathname = usePathname();
  const { locale } = useI18n();

  useEffect(() => {
    // Static-export fallback HTML can have a different router pathname initially.
    const browserPath = window.location.pathname;
    const route = matchRoute(browserPath === "/" ? "/welcome" : browserPath);
    const routeKey = route ? getShellRouteKey(route.id) : undefined;
    const title = translateShell(locale, routeKey ?? "shell.notFound.title");
    const tabTitle = `${title} · Cubing Pro`;
    const description = route
      ? translateShell(locale, "shell.metadata.description").replace("{title}", () => title)
      : translateShell(locale, "shell.notFound.description");
    const ownsTitle = route && PAGE_OWNED_TITLES.has(route.id);

    function syncMetadata() {
      if (window.location.pathname !== browserPath) return;
      if (!ownsTitle && document.head.querySelector("title") && document.title !== tabTitle) {
        document.title = tabTitle;
      }
      for (const element of document.head.querySelectorAll<HTMLMetaElement>('meta[name="description"]')) {
        if (element.content !== description) element.content = description;
      }
    }

    // Next may insert or replace the route metadata after the locale has loaded.
    const observer = new MutationObserver(syncMetadata);
    observer.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
      attributeFilter: ["content"],
    });
    syncMetadata();
    return () => observer.disconnect();
  }, [locale, pathname]);

  return null;
}
