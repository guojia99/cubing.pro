import type { StaticAPI } from "@/services/cubing-pro/statistics/typings";
import type { RatingRanks } from "../PlayerComponents/ratingScores";

// Rank before search and pagination. Keep the roster order within ties and
// leave unrated competitors at the end, outside the numbered standings.
export function rankByPoints<T extends { points: number }>(rows: readonly T[]) {
  const sorted = [...rows].sort((a, b) => b.points - a.points);
  let rank = 0;
  return sorted.map((row, index) => {
    if (row.points !== sorted[index - 1]?.points) rank = index + 1;
    return { ...row, rank: row.points > 0 ? rank : null };
  });
}

// Each row pairs two independent leaderboards by position. Index the entire
// board once, including ties and excluding empty padding, before any filtering.
export function indexBoardRanks(boards: StaticAPI.DiyRankWCAResultStaticsResponse["data"]) {
  const events = Object.entries(boards).map(([event, rows]) => {
    const singles = new Map<string, number>();
    const averages = new Map<string, number>();
    for (const row of rows) {
      if (row.BestPersonWCAID && row.BestRank > 0) singles.set(row.BestPersonWCAID, row.BestRank);
      if (row.AvgPersonWCAID && row.AvgRank > 0) averages.set(row.AvgPersonWCAID, row.AvgRank);
    }
    return { event, singles, averages };
  });
  return (wcaId: string): RatingRanks => {
    const ranks: RatingRanks = {};
    for (const { event, singles, averages } of events) {
      ranks[event] = {
        single: { rank: singles.get(wcaId) ?? 0, count: singles.size },
        average: { rank: averages.get(wcaId) ?? 0, count: averages.size },
      };
    }
    return ranks;
  };
}
