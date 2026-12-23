import { AuthHeader } from "@/services/cubing-pro/auth/token";
import { Request, type ApiRequestConfig } from "@/services/cubing-pro/request";
import type { KinChSorResult, StaticAPI } from "@/services/cubing-pro/statistics/typings";
import type { EventRecords, WCACompetition, WCAPerson, WCAResult } from "@/services/cubing-pro/wca/types";

type DiyRankingResponse<T> = { data: StaticAPI.DiyRankingPage<T> };
type DiyRankingFilter = StaticAPI.DiyRankingPageRequest & { events: string[] };

const base = "diy_static/diy_rankings";
const boardPath = (key: string) => `${base}/${encodeURIComponent(key)}`;

export async function apiDiyRanking(
  key: string,
  config?: ApiRequestConfig,
): Promise<StaticAPI.DiyRankWCAResultStaticsResponse> {
  const response = await Request.get<StaticAPI.DiyRankWCAResultStaticsResponse>(
    boardPath(key),
    config,
  );
  return response.data;
}

export async function apiDiyRankingKinch(
  key: string,
  req: DiyRankingFilter,
  config?: ApiRequestConfig,
): Promise<DiyRankingResponse<KinChSorResult>> {
  const response = await Request.post<DiyRankingResponse<KinChSorResult>>(
    `${boardPath(key)}/kinch`, req, config,
  );
  return response.data;
}

export async function apiGetAllDiyRankingKey(config?: ApiRequestConfig): Promise<{ data: StaticAPI.DiyRankKeyValue[] }> {
  const response = await Request.get<{ data: StaticAPI.DiyRankKeyValue[] }>(
    base, config,
  );
  return response.data;
}

export async function apiDeleteRanking(key: string): Promise<void> {
  await Request.delete(boardPath(key), { headers: AuthHeader() });
}

export async function apiUpdateRankingWithKey(
  key: string,
  description: string,
  persons: string[],
): Promise<unknown> {
  const response = await Request.post(
    boardPath(key),
    {
      description,
      persons,
    },
    { headers: AuthHeader() },
  );
  return response.data;
}

export async function apiCreateRanking(key: string, description: string): Promise<unknown> {
  const response = await Request.post(
    base,
    {
      description,
      key,
    },
    { headers: AuthHeader() },
  );
  return response.data;
}

export async function apiDiyRankingSor(
  key: string,
  req: DiyRankingFilter & { withSingle: boolean; withAvg: boolean },
  config?: ApiRequestConfig,
): Promise<DiyRankingResponse<StaticAPI.SorResult>> {
  const response = await Request.post<DiyRankingResponse<StaticAPI.SorResult>>(`${boardPath(key)}/sor`, req, config);
  return response.data;
}

export async function apiDiyRankingResults(
  key: string,
  req: StaticAPI.DiyRankingResultsRequest,
  config?: ApiRequestConfig,
): Promise<DiyRankingResponse<StaticAPI.DiyRankingResult>> {
  const response = await Request.post<DiyRankingResponse<StaticAPI.DiyRankingResult>>(`${boardPath(key)}/results`, req, config);
  return response.data;
}

export async function apiDiyRankingStats(key: string, event: string, config?: ApiRequestConfig): Promise<{ data: StaticAPI.DiyRankingEventStats }> {
  const response = await Request.get<{ data: StaticAPI.DiyRankingEventStats }>(`${boardPath(key)}/stats`, { ...config, params: { event } });
  return response.data;
}

export async function apiDiyRankingCoverage(
  key: string,
  req: StaticAPI.DiyRankingPageRequest,
  config?: ApiRequestConfig,
): Promise<DiyRankingResponse<StaticAPI.DiyRankingCoverageRow>> {
  const response = await Request.get<DiyRankingResponse<StaticAPI.DiyRankingCoverageRow>>(`${boardPath(key)}/coverage`, { ...config, params: req });
  return response.data;
}

export async function apiDiyRankingPersons(key: string, config?: ApiRequestConfig): Promise<{ data: StaticAPI.DiyRankingMember[] }> {
  const response = await Request.get<{ data: StaticAPI.DiyRankingMember[] }>(`${boardPath(key)}/members`, config);
  return response.data;
}

type RatingPB = Pick<NonNullable<EventRecords["single"]>, "best" | "world_rank" | "world_count">;
export type DiyRatingInput = {
  personal_records: Record<string, { single?: RatingPB; average?: RatingPB }>;
  competition_count: number;
  competitions: Pick<WCACompetition, "id" | "name" | "start_date" | "championship_types">[];
  results: (Pick<WCAResult, "id" | "competition_id" | "event_id" | "round_type_id" | "pos" | "best" | "average" | "attempts"> & {
    regional_single_record?: string | null;
    regional_average_record?: string | null;
  })[];
};

export async function apiDiyRatingInputs(key: string, persons: string[], config?: ApiRequestConfig) {
  const response = await Request.post<{ data: Record<string, DiyRatingInput> }>(
    `${boardPath(key)}/rating_inputs`, { persons }, config,
  );
  return response.data.data;
}

export async function apiLookupDiyRankingPersons(persons: string[], signal?: AbortSignal): Promise<WCAPerson[]> {
  const response = await Request.post<{ data: WCAPerson[] }>("diy_static/players", { persons }, { headers: AuthHeader(), signal });
  return response.data.data;
}

export async function apiDiyRankingRecordSummary(key: string, config?: ApiRequestConfig): Promise<{ data: StaticAPI.DiyRankingRecordSummary[] }> {
  const response = await Request.get<{ data: StaticAPI.DiyRankingRecordSummary[] }>(`${boardPath(key)}/record_summary`, config);
  return response.data;
}

export async function apiDiyRankingRecordHistory(
  key: string,
  req: StaticAPI.DiyRankingPageRequest & { event: string; average: boolean },
  config?: ApiRequestConfig,
): Promise<DiyRankingResponse<StaticAPI.DiyRankingHistoricRecord>> {
  const response = await Request.get<DiyRankingResponse<StaticAPI.DiyRankingHistoricRecord>>(`${boardPath(key)}/record_history`, { ...config, params: req });
  return response.data;
}

export async function apiDiyRankingMonthlyTrend(
  key: string,
  req: { event: string; average: boolean },
  config?: ApiRequestConfig,
): Promise<{ data: StaticAPI.DiyRankingMonthlyPoint[] }> {
  const response = await Request.get<{ data: StaticAPI.DiyRankingMonthlyPoint[] }>(`${boardPath(key)}/monthly_trend`, { ...config, params: req });
  return response.data;
}

export async function apiDiyRankingPodiumStandings(
  key: string,
  req: StaticAPI.DiyRankingPageRequest & { event?: string; medal?: number },
  config?: ApiRequestConfig,
): Promise<DiyRankingResponse<StaticAPI.DiyRankingPodiumStanding>> {
  const response = await Request.get<DiyRankingResponse<StaticAPI.DiyRankingPodiumStanding>>(`${boardPath(key)}/podium_standings`, { ...config, params: req });
  return response.data;
}

export async function apiDiyRankingPodiums(
  key: string,
  req: StaticAPI.DiyRankingPageRequest & { event?: string; medal?: number },
  config?: ApiRequestConfig,
): Promise<DiyRankingResponse<StaticAPI.DiyRankingPodiumResult>> {
  const response = await Request.get<DiyRankingResponse<StaticAPI.DiyRankingPodiumResult>>(`${boardPath(key)}/podiums`, { ...config, params: req });
  return response.data;
}
