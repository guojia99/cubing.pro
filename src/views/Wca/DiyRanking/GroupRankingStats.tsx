"use client";

import { Box, Flex, Grid, Heading, SimpleGrid, Stack, Text } from "@chakra-ui/react";
import { Empty, Spin } from "antd";
import { useCallback } from "react";

import { useI18n } from "@/contexts/I18nProvider";
import { apiDiyRankingStats } from "@/services/cubing-pro/statistics/diy_ranking";
import type { StaticAPI } from "@/services/cubing-pro/statistics/typings";
import { secondTimeFormat } from "../utils/wca_results";
import { RankingEventFilters, RankingLoadError, useRankingData, useRankingEvent } from "./rankingControls";

function ScoreStatistics({ stats, memberCount, event, average }: {
  stats: StaticAPI.DiyRankingScoreStats;
  memberCount: number;
  event: string;
  average: boolean;
}) {
  const { t, locale } = useI18n();
  const numbers = new Intl.NumberFormat(locale);
  const multiBlind = event === "333mbf";
  const maxBin = Math.max(...stats.distribution.map(({ count }) => count));

  function formatScore(score: number) {
    const precision = Number.isInteger(score) ? 2 : 3;
    if (event === "333fm" && average) return (score / 100).toFixed(precision);
    if (event === "333fm" || multiBlind) return numbers.format(score);
    return secondTimeFormat(score / 100, false, precision);
  }

  const metrics = [
    { label: t("wca.diyRanking.groupMedian"), value: formatScore(stats.median) },
    { label: t("wca.diyRanking.validMembers"), value: `${numbers.format(stats.count)} / ${numbers.format(memberCount)}` },
    { label: t("wca.diyRanking.groupBest"), value: formatScore(stats.best) },
  ];

  return (
    <>
      {multiBlind && <Text color="fg.muted" fontSize="sm">{t("wca.diyRanking.multiBlindStatsRule")}</Text>}
      <SimpleGrid as="dl" columns={{ base: 2, sm: 3 }} gap="3">
        {metrics.map(({ label, value }, index) => (
          <Box
            key={label}
            bg={index === 0 ? "accent.soft" : "bg.muted"}
            gridColumn={index === 0 ? { base: "1 / -1", sm: "auto" } : undefined}
            borderRadius="var(--radius-control)"
            px="4"
            py="3"
          >
            <Text as="dt" color="fg.muted" fontSize="sm">{label}</Text>
            <Text as="dd" fontWeight="semibold" fontSize="xl" fontVariantNumeric="tabular-nums">{value}</Text>
          </Box>
        ))}
      </SimpleGrid>
      <Box as="figure" borderWidth="1px" borderColor="border" borderRadius="var(--radius-control)" p={{ base: "3", sm: "4" }}>
        <Flex as="figcaption" align="baseline" justify="space-between" gap="2" mb="3">
          <Heading as="h3" size="md">{t("wca.diyRanking.scoreDistribution")}</Heading>
          <Text color="fg.muted" fontSize="xs">{t("wca.proportion.segPersons")}</Text>
        </Flex>
        <Stack as="ul" listStyleType="none" gap="2">
          {stats.distribution.map(({ from, to, count }) => (
            <Grid key={from} as="li" templateColumns={{ base: "minmax(7rem, 2fr) minmax(2rem, 3fr) 5ch", md: "minmax(8rem, 1fr) minmax(0, 5fr) 6ch" }} gap="2" alignItems="center">
              <Text color="fg.muted" fontSize="sm" fontVariantNumeric="tabular-nums">
                {from === to ? formatScore(from) : `${formatScore(from)} – ${formatScore(to)}`}
              </Text>
              <Box aria-hidden="true" h="3" bg="bg.muted" borderRadius="full" overflow="hidden">
                <Box h="full" bg="accent" borderRadius="full" w={`${(count / maxBin) * 100}%`} />
              </Box>
              <Text fontSize="sm" textAlign="end" fontWeight="medium" fontVariantNumeric="tabular-nums">{numbers.format(count)}</Text>
            </Grid>
          ))}
        </Stack>
      </Box>
    </>
  );
}

export function GroupRankingStats({ board }: { board: string }) {
  const { t } = useI18n();
  const selection = useRankingEvent();
  const { event, average } = selection;
  const load = useCallback((signal: AbortSignal) => apiDiyRankingStats(board, event, { signal }).then((res) => res.data), [board, event]);
  const { data, loading, failed, retry } = useRankingData(load);
  const stats = average ? data?.average : data?.single;

  return (
    <Stack gap="4">
      <RankingEventFilters selection={selection} />
      <Text color="fg.muted" fontSize="sm">{t("wca.diyRanking.statsRule")}</Text>
      {loading && <Spin />}
      {failed && <RankingLoadError retry={retry} />}
      {!loading && !failed && (data && stats?.count ? (
        <ScoreStatistics stats={stats} memberCount={data.member_count} event={event} average={average} />
      ) : <Empty description={t("wca.diyRanking.noScores")} />)}
    </Stack>
  );
}
