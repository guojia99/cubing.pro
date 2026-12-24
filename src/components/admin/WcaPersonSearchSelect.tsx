"use client";

import { Select, Spin } from "antd";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/contexts/I18nProvider";
import { getWCAPersons, WCA_SEARCH_MAX_LENGTH } from "@/services/cubing-pro/wca/player";
import type { WCAPerson } from "@/services/cubing-pro/wca/types";
import { formatWcaPersonName } from "@/views/Wca/utils/personName";

type Person = { wca_id: string; name?: string };

function personLabel({ wca_id, name }: Person) {
  return name ? `${wca_id} · ${formatWcaPersonName(name)}` : wca_id;
}

export function WcaPersonSearchSelect({ selected, onSelect }: {
  selected?: Person;
  onSelect: (person: WCAPerson) => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const pendingEnter = useRef(false);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<WCAPerson[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const keyword = search.trim();

  useEffect(() => {
    if (!keyword || keyword.length > WCA_SEARCH_MAX_LENGTH) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const people = await getWCAPersons(keyword, controller.signal, 50);
        if (!controller.signal.aborted) setResults(people);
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

  useEffect(() => {
    if (loading || !pendingEnter.current) return;
    pendingEnter.current = false;
    // With no highlighted option at keydown, only confirm an unambiguous match.
    if (results.length === 1) {
      setOpen(false);
      onSelect(results[0]);
    }
  }, [loading, results, onSelect]);

  const changeSearch = (value: string) => {
    const next = value.trim();
    setSearch(value);
    if (next === keyword) return;
    pendingEnter.current = false;
    setResults([]);
    setFailed(false);
    setLoading(Boolean(next) && next.length <= WCA_SEARCH_MAX_LENGTH);
  };

  return (
    <Select<string, { value: string; label: string; person: WCAPerson }>
      aria-label={t("wca.players.placeholder")}
      placeholder={t("wca.players.placeholder")}
      showSearch={{ searchValue: search, onSearch: changeSearch, filterOption: false }}
      value={selected?.wca_id ?? null}
      labelRender={() => selected && personLabel(selected)}
      options={results.map((person) => ({ value: person.wca_id, label: personLabel(person), person }))}
      open={open}
      onOpenChange={(next) => {
        if (!next) pendingEnter.current = false;
        setOpen(next);
      }}
      onInputKeyDown={(event) => {
        if (event.key !== "Enter") return;
        if (event.nativeEvent.isComposing || event.keyCode === 229) {
          event.stopPropagation();
          return;
        }
        // Select closes and clears the query on Enter even when its list is empty.
        if (!keyword || results.length) return;
        event.preventDefault();
        event.stopPropagation();
        pendingEnter.current = loading;
      }}
      loading={loading}
      notFoundContent={loading ? <Spin size="small" /> : keyword.length > WCA_SEARCH_MAX_LENGTH ? t("wca.players.errorMaxLength") : failed ? t("wca.players.errorNetwork") : keyword ? t("wca.diyRanking.nameMissing") : t("wca.players.placeholder")}
      onSelect={(_, option) => {
        onSelect(option.person);
        changeSearch("");
      }}
      style={{ width: "100%" }}
    />
  );
}
