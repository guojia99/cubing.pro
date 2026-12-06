"use client";

import { Alert, Box, Button, Field, Flex, Heading, NativeSelect, SegmentGroup, Stack, Table, Text, Textarea } from "@chakra-ui/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { LuListOrdered } from "react-icons/lu";
import { CubesCn } from "@/components/CubeIcon/cube";
import { WCALink } from "@/components/Link/WcaLinks";
import { PageHeader, Surface } from "@/components/ui/page";
import { useI18n } from "@/contexts/I18nProvider";
import { apiGetWCAPersonProfiles, type WcaProfilesLookup } from "@/services/cubing-pro/wca/wca_api";
import { getLocalizedCountryLabel } from "../utils/countryLabel";
import { extractWcaIds, formatRankingResult, getRankingEvents, rankProfiles, type RankingMetric } from "./ranking";

const metrics = ["single", "average"] as const;

export function WcaCustomRankingView() {
  const { locale, t, tf } = useI18n();
  const [input, setInput] = useState<{ text: string; ids: string[] }>({ text: "", ids: [] });
  const [lookup, setLookup] = useState<WcaProfilesLookup | null>(null);
  const [progress, setProgress] = useState<{ completed: number; total: number } | null>(null);
  const [selectedEvent, setSelectedEvent] = useState("");
  const [metric, setMetric] = useState<RankingMetric>("single");
  const lookupController = useRef<AbortController | null>(null);

  useEffect(() => () => {
    lookupController.current?.abort();
    lookupController.current = null;
  }, []);

  const events = useMemo(() => getRankingEvents(lookup?.profiles ?? []), [lookup]);
  const event = events.includes(selectedEvent) ? selectedEvent : events[0] ?? "";
  const rows = useMemo(() => rankProfiles(lookup?.profiles ?? [], event, metric), [lookup, event, metric]);

  function updateInput(text: string) {
    const ids = extractWcaIds(text);
    if (ids.join(",") !== input.ids.join(",")) {
      lookupController.current?.abort();
      lookupController.current = null;
      setProgress(null);
      setLookup(null);
    }
    setInput({ text, ids });
  }

  async function loadRankings(ids: readonly string[], previous?: WcaProfilesLookup) {
    if (!ids.length || lookupController.current) return;

    const controller = new AbortController();
    lookupController.current = controller;
    if (!previous) setLookup(null);
    setProgress({ completed: 0, total: ids.length });

    try {
      const result = await apiGetWCAPersonProfiles(ids, controller.signal, (completed) =>
        setProgress({ completed, total: ids.length }),
      );
      if (controller.signal.aborted) return;
      setLookup(previous ? {
        profiles: [...previous.profiles, ...result.profiles],
        missingIds: [...previous.missingIds, ...result.missingIds],
        failedIds: result.failedIds,
      } : result);
    } catch {
      if (controller.signal.aborted) return;
      setLookup({
        profiles: previous?.profiles ?? [],
        missingIds: previous?.missingIds ?? [],
        failedIds: [...ids],
      });
    } finally {
      if (lookupController.current === controller) {
        lookupController.current = null;
        setProgress(null);
      }
    }
  }

  const recognized = input.ids.length
    ? tf("wca.customRanking.detected", { count: input.ids.length })
    : input.text.trim() && t("wca.customRanking.noIds");

  return (
    <Box maxW="64rem" mx="auto">
      <PageHeader
        title={t("shell.route.wca-custom-ranking")}
        description={t("wca.customRanking.description")}
      />

      <Stack gap="5">
        <Surface>
          <form onSubmit={(e) => {
            e.preventDefault();
            void loadRankings(input.ids);
          }}>
            <Stack gap="3">
              <Field.Root>
                <Field.Label>{t("wca.customRanking.input")}</Field.Label>
                <Textarea
                  rows={6}
                  resize="vertical"
                  fontFamily="mono"
                  placeholder={t("wca.customRanking.placeholder")}
                  value={input.text}
                  onChange={(e) => updateInput(e.currentTarget.value)}
                  spellCheck={false}
                  autoCapitalize="off"
                  aria-describedby="wca-ranking-input-status"
                />
              </Field.Root>
              <Flex align="center" justify="space-between" gap="3" wrap="wrap">
                <Text id="wca-ranking-input-status" role="status" color="fg.muted" fontSize="sm">
                  {progress ? tf("wca.customRanking.progress", progress) : recognized}
                </Text>
                <Button
                  type="submit"
                  colorPalette="brand"
                  color="brand.contrast"
                  ms="auto"
                  loading={progress !== null}
                  disabled={!input.ids.length || progress !== null}
                >
                  <LuListOrdered aria-hidden="true" />
                  {t("wca.customRanking.generate")}
                </Button>
              </Flex>
            </Stack>
          </form>
        </Surface>

        {lookup && lookup.missingIds.length > 0 && (
          <Alert.Root status="warning" alignItems="start">
            <Alert.Indicator />
            <Alert.Content minW="0">
              <Alert.Title>{t("wca.customRanking.missingIds")}</Alert.Title>
              <Alert.Description fontFamily="mono" overflowWrap="anywhere">
                {lookup.missingIds.join(", ")}
              </Alert.Description>
            </Alert.Content>
          </Alert.Root>
        )}
        {lookup && lookup.failedIds.length > 0 && (
          <Alert.Root status="error" alignItems="start">
            <Alert.Indicator />
            <Alert.Content minW="0">
              <Alert.Title>{t("wca.customRanking.failedIds")}</Alert.Title>
              <Alert.Description fontFamily="mono" overflowWrap="anywhere">
                {lookup.failedIds.join(", ")}
              </Alert.Description>
              <Button
                type="button"
                size="sm"
                variant="outline"
                alignSelf="start"
                mt="2"
                disabled={progress !== null}
                onClick={() => void loadRankings(lookup.failedIds, lookup)}
              >
                {t("wca.customRanking.retry")}
              </Button>
            </Alert.Content>
          </Alert.Root>
        )}

        {lookup && lookup.profiles.length > 0 && (
          <Surface as="section" aria-labelledby="wca-ranking-results">
            <Flex justify="space-between" align="end" wrap="wrap" gap="4">
              <Stack gap="1">
                <Heading as="h2" id="wca-ranking-results" size="lg">{t("wca.customRanking.results")}</Heading>
                {event && (
                  <Text role="status" color="fg.muted" fontSize="sm">
                    {tf("wca.customRanking.rankedCount", { ranked: rows.length, total: input.ids.length })}
                  </Text>
                )}
              </Stack>
              {event && (
                <Flex wrap="wrap" align="end" gap="3" maxW="full">
                  <Field.Root width={{ base: "full", sm: "auto" }} minW={{ sm: "11rem" }}>
                    <Field.Label>{t("wca.resultTable.event")}</Field.Label>
                    <NativeSelect.Root size="sm">
                      <NativeSelect.Field value={event} onChange={(e) => setSelectedEvent(e.currentTarget.value)}>
                        {events.map((id) => <option value={id} key={id}>{CubesCn(id, locale)}</option>)}
                      </NativeSelect.Field>
                      <NativeSelect.Indicator />
                    </NativeSelect.Root>
                  </Field.Root>
                  <SegmentGroup.Root
                    size="sm"
                    value={metric}
                    aria-label={t("wca.customRanking.metric")}
                    onValueChange={({ value }) => {
                      if (value === "single" || value === "average") setMetric(value);
                    }}
                  >
                    <SegmentGroup.Indicator />
                    {metrics.map((value) => (
                      <SegmentGroup.Item key={value} value={value}>
                        <SegmentGroup.ItemText>{t(`wca.resultTable.${value}`)}</SegmentGroup.ItemText>
                        <SegmentGroup.ItemHiddenInput />
                      </SegmentGroup.Item>
                    ))}
                  </SegmentGroup.Root>
                </Flex>
              )}
            </Flex>

            {rows.length ? (
              <Table.ScrollArea mt="4" borderWidth="1px" borderRadius="var(--radius-control)">
                <Table.Root size="sm" bg="bg.elevated" whiteSpace="normal" aria-labelledby="wca-ranking-results">
                  <Table.Header bg="bg.muted">
                    <Table.Row bg="transparent">
                      <Table.ColumnHeader scope="col" whiteSpace="nowrap">{t("wca.results.rank")}</Table.ColumnHeader>
                      <Table.ColumnHeader scope="col" minW="0">{t("wca.players.name")}</Table.ColumnHeader>
                      <Table.ColumnHeader scope="col" textAlign="end">{t("wca.resultTable.result")}</Table.ColumnHeader>
                      <Table.ColumnHeader scope="col" hideBelow="sm">{t("wca.players.country")}</Table.ColumnHeader>
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>
                    {rows.map((row) => {
                      const country = getLocalizedCountryLabel(row.country, undefined, locale);
                      return (
                        <Table.Row key={row.wcaId}>
                          <Table.Cell width="1%" fontVariantNumeric="tabular-nums">{row.rank}</Table.Cell>
                          <Table.Cell minW="0" overflowWrap="anywhere">
                            {WCALink(row.wcaId, row.name)}
                            <Box color="fg.muted" fontSize="xs">
                              <Box as="span" fontFamily="mono">{row.wcaId}</Box>
                              {country && <Box as="span" display="block" hideFrom="sm">{country}</Box>}
                            </Box>
                          </Table.Cell>
                          <Table.Cell width="1%" textAlign="end" fontWeight="semibold" fontVariantNumeric="tabular-nums" whiteSpace="nowrap">
                            {formatRankingResult(row.result, event, metric)}
                          </Table.Cell>
                          <Table.Cell width="18%" hideBelow="sm">{country || "—"}</Table.Cell>
                        </Table.Row>
                      );
                    })}
                  </Table.Body>
                </Table.Root>
              </Table.ScrollArea>
            ) : (
              <Text mt="4" color="fg.muted" fontSize="sm">{t("wca.customRanking.empty")}</Text>
            )}
          </Surface>
        )}
      </Stack>
    </Box>
  );
}
