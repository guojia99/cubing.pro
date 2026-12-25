import { apiDiyRatingRoster } from "@/services/cubing-pro/statistics/diy_ranking";
import { ratingDate, ratingHistory } from "../PlayerComponents/ratingScores";
import { indexBoardRanks } from "./boardRanks";

// Derive the history axes once and release the raw attempts. Both comparison
// scopes and all pages then use exactly the same roster and competition dates.
export async function loadRoster(board: string, signal: AbortSignal) {
  const rows = await apiDiyRatingRoster(board, { signal });
  signal.throwIfAborted();
  const now = ratingDate(rows[0]?.rating_targets?.as_of);
  const players = rows.map(({ member, input }) => ({
    member,
    missing: input === null,
    records: input?.personal_records ?? {},
    history: ratingHistory(input?.competitions ?? [], input?.results ?? [], input?.competition_count ?? 0, now),
  }));
  return { players, targets: rows[0]?.rating_targets, ranksFor: indexBoardRanks(players) };
}
