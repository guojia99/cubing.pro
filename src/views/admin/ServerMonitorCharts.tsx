"use client";

import { Heading, SimpleGrid, Spinner, Text } from "@chakra-ui/react";
import type { EChartsOption, LineSeriesOption } from "echarts";
import dynamic from "next/dynamic";
import { useId } from "react";

import { useColorMode } from "@/components/ui/color-mode";
import { Surface } from "@/components/ui/page";
import { useI18n } from "@/contexts/I18nProvider";
import { getIntlLocale } from "@/i18n";
import type { ServerHistory, ServerSample } from "@/services/cubing-pro/serverMonitor";
import { getChartAxisStyle, getChartTooltipStyle, getThemeColors } from "@/theme/chartColors";

const ReactECharts = dynamic(() => import("echarts-for-react"), {
  ssr: false,
  loading: () => <Spinner size="sm" color="brand.solid" />,
});

const byteUnits = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];

export function formatBytes(bytes: number, locale: string) {
  const unit = bytes > 0 ? Math.min(byteUnits.length - 1, Math.floor(Math.log(bytes) / Math.log(1024))) : 0;
  const value = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(bytes / 1024 ** unit);
  return `${value} ${byteUnits[unit]}`;
}

export function formatPercent(value: number, locale: string) {
  return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 }).format(value / 100);
}

type Series = { name: string; select: (sample: ServerSample) => number | null | undefined };
type Point = [number, ServerSample | undefined];

function plotPoints(history: ServerHistory): Point[] {
  const interval = history.intervalSeconds * 1000;
  const from = Date.parse(history.from);
  const to = Date.parse(history.to);
  const byBucket = new Map(history.samples.map((sample) => [Math.floor(Date.parse(sample.sampledAt) / interval), sample]));
  const points: Point[] = [];
  for (let bucket = Math.floor(from / interval); bucket <= Math.floor(to / interval); bucket++) {
    const sample = byBucket.get(bucket);
    points.push([sample ? Date.parse(sample.sampledAt) : Math.max(bucket * interval, from), sample]);
  }
  return points;
}

function MonitorChart({ title, points, series, format, date, axisDate, max }: {
  title: string;
  points: Point[];
  series: Series[];
  format: (value: number) => string;
  date: Intl.DateTimeFormat;
  axisDate: Intl.DateTimeFormat;
  max?: number;
}) {
  const { t } = useI18n();
  const heading = useId();
  const { colorMode } = useColorMode();
  const colors = getThemeColors();
  const axes = getChartAxisStyle();
  const lines: LineSeriesOption[] = [];
  for (const { name, select } of series) {
    let count = 0;
    const data = points.map(([time, sample]) => {
      const value = sample && select(sample);
      if (value != null) count++;
      return { value: [time, value ?? null] };
    });
    if (count > 0) lines.push({ name, type: "line", data, connectNulls: false, showSymbol: count <= 24, symbolSize: 5 });
  }
  const option: EChartsOption = {
    animation: false,
    color: [colors.accent, colors.signalWarning, colors.signalInfo, colors.signalSuccess, colors.destructive],
    grid: { left: 64, right: 20, top: 46, bottom: 38 },
    legend: { type: "scroll", top: 0, textStyle: { color: colors.foreground } },
    tooltip: {
      ...getChartTooltipStyle(), trigger: "axis", confine: true, renderMode: "richText",
      valueFormatter: (value) => typeof value === "number" ? format(value) : "—",
      axisPointer: { label: { formatter: ({ value }) => date.format(Number(value)) } },
    },
    xAxis: { type: "time", ...axes, axisLabel: { ...axes.axisLabel, hideOverlap: true, formatter: (value: number) => axisDate.format(value) } },
    yAxis: { type: "value", ...axes, min: 0, max, axisLabel: { ...axes.axisLabel, formatter: format } },
    series: lines,
  };
  return <Surface as="figure" aria-labelledby={heading}>
    <Heading as="h3" id={heading} size="md" mb="4">{title}</Heading>
    {lines.length > 0 ? <ReactECharts key={colorMode} option={option} notMerge style={{ height: 248, width: "100%" }} /> : (
      <Text color="fg.muted" fontSize="sm">{t("serverMonitor.unavailable")}</Text>
    )}
  </Surface>;
}

export function ServerMonitorCharts({ history }: { history: ServerHistory }) {
  const { t, tf, locale } = useI18n();
  const intl = getIntlLocale(locale);
  const number = new Intl.NumberFormat(intl, { maximumFractionDigits: 2 });
  const date = new Intl.DateTimeFormat(intl, { dateStyle: "medium", timeStyle: "short" });
  const span = Date.parse(history.to) - Date.parse(history.from);
  const axisDate = new Intl.DateTimeFormat(intl, span > 24 * 3600_000
    ? { month: "numeric", day: "numeric" } : { hour: "2-digit", minute: "2-digit" });
  const points = plotPoints(history);
  const mounts = new Set(history.samples.flatMap((sample) => sample.disks.map(({ mount }) => mount)));
  const percent = (value: number) => formatPercent(value, intl);
  return <SimpleGrid columns={{ base: 1, lg: 2 }} gap="4">
    <MonitorChart title={t("serverMonitor.chart.resources")} points={points} date={date} axisDate={axisDate} max={100} format={percent} series={[
      { name: t("serverMonitor.cpu"), select: (sample) => sample.cpuPercent },
      { name: t("serverMonitor.memory"), select: (sample) => sample.memory?.usedPercent },
    ]} />
    <MonitorChart title={t("serverMonitor.load")} points={points} date={date} axisDate={axisDate} format={(value) => number.format(value)} series={[
      { name: tf("serverMonitor.loadPeriod", { minutes: 1 }), select: (sample) => sample.load?.one },
      { name: tf("serverMonitor.loadPeriod", { minutes: 5 }), select: (sample) => sample.load?.five },
      { name: tf("serverMonitor.loadPeriod", { minutes: 15 }), select: (sample) => sample.load?.fifteen },
    ]} />
    <MonitorChart title={t("serverMonitor.disk")} points={points} date={date} axisDate={axisDate} max={100} format={percent}
      series={Array.from(mounts).sort().map((mount) => ({ name: mount, select: (sample) => sample.disks.find((disk) => disk.mount === mount)?.usedPercent }))} />
    <MonitorChart title={t("serverMonitor.databases")} points={points} date={date} axisDate={axisDate} format={(value) => formatBytes(value, intl)} series={[
      { name: t("serverMonitor.businessDb"), select: (sample) => sample.businessDatabase?.sizeBytes },
      { name: t("serverMonitor.wcaDb"), select: (sample) => sample.wcaDatabase?.sizeBytes },
    ]} />
  </SimpleGrid>;
}
