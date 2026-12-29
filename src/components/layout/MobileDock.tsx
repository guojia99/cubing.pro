"use client";

import NextLink from "next/link";
import { useState } from "react";
import { LuBookOpen, LuChevronDown, LuEllipsis, LuGlobe, LuHouse, LuLayoutGrid } from "react-icons/lu";
import { useI18n } from "@/contexts/I18nProvider";
import { isNavGroupActive, MAIN_NAV } from "@/lib/navigation";
import "./mobileDock.css";

const tabs = [
  { id: "welcome", Icon: LuHouse },
  { id: "algs", Icon: LuBookOpen },
  { id: "tools", Icon: LuLayoutGrid },
  { id: "wca", Icon: LuGlobe },
  { id: "more", Icon: LuEllipsis },
].map(({ id, Icon }) => ({ group: MAIN_NAV.find(group => group.id === id)!, Icon }));

export function dockGroups(id: string) {
  return MAIN_NAV.filter(group => group.id === id || (id === "more" && group.id === "group-competitions"));
}

function isWorkspace(pathname: string) {
  return /^\/(tools|draw-tools|admin|group-competitions\/pktimer)(\/|$)/.test(pathname) || /^\/algs\/[^/]+\/[^/]+/.test(pathname);
}

export function MobileDock({ pathname, onMenu }: { pathname: string; onMenu: (group: string) => void }) {
  const { t } = useI18n();
  const [collapsed, setCollapsed] = useState(() => isWorkspace(pathname));
  return (
    <nav data-mobile-dock="" className="mobile-dock" aria-label={t("shell.dock.title")} data-collapsed={collapsed}>
      <button type="button" className="mobile-dock-toggle" aria-expanded={!collapsed}
        aria-label={t(collapsed ? "shell.dock.expand" : "shell.dock.collapse")} onClick={() => setCollapsed(value => !value)}>
        {collapsed ? <LuLayoutGrid aria-hidden="true" /> : <LuChevronDown aria-hidden="true" />}
      </button>
      {!collapsed && tabs.map(({ group, Icon }) => {
        const active = dockGroups(group.id).some(item => isNavGroupActive(pathname, item));
        const label = t(group.labelKey);
        const content = <><Icon aria-hidden="true" /><span>{group.id === "algs" ? t("shell.dock.algs") : label}</span></>;
        return group.href ? (
          <NextLink key={group.id} href={group.href} aria-label={label} aria-current={active ? "page" : undefined}>{content}</NextLink>
        ) : (
          <button key={group.id} type="button" aria-label={label} aria-haspopup="dialog" aria-current={active ? "location" : undefined}
            onClick={() => onMenu(group.id)}>{content}</button>
        );
      })}
    </nav>
  );
}
