"use client";

import { getAlgGroupName } from "../utils/algDisplayName";
import { formatSuneLabel } from "../utils/twoByTwoCategories";

import { Button } from "@chakra-ui/react";
import { useMemo, useState } from "react";
import {
  LuChartColumnIncreasing, LuCheck, LuChevronRight, LuDices, LuLayers, LuListChecks,
  LuListOrdered, LuPlay, LuSearch, LuShuffle, LuSlidersHorizontal, LuTimer,
} from "react-icons/lu";
import { useI18n } from "@/contexts/I18nProvider";
import type { MessageKey } from "@/i18n";
import type { FormulaPracticeConfig } from "@/services/cubing-pro/algs/formulaPracticeConfig";
import type { FormulaItem, FormulaPracticeMode } from "../types";
import { formulaKey } from "./formulaPracticeTimer";

export const PRACTICE_MODES = {
  sequential: { labelKey: "algs.formulaPractice.modeSequential", icon: LuListOrdered },
  random: { labelKey: "algs.formulaPractice.modeRandom", icon: LuDices },
  nonRepeatRandom: { labelKey: "algs.formulaPractice.modeNonRepeat", icon: LuShuffle },
  weightedRandom: { labelKey: "algs.formulaPractice.modeWeighted", icon: LuChartColumnIncreasing },
} as const satisfies Record<FormulaPracticeMode, { labelKey: MessageKey; icon: typeof LuShuffle }>;

interface Props {
  classId: string;
  config: FormulaPracticeConfig;
  setConfig: (value: FormulaPracticeConfig) => void;
  mode: FormulaPracticeMode;
  setMode: (mode: FormulaPracticeMode) => void;
  items: FormulaItem[];
  selected: Set<string>;
  selectedCount: number;
  setSelected: (keys: Set<string>) => void;
  locked: boolean;
  loading: boolean;
  resume: boolean;
  onStart: () => void;
}

function FormulaPicker({ classId, items, selected, setSelected, locked }: Pick<Props, "classId" | "items" | "selected" | "setSelected" | "locked">) {
  const { t, locale } = useI18n();
  const [query, setQuery] = useState("");
  const filter = query.trim().toLowerCase();
  const { groups, matches } = useMemo(() => {
    const groups = new Map<string, Map<string, FormulaItem[]>>();
    const matches: FormulaItem[] = [];
    for (const item of items) {
      const { setName, groupName, alg } = item;
      if (filter && ![
        setName, groupName, getAlgGroupName(locale, classId, groupName, setName),
        alg.name, formatSuneLabel(alg.name, setName), ...(item.variants ?? []).map(variant => variant.alg.name), ...alg.algs,
      ].some(text => text.toLowerCase().includes(filter))) continue;
      matches.push(item);
      if (!groups.has(setName)) groups.set(setName, new Map());
      const set = groups.get(setName)!;
      if (!set.has(groupName)) set.set(groupName, []);
      set.get(groupName)!.push(item);
    }
    return { groups, matches };
  }, [items, filter, classId, locale]);

  // Bulk updates only affect visible matches, including in partially selected groups.
  function select(list: FormulaItem[], checked: boolean) {
    const next = new Set(selected);
    for (const item of list) {
      if (checked) next.add(formulaKey(item));
      else next.delete(formulaKey(item));
    }
    setSelected(next);
  }
  function heading(name: string, list: FormulaItem[]) {
    const count = list.filter(item => selected.has(formulaKey(item))).length;
    const all = count === list.length;
    return <summary>
      <LuChevronRight className="fp-chevron" aria-hidden />
      <strong>{name}</strong><span className="fp-meta">{count} / {list.length}</span>
      <input type="checkbox" aria-label={`${name} · ${t(all ? "algs.detail.deselectAll" : "algs.detail.selectAll")}`}
        checked={all} ref={node => { if (node) node.indeterminate = count > 0 && !all; }}
        onClick={event => event.stopPropagation()} onChange={() => select(list, !all)} />
    </summary>;
  }

  return <fieldset disabled={locked} className="fp-picker" aria-labelledby="fp-library-title">
    <div className="fp-picker-tools">
      <h3 id="fp-library-title"><LuLayers />{t("algs.title")}</h3>
      <Button variant="ghost" disabled={!matches.length} onClick={() => select(matches, true)}>{t("algs.detail.selectAll")}</Button>
      <Button variant="ghost" disabled={!matches.length} onClick={() => select(matches, false)}>{t("algs.detail.deselectAll")}</Button>
    </div>
    <label className="fp-search"><LuSearch aria-hidden />
      <input type="search" value={query} placeholder={t("algs.search")} aria-label={t("algs.search")} onChange={event => setQuery(event.target.value)} />
    </label>
    <div className="fp-set-list" key={filter}>
      {!matches.length && <p role="status" className="fp-empty">{t("algs.noData")}</p>}
      {[...groups].map(([setName, set], setIndex) =>
        <details className="fp-set" key={setName} open={!!filter || setIndex === 0}>
          {heading(setName, [...set.values()].flat())}
          {[...set].map(([groupName, list], index) =>
            <details className="fp-group" key={groupName} open={!!filter || index === 0}>
              {heading(getAlgGroupName(locale, classId, groupName, setName), list)}
              <div className="fp-choices">{list.map(item => <label key={formulaKey(item)}>
                <input type="checkbox" checked={selected.has(formulaKey(item))} onChange={event => select([item], event.target.checked)} />
                <span>{formatSuneLabel(item.alg.name, setName)}{!item.alg.algs.some(formula => formula.trim()) && <small className="fp-meta"> · {t("algs.formulaPractice.noScramble")}</small>}</span>
              </label>)}</div>
            </details>)}
        </details>)}
    </div>
  </fieldset>;
}

