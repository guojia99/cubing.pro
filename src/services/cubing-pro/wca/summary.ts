import { Request } from "../request";
import { isRestrictedPlayer } from "./player";

export const periods = [1, 3, 5, 10, "all"] as const;
export type Period = (typeof periods)[number];
export type SummaryCity = {
  new: boolean; city: string; country: string; lat: number; lng: number; located: boolean;
  first_date: string; competitions: number;
};
type SummaryBucket = {
  label: string; competitions: number; solved: number; rounds: number; finals: number; podiums: number;
  pbs: number; single_pbs: number; average_pbs: number;
};
export type SummaryGain = { event_id: string; from_first: boolean; before: number; best: number; percent: number };
export type SummaryRank = {
  scope: string; rank: number; event_id: string; kind: "single" | "average"; best: number; month: string;
};
type SummaryRecord = { event_id: string; before: number; best: number; start: string; end: string; days: number };
type SummaryPoint = { meet_id: string; date: string; best: number };
export type SummaryEvent = {
  event_id: string; rounds: number; solved: number; pbs: number; best: number; average: number;
  clean_rounds: number; previous_best: number; previous_average: number; first_single: number; first_average: number;
  single_pbs: number; average_pbs: number; attempts: number; success_rate: number;
  source: (Competition & { round: string; attempt: number; scrambles: { group: string; moves: string }[] }) | null;
  history: SummaryPoint[]; average_history: SummaryPoint[]; average_meet_id: string;
};
type Meet = Competition & { solved: number; pbs: number; events: number };
type Competition = { id: string; name: string; date: string };
export type SummaryPeriod = {
  career: boolean; years: number; start_year: number; competitions: number; rounds: number;
  event_count: number; city_count: number; multi_city: number;
  attempts: number; solved: number; dnf: number; dns: number; success_rate: number;
  pbs: number; single_pbs: number; average_pbs: number;
  double_pbs: number; pb_meets: number; pb_streak: number; pb_streak_start: string; pb_streak_end: string;
  longest_single: SummaryRecord | null; longest_average: SummaryRecord | null;
  finals: number; podiums: number; medals: [number, number, number];
  first: Competition; last: Competition; timeline_ids: string[]; elapsed_days: number;
  trend: SummaryBucket[]; peaks: SummaryBucket[];
  top_city: SummaryCity | null; top_pb_event: Pick<SummaryEvent, "event_id" | "pbs"> | null;
  cities: SummaryCity[];
  events: SummaryEvent[];
  active_months: number; longest_streak: number; streak_start: string; streak_end: string;
  calendar: number[]; new_cities: number; debuts: string[]; clean_rounds: number;
  gains: SummaryGain[]; average_gains: SummaryGain[];
  near_pbs: { event_id: string; kind: "single" | "average"; meet_id: string; before: number; best: number; gap: number }[];
  consistency: { event_id: string; rounds: number; near_best: number; best: number; median: number; percent: number }[];
  placements: { event_id: string; meet_id: string; place: number; finals: number; podiums: number }[]; top_ten: number;
  best_ranks?: SummaryRank[];
  most_pbs: Meet; most_solved: Meet; most_events: Meet;
  repeat_peers: number; peer_count: number; new_peers: number; returning_peers: number;
  peers: { wca_id: string; name: string; competitions: number; meet_ids: string[] }[];
};
export type PlayerSummary = {
  meets: Record<string, Competition>;
  wca_id: string; name: string; year: number; first_year: number; as_of: string; periods: SummaryPeriod[];
};

function validPeriod(p: SummaryPeriod) {
  if (!Array.isArray(p?.events) || !Array.isArray(p.cities) || !Number.isInteger(p.competitions)) return false;
  if (p.competitions === 0) return p.events.length === 0;
  if (!p.first?.id || !p.last?.id || !p.events.length || ![p.trend, p.peaks, p.debuts, p.gains, p.average_gains,
    p.near_pbs, p.consistency, p.placements].every(Array.isArray)) return false;
  if (p.competitions > 1 && !Array.isArray(p.calendar)) return false;
  return p.events.every((e) => typeof e?.event_id === "string" && Array.isArray(e.history) && Array.isArray(e.average_history) &&
    (!e.source || (Array.isArray(e.source.scrambles) && e.source.scrambles.every((s) => typeof s?.moves === "string"))));
}

export async function getPlayerSummary(id: string, year: number, signal: AbortSignal) {
  const response = await Request.get<PlayerSummary>(`/wca/player/${encodeURIComponent(id)}/summary`, {
    params: { year }, signal,
  });
  const report = response.data;
  if (report?.wca_id !== id || report.year !== year || !Array.isArray(report.periods) || !report.meets ||
      typeof report.name !== "string" || !Number.isInteger(report.first_year)) {
    throw new Error("Invalid summary response");
  }
  report.periods = report.periods.filter(validPeriod);
  for (const period of report.periods) {
    // Older reports and snapshots without monthly rankings still have a usable recap.
    period.best_ranks = Array.isArray(period.best_ranks) ? period.best_ranks.filter((r) =>
      Number.isInteger(r?.rank) && r.rank > 0 && Number.isInteger(r.best) && r.best > 0 &&
      typeof r.scope === "string" && r.scope && typeof r.event_id === "string" && r.event_id &&
      (r.kind === "single" || r.kind === "average") && typeof r.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(r.month) &&
      +r.month.slice(0, 4) >= period.start_year && +r.month.slice(0, 4) <= year).slice(0, 3) : [];
    if (period.peers?.length) period.peers = period.peers.filter((peer) => !isRestrictedPlayer(peer.wca_id));
  }
  return report;
}
