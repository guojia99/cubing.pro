"use client";

import {
  Box, Button, Flex, Heading, NativeSelect, SimpleGrid, Spinner, Stack, Table, Text,
} from "@chakra-ui/react";
import NextLink from "next/link";
import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import { LuActivity, LuArrowLeft, LuCpu, LuMemoryStick, LuRefreshCw, LuServer } from "react-icons/lu";

import { AdminGuard } from "@/components/admin/AdminGuard";
import { PageHeader, SectionHeader, Surface } from "@/components/ui/page";
import { useI18n } from "@/contexts/I18nProvider";
import { getIntlLocale } from "@/i18n";
import { Auth } from "@/lib/auth";
import { isRequestCanceled } from "@/services/cubing-pro/request";
import {
  getServerCurrent, getServerHistory, serverMonitorRanges,
  type ServerCurrent, type ServerHistory, type ServerMonitorRange,
} from "@/services/cubing-pro/serverMonitor";
import { ServerMonitorCharts, formatBytes, formatPercent } from "./ServerMonitorCharts";

const liveRefreshMs = 15_000;
const historyRefreshMs = 5 * 60_000;

function useMonitorRead<T>(read: (signal: AbortSignal) => Promise<T>, interval: number, revision: number) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    async function update() {
      try {
        const value = await read(controller.signal);
        if (controller.signal.aborted) return;
        setData(value);
        setError(false);
      } catch (error) {
        if (!controller.signal.aborted && !isRequestCanceled(error)) setError(true);
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(update, interval);
      }
    }
    void update();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [read, interval, revision]);
  return { data, error };
}

function MonitorLoading() {
  const { t } = useI18n();
  return <Flex role="status" py="3" align="center" gap="3" color="fg.muted">
    <Spinner size="sm" color="brand.solid" />
    <Text fontSize="sm">{t("serverMonitor.loading")}</Text>
  </Flex>;
}

function MetricCard({ label, value, icon, children }: {
  label: string;
  value: string;
  icon: ReactNode;
  children?: ReactNode;
}) {
  return <Surface>
    <Stack gap="3">
      <Flex justify="space-between" align="center" gap="2">
        <Heading as="h3" fontSize="sm" fontWeight="semibold" color="fg.muted">{label}</Heading>
        <Box display="grid" placeItems="center" flexShrink="0" boxSize="8" bg="accent.soft" color="accent" borderRadius="lg">{icon}</Box>
      </Flex>
      <Text fontSize={{ base: "lg", md: "2xl" }} fontWeight="semibold" lineHeight="shorter" fontVariantNumeric="tabular-nums" overflowWrap="anywhere">{value}</Text>
      <Box fontSize="xs" color="fg.muted">{children}</Box>
    </Stack>
  </Surface>;
}

function UsageBar({ value, label }: { value: number; label: string }) {
  return <Box role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}
    h="1.5" borderRadius="full" bg="accent.soft" overflow="hidden" mt="2">
    <Box h="full" w={`${value}%`} bg="accent" borderRadius="full" />
  </Box>;
}

function formatUptime(seconds: number, locale: string) {
  const [unit, duration] = seconds >= 86400 ? ["day", 86400] : seconds >= 3600 ? ["hour", 3600] : ["minute", 60];
  return new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "short", maximumFractionDigits: 1 }).format(seconds / duration);
}

