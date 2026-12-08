"use client";

import { Box, Stack, Text } from "@chakra-ui/react";
import { Collapse, Empty, Spin, Table } from "antd";
import type { EChartsOption } from "echarts";
import dynamic from "next/dynamic";
import { useCallback } from "react";

import { useI18n } from "@/contexts/I18nProvider";
import { apiDiyRankingMonthlyTrend } from "@/services/cubing-pro/statistics/diy_ranking";
import type { StaticAPI } from "@/services/cubing-pro/statistics/typings";
import { getChartAxisStyle, getChartTooltipStyle } from "@/theme/chartColors";
import { useThemeColors } from "@/theme/useThemeColors";
import { secondTimeFormat } from "../utils/wca_results";
import { RankingEventFilters, RankingLoadError, useRankingData, useRankingEvent, useRankingPagination, type RankingControls } from "./rankingControls";

const ReactECharts = dynamic(() => import("echarts-for-react"), { ssr: false });
const monthLabel = (point: StaticAPI.DiyRankingMonthlyPoint) => `${point.year}-${String(point.month).padStart(2, "0")}`;

function MonthlyChart({ points, event, average, controls }: {
  points: StaticAPI.DiyRankingMonthlyPoint[];
  event: string;
  average: boolean;
  controls: RankingControls;
}) {
  const { t, locale } = useI18n();
  const theme = useThemeColors();
  const { tablePagination } = useRankingPagination(controls);
  const numbers = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });

  function formatScore(score: number) {
    if (event === "333fm") return numbers.format(average ? score / 100 : score);
    if (event === "333mbf") return numbers.format(score);
    return secondTimeFormat(score / 100, false, 3);
  }

  const option: EChartsOption = {
    useUTC: true,
    color: [theme.accent],
    backgroundColor: "transparent",
    textStyle: { color: theme.foreground },
    grid: { left: 12, right: 20, top: 24, bottom: 70, containLabel: true },
    tooltip: {
      ...getChartTooltipStyle(),
      trigger: "axis",
      formatter: (params) => {
        const first = Array.isArray(params) ? params[0] : params;
        const point = points[first.dataIndex];
        if (!point) return "";
        return [monthLabel(point), `${t("wca.diyRanking.monthlyMean")}　${formatScore(point.mean)}`,
          `${t("wca.diyRanking.validMembers")}　${numbers.format(point.count)}`].join("<br/>");
      },
    },
    xAxis: {
      ...getChartAxisStyle(),
      type: "time",
      minInterval: 28 * 24 * 60 * 60 * 1000,
      axisLabel: {
        color: theme.mutedForeground,
        formatter: "{yyyy}-{MM}",
        alignMinLabel: "left",
        alignMaxLabel: "right",
        hideOverlap: true,
      },
    },
    yAxis: { ...getChartAxisStyle(), type: "value", scale: true, axisLabel: { color: theme.mutedForeground, formatter: formatScore } },
    dataZoom: [{ type: "inside", filterMode: "none" }, { type: "slider", bottom: 4, height: 22, borderColor: theme.border, textStyle: { color: theme.mutedForeground } }],
    series: [{
      name: t("wca.diyRanking.monthlyMean"),
      type: "line",
      symbol: "circle",
      symbolSize: 7,
      smooth: false,
      data: points.map((point) => [Date.UTC(point.year, point.month - 1, 1), point.mean]),
    }],
  };

  return <>
    <Box role="img" aria-label={t("wca.diyRanking.monthlyTrend")} minW="0" w="full">
      <ReactECharts option={option} notMerge style={{ height: 360, width: "100%" }} />
    </Box>
    <Collapse items={[{
      key: "data",
      label: t("wca.diyRanking.monthlyData"),
      children: <Table<StaticAPI.DiyRankingMonthlyPoint>
        rowKey={monthLabel}
        size="small"
        dataSource={[...points].reverse()}
        pagination={tablePagination(points.length)}
        scroll={{ x: "max-content" }}
        columns={[
          { title: t("wca.diyRanking.month"), key: "month", render: (_, point) => monthLabel(point) },
          { title: t("wca.diyRanking.monthlyMean"), dataIndex: "mean", render: formatScore },
          { title: t("wca.diyRanking.validMembers"), dataIndex: "count" },
        ]}
      />,
    }]} />
  </>;
}

export function GroupMonthlyTrend({ controls }: { controls: RankingControls }) {
  const { t } = useI18n();
  const selection = useRankingEvent(true);
  const { board } = controls;
  const { event, average } = selection;
  const load = useCallback((signal: AbortSignal) =>
    apiDiyRankingMonthlyTrend(board, { event, average }, { signal }).then((res) => res.data), [board, event, average]);
  const { data, loading, failed, retry } = useRankingData(load);

  return <Stack gap="4">
    <RankingEventFilters selection={selection} />
    <Text color="fg.muted" fontSize="sm">{t("wca.diyRanking.monthlyRule")}</Text>
    {event === "333mbf" && <Text color="fg.muted" fontSize="sm">{t("wca.diyRanking.multiBlindStatsRule")}</Text>}
    {loading && <Spin />}
    {failed && <RankingLoadError retry={retry} />}
    {!loading && !failed && (data?.length
      ? <MonthlyChart key={`${event}:${average}`} points={data} event={event} average={average} controls={controls} />
      : <Empty description={t("wca.diyRanking.noSnapshots")} />)}
  </Stack>;
}
