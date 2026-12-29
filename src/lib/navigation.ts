import { APP_ROUTES } from "@/config/routes";
import type { MessageKey } from "@/i18n";
import { getShellRouteKey } from "@/i18n/messages/shell";

export interface NavLinkDef {
  labelKey: MessageKey;
  href?: string;
  toolId?: string;
  fallbackName?: string;
  /** Related detail routes that live outside the navigation link's URL. */
  activePaths?: string[];
  children?: NavLinkDef[];
}

export interface NavGroupDef extends NavLinkDef {
  id: string;
}

// The home directory and both menus share the published, linkable tool routes.
export const TOOL_LINKS = APP_ROUTES
  .filter(route => route.tags?.includes("tool") && !route.hidden && !route.pattern.includes(":"))
  .map(({ id, pattern, name }) => {
    const labelKey = id === "tool-team-match" ? "nav.tools.teamMatch" : getShellRouteKey(id);
    return { toolId: id, href: pattern, labelKey: labelKey ?? "nav.tools", fallbackName: labelKey ? undefined : name } satisfies NavLinkDef;
  });

export const PRACTICE_TOOLS = TOOL_LINKS.filter(tool => !tool.href.startsWith("/draw-tools/"));
export const DRAW_TOOLS = TOOL_LINKS.filter(tool => tool.href.startsWith("/draw-tools/"));

export const MAIN_NAV: NavGroupDef[] = [
  { id: "welcome", labelKey: "nav.home", href: "/welcome" },
  { id: "algs", labelKey: "nav.algs", href: "/algs" },
  {
    id: "group-competitions",
    labelKey: "nav.groupCompetitions",
    activePaths: ["/group-competitions"],
    children: [
      { labelKey: "nav.gc.static", href: "/group-competitions/static" },
      { labelKey: "nav.gc.records", href: "/group-competitions/records" },
      { labelKey: "nav.gc.events", href: "/group-competitions/events" },
      { labelKey: "nav.gc.competitions", href: "/group-competitions/competitions", activePaths: ["/competition"] },
      { labelKey: "nav.gc.players", href: "/group-competitions/players", activePaths: ["/player"] },
      { labelKey: "nav.gc.pktimer", href: "/group-competitions/pktimer" },
    ],
  },
  {
    id: "wca",
    labelKey: "nav.wca",
    activePaths: ["/wca"],
    children: [
      { labelKey: "nav.wca.comps", href: "/wca/wca-comps" },
      { labelKey: "nav.wca.players", href: "/wca/players", activePaths: ["/wca/player"] },
      { labelKey: "shell.route.wca-summary", href: "/wca/summary" },
      { labelKey: "nav.wca.statistics", href: "/wca/statistics" },
      { labelKey: "shell.route.wca-rating-ranking", href: "/wca/rating-ranking" },
      { labelKey: "shell.route.wca-diy-ranking", href: "/wca/diy-ranking" },
      { labelKey: "shell.route.wca-custom-ranking", href: "/wca/custom-ranking" },
      { labelKey: "nav.wca.proportion", href: "/wca/proportion-estimation" },
    ],
  },
  {
    id: "tools",
    labelKey: "nav.tools",
    activePaths: ["/tools", "/draw-tools"],
    children: [
      ...PRACTICE_TOOLS,
      { labelKey: "nav.tools.draw", children: DRAW_TOOLS },
    ],
  },
  {
    id: "more",
    labelKey: "nav.more",
    children: [
      { labelKey: "nav.more.links", href: "/external-links" },
      { labelKey: "nav.more.changelog", href: "/changelog" },
      { labelKey: "nav.more.coffee", href: "/buy-coffee" },
      { labelKey: "nav.more.settings", href: "/settings" },
    ],
  },
];

export function isNavLinkActive(pathname: string, item: NavLinkDef): boolean {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (item.href === "/welcome" && path === "/") return true;
  if ([item.href, ...(item.activePaths ?? [])].some((href) =>
    href && (path === href || (href !== "/" && path.startsWith(`${href}/`))),
  )) return true;
  return item.children?.some((child) => isNavLinkActive(pathname, child)) ?? false;
}

export function isNavGroupActive(pathname: string, group: NavGroupDef): boolean {
  return isNavLinkActive(pathname, group);
}

export function buildMainNav(): NavGroupDef[] {
  return MAIN_NAV;
}
