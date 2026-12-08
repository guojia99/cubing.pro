"use client";

import "antd/dist/reset.css";
import "../wca-ui.css";

import { Flex, Stack, Text } from "@chakra-ui/react";
import { Empty, Input, Select, Spin, Table, Tabs } from "antd";
import type { ColumnsType } from "antd/es/table";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";

import { CubeIcon } from "@/components/CubeIcon/cube_icon";
import { PageHeader, Surface } from "@/components/ui/page";
import { toaster } from "@/components/ui/toaster";
import { useI18n } from "@/contexts/I18nProvider";
import type { MessageKey } from "@/i18n";
import {
  apiDiyRankingCoverage,
  apiDiyRankingKinch,
  apiDiyRankingPersons,
  apiDiyRankingResults,
  apiDiyRankingSor,
  apiGetAllDiyRankingKey,
} from "@/services/cubing-pro/statistics/diy_ranking";
import type { KinChSorResult, StaticAPI } from "@/services/cubing-pro/statistics/typings";
import { EventSelector, allEvents } from "@/views/GroupCompetitions/Static/EventSelector";
import { getLocalizedCountryLabel } from "../utils/countryLabel";
import { eventOrder, formatRoundName } from "../utils/events";
import { resultsTimeFormat } from "../utils/wca_results";
import { GroupRankingStats } from "./GroupRankingStats";
import { GroupRecordHistory, GroupRecordSummary } from "./GroupRecords";
import { GroupMonthlyTrend } from "./GroupMonthlyTrend";
import { PodiumRankings } from "./PodiumRankings";
import {
  DEFAULT_PAGE_SIZE,
  competitionColumns,
  memberColumns,
  PlayerLookup,
  RankingEventFilters,
  RankingLoadError,
  usePagedRanking,
  useRankingData,
  useRankingEvent,
  useRankingPagination,
  type RankingControls,
  type RankingPaginationControls,
} from "./rankingControls";

type BoardTab = "best" | "records" | "record_history" | "podiums" | "monthly" | "results" | "kinch" | "sor" | "first" | "stats" | "coverage" | "persons";
type PrimaryTab = "best" | "records" | "podiums" | "stats" | "monthly" | "more";
type Metric = "single" | "average" | "both";

const primaryTabs: { key: PrimaryTab; messageKey: MessageKey }[] = [
  { key: "best", messageKey: "wca.diyRanking.best" },
  { key: "records", messageKey: "wca.diyRanking.records" },
  { key: "podiums", messageKey: "wca.diyRanking.podiums" },
  { key: "stats", messageKey: "wca.diyRanking.groupStats" },
  { key: "monthly", messageKey: "wca.diyRanking.monthlyTrend" },
  { key: "more", messageKey: "wca.diyRanking.more" },
];
const moreTabs: { key: BoardTab; messageKey: MessageKey }[] = [
  { key: "kinch", messageKey: "wca.diyRanking.kinch" },
  { key: "sor", messageKey: "wca.diyRanking.sor" },
  { key: "results", messageKey: "wca.diyRanking.results" },
  { key: "coverage", messageKey: "wca.diyRanking.coverage" },
  { key: "first", messageKey: "wca.diyRanking.firstCompetition" },
  { key: "persons", messageKey: "wca.diyRanking.roster" },
];
const boardTabKeys: BoardTab[] = ["best", "records", "record_history", "podiums", "stats", "monthly", ...moreTabs.map(({ key }) => key)];
const eventIconStyle = { fontSize: "1.2em" };

