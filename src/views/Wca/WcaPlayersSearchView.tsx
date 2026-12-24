"use client";

import "antd/dist/reset.css";
import "./wca-ui.css";

import { Box, Button, Flex, Stack, Text } from "@chakra-ui/react";
import { Alert, Input, Spin, Table } from "antd";
import { useEffect, useState } from "react";
import { LuSearch, LuSearchX } from "react-icons/lu";

import { WCALink, WCALinkWithCnName } from "@/components/Link/WcaLinks";
import { PageHeader, Surface } from "@/components/ui/page";
import { useI18n } from "@/contexts/I18nProvider";
import {
  getWCAPersonsPage,
  InvalidPlayerSearchResponse,
  WCA_SEARCH_MAX_LENGTH,
  type WCAPersonPage,
} from "@/services/cubing-pro/wca/player";
import type { WCAPerson } from "@/services/cubing-pro/wca/types";
import { getLocalizedCountryLabel } from "./utils/countryLabel";
import { isWcaId } from "./utils/wcaIds";

const firstPage = { page: 1, size: 10 };

function NoMatches({ keyword, onSearch }: { keyword: string; onSearch: (prefix: string) => void }) {
  const { t, tf } = useI18n();
  const id = keyword.toUpperCase();
  const hasIdSuffix = /^\d{4}[A-Z]{4}[A-Z0-9]{1,2}$/.test(id);
  const invalidSuffix = hasIdSuffix && /[A-Z]/.test(id.slice(8));
  const prefix = invalidSuffix && /\d[A-Z]$/.test(id) ? id.slice(0, 9) : id.slice(0, 8);

  return (
    <Flex mt="5" gap="3" align="start" role="status">
      <Box color="fg.muted" pt="0.5"><LuSearchX size={20} aria-hidden="true" /></Box>
      <Stack gap="1" align="start" minW="0">
        <Text as="span" fontWeight="semibold">{t("wcaPuzzleExtra.noPlayers")}</Text>
        <Text as="span" fontSize="sm" color="fg.muted">
          {t(invalidSuffix ? "wcaPuzzleExtra.idDigits" : "wcaPuzzleExtra.searchHint")}
        </Text>
        {hasIdSuffix && (
          <Button mt="2" size="sm" variant="outline" colorPalette="brand" whiteSpace="normal" h="auto" py="2"
            onClick={() => onSearch(prefix)}>
            {tf("wcaPuzzleExtra.searchPrefix", { prefix })}
          </Button>
        )}
      </Stack>
    </Flex>
  );
}

export function WcaPlayersSearchView() {
  const { t, locale } = useI18n();
  const [query, setQuery] = useState("");
  const [composing, setComposing] = useState(false);
  const [paging, setPaging] = useState<typeof firstPage | null>(null);
  const [result, setResult] = useState<WCAPersonPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<"wca.players.errorFormat" | "shared.error.request" | null>(null);
  const keyword = query.trim();
  const tooLong = keyword.length > WCA_SEARCH_MAX_LENGTH;
  const { page, size } = paging ?? firstPage;

  function changeQuery(value: string, immediate = false) {
    setQuery(value);
    if (value.trim() === keyword) return;
    setPaging(immediate ? firstPage : null);
    setResult(null);
    setLoading(false);
    setError(null);
  }

  useEffect(() => {
    if (!keyword || composing || tooLong) return;
    const controller = new AbortController();
    const { signal } = controller;
    // Only debounce typing. Full IDs, explicit submissions and page changes run immediately.
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const response = await getWCAPersonsPage(keyword, paging ?? firstPage, signal);
        if (!signal.aborted) setResult(response);
      } catch (err) {
        if (signal.aborted) return;
        setResult(null);
        setError(err instanceof InvalidPlayerSearchResponse ? "wca.players.errorFormat" : "shared.error.request");
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }, paging || isWcaId(keyword) ? 0 : 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [keyword, composing, tooLong, paging]);

  const columns = [
    {
      title: t("wca.players.wcaId"),
      dataIndex: "wca_id",
      key: "wca_id",
      width: 150,
      render: (text: string) => WCALink(text, text),
    },
    {
      title: t("wca.players.name"),
      dataIndex: "name",
      key: "name",
      ellipsis: true,
      render: (_: string, record: WCAPerson) => WCALinkWithCnName(record.wca_id, record.name),
    },
    {
      title: t("wca.players.country"),
      dataIndex: "iso2",
      key: "iso2",
      width: 120,
      render: (text: string, record: WCAPerson) => getLocalizedCountryLabel(text || record.country_id, undefined, locale),
    },
    {
      title: t("wca.players.gender"),
      dataIndex: "gender",
      key: "gender",
      width: 120,
      render: (gender: string) => {
        if (gender === "m") return t("wca.players.genderMale");
        if (gender === "f") return t("wca.players.genderFemale");
        return t("wca.players.genderOther");
      },
    },
  ];

  return (
    <Box className="wca-page" maxW="1000px" mx="auto" p={{ base: "0", md: "6" }}>
      <PageHeader eyebrow={t("wcaPuzzleExtra.players")} title={t("wca.players.title")} />

      <Box maxW="600px">
        <Input
          aria-label={t("wca.players.title")}
          aria-invalid={tooLong}
          spellCheck={false}
          autoCapitalize="off"
          enterKeyHint="search"
          value={query}
          onChange={(e) => changeQuery(e.target.value)}
          onCompositionStart={() => setComposing(true)}
          onCompositionEnd={() => setComposing(false)}
          onPressEnter={(e) => {
            if (!composing && !e.nativeEvent.isComposing && !loading) setPaging({ page: 1, size });
          }}
          placeholder={t("wca.players.placeholder")}
          prefix={<LuSearch aria-hidden="true" color="var(--muted-foreground)" />}
          allowClear
          size="large"
          style={{ fontSize: 18, padding: "12px 16px", gap: 6, borderRadius: "var(--radius-card)", boxShadow: "var(--shadow-card)" }}
        />

        {tooLong && <Text role="alert" mt="3" color="fg.error">{t("wca.players.errorMaxLength")}</Text>}
        {error && (
          <Alert
            style={{ marginTop: 16 }}
            title={t(error)}
            type="error"
            showIcon
            action={<Button size="xs" variant="outline" onClick={() => setPaging({ page, size })}>{t("wcaPuzzleExtra.retrySearch")}</Button>}
          />
        )}
        {loading && !result && (
          <Flex role="status" mt="5" align="center" gap="2" color="fg.muted">
            <Spin size="small" />{t("wca.players.searching")}
          </Flex>
        )}
        {result?.total === 0 && !loading && <NoMatches keyword={keyword} onSearch={(prefix) => changeQuery(prefix, true)} />}
      </Box>

      {result && result.total > 0 && (
        <Surface mt="6" w="full" p={{ base: "2", md: "5" }}>
          <Table
            loading={loading}
            scroll={{ x: "max-content" }}
            dataSource={result.data}
            columns={columns}
            rowKey="wca_id"
            pagination={{
              current: page,
              pageSize: size,
              total: result.total,
              hideOnSinglePage: result.total <= firstPage.size,
              showSizeChanger: true,
              onChange: (nextPage, nextSize) => setPaging({ page: nextSize === size ? nextPage : 1, size: nextSize }),
            }}
          />
        </Surface>
      )}
    </Box>
  );
}