export default function PracticeConfiguration(props: Props) {
  const { t, tf } = useI18n();
  const { config, setConfig, mode, setMode, selectedCount: count, locked, loading, resume, onStart } = props;
  return <div className="fp-config">
    <div className="fp-config-preferences">
      <fieldset disabled={locked}>
        <legend><LuSlidersHorizontal />{t("algs.formulaPractice.mode")}</legend>
        <div className="fp-modes">{(Object.keys(PRACTICE_MODES) as FormulaPracticeMode[]).map(value => {
          const { icon: Icon, labelKey } = PRACTICE_MODES[value];
          return <label key={value}>
            <input type="radio" name="fp-mode" checked={mode === value} onChange={() => setMode(value)} />
            <Icon aria-hidden /><span>{t(labelKey)}</span>{mode === value && <LuCheck aria-hidden />}
          </label>;
        })}</div>
        <label className="fp-switch">{t("algs.practice.remind")}
          <input type="checkbox" checked={config.remindProficiency} disabled={mode !== "weightedRandom"}
            onChange={event => setConfig({ ...config, remindProficiency: event.target.checked })} />
        </label>
      </fieldset>
      <fieldset disabled={locked}>
        <legend><LuTimer />{t("algs.practice.timerOptions")}</legend>
        <label className="fp-switch">{t("algs.practice.inspectionOption")}
          <input type="checkbox" checked={config.inspection} onChange={event => setConfig({ ...config, inspection: event.target.checked })} />
        </label>
        <p className="fp-meta">{t("algs.practice.inspectionDescription")}</p>
        <label className="fp-select-row"><span>{t("algs.practice.holdOption")}</span>
          <select aria-label={t("algs.practice.holdOption")} value={config.holdMs}
            onChange={event => setConfig({ ...config, holdMs: Number(event.target.value) as FormulaPracticeConfig["holdMs"] })}>
            <option value={0}>{t("algs.practice.holdOff")}</option>
            <option value={300}>{t("algs.practice.hold300")}</option>
            <option value={550}>{t("algs.practice.hold550")}</option>
          </select>
        </label>
      </fieldset>
      <fieldset disabled={locked}>
        <legend><LuChartColumnIncreasing />{t("algs.formulaPractice.trimRatio")}</legend>
        <label className="fp-range">
          <input type="range" min={0} max={50} step={1} aria-label={t("algs.formulaPractice.trimRatio")} value={config.trimRatio}
            onChange={event => setConfig({ ...config, trimRatio: Number(event.target.value) })} />
          <strong>{config.trimRatio}%</strong>
        </label>
        <p className="fp-meta">{tf("algs.formulaPractice.trimRatioDesc", { p: config.trimRatio })}</p>
      </fieldset>
    </div>
    <FormulaPicker {...props} />
    <div className="fp-config-footer">
      <span role="status"><LuListChecks />{count ? tf("algs.formulaPractice.selectedCount", { count }) : t("algs.practice.emptySelection")}</span>
      <Button className="fp-primary" disabled={loading || locked || !count} loading={loading} onClick={onStart}>
        <LuPlay fill="currentColor" />{t(resume ? "algs.practice.resume" : "algs.formulaPractice.start")}
      </Button>
    </div>
  </div>;
}