function CurrentMetrics({ sample }: { sample: ServerCurrent }) {
  const { locale, t, tf } = useI18n();
  const intl = getIntlLocale(locale);
  const unavailable = t("serverMonitor.unavailable");
  const number = new Intl.NumberFormat(intl, { maximumFractionDigits: 2 });
  const percent = (value: number) => formatPercent(value, intl);
  const bytes = (value: number) => formatBytes(value, intl);
  const uptime = sample.hostUptimeSeconds === null ? unavailable : formatUptime(sample.hostUptimeSeconds, intl);
  const disksId = useId();
  const databases = [
    [t("serverMonitor.businessDb"), sample.businessDatabase],
    [t("serverMonitor.wcaDb"), sample.wcaDatabase],
  ] as const;

  return <Stack gap="4">
    <SimpleGrid columns={{ base: 2, lg: 4 }} gap={{ base: "3", md: "4" }}>
      <MetricCard label={t("serverMonitor.cpu")} value={sample.cpuPercent === null ? unavailable : percent(sample.cpuPercent)} icon={<LuCpu aria-hidden="true" />}>
        <Text>{t("serverMonitor.cores")} · {number.format(sample.logicalCpus)}</Text>
        {sample.cpuPercent !== null && <UsageBar value={sample.cpuPercent} label={t("serverMonitor.cpu")} />}
      </MetricCard>
      <MetricCard label={t("serverMonitor.memory")} value={sample.memory === null ? unavailable : percent(sample.memory.usedPercent)} icon={<LuMemoryStick aria-hidden="true" />}>
        {sample.memory && <>
          <Text>{bytes(sample.memory.usedBytes)} / {bytes(sample.memory.totalBytes)}</Text>
          <UsageBar value={sample.memory.usedPercent} label={t("serverMonitor.memory")} />
        </>}
      </MetricCard>
      <MetricCard label={t("serverMonitor.load")} value={sample.load === null ? unavailable : number.format(sample.load.one)} icon={<LuActivity aria-hidden="true" />}>
        <Text>{tf("serverMonitor.loadPeriod", { minutes: 1 })}</Text>
        {sample.load && <Text>
          {tf("serverMonitor.loadPeriod", { minutes: 5 })} · {number.format(sample.load.five)}{" / "}
          {tf("serverMonitor.loadPeriod", { minutes: 15 })} · {number.format(sample.load.fifteen)}
        </Text>}
      </MetricCard>
      <MetricCard label={t("serverMonitor.uptime")} value={uptime} icon={<LuServer aria-hidden="true" />}>
        <Text>{t("serverMonitor.heap")} · {bytes(sample.goHeapBytes)}</Text>
        <Text>{t("serverMonitor.goroutines")} · {number.format(sample.goroutines)}</Text>
      </MetricCard>
    </SimpleGrid>

    <SimpleGrid columns={{ base: 1, xl: 2 }} gap="4">
      <Surface>
        <Heading id={disksId} as="h3" size="md" mb="4">{t("serverMonitor.disk")}</Heading>
        {sample.disks.length === 0 ? <Text color="fg.muted">{unavailable}</Text> : (
          <Table.ScrollArea>
            <Table.Root aria-labelledby={disksId} size="sm" whiteSpace="nowrap">
              <Table.Header>
                <Table.Row>
                  <Table.ColumnHeader>{t("serverMonitor.mount")}</Table.ColumnHeader>
                  <Table.ColumnHeader textAlign="end">{t("serverMonitor.used")}</Table.ColumnHeader>
                  <Table.ColumnHeader textAlign="end">{t("serverMonitor.available")}</Table.ColumnHeader>
                  <Table.ColumnHeader textAlign="end">{t("serverMonitor.total")}</Table.ColumnHeader>
                  <Table.ColumnHeader textAlign="end">{t("serverMonitor.utilization")}</Table.ColumnHeader>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {sample.disks.map((disk) => <Table.Row key={disk.mount}>
                  <Table.Cell as="th" scope="row" whiteSpace="normal" overflowWrap="anywhere">{disk.mount}</Table.Cell>
                  <Table.Cell textAlign="end">{bytes(disk.usedBytes)}</Table.Cell>
                  <Table.Cell textAlign="end">{bytes(disk.availableBytes)}</Table.Cell>
                  <Table.Cell textAlign="end">{bytes(disk.totalBytes)}</Table.Cell>
                  <Table.Cell textAlign="end">{percent(disk.usedPercent)}</Table.Cell>
                </Table.Row>)}
              </Table.Body>
            </Table.Root>
          </Table.ScrollArea>
        )}
      </Surface>
      <Surface>
        <Heading as="h3" size="md" mb="4">{t("serverMonitor.databases")}</Heading>
        <Stack as="dl" gap="4">
          {databases.map(([label, database]) => <Box key={label}>
            <Text as="dt" fontWeight="semibold">{label}</Text>
            <Box as="dd" mt="1" fontSize="sm" color="fg.muted">
              <Text>{t("serverMonitor.dbSize")} · {database?.sizeBytes == null ? unavailable : bytes(database.sizeBytes)}</Text>
              <Text>{t("serverMonitor.dbConnections")} · {database === null ? unavailable : `${number.format(database.inUseConnections)} / ${number.format(database.openConnections)}`}</Text>
            </Box>
          </Box>)}
        </Stack>
      </Surface>
    </SimpleGrid>
  </Stack>;
}

