"use client";

import { Flex, Stack, Text } from "@chakra-ui/react";
import { Table } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useCallback } from "react";

import { CubeIcon } from "@/components/CubeIcon/cube_icon";
import { WCALink } from "@/components/Link/WcaLinks";
import { useI18n } from "@/contexts/I18nProvider";
import { apiDiyRankingRecordHistory, apiDiyRankingRecordSummary } from "@/services/cubing-pro/statistics/diy_ranking";
import type { StaticAPI } from "@/services/cubing-pro/statistics/typings";
import { formatRoundName } from "../utils/events";
import { formatWcaPersonName } from "../utils/personName";
import { resultsTimeFormat } from "../utils/wca_results";
import {
  CompetitionLink, competitionColumns, memberColumns, PlayerLookup, RankingEventFilters, RankingLoadError,
  usePagedRanking, useRankingData, useRankingEvent, type RankingControls,
} from "./rankingControls";

function RecordHolders({ records, event, average }: { records: StaticAPI.DiyRankingHistoricRecord[]; event: string; average: boolean }) {
  if (records.length === 0) return "—";
  const score = records[0].score;
  return <Stack gap="3" minW="15rem">
    <Text fontWeight="bold" fontSize="lg" fontVariantNumeric="tabular-nums">
      {event === "333fm" && average ? (score / 100).toFixed(2) : resultsTimeFormat(score, event, average)}
    </Text>
    {records.map((record) => <Stack key={record.wca_id} gap="0.5">
      <Flex gap="2" wrap="wrap" align="baseline">
        <Text fontWeight="medium">{formatWcaPersonName(record.name) || record.wca_id}</Text>
        {WCALink(record.wca_id)}
      </Flex>
      <Text fontSize="sm"><CompetitionLink result={record} /></Text>
      <Text color="fg.muted" fontSize="xs">{record.competition_date}</Text>
    </Stack>)}
  </Stack>;
}

export function GroupRecordSummary({ controls }: { controls: RankingControls }) {
  const { t, locale } = useI18n();
  const { board, members, wcaId, onPlayerChange } = controls;
  const load = useCallback((signal: AbortSignal) => apiDiyRankingRecordSummary(board, { signal }).then((res) => res.data), [board]);
  const { data, loading, failed, retry } = useRankingData(load);
  const records = (data ?? []).map((row) => ({
    ...row,
    single: row.single.filter((record) => !wcaId || record.wca_id === wcaId),
    average: row.average.filter((record) => !wcaId || record.wca_id === wcaId),
  })).filter((row) => !wcaId || row.single.length > 0 || row.average.length > 0);

  return <Stack gap="4">
    <PlayerLookup members={members} value={wcaId} onChange={onPlayerChange} />
    <Text color="fg.muted" fontSize="sm">{t("wca.diyRanking.recordsRule")}</Text>
    {failed && <RankingLoadError retry={retry} />}
    <Table<StaticAPI.DiyRankingRecordSummary>
      rowKey="event_id"
      size="small"
      dataSource={loading || failed ? [] : records}
      loading={loading}
      pagination={false}
      scroll={{ x: "max-content" }}
      locale={wcaId && !failed ? { emptyText: t("wca.diyRanking.noPlayerResult") } : undefined}
      columns={[
        { title: t("wca.resultTable.event"), dataIndex: "event_id", render: (event: string) => CubeIcon(event, event, { fontSize: "1.5em" }, locale) },
        { title: t("wca.resultTable.single"), key: "single", render: (_, row) => <RecordHolders records={row.single} event={row.event_id} average={false} /> },
        { title: t("wca.resultTable.average"), key: "average", render: (_, row) => <RecordHolders records={row.average} event={row.event_id} average /> },
      ]}
    />
  </Stack>;
}

export function GroupRecordHistory({ controls }: { controls: RankingControls }) {
  const { t, locale } = useI18n();
  const selection = useRankingEvent();
  const { board, members, wcaId } = controls;
  const { event, average } = selection;
  const load = useCallback((req: StaticAPI.DiyRankingPageRequest, signal: AbortSignal) =>
    apiDiyRankingRecordHistory(board, { ...req, event, average }, { signal }).then((res) => res.data), [board, event, average]);
  const ranking = usePagedRanking(load, controls);
  const columns: ColumnsType<StaticAPI.DiyRankingHistoricRecord> = [
    {
      title: t(average ? "wca.resultTable.average" : "wca.resultTable.single"),
      dataIndex: "score",
      render: (score: number) => <strong>{event === "333fm" && average ? (score / 100).toFixed(2) : resultsTimeFormat(score, event, average)}</strong>,
    },
    ...memberColumns<StaticAPI.DiyRankingHistoricRecord>(t, (row) => row.wca_id, (row) => row.name),
    ...competitionColumns<StaticAPI.DiyRankingHistoricRecord>(t),
    { title: t("wca.results.round"), dataIndex: "round_type_id", render: (round: string) => formatRoundName(round, locale) },
  ];

  return <Stack gap="4">
    <Flex gap="3" wrap="wrap">
      <RankingEventFilters selection={selection} onChange={ranking.resetPage} />
      <PlayerLookup members={members} value={wcaId} onChange={ranking.selectPlayer} />
    </Flex>
    <Text color="fg.muted" fontSize="sm">{t("wca.diyRanking.recordHistoryRule")}</Text>
    {ranking.failed && <RankingLoadError retry={ranking.retry} />}
    <Table
      rowKey="id"
      size="small"
      columns={columns}
      dataSource={ranking.rows}
      loading={ranking.loading}
      pagination={ranking.pagination}
      scroll={{ x: "max-content" }}
      locale={wcaId && !ranking.failed ? { emptyText: t("wca.diyRanking.noPlayerResult") } : undefined}
    />
  </Stack>;
}
