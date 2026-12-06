import type { WcaProfilePerson } from "@/services/cubing-pro/wca/types";
import { eventOrder } from "../utils/events";
import { get333MBOResult, resultsTimeFormat } from "../utils/wca_results";

export type RankingMetric = "single" | "average";

export interface RankingRow {
  rank: number;
  wcaId: string;
  name: string;
  country: string | undefined;
  result: number;
}

export function extractWcaIds(text: string): string[] {
  const ids = new Set<string>();
  for (const [, id] of text.matchAll(/(?:^|[^a-z0-9])(\d{4}[a-z]{4}\d{2})(?![a-z0-9])/gi)) {
    ids.add(id.toUpperCase());
  }
  return [...ids];
}

function isRankable(value: number | undefined): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

export function getRankingEvents(profiles: readonly WcaProfilePerson[]): string[] {
  const events = new Set<string>();
  for (const { personal_records } of profiles) {
    for (const [event, record] of Object.entries(personal_records)) {
      if (isRankable(record?.single?.best) || isRankable(record?.average?.best)) {
        events.add(event);
      }
    }
  }

  const official = eventOrder.filter((event) => events.has(event));
  const other = [...events].filter((event) => !eventOrder.includes(event)).sort();
  return [...official, ...other];
}

export function rankProfiles(
  profiles: readonly WcaProfilePerson[],
  event: string,
  metric: RankingMetric,
): RankingRow[] {
  const entries = profiles.flatMap(({ person, personal_records }) => {
    const result = personal_records[event]?.[metric]?.best;
    if (!isRankable(result)) return [];
    return [{
      wcaId: person.wca_id,
      name: person.name,
      country: person.country_iso2 || person.country?.name,
      result,
    }];
  });

  // WCA encodes valid bests in ascending order, including the multi-blind tiebreaks.
  entries.sort((a, b) => a.result - b.result || a.wcaId.localeCompare(b.wcaId));
  let rank = 0;
  return entries.map((entry, index) => {
    if (entry.result !== entries[index - 1]?.result) rank = index + 1;
    return { ...entry, rank };
  });
}

export function formatRankingResult(value: number, event: string, metric: RankingMetric): string {
  if (event === "333fm") {
    return metric === "average" ? (value / 100).toFixed(2) : String(value);
  }
  if (event === "333mbo") {
    const { solved, attempted, formattedTime } = get333MBOResult(value);
    return `${solved}/${attempted} ${formattedTime}`;
  }
  return resultsTimeFormat(value, event, metric === "average");
}