function HistoryPanel({ range, revision, liveHost }: { range: ServerMonitorRange; revision: number; liveHost?: string }) {
  const { t } = useI18n();
  const read = useCallback((signal: AbortSignal) => getServerHistory(range, signal), [range]);
  const { data, error } = useMonitorRead<ServerHistory>(read, historyRefreshMs, revision);
  return <Stack gap="4">
    {error && <Text role="alert" color="fg.error">{t("serverMonitor.historyError")}</Text>}
    {data && data.hostname !== liveHost && <Text fontSize="sm" color="fg.muted">{data.hostname}</Text>}
    {data?.samples.length ? <ServerMonitorCharts history={data} /> : (
      <Surface>
        {data ? <Text role="status" color="fg.muted">{t("serverMonitor.historyEmpty")}</Text> : !error && <MonitorLoading />}
      </Surface>
    )}
  </Stack>;
}

function ServerMonitorDashboard() {
  const { t, tf, locale } = useI18n();
  const [range, setRange] = useState<ServerMonitorRange>("24h");
  const [revision, setRevision] = useState(0);
  const { data, error } = useMonitorRead(getServerCurrent, liveRefreshMs, revision);
  const sampledAt = data && new Intl.DateTimeFormat(getIntlLocale(locale), {
    dateStyle: "medium", timeStyle: "medium",
  }).format(new Date(data.sampledAt));

  return <Box maxW="7xl" mx="auto">
    <PageHeader
      title={t("shell.route.admin-server-monitor")}
      actions={<>
        <Button asChild variant="ghost" size="sm"><NextLink href="/admin/admins"><LuArrowLeft aria-hidden="true" />{t("nav.admin.admins")}</NextLink></Button>
        <Button variant="outline" size="sm" onClick={() => setRevision((value) => value + 1)}><LuRefreshCw aria-hidden="true" />{t("serverMonitor.refresh")}</Button>
      </>}
    />
    <Stack gap={{ base: "7", md: "9" }}>
      <Box as="section">
        <SectionHeader title={t("serverMonitor.current")} description={data && sampledAt && tf("serverMonitor.updated", { host: data.hostname, time: sampledAt })} />
        {error && <Text role="alert" color="fg.error" mb="3">{t("serverMonitor.currentError")}</Text>}
        {data ? <CurrentMetrics sample={data} /> : !error && <Surface><MonitorLoading /></Surface>}
      </Box>
      <Box as="section">
        <SectionHeader title={t("serverMonitor.history")} description={t("serverMonitor.historyCadence")}
          actions={<NativeSelect.Root size="sm" width="auto">
            <NativeSelect.Field aria-label={t("serverMonitor.range")} value={range} onChange={(event) => setRange(event.target.value as ServerMonitorRange)}>
              {serverMonitorRanges.map((value) => <option key={value} value={value}>{t(`serverMonitor.range.${value}`)}</option>)}
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>}
        />
        <HistoryPanel key={range} range={range} revision={revision} liveHost={data?.hostname} />
      </Box>
    </Stack>
  </Box>;
}

export function AdminServerMonitorPageView() {
  return <AdminGuard required={[Auth.AuthSuperAdmin]}><ServerMonitorDashboard /></AdminGuard>;
}
