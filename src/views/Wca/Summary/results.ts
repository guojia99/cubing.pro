import type { SummaryEvent, SummaryGain, SummaryPeriod } from "@/services/cubing-pro/wca/summary";
import type { Story } from "./charts";
import { isMulti } from "./opening";
import { formatRankingResult } from "../CustomRanking/ranking";

export type ResultKind = "single" | "average";
export type HistoryKey = "history" | "averageHistory";
export type GainsKey = "gains" | "averageGains";

export type NearKey = "singleNearPB" | "averageNearPB";
export type RecordKey = "singleRecord" | "averageRecord";
export const resultKind = (key: HistoryKey | GainsKey | NearKey | RecordKey): ResultKind => key.startsWith("average") ? "average" : "single";
export const nearRows = (p: SummaryPeriod, key: NearKey) => p.near_pbs.filter((row) => row.kind === resultKind(key));
export const recordFor = (p: SummaryPeriod, key: RecordKey) => (key === "singleRecord" ? p.longest_single : p.longest_average)!;
export const scores = (e: SummaryEvent, kind: ResultKind) => kind === "average" ?
  { points: e.average_history, best: e.average } : { points: e.history, best: e.best };

// A single-only opening (e.g. multi-blind) must not hide another event’s averages.
export function historyOptions(events: SummaryEvent[], kind: ResultKind) {
  return events.filter((e) => !isMulti(e.event_id) && scores(e, kind).points.length > 1);
}
export function selectHistory(events: SummaryEvent[], kind: ResultKind, id?: string) {
  const options = historyOptions(events, kind);
  return options.find((e) => e.event_id === id) ?? options[0];
}
export const gainRows = (s: Story, key: GainsKey) => key === "gains" ? s.p.gains : s.p.average_gains;
export function gainBaseline(rows: SummaryGain[]) {
  if (!rows.some((g) => g.from_first)) return "before";
  return rows.every((g) => g.from_first) ? "fromFirst" : "mixedFirst";
}
export const gainPercent = (value: number, k = 1) => value ? `↑ ${(value * k).toFixed(1)}%` : "↑ <0.1%";

export function gapLabel({ label }: Pick<Story, "label">, row: Story["p"]["near_pbs"][number]) {
  return row.gap ? `+${formatRankingResult(row.gap, row.event_id, row.kind)}` : label("pbTie");
}
