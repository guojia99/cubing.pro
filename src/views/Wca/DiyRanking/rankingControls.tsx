"use client";

import { Flex } from "@chakra-ui/react";
import { Alert, Button, Select, type TablePaginationConfig } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

import { CubesCn } from "@/components/CubeIcon/cube";
import { WCALink } from "@/components/Link/WcaLinks";
import { useI18n } from "@/contexts/I18nProvider";
import type { StaticAPI } from "@/services/cubing-pro/statistics/typings";
import { eventOrder } from "../utils/events";
import { formatWcaPersonName } from "../utils/personName";

export const DEFAULT_PAGE_SIZE = 100;
const pageSizeOptions = [20, 50, DEFAULT_PAGE_SIZE];

type RankingLoader<T> = (signal: AbortSignal) => Promise<T>;

export function useRankingData<T>(load: RankingLoader<T>) {
  const [attempt, setAttempt] = useState(0);
  const [response, setResponse] = useState<{ load: RankingLoader<T>; attempt: number; data?: T; failed: boolean }>();

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResponse({ load, attempt, data, failed: false });
      },
      () => {
        if (!controller.signal.aborted) setResponse({ load, attempt, failed: true });
      },
    );
    return () => controller.abort();
  }, [load, attempt]);

  const loading = response?.load !== load || response.attempt !== attempt;
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  return { data: response?.data, loading, failed: !loading && response.failed, retry };
}

export type RankingPaginationControls = {
  pageSize: number;
  onPageSizeChange: (size: number) => void;
};

export type RankingControls = RankingPaginationControls & {
  board: string;
  members: ReturnType<typeof useRankingData<StaticAPI.DiyRankingMember[]>>;
  wcaId?: string;
  onPlayerChange: (id?: string) => void;
};

export function useRankingPagination({ pageSize, onPageSizeChange }: RankingPaginationControls) {
  const [page, setPage] = useState(1);

  function tablePagination(total: number, disabled = false): TablePaginationConfig {
    return {
      current: page,
      pageSize,
      total,
      disabled,
      showSizeChanger: true,
      pageSizeOptions,
      onChange(nextPage, nextSize) {
        if (nextSize !== pageSize) {
          onPageSizeChange(nextSize);
          setPage(1);
        } else {
          setPage(nextPage);
        }
      },
    };
  }

  return { page, setPage, tablePagination };
}

export function usePagedRanking<T>(
  load: (req: StaticAPI.DiyRankingPageRequest, signal: AbortSignal) => Promise<StaticAPI.DiyRankingPage<T>>,
  controls: RankingControls,
) {
  const { pageSize, wcaId, onPlayerChange } = controls;
  const { page, setPage, tablePagination } = useRankingPagination(controls);
  const loadPage = useCallback((signal: AbortSignal) => load({ page, size: pageSize, wca_id: wcaId }, signal), [load, page, pageSize, wcaId]);
  const { data, loading, failed, retry } = useRankingData(loadPage);
  const total = data?.total ?? 0;

  useEffect(() => {
    if (loading || failed) return;
    const lastPage = Math.max(1, Math.ceil(total / pageSize));
    if (page > lastPage) setPage(lastPage);
  }, [loading, failed, total, pageSize, page, setPage]);

  return {
    rows: loading || failed ? [] : data?.items ?? [],
    pagination: tablePagination(total, loading),
    loading,
    failed,
    retry,
    resetPage: () => setPage(1),
    selectPlayer(id?: string) {
      onPlayerChange(id);
      setPage(1);
    },
  };
}

export function RankingLoadError({ retry }: { retry: () => void }) {
  const { t } = useI18n();
  return <Alert
    type="error"
    title={t("wca.diyRanking.loadError")}
    action={<Button size="small" onClick={retry}>{t("wca.diyRanking.retry")}</Button>}
  />;
}

export function PlayerLookup({ members, value, onChange }: {
  members: RankingControls["members"];
  value?: string;
  onChange: (id?: string) => void;
}) {
  const { t } = useI18n();
  const options = useMemo(() => (members.data ?? []).map((member) => ({
    value: member.wca_id,
    label: member.name ? `${member.name} · ${member.wca_id}` : member.wca_id,
  })), [members.data]);

  return (
    <Flex gap="2" align="center" wrap="wrap" w={{ base: "full", sm: "20rem" }} maxW="full" minW="0">
      <Select<string | undefined>
        aria-label={t("wca.diyRanking.playerLookup")}
        placeholder={t("wca.diyRanking.playerLookup")}
        style={{ width: "100%" }}
        value={value}
        onChange={onChange}
        options={options}
        loading={members.loading}
        showSearch={{ optionFilterProp: ["label", "value"] }}
        allowClear
      />
      {members.failed && <Button size="small" onClick={members.retry}>{t("wca.diyRanking.retry")}</Button>}
    </Flex>
  );
}

export function useRankingEvent(initialAverage = false) {
  const searchParams = useSearchParams();
  const event = eventOrder.find((id) => id === searchParams?.get("event")) ?? "333";
  const [averageSelected, setAverage] = useState(initialAverage);
  const average = event !== "333mbf" && averageSelected;

  function setEvent(id: string) {
    const url = new URL(window.location.href);
    url.searchParams.set("event", id);
    window.history.replaceState(null, "", url);
    if (id === "333mbf") setAverage(false);
  }

  return { event, average, setEvent, setAverage };
}

export function memberColumns<Row>(t: ReturnType<typeof useI18n>["t"], getId: (row: Row) => string, getName: (row: Row) => string): ColumnsType<Row> {
  return [
    { title: t("wca.players.wcaId"), key: "wcaId", render: (_, row) => WCALink(getId(row)) },
    { title: t("wca.diyRanking.name"), key: "name", render: (_, row) => formatWcaPersonName(getName(row) || "") || "—" },
  ];
}

type CompetitionReference = Pick<StaticAPI.DiyRankingResult, "competition_id" | "competition_name" | "competition_date">;

export function CompetitionLink({ result }: { result: CompetitionReference }) {
  if (!result.competition_id) return "—";
  return <a href={`https://www.worldcubeassociation.org/competitions/${encodeURIComponent(result.competition_id)}`} target="_blank" rel="noreferrer">
    {result.competition_name || result.competition_id}
  </a>;
}

export function competitionColumns<Row extends CompetitionReference>(t: ReturnType<typeof useI18n>["t"]): ColumnsType<Row> {
  return [
    { title: t("wca.results.competition"), key: "competition", render: (_, row) => <CompetitionLink result={row} /> },
    { title: t("wca.competition.time"), dataIndex: "competition_date" },
  ];
}

export function RankingEventFilters({ selection, onChange }: {
  selection: ReturnType<typeof useRankingEvent>;
  onChange?: () => void;
}) {
  const { t, locale } = useI18n();
  return (
    <Flex gap="3" wrap="wrap" maxW="full">
      <Select
        aria-label={t("wca.resultTable.event")}
        value={selection.event}
        popupMatchSelectWidth={false}
        options={eventOrder.map((id) => ({ value: id, label: CubesCn(id, locale) }))}
        onChange={(id) => {
          selection.setEvent(id);
          onChange?.();
        }}
      />
      {selection.event !== "333mbf" && (
        <Select
          aria-label={t("wca.customRanking.metric")}
          value={selection.average ? "average" : "single"}
          options={[
            { value: "single", label: t("wca.resultTable.single") },
            { value: "average", label: t("wca.resultTable.average") },
          ]}
          onChange={(value) => {
            selection.setAverage(value === "average");
            onChange?.();
          }}
        />
      )}
    </Flex>
  );
}
