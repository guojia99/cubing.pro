// /v3/cube-api/wca/player/:wcaID/rank_timers



import { Request } from '@/services/cubing-pro/request';
import { AuthHeader } from '@/services/cubing-pro/auth/token';
import { ClientMessageError } from '../clientError';
import { PersonBestRanks, StaticWithTimerRank, WCACompetition, WCAPerson, WcaProfile, WCAResult } from './types';

const restrictedPlayerId = atob("MjAxNlhVV0UwMg==");

export function isRestrictedPlayer(id: string) {
  return id.trim().toUpperCase() === restrictedPlayerId;
}

export async function GetPlayerRankTimers(personID: string): Promise<StaticWithTimerRank[]> {

  const response = await Request.get<{data: StaticWithTimerRank[]}>(
    `/wca/player/${personID}/rank_timers`,
    {
      headers: AuthHeader(),
    },
  );
  return response.data.data
}



// --------- 改造后的函数 ---------
export async function getWCAPersonProfile(wcaID: string, signal?: AbortSignal): Promise<WcaProfile> {
  if (wcaID.length !== 10) throw new ClientMessageError('shared.error.wcaId');
  const response = await Request.get<WcaProfile>(
    `/wca/player/${wcaID}`,
    {
      headers: AuthHeader(),
      signal,
    },
  );

  return response.data
}

export async function getWCAPersonCompetitions(wcaID: string, signal?: AbortSignal): Promise<WCACompetition[]> {
  if (wcaID.length !== 10) throw new ClientMessageError('shared.error.wcaId');
  const response = await Request.get<WCACompetition[]>(
    `/wca/player/${wcaID}/competitions`,
    {
      headers: AuthHeader(),
      signal,
    },
  );

  return response.data
}

export async function getWCAPersonResults(wcaID: string, signal?: AbortSignal): Promise<WCAResult[]> {
  if (wcaID.length !== 10) throw new ClientMessageError('shared.error.wcaId');
  const response = await Request.get<WCAResult[]>(
    `/wca/player/${wcaID}/results`,
    {
      headers: AuthHeader(),
      signal,
    },
  );
  return response.data
}


export const WCA_SEARCH_MAX_LENGTH = 32;
export type WCAPersonPage = { data: WCAPerson[]; total: number };
export class InvalidPlayerSearchResponse extends Error {}

function isPersonList(data: unknown): data is WCAPerson[] {
  return Array.isArray(data) && data.every((person) =>
    typeof person?.wca_id === 'string' && typeof person.name === 'string' &&
    (person.iso2 == null || typeof person.iso2 === 'string') &&
    (person.country_id == null || typeof person.country_id === 'string'),
  );
}

export async function getWCAPersonsPage(
  query: string,
  paging?: { page: number; size: number },
  signal?: AbortSignal,
): Promise<WCAPersonPage> {
  const keyword = query.trim();
  if (!keyword) return { data: [], total: 0 };
  if (keyword.length > WCA_SEARCH_MAX_LENGTH) throw new ClientMessageError('shared.error.queryLength');
  const { data } = await Request.get<unknown>(`/wca/players/${encodeURIComponent(keyword)}`, {
    headers: AuthHeader(), params: paging, signal,
  });

  // Older servers return the whole array, or null when no one matches.
  if (data === null) return { data: [], total: 0 };
  if (isPersonList(data)) {
    const start = paging ? (paging.page - 1) * paging.size : 0;
    return { data: paging ? data.slice(start, start + paging.size) : data, total: data.length };
  }
  if (typeof data === 'object' && 'data' in data && 'total' in data && isPersonList(data.data) &&
      typeof data.total === 'number' && Number.isSafeInteger(data.total) && data.total >= data.data.length) {
    return { data: data.data, total: data.total };
  }
  throw new InvalidPlayerSearchResponse();
}

export async function getWCAPersons(query: string, signal?: AbortSignal, limit?: number): Promise<WCAPerson[]> {
  const paging = limit ? { page: 1, size: limit } : undefined;
  return (await getWCAPersonsPage(query, paging, signal)).data;
}


export async function getPersonBestRanks(wcaID: string): Promise<PersonBestRanks> {
  if (wcaID.length !== 10) throw new ClientMessageError('shared.error.wcaId');
  const response = await Request.get<PersonBestRanks>(
    `/wca/player/${wcaID}/best_ranks`,
    {
      headers: AuthHeader(),
    },
  );

  return response.data
}