function ResultRanking({ controls, scope }: { controls: RankingControls; scope: StaticAPI.DiyRankingResultsRequest["scope"] }) {
  const { t, locale } = useI18n();
  const { board, members, wcaId } = controls;
  const selection = useRankingEvent();
  const { event, average } = selection;
  const load = useCallback(
    (req: StaticAPI.DiyRankingPageRequest, signal: AbortSignal) => apiDiyRankingResults(board, { ...req, event, average, scope }, { signal }).then((res) => res.data),
    [board, event, average, scope],
  );
  const ranking = usePagedRanking(load, controls);

  const columns: ColumnsType<StaticAPI.DiyRankingResult> = [
    { title: t("competitionAdmin.rank"), dataIndex: "rank" },
    ...memberColumns<StaticAPI.DiyRankingResult>(t, (row) => row.wca_id, (row) => row.name),
    {
      title: t(average ? "wca.resultTable.average" : "wca.resultTable.single"),
      dataIndex: "score",
      render: (score: number) => <strong>{event === "333fm" && average ? (score / 100).toFixed(2) : resultsTimeFormat(score, event, average)}</strong>,
    },
    ...competitionColumns<StaticAPI.DiyRankingResult>(t),
    {
      title: t("wca.results.round"),
      dataIndex: "round_type_id",
      render: (round: string) => round ? formatRoundName(round, locale) : "—",
    },
  ];

  return (
    <Stack gap="4">
      <Flex gap="3" wrap="wrap">
        <RankingEventFilters selection={selection} onChange={ranking.resetPage} />
        <PlayerLookup members={members} value={wcaId} onChange={ranking.selectPlayer} />
      </Flex>
      {scope === "first_competition" && <p>{t("wca.diyRanking.firstCompetitionRule")}</p>}
      {ranking.failed && <RankingLoadError retry={ranking.retry} />}
      <Table
        rowKey={(row) => row.id ?? row.wca_id}
        size="small"
        columns={columns}
        dataSource={ranking.rows}
        loading={ranking.loading}
        locale={wcaId && !ranking.failed ? { emptyText: t("wca.diyRanking.noPlayerResult") } : undefined}
        scroll={{ x: "max-content" }}
        pagination={ranking.pagination}
      />
    </Stack>
  );
}

type CombinedRow = KinChSorResult | StaticAPI.SorResult;

function CombinedRanking({ controls, kind }: { controls: RankingControls; kind: "kinch" | "sor" }) {
  const { t, locale } = useI18n();
  const { board, members, wcaId } = controls;
  const [events, setEvents] = useState(allEvents);
  const [metric, setMetric] = useState<Metric>("both");
  const load = useCallback(async (page: StaticAPI.DiyRankingPageRequest, signal: AbortSignal) => {
    const req = { ...page, events };
    if (kind === "kinch") return (await apiDiyRankingKinch(board, req, { signal })).data;
    return (await apiDiyRankingSor(board, {
      ...req, withSingle: metric !== "average", withAvg: metric !== "single",
    }, { signal })).data;
  }, [board, events, kind, metric]);
  const ranking = usePagedRanking<CombinedRow>(load, controls);
  const selectedEvents = eventOrder.filter((event) => events.includes(event));

  function applyEvents(nextEvents: string[]) {
    if (nextEvents.length === 0) {
      toaster.warning({ title: t("competitionAdmin.selectOne") });
      return;
    }
    setEvents(nextEvents);
    ranking.resetPage();
  }

  const columns: ColumnsType<CombinedRow> = [
    { title: t("competitionAdmin.rank"), dataIndex: "Rank" },
    ...memberColumns<CombinedRow>(t, (row) => row.wca_id, (row) => row.WcaName),
    {
      title: t("competitionExtra.totalScore"),
      key: "score",
      render: (_, row) => <strong>{"Sor" in row ? row.Sor : row.Result.toFixed(3)}</strong>,
    },
    ...selectedEvents.map((event) => ({
      title: CubeIcon(event, event, eventIconStyle, locale),
      key: event,
      render: (_: unknown, row: CombinedRow) => {
        if ("Sor" in row) {
          const entries = (row.Results ?? []).filter((entry) => entry.Event === event);
          if (entries.length === 0) return "—";
          return (
            <Stack gap="0.5" align="start">
              {entries.map((entry) => {
                const type = t(entry.IsBest ? "wca.resultTable.single" : "wca.resultTable.average");
                return <span key={type} title={entry.ResultString}>
                  {metric === "both" ? `${type} ` : ""}
                  {entry.ResultString ? entry.Rank : <span style={{ color: "var(--muted-foreground)" }}>{entry.Rank}</span>}
                </span>;
              })}
            </Stack>
          );
        }
        const entry = (row.Results ?? []).find((item) => item.Event === event);
        return entry?.ResultString
          ? <span title={entry.ResultString} style={{ fontWeight: entry.IsBest ? 700 : undefined }}>{entry.Result.toFixed(2)}</span>
          : "—";
      },
    })),
  ];

  return (
    <Stack gap="4">
      <EventSelector events={allEvents} onConfirm={applyEvents} />
      <Flex gap="3" align="center" wrap="wrap">
        {kind === "sor" && (
          <Select<Metric>
            aria-label={t("wca.customRanking.metric")}
            value={metric}
            options={[
              { value: "both", label: t("wca.diyRanking.both") },
              { value: "single", label: t("wca.resultTable.single") },
              { value: "average", label: t("wca.resultTable.average") },
            ]}
            onChange={(value) => {
              setMetric(value);
              ranking.resetPage();
            }}
          />
        )}
        <PlayerLookup members={members} value={wcaId} onChange={ranking.selectPlayer} />
      </Flex>
      {kind === "sor" && <p>{t("wca.diyRanking.sorRule")}</p>}
      {ranking.failed && <RankingLoadError retry={ranking.retry} />}
      <Table
        rowKey="wca_id"
        size="small"
        columns={columns}
        dataSource={ranking.rows}
        loading={ranking.loading}
        locale={wcaId && !ranking.failed ? { emptyText: t("wca.diyRanking.noPlayerResult") } : undefined}
        scroll={{ x: "max-content" }}
        pagination={ranking.pagination}
      />
    </Stack>
  );
}

