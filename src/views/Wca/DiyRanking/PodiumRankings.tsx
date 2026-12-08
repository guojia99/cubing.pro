"use client";

import { Flex, Stack, Text } from "@chakra-ui/react";
import { Button, Select, Table, Tabs } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useCallback, useState } from "react";

import { CubesCn } from "@/components/CubeIcon/cube";
import { CubeIcon } from "@/components/CubeIcon/cube_icon";
import { useI18n } from "@/contexts/I18nProvider";
import { apiDiyRankingPodiums, apiDiyRankingPodiumStandings } from "@/services/cubing-pro/statistics/diy_ranking";
import type { StaticAPI } from "@/services/cubing-pro/statistics/typings";
import { eventOrder } from "../utils/events";
import { get333MBOResult, resultsTimeFormat } from "../utils/wca_results";
import { competitionColumns, memberColumns, PlayerLookup, RankingLoadError, usePagedRanking, type RankingControls } from "./rankingControls";

type PodiumTab = "overall" | "gold" | "silver" | "bronze" | "awards";
const medalNumbers: Partial<Record<PodiumTab, number>> = { gold: 1, silver: 2, bronze: 3 };
const podiumEvents = [...eventOrder, "333ft", "magic", "mmagic", "333mbo"];

function PodiumStandings({ controls, event, medal, onInspect }: {
  controls: RankingControls;
  event: string;
  medal?: number;
  onInspect: (id: string) => void;
}) {
  const { t } = useI18n();
  const { board, members, wcaId } = controls;
  const load = useCallback((req: StaticAPI.DiyRankingPageRequest, signal: AbortSignal) =>
    apiDiyRankingPodiumStandings(board, { ...req, event, medal }, { signal }).then((res) => res.data), [board, event, medal]);
  const ranking = usePagedRanking(load, controls);

  return <Stack gap="4">
    <PlayerLookup members={members} value={wcaId} onChange={ranking.selectPlayer} />
    {ranking.failed && <RankingLoadError retry={ranking.retry} />}
    <Table<StaticAPI.DiyRankingPodiumStanding>
      rowKey="wca_id"
      size="small"
      loading={ranking.loading}
      dataSource={ranking.rows}
      pagination={ranking.pagination}
      scroll={{ x: "max-content" }}
      locale={wcaId && !ranking.failed ? { emptyText: t("wca.diyRanking.noPlayerResult") } : undefined}
      columns={[
        { title: t("competitionAdmin.rank"), dataIndex: "rank" },
        ...memberColumns<StaticAPI.DiyRankingPodiumStanding>(t, (row) => row.wca_id, (row) => row.name),
        { title: t("wca.milestone.gold"), dataIndex: "gold", render: (count: number) => medal === 1 ? <strong>{count}</strong> : count },
        { title: t("wca.milestone.silver"), dataIndex: "silver", render: (count: number) => medal === 2 ? <strong>{count}</strong> : count },
        { title: t("wca.milestone.bronze"), dataIndex: "bronze", render: (count: number) => medal === 3 ? <strong>{count}</strong> : count },
        { title: t("wca.diyRanking.podiumPoints"), dataIndex: "points", render: (points: number) => medal ? points : <strong>{points}</strong> },
        { title: t("wca.diyRanking.podiumAwards"), key: "awards", render: (_, row) => <Button type="link" size="small" onClick={() => onInspect(row.wca_id)}>{t("wca.diyRanking.viewAwards")}</Button> },
      ]}
    />
  </Stack>;
}

