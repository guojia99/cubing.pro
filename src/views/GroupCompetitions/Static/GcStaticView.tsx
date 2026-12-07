"use client";

import "antd/dist/reset.css";

import { PageHeader } from "@/components/ui/page";
import "../competition-ui.css";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";

import { KinCh } from "./Kinsor";
import { useI18n } from "@/contexts/I18nProvider";


export function GcStaticView() {
  const { t } = useI18n();
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const tab = searchParams?.get("static_tabs");
    if (tab === "records") {
      router.replace("/group-competitions/records");
      return;
    }
    if (tab === "kinch_senior_sor") {
      router.replace("/wca/statistics?tab=wcaKinch");
      return;
    }
    if (tab === "stats") {
      router.replace("/wca/statistics");
      return;
    }
    if (tab === "wca_view" && searchParams) {
      const params = new URLSearchParams({ tab: "results" });
      const board = searchParams.get("wca_tabs");
      if (board) {
        params.set("board", board);
        const view = searchParams.get(board) ?? "event";
        if (view !== "event") params.set("tab", view);
        const event = searchParams.get(`${board}_event`);
        if (view === "event" && event) params.set("event", event);
      }
      router.replace(`/wca/diy-ranking?${params}`);
    }
  }, [router, searchParams]);

  return (
    <div className="competition-page">
      <PageHeader
        eyebrow={t('competitionExtra.statistics')}
        title={t('competitionExtra.resultStatistics')}
        actions={<Link href="/wca/diy-ranking">{t("shell.route.wca-diy-ranking")}</Link>}
      />
      <KinCh isSenior={false} isCountry={false} otherDataFn={undefined} />
    </div>
  );
}
