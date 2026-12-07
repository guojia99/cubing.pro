"use client";

import { Select, Spin } from "antd";
import { useEffect, useState } from "react";
import { useI18n } from "@/contexts/I18nProvider";
import { getWCAPersons } from "@/services/cubing-pro/wca/player";
import type { WCAPerson } from "@/services/cubing-pro/wca/types";
import { formatWcaPersonName } from "@/views/Wca/utils/personName";

export function WcaPersonSearchSelect({ onSelect }: { onSelect: (person: WCAPerson) => void }) {
  const { t } = useI18n();
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<WCAPerson[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const keyword = search.trim();

  useEffect(() => {
    if (!keyword || keyword.length >= 32) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const people = await getWCAPersons(keyword, controller.signal);
        if (!controller.signal.aborted) setResults((people ?? []).slice(0, 50));
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [keyword]);

  const changeSearch = (value: string) => {
    const next = value.trim();
    setSearch(value);
    if (next === keyword) return;
    setResults([]);
    setFailed(false);
    setLoading(Boolean(next) && next.length < 32);
  };

  return (
    <Select<string, { value: string; label: string; person: WCAPerson }>
      aria-label={t("wca.players.placeholder")}
      placeholder={t("wca.players.placeholder")}
      showSearch={{ searchValue: search, onSearch: changeSearch, filterOption: false }}
      value={null}
      options={results.map((person) => ({ value: person.wca_id, label: `${person.wca_id} · ${formatWcaPersonName(person.name)}`, person }))}
      loading={loading}
      notFoundContent={loading ? <Spin size="small" /> : keyword.length >= 32 ? t("wca.players.errorMaxLength") : failed ? t("wca.players.errorNetwork") : keyword ? t("wca.diyRanking.nameMissing") : t("wca.players.placeholder")}
      onSelect={(_, option) => {
        onSelect(option.person);
        changeSearch("");
      }}
      style={{ width: "100%" }}
    />
  );
}