function PodiumAwards({ controls, event, initialMedal }: { controls: RankingControls; event: string; initialMedal?: number }) {
  const { t, locale } = useI18n();
  const [medal, setMedal] = useState(initialMedal);
  const { board, members, wcaId } = controls;
  const load = useCallback((req: StaticAPI.DiyRankingPageRequest, signal: AbortSignal) =>
    apiDiyRankingPodiums(board, { ...req, event, medal }, { signal }).then((res) => res.data), [board, event, medal]);
  const ranking = usePagedRanking(load, controls);
  const medalNames = [t("wca.milestone.gold"), t("wca.milestone.silver"), t("wca.milestone.bronze")];

  function formatScore(score: number, event: string, average: boolean) {
    if (score === 0) return "—";
    if (event === "333fm" && average && score > 0) return (score / 100).toFixed(2);
    if (event === "333mbo" && score > 0) {
      const { solved, attempted, formattedTime } = get333MBOResult(score);
      return `${solved}/${attempted} ${formattedTime}`;
    }
    return resultsTimeFormat(score, event, average);
  }

  const columns: ColumnsType<StaticAPI.DiyRankingPodiumResult> = [
    { title: t("wca.diyRanking.medal"), dataIndex: "pos", render: (pos: number) => medalNames[pos - 1] },
    ...memberColumns<StaticAPI.DiyRankingPodiumResult>(t, (row) => row.wca_id, (row) => row.name),
    { title: t("wca.resultTable.event"), dataIndex: "event_id", render: (id: string) => CubeIcon(id, id, { fontSize: "1.2em" }, locale) },
    { title: t("wca.resultTable.single"), key: "best", render: (_, row) => formatScore(row.best, row.event_id, false) },
    { title: t("wca.resultTable.average"), key: "average", render: (_, row) => formatScore(row.average, row.event_id, true) },
    ...competitionColumns<StaticAPI.DiyRankingPodiumResult>(t),
  ];

  return <Stack gap="4">
    <Flex gap="3" wrap="wrap">
      <Select
        aria-label={t("wca.diyRanking.medal")}
        value={medal ?? 0}
        options={[{ value: 0, label: t("wca.diyRanking.allMedals") }, ...medalNames.map((label, i) => ({ label, value: i + 1 }))]}
        onChange={(value) => {
          setMedal(value || undefined);
          ranking.resetPage();
        }}
      />
      <PlayerLookup members={members} value={wcaId} onChange={ranking.selectPlayer} />
    </Flex>
    {ranking.failed && <RankingLoadError retry={ranking.retry} />}
    <Table
      rowKey="id"
      size="small"
      loading={ranking.loading}
      dataSource={ranking.rows}
      columns={columns}
      pagination={ranking.pagination}
      scroll={{ x: "max-content" }}
      locale={wcaId && !ranking.failed ? { emptyText: t("wca.diyRanking.noPlayerResult") } : undefined}
    />
  </Stack>;
}

export function PodiumRankings({ controls }: { controls: RankingControls }) {
  const { t, locale } = useI18n();
  const [event, setEvent] = useState("");
  const [tab, setTab] = useState<PodiumTab>("overall");
  const [awardMedal, setAwardMedal] = useState<number>();
  const tabs = [
    { key: "overall", label: t("wca.diyRanking.podiumOverall") },
    { key: "gold", label: t("wca.milestone.gold") },
    { key: "silver", label: t("wca.milestone.silver") },
    { key: "bronze", label: t("wca.milestone.bronze") },
    { key: "awards", label: t("wca.diyRanking.podiumAwards") },
  ];

  return <Stack gap="3">
    <Text color="fg.muted" fontSize="sm">{t("wca.diyRanking.podiumRule")}</Text>
    <Select
      aria-label={t("wca.resultTable.event")}
      value={event}
      style={{ width: "min(100%, 240px)" }}
      options={[{ value: "", label: t("wca.diyRanking.allEvents") }, ...podiumEvents.map((id) => ({ value: id, label: CubesCn(id, locale) }))]}
      onChange={setEvent}
    />
    <Tabs
      size="small"
      activeKey={tab}
      onChange={(key) => {
        setTab(key as PodiumTab);
        setAwardMedal(undefined);
      }}
      items={tabs.map((item) => ({
        ...item,
        children: tab === item.key && (tab === "awards"
          ? <PodiumAwards key={event} controls={controls} event={event} initialMedal={awardMedal} />
          : <PodiumStandings key={`${event}:${tab}`} controls={controls} event={event} medal={medalNumbers[tab]} onInspect={(id) => {
              controls.onPlayerChange(id);
              setAwardMedal(medalNumbers[tab]);
              setTab("awards");
            }} />),
      }))}
    />
  </Stack>;
}
