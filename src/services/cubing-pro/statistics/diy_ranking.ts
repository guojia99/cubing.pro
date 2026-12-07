import { AuthHeader } from "@/services/cubing-pro/auth/token";
import { Request, type ApiRequestConfig } from "@/services/cubing-pro/request";
import type { KinChSorResult, StaticAPI } from "@/services/cubing-pro/statistics/typings";
import type { WCAPerson } from "@/services/cubing-pro/wca/types";

type DiyRankingPage<T> = { data: { items: T[]; total: number } };
type DiyRankingFilter = { page: number; size: number; events: string[] };

const base = "diy_static/diy_rankings";
const boardPath = (key: string) => `${base}/${encodeURIComponent(key)}`;

export async function apiDiyRanking(
  key: string,
): Promise<StaticAPI.DiyRankWCAResultStaticsResponse> {
  const response = await Request.get<StaticAPI.DiyRankWCAResultStaticsResponse>(
    boardPath(key),
    {},
  );
  return response.data;
}

export async function apiDiyRankingKinch(
  key: string,
  req: DiyRankingFilter,
  config?: ApiRequestConfig,
): Promise<DiyRankingPage<KinChSorResult>> {
  const response = await Request.post<DiyRankingPage<KinChSorResult>>(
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
): Promise<DiyRankingPage<StaticAPI.SorResult>> {
  const response = await Request.post<DiyRankingPage<StaticAPI.SorResult>>(`${boardPath(key)}/sor`, req, config);
  return response.data;
}

export async function apiDiyRankingResults(
  key: string,
  req: StaticAPI.DiyRankingResultsRequest,
  config?: ApiRequestConfig,
): Promise<DiyRankingPage<StaticAPI.DiyRankingResult>> {
  const response = await Request.post<DiyRankingPage<StaticAPI.DiyRankingResult>>(`${boardPath(key)}/results`, req, config);
  return response.data;
}

export async function apiDiyRankingPersons(key: string, config?: ApiRequestConfig): Promise<{ data: StaticAPI.DiyRankingMember[] }> {
  const response = await Request.get<{ data: StaticAPI.DiyRankingMember[] }>(`${boardPath(key)}/members`, config);
  return response.data;
}

export async function apiLookupDiyRankingPersons(persons: string[], signal?: AbortSignal): Promise<WCAPerson[]> {
  const response = await Request.post<{ data: WCAPerson[] }>("diy_static/players", { persons }, { headers: AuthHeader(), signal });
  return response.data.data;
}