function CoverageRanking({ controls }: { controls: RankingControls }) {
  const { t, locale } = useI18n();
  const { board, members, wcaId } = controls;
  const load = useCallback((req: StaticAPI.DiyRankingPageRequest, signal: AbortSignal) =>
    apiDiyRankingCoverage(board, req, { signal }).then((res) => res.data), [board]);
  const ranking = usePagedRanking(load, controls);

  return (
    <Stack gap="4">
      <Text color="fg.muted" fontSize="sm">{t("wca.diyRanking.coverageRule")}</Text>
      <PlayerLookup members={members} value={wcaId} onChange={ranking.selectPlayer} />
      {ranking.failed && <RankingLoadError retry={ranking.retry} />}
      <Table
        rowKey="wca_id"
        size="small"
        dataSource={ranking.rows}
        loading={ranking.loading}
        locale={wcaId && !ranking.failed ? { emptyText: t("wca.diyRanking.noPlayerResult") } : undefined}
        scroll={{ x: "max-content" }}
        pagination={ranking.pagination}
        columns={[
          { title: t("competitionAdmin.rank"), dataIndex: "rank" },
          ...memberColumns<StaticAPI.DiyRankingCoverageRow>(t, (row) => row.wca_id, (row) => row.name),
          {
            title: t("wca.diyRanking.coverageCount"),
            key: "count",
            render: (_, row) => <strong>{row.events.length} / {eventOrder.length}</strong>,
          },
          {
            title: t("wca.resultTable.event"),
            key: "events",
            render: (_, row) => <Flex gap="2.5" wrap="wrap" minW="6rem" maxW="18rem">
              {row.events.map((event) => CubeIcon(event, event, eventIconStyle, locale))}
            </Flex>,
          },
        ]}
      />
    </Stack>
  );
}

function Roster({ controls }: { controls: RankingControls }) {
  const { t, locale } = useI18n();
  const [search, setSearch] = useState("");
  const { setPage, tablePagination } = useRankingPagination(controls);
  const { data, loading, failed, retry } = controls.members;
  const query = search.trim().toLowerCase();
  const players = (data ?? []).filter((member) => member.wca_id.toLowerCase().includes(query) || member.name.toLowerCase().includes(query));

  return (
    <Stack gap="4">
      <Input
        aria-label={t("wca.players.placeholder")}
        placeholder={t("wca.players.placeholder")}
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setPage(1);
        }}
        allowClear
        style={{ maxWidth: 320 }}
      />
      {failed && <RankingLoadError retry={retry} />}
      <Table
        size="small"
        rowKey="wca_id"
        dataSource={loading || failed ? [] : players}
        loading={loading}
        scroll={{ x: "max-content" }}
        pagination={tablePagination(players.length, loading)}
        columns={[
          ...memberColumns<StaticAPI.DiyRankingMember>(t, (row) => row.wca_id, (row) => row.name),
          {
            title: t("wca.players.country"),
            key: "country",
            render: (_, row) => getLocalizedCountryLabel(row.iso2 || row.country_id, undefined, locale) || "—",
          },
        ]}
      />
    </Stack>
  );
}

