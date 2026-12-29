"use client";

import NextLink from "next/link";
import type { ReactNode } from "react";
import type { IconType } from "react-icons";
import { LuArrowUpRight, LuBookOpen, LuChevronRight, LuGlobe, LuLayoutGrid, LuPencilRuler, LuTrophy } from "react-icons/lu";
import { ToolIcon } from "@/components/layout/ToolIcon";
import { useI18n } from "@/contexts/I18nProvider";
import { getSiteContent } from "@/i18n/messages/site-content";
import { DRAW_TOOLS, MAIN_NAV, PRACTICE_TOOLS } from "@/lib/navigation";

const directories = MAIN_NAV.filter(group => group.id === "group-competitions" || group.id === "wca");
const algorithms = [
  ["222/CLL", "CLL"], ["222/EG1", "EG-1"], ["333/OLL", "OLL"], ["333/PLL", "PLL"],
];

function ToolGroup({ title, icon: Icon, tools, extra }: { title: string; icon: IconType; tools: typeof PRACTICE_TOOLS; extra?: ReactNode }) {
  const { t } = useI18n();
  return (
    <section className="welcome-group">
      <div className="welcome-tools-heading"><h2><Icon aria-hidden="true" />{title}<span>{tools.length}</span></h2>{extra}</div>
      <div className="welcome-tool-grid">
        {tools.map(tool => (
          <NextLink key={tool.href} href={tool.href} prefetch={false} data-tool={tool.toolId}>
            <span className="welcome-tool-icon"><ToolIcon id={tool.toolId} /></span>
            {tool.fallbackName ?? t(tool.labelKey)}
          </NextLink>
        ))}
      </div>
    </section>
  );
}

export function WelcomeInfoCards() {
  const { t, locale } = useI18n();
  const sc = getSiteContent(locale);
  return (
    <>
      <div className="welcome-tools">
        <ToolGroup title={t("home.welcome.practiceTools.title")} icon={LuLayoutGrid} tools={PRACTICE_TOOLS} />
        <ToolGroup title={t("nav.tools.draw")} icon={LuPencilRuler} tools={DRAW_TOOLS} extra={
          <a href="https://visualcubeplus.com/" target="_blank" rel="noopener noreferrer">{sc("siteContent.standardCubes")}<LuArrowUpRight /></a>
        } />
      </div>
      <div className="welcome-directory">
        <section className="welcome-group">
          <h2><LuBookOpen aria-hidden="true" />{t("nav.algs")}</h2>
          <div className="welcome-links">
            <NextLink href="/algs" prefetch={false}>{sc("siteContent.allAlgs")}<LuChevronRight /></NextLink>
            <NextLink href="/algs/custom" prefetch={false}>{t("shell.route.algs-custom")}<LuChevronRight /></NextLink>
            <NextLink href="/algs/shared" prefetch={false}>{t("shell.route.algs-shared")}<LuChevronRight /></NextLink>
          </div>
          <div className="welcome-alg-links">
            {algorithms.map(([path, label]) => <NextLink key={path} href={`/algs/${path}`} prefetch={false}>{label}</NextLink>)}
          </div>
        </section>
        {directories.map(group => (
          <section key={group.id} className="welcome-group">
            <h2>{group.id === "wca" ? <LuGlobe aria-hidden="true" /> : <LuTrophy aria-hidden="true" />}{t(group.labelKey)}</h2>
            <div className="welcome-links welcome-link-columns">
              {group.children?.map(item => item.href && (
                <NextLink key={item.href} href={item.href} prefetch={false}>{t(item.labelKey)}<LuChevronRight /></NextLink>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
