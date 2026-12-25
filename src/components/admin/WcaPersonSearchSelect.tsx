"use client";

import { AutoComplete, Select, Spin } from "antd";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useI18n } from "@/contexts/I18nProvider";
import { getWCAPersons, WCA_SEARCH_MAX_LENGTH } from "@/services/cubing-pro/wca/player";
import type { WCAPerson } from "@/services/cubing-pro/wca/types";
import { formatWcaPersonName } from "@/views/Wca/utils/personName";

type Person = { wca_id: string; name?: string };
type PersonOption = { value: string; label: string; person: WCAPerson };

function personLabel({ wca_id, name }: Person) {
  return name ? `${wca_id} · ${formatWcaPersonName(name)}` : wca_id;
}

function useWcaPersonSearch(onSelect: (person: WCAPerson) => void) {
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

  const choose = useCallback((person: WCAPerson) => {
    pendingEnter.current = false;
    setOpen(false);
    setSearch("");
    setResults([]);
    onSelect(person);
  }, [onSelect]);

  useEffect(() => {
    if (loading || !pendingEnter.current) return;
    pendingEnter.current = false;
    // With no highlighted option at keydown, only confirm an unambiguous match.
    if (results.length === 1) choose(results[0]);
  }, [loading, results, choose]);

  const changeSearch = (value: string) => {
    const next = value.trim();
    setSearch(value);
    if (next === keyword) return;
    pendingEnter.current = false;
    setResults([]);
    setFailed(false);
    setLoading(Boolean(next) && next.length <= WCA_SEARCH_MAX_LENGTH);
  };

  const noResults = () => {
    if (loading) return <Spin size="small" />;
    if (keyword.length > WCA_SEARCH_MAX_LENGTH) return t("wca.players.errorMaxLength");
    if (failed) return t("wca.players.errorNetwork");
    return keyword ? t("wca.diyRanking.nameMissing") : null;
  };

  return {
    search,
    loading,
    props: {
      "aria-label": t("wca.players.placeholder"),
      placeholder: t("wca.players.placeholder"),
      showSearch: { onSearch: changeSearch, filterOption: false },
      options: results.map((person) => ({ value: person.wca_id, label: personLabel(person), person })),
      open,
      onOpenChange: (next: boolean) => {
        if (!next) pendingEnter.current = false;
        setOpen(next);
      },
      onInputKeyDown: (event: KeyboardEvent) => {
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
      },
      notFoundContent: noResults(),
      onSelect: (_: string, option: PersonOption) => choose(option.person),
      style: { width: "100%" },
      // The reduced-motion stylesheet otherwise transitions the popup while Ant measures it.
      styles: { popup: { root: { transition: "none" } } },
    },
  };
}

export function WcaPersonSearchSelect({ selected, onSelect }: {
  selected?: Person;
  onSelect: (person: WCAPerson) => void;
}) {
  const { search, loading, props } = useWcaPersonSearch(onSelect);
  return (
    <Select<string, PersonOption>
      {...props}
      showSearch={{ ...props.showSearch, searchValue: search }}
      value={selected?.wca_id ?? null}
      labelRender={() => selected && personLabel(selected)}
      loading={loading}
      notFoundContent={props.notFoundContent ?? props.placeholder}
    />
  );
}

/** An editable ID field, including for people missing from the local WCA snapshot. */
export function WcaPersonSearchInput({ id, value, onChange, onSelect }: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onSelect: (person: WCAPerson) => void;
}) {
  const { props } = useWcaPersonSearch(onSelect);
  return (
    <AutoComplete<string, PersonOption>
      {...props}
      id={id}
      allowClear
      defaultActiveFirstOption
      value={value}
      onChange={(text) => onChange(text ?? "")}
      getPopupContainer={(trigger) => trigger.parentElement ?? document.body}
      styles={{ popup: { root: { ...props.styles.popup.root, width: "100%" } } }}
    />
  );
}
