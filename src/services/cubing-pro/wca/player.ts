// /v3/cube-api/wca/player/:wcaID/rank_timers



import { Request } from '@/services/cubing-pro/request';
import { AuthHeader } from '@/services/cubing-pro/auth/token';
import { ClientMessageError } from '../clientError';
import { PersonBestRanks, StaticWithTimerRank, WCACompetition, WCAPerson, WcaProfile, WCAResult } from './types';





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


export async function getWCAPersons(query: string, signal?: AbortSignal): Promise<WCAPerson[]> {
  if (query.length >= 32) throw new ClientMessageError('shared.error.queryLength');
  const response = await Request.get<WCAPerson[]>(
    `/wca/players/${encodeURIComponent(query)}`,
    {
      headers: AuthHeader(),
      signal,
    },
  );
  return response.data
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
