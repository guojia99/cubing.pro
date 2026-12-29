import { Request } from "../request";

export type CompetitionOption = { id: string; name: string };
export type Candidate = { group: string; number: number; extra: boolean; moves: string };
type RoundSet = { competition: string; event: string; round: string; rounds: string[]; scrambles: Candidate[] };

export async function searchCompetitions(q: string, signal: AbortSignal) {
  return (await Request.get<CompetitionOption[]>("/wca/competitions", { params: { q }, signal, timeout: 15000 })).data;
}

export async function getRoundSet(competition: string, event: string, round: string, signal: AbortSignal) {
  const path = `/wca/competitions/${encodeURIComponent(competition)}/scrambles`;
  return (await Request.get<RoundSet>(path, { params: { event, round: round || undefined }, signal, timeout: 15000 }))
    .data;
}
