"use client";

import "antd/dist/reset.css";
import "../wca-ui.css";

import { Flex, Stack } from "@chakra-ui/react";
import { Alert, Button, Empty, Input, Select, Spin, Table, Tabs } from "antd";
import type { ColumnsType } from "antd/es/table";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { CubesCn } from "@/components/CubeIcon/cube";
import { CubeIcon } from "@/components/CubeIcon/cube_icon";
import { WCALink } from "@/components/Link/WcaLinks";
import { PageHeader, Surface } from "@/components/ui/page";
import { toaster } from "@/components/ui/toaster";
import { useI18n } from "@/contexts/I18nProvider";
import type { MessageKey } from "@/i18n";
import type { Locale } from "@/i18n/locales";
import {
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
import { formatWcaPersonName } from "../utils/personName";
import { resultsTimeFormat } from "../utils/wca_results";

type BoardTab = "best" | "results" | "kinch" | "sor" | "first" | "persons";
type Metric = "single" | "average" | "both";

const boardTabs: { key: BoardTab; messageKey: MessageKey }[] = [
  { key: "best", messageKey: "wca.diyRanking.best" },
  { key: "results", messageKey: "wca.diyRanking.results" },
  { key: "kinch", messageKey: "wca.diyRanking.kinch" },
  { key: "sor", messageKey: "wca.diyRanking.sor" },
  { key: "first", messageKey: "wca.diyRanking.firstCompetition" },
  { key: "persons", messageKey: "wca.diyRanking.roster" },
];
const PAGE_SIZE = 25;
const eventIconStyle = { fontSize: "1.2em" };

function eventSelectProps(locale: Locale) {
  const renderIcon = ({ value }: { value?: string | number }) => {
    const event = String(value ?? "");
    return CubeIcon(event, event, eventIconStyle, locale);
  };
  return {
    virtual: false,
    options: eventOrder.map((id) => ({ value: id, label: CubesCn(id, locale) })),
    optionRender: renderIcon,
    labelRender: renderIcon,
  };
}

function useRankingData<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [data, setData] = useState<T>();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    void load(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setData(value);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [load, attempt]);

  return { data, loading, failed, retry: () => setAttempt((previous) => previous + 1) };
}

function RankingLoadError({ retry }: { retry: () => void }) {
  const { t } = useI18n();
  return <Alert
    type="error"
    title={t("wca.diyRanking.loadError")}
    action={<Button size="small" onClick={retry}>{t("wca.diyRanking.retry")}</Button>}
  />;
}

function memberColumns<Row>(t: ReturnType<typeof useI18n>["t"], getId: (row: Row) => string, getName: (row: Row) => string): ColumnsType<Row> {
  return [
    { title: t("wca.players.wcaId"), key: "wcaId", render: (_, row) => WCALink(getId(row)) },
    { title: t("wca.diyRanking.name"), key: "name", render: (_, row) => formatWcaPersonName(getName(row) || "") || "—" },
  ];
}

function ResultRanking({ board, scope }: { board: string; scope: StaticAPI.DiyRankingResultsRequest["scope"] }) {
  const { t, locale } = useI18n();
  const searchParams = useSearchParams();
  const event = eventOrder.find((id) => id === searchParams?.get("event")) ?? "333";
  const [averageSelected, setAverage] = useState(false);
  const average = event !== "333mbf" && averageSelected;
  const [page, setPage] = useState(1);
  const load = useCallback((signal: AbortSignal) => apiDiyRankingResults(board, {
    event,
    average,
    scope,
    page,
    size: PAGE_SIZE,
  }, { signal }).then((res) => res.data), [board, event, average, scope, page]);
  const { data, loading, failed, retry } = useRankingData(load);

  const columns: ColumnsType<StaticAPI.DiyRankingResult> = [
    { title: t("competitionAdmin.rank"), dataIndex: "rank" },
    ...memberColumns<StaticAPI.DiyRankingResult>(t, (row) => row.wca_id, (row) => row.name),
    {
      title: t(average ? "wca.resultTable.average" : "wca.resultTable.single"),
      dataIndex: "score",
      render: (score: number) => <strong>{event === "333fm" && average ? (score / 100).toFixed(2) : resultsTimeFormat(score, event, average)}</strong>,
    },
    {
      title: t("wca.results.competition"),
      key: "competition",
      render: (_, row) => row.competition_id
        ? <a href={`https://www.worldcubeassociation.org/competitions/${encodeURIComponent(row.competition_id)}`} target="_blank" rel="noreferrer">
            {row.competition_name || row.competition_id}
          </a>
        : "—",
    },
    { title: t("wca.competition.time"), dataIndex: "competition_date" },
    {
      title: t("wca.results.round"),
      dataIndex: "round_type_id",
      render: (round: string) => round ? formatRoundName(round, locale) : "—",
    },
  ];

  return (
    <Stack gap="4">
      <Flex gap="3" wrap="wrap">
        <Select
          {...eventSelectProps(locale)}
          aria-label={t("wca.resultTable.event")}
          value={event}
          style={{ width: 72 }}
          onChange={(id) => {
            const url = new URL(window.location.href);
            url.searchParams.set("event", id);
            window.history.replaceState(null, "", url);
            if (id === "333mbf") setAverage(false);
            setPage(1);
          }}
        />
        {event !== "333mbf" && (
          <Select
            aria-label={t("wca.customRanking.metric")}
            value={average ? "average" : "single"}
            options={[
              { value: "single", label: t("wca.resultTable.single") },
              { value: "average", label: t("wca.resultTable.average") },
            ]}
            onChange={(value) => {
              setAverage(value === "average");
              setPage(1);
            }}
          />
        )}
      </Flex>
      {scope === "first_competition" && <p>{t("wca.diyRanking.firstCompetitionRule")}</p>}
      {failed && <RankingLoadError retry={retry} />}
      <Table
        rowKey={(row) => row.id ?? row.wca_id}
        size="small"
        columns={columns}
        dataSource={loading || failed ? [] : data?.items ?? []}
        loading={loading}
        scroll={{ x: "max-content" }}
        pagination={{
          current: page, pageSize: PAGE_SIZE, total: data?.total ?? 0,
          onChange: setPage, showSizeChanger: false, hideOnSinglePage: true,
        }}
      />
    </Stack>
  );
}