function BoardRankings({ controls, tab }: { controls: RankingControls; tab: BoardTab }) {
  switch (tab) {
    case "kinch":
    case "sor":
      return <CombinedRanking controls={controls} kind={tab} />;
    case "best":
      return <ResultRanking controls={controls} scope="best" />;
    case "results":
      return <ResultRanking controls={controls} scope="all" />;
    case "first":
      return <ResultRanking controls={controls} scope="first_competition" />;
    case "stats":
      return <GroupRankingStats board={controls.board} />;
    case "records":
      return <GroupRecordSummary controls={controls} />;
    case "record_history":
      return <GroupRecordHistory controls={controls} />;
    case "podiums":
      return <PodiumRankings controls={controls} />;
    case "monthly":
      return <GroupMonthlyTrend controls={controls} />;
    case "coverage":
      return <CoverageRanking controls={controls} />;
    case "persons":
      return <Roster controls={controls} />;
  }
}

function RankingBoard({ board, tab, onTabChange, pagination }: {
  board: string;
  tab: BoardTab;
  onTabChange: (tab: string) => void;
  pagination: RankingPaginationControls;
}) {
  const { t } = useI18n();
  const [wcaId, setWcaId] = useState<string>();
  const load = useCallback((signal: AbortSignal) => apiDiyRankingPersons(board, { signal }).then((res) => res.data), [board]);
  const members = useRankingData(load);
  const controls: RankingControls = { ...pagination, board, members, wcaId, onPlayerChange: setWcaId };
  const primaryTab = moreTabs.some(({ key }) => key === tab) ? "more" : tab === "record_history" ? "records" : tab;

  function tabContent(key: PrimaryTab) {
    if (key === "more") {
      return <Tabs
        size="small"
        activeKey={tab}
        onChange={onTabChange}
        items={moreTabs.map(({ key, messageKey }) => ({
          key,
          label: t(messageKey),
          children: tab === key && <BoardRankings controls={controls} tab={tab} />,
        }))}
      />;
    }
    if (key === "records") {
      return <Tabs
        size="small"
        activeKey={tab}
        onChange={onTabChange}
        items={[
          { key: "records", label: t("wca.diyRanking.currentRecords"), children: tab === "records" && <GroupRecordSummary controls={controls} /> },
          { key: "record_history", label: t("wca.diyRanking.recordHistory"), children: tab === "record_history" && <GroupRecordHistory controls={controls} /> },
        ]}
      />;
    }
    return <BoardRankings controls={controls} tab={tab} />;
  }

  return <Tabs
    activeKey={primaryTab}
    onChange={(key) => onTabChange(key === "more" ? moreTabs[0].key : key)}
    items={primaryTabs.map(({ key, messageKey }) => ({
      key,
      label: t(messageKey),
      children: primaryTab === key && tabContent(key),
    }))}
  />;
}

export function WcaDiyRankingView() {
  const { t } = useI18n();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const load = useCallback((signal: AbortSignal) => apiGetAllDiyRankingKey({ signal }).then((res) => res.data ?? []), []);
  const { data: boards, loading, failed, retry } = useRankingData(load);
  const board = boards?.find((item) => item.id === searchParams?.get("board")) ?? boards?.[0];
  const tab = boardTabKeys.find((key) => key === searchParams?.get("tab")) ?? "best";

  function select(nextBoard: string, nextTab: string) {
    const params = new URLSearchParams(searchParams?.toString());
    params.set("board", nextBoard);
    params.set("tab", nextTab);
    window.history.pushState(null, "", `${pathname ?? "/wca/diy-ranking/"}?${params}`);
  }

  return (
    <div className="wca-page wca-diy-ranking">
      <PageHeader eyebrow={t("nav.wca")} title={t("shell.route.wca-diy-ranking")} />
      <Surface>
        {loading && <Spin />}
        {failed && <RankingLoadError retry={retry} />}
        {!loading && !failed && !board && <Empty description={t("wca.diyRanking.noBoards")} />}
        {!loading && !failed && board && (
          <>
            <Flex gap="3" align="center" wrap="wrap" mb="4">
              <Select
                aria-label={t("wca.diyRanking.board")}
                value={board.id}
                options={boards?.map((item) => ({ value: item.id, label: item.Description || item.id }))}
                showSearch={{ optionFilterProp: ["label", "value"] }}
                onChange={(id) => select(id, tab)}
                style={{ width: "min(100%, 360px)" }}
              />
            </Flex>
            <RankingBoard
              key={board.id}
              board={board.id}
              tab={tab}
              onTabChange={(key) => select(board.id, key)}
              pagination={{ pageSize, onPageSizeChange: setPageSize }}
            />
          </>
        )}
      </Surface>
    </div>
  );
}
