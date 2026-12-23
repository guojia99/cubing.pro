import { isAxiosError } from "axios";
import { apiDiyRatingInputs, type DiyRatingInput } from "@/services/cubing-pro/statistics/diy_ranking";
import type { StaticAPI } from "@/services/cubing-pro/statistics/typings";
import { getWCAPersonCompetitions, getWCAPersonProfile, getWCAPersonResults } from "@/services/cubing-pro/wca/player";
import { ratingHistory } from "../PlayerComponents/ratingScores";

function ratingData(input: DiyRatingInput, now: Date) {
  return {
    records: input.personal_records ?? {},
    history: ratingHistory(input.competitions ?? [], input.results ?? [], input.competition_count, now),
  };
}

type RatingData = ReturnType<typeof ratingData> & { missing?: boolean };
const missingPlayer: RatingData = { missing: true, records: {}, history: ratingHistory([], [], 0) };

// All players must be scored before pagination. Keep just the data needed to
// switch comparison scopes, and retain successful batches when retrying.
export function createRosterLoader() {
  const cache = new Map<string, RatingData>();
  const now = new Date();
  let useBatches = true;
  return async (board: string, members: StaticAPI.DiyRankingMember[], signal: AbortSignal, progress: (count: number) => void) => {
    const ids: string[] = [];
    for (const { wca_id: id, sub_id } of members) {
      if (sub_id === 0 || id.length !== 10) cache.set(id, missingPlayer);
      else if (!cache.has(id)) ids.push(id);
    }
    let done = members.length - ids.length;
    progress(done);
    for (let start = 0; start < ids.length; start += 25) {
      signal.throwIfAborted();
      const batch = ids.slice(start, start + 25);
      if (useBatches) {
        try {
          const inputs = await apiDiyRatingInputs(board, batch, { signal });
          signal.throwIfAborted();
          if (inputs && !Array.isArray(inputs)) {
            for (const id of batch) if (inputs[id]) cache.set(id, ratingData(inputs[id], now));
          } else {
            useBatches = false;
          }
        } catch (error) {
          signal.throwIfAborted();
          if (isAxiosError(error) && [404, 405].includes(error.response?.status ?? 0)) useBatches = false;
        }
      }
      if (useBatches) {
        done += batch.length;
        progress(done);
        continue;
      }
      // Older servers expose only the individual profile APIs. Limit work to
      // three concurrent players, even if the entire roster is on one page.
      const queue = batch.values();
      async function worker() {
        for (const id of queue) {
          signal.throwIfAborted();
          try {
            const [profile, competitions, results] = await Promise.all([
              getWCAPersonProfile(id, signal), getWCAPersonCompetitions(id, signal), getWCAPersonResults(id, signal),
            ]);
            signal.throwIfAborted();
            cache.set(id, ratingData({ ...profile, competitions, results }, now));
          } catch {
            signal.throwIfAborted();
            // Leave a failed profile out of the cache for the retry action.
          }
          progress(++done);
        }
      }
      await Promise.all([worker(), worker(), worker()]);
    }
    return new Map(cache);
  };
}
