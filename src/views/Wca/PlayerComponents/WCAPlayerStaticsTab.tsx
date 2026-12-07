"use client";

import { Card, Tabs } from "antd";
import type { TabsProps } from "antd";
import { useSearchParams } from "next/navigation";
import React, { useMemo } from "react";

import { useIntlMessage } from "@/hooks/useIntlMessage";
import MilestoneTimelines from "@/views/Wca/PlayerComponents/Milestone";
import CompetitionTable from "@/views/Wca/PlayerComponents/WCAPlayerStaticsTabComps";
import WCAPlayerEventStatsTab from "@/views/Wca/PlayerComponents/WCAPlayerEventStatsTab";
import WCAPlayerLitCitiesTab from "@/views/Wca/PlayerComponents/WCAPlayerLitCitiesTab";
import WCAPlayerStaticsTabResults from "@/views/Wca/PlayerComponents/WCAPlayerStaticsTabResults";
import type {
  StaticWithTimerRank,
  WCACompetition,
  WcaProfile,
  WCAResult,
} from "@/services/cubing-pro/wca/types";

import "./WCAPlayerStaticsTab.css";

const WCA_PLAYER_TAB_KEYS = [
  "results",
  "competitions",
  "eventStats",
  "milestones",
  "litCities",
] as const;

interface WCAPlayerStaticsTabProps {
  wcaProfile: WcaProfile;
  wcaResults: WCAResult[];
  comps: WCACompetition[];
  wcaRankTimer: StaticWithTimerRank[];
}

const WCAPlayerStaticsTab: React.FC<WCAPlayerStaticsTabProps> = ({
  wcaProfile,
  wcaResults,
  comps,
  wcaRankTimer,
}) => {
  const intl = useIntlMessage();
  const searchParams = useSearchParams();
  const requestedTab = searchParams?.get("tab");
  const activeKey = WCA_PLAYER_TAB_KEYS.find((key) => key === requestedTab) ?? "results";

  function onTabChange(key: string) {
    const url = new URL(window.location.href);
    url.searchParams.set("tab", key);
    window.history.replaceState(null, "", url);
  }

  const compDateMap = new Map(comps.map((c) => [c.id, c.start_date]));
  const wcaResultsRes = [...wcaResults].sort((a, b) => {
    const dateA = compDateMap.get(a.competition_id) ?? "";
    const dateB = compDateMap.get(b.competition_id) ?? "";
    return dateB.localeCompare(dateA);
  });

  const tabItems: TabsProps["items"] = useMemo(
    () => [
      {
        key: "results",
        label: intl.formatMessage({ id: "wca.tabs.results" }),
        children: (
          <WCAPlayerStaticsTabResults
            wcaResults={wcaResultsRes}
            comps={comps}
            wcaRankTimer={wcaRankTimer}
          />
        ),
      },
      {
        key: "competitions",
        label: intl.formatMessage({ id: "wca.tabs.competitions" }),
        children: (
          <CompetitionTable competitions={comps} wcaResults={wcaResultsRes} />
        ),
      },
      {
        key: "eventStats",
        label: intl.formatMessage({ id: "wca.tabs.eventStats" }),
        children: (
          <WCAPlayerEventStatsTab wcaResults={wcaResultsRes} comps={comps} />
        ),
      },
      {
        key: "milestones",
        label: intl.formatMessage({ id: "wca.tabs.milestones" }),
        children: (
          <MilestoneTimelines
            comps={comps}
            wcaResults={wcaResultsRes}
            wcaProfile={wcaProfile}
          />
        ),
      },
      {
        key: "litCities",
        label: intl.formatMessage({ id: "wca.tabs.litCities" }),
        children: (
          <WCAPlayerLitCitiesTab
            geos={wcaProfile.geos ?? []}
            playerDisplayName={wcaProfile.name}
          />
        ),
      },
    ],
    [intl, wcaResultsRes, comps, wcaRankTimer, wcaProfile],
  );

  return (
    <Card
      style={{
        width: "100%",
        margin: "0 auto",
        borderRadius: 'var(--radius-card)',
        marginTop: 16,
      }}
      variant="borderless"
    >
      <Tabs
        className="wca-player-statics-tab"
        activeKey={activeKey}
        onChange={onTabChange}
        size="large"
        tabBarStyle={{ fontSize: 16, fontWeight: "bold", paddingLeft: 16 }}
        animated
        items={tabItems}
      />
    </Card>
  );
};

export default WCAPlayerStaticsTab;