type CombinedRow = KinChSorResult | StaticAPI.SorResult;

function CombinedRanking({ board, kind }: { board: string; kind: "kinch" | "sor" }) {
  const { t, locale } = useI18n();
  const [events, setEvents] = useState(allEvents);
  const [metric, setMetric] = useState<Metric>("both");
  const [page, setPage] = useState(1);
  const load = useCallback(async (signal: AbortSignal) => {
    const req = { events, page, size: PAGE_SIZE };
    if (kind === "kinch") return (await apiDiyRankingKinch(board, req, { signal })).data;
    return (await apiDiyRankingSor(board, {
      ...req, withSingle: metric !== "average", withAvg: metric !== "single",
    }, { signal })).data;
  }, [board, events, kind, metric, page]);
  const { data, loading, failed, retry } = useRankingData(load);
  const selectedEvents = eventOrder.filter((event) => events.includes(event));

  function applyEvents(nextEvents: string[]) {
    if (nextEvents.length === 0) {
      toaster.warning({ title: t("competitionAdmin.selectOne") });
      return;
    }
    setEvents(nextEvents);
    setPage(1);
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
      {kind === "sor" && (
        <Flex gap="3" align="center" wrap="wrap">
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
              setPage(1);
            }}
          />
          <p>{t("wca.diyRanking.sorRule")}</p>
        </Flex>
      )}
      {failed && <RankingLoadError retry={retry} />}
      <Table
        rowKey="wca_id"
        size="small"
        columns={columns}
        dataSource={loading || failed ? [] : data?.items ?? []}
        loading={loading}
        scroll={{ x: "max-content" }}
        pagination={{
          current: page, pageSize: PAGE_SIZE, total: data?.total ?? 0,
          onChange: setPage, showSizeChanger: false, hideOnSinglePage: true,
        }}
      />
    </Stack>
  );
}

function Roster({ board }: { board: string }) {
  const { t, locale } = useI18n();
  const [search, setSearch] = useState("");
  const load = useCallback((signal: AbortSignal) => apiDiyRankingPersons(board, { signal }).then((res) => res.data), [board]);
  const { data, loading, failed, retry } = useRankingData(load);
  const query = search.trim().toLowerCase();
  const players = (data ?? []).filter((member) => member.wca_id.toLowerCase().includes(query) || member.name.toLowerCase().includes(query));

  return (
    <Stack gap="4">
      <Input
        aria-label={t("wca.players.placeholder")}
        placeholder={t("wca.players.placeholder")}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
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
        pagination={{ pageSize: PAGE_SIZE, hideOnSinglePage: true }}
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

function BoardRankings({ board, tab }: { board: string; tab: BoardTab }) {
  switch (tab) {
    case "kinch":
    case "sor":
      return <CombinedRanking board={board} kind={tab} />;
    case "best":
      return <ResultRanking board={board} scope="best" />;
    case "results":
      return <ResultRanking board={board} scope="all" />;
    case "first":
      return <ResultRanking board={board} scope="first_competition" />;
    case "persons":
      return <Roster board={board} />;
  }
}

export function WcaDiyRankingView() {
  const { t } = useI18n();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const load = useCallback((signal: AbortSignal) => apiGetAllDiyRankingKey({ signal }).then((res) => res.data ?? []), []);
  const { data: boards, loading, failed, retry } = useRankingData(load);
  const board = boards?.find((item) => item.id === searchParams?.get("board")) ?? boards?.[0];
  const tab = boardTabs.find(({ key }) => key === searchParams?.get("tab"))?.key ?? "best";

  function select(nextBoard: string, nextTab: string) {
    const params = new URLSearchParams(searchParams?.toString());
    params.set("board", nextBoard);
    params.set("tab", nextTab);
    window.history.pushState(null, "", `${pathname ?? "/wca/diy-ranking/"}?${params}`);
  }

  return (
    <div className="wca-page">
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
            <Tabs
              activeKey={tab}
              onChange={(key) => select(board.id, key)}
              items={boardTabs.map(({ key, messageKey }) => ({
                key,
                label: t(messageKey),
                children: tab === key && <BoardRankings key={board.id} board={board.id} tab={tab} />,
              }))}
            />
          </>
        )}
      </Surface>
    </div>
  );
}
