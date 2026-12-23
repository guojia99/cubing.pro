import type { StaticAPI } from "@/services/cubing-pro/statistics/typings";
import { ratingRecord, type RatingRanks, type RatingRecords } from "../PlayerComponents/ratingScores";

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
export function indexBoardRanks(boards: StaticAPI.DiyRankWCAResultStaticsResponse["data"],
  players: ReadonlyMap<string, { records: RatingRecords }>) {
  const events = Object.entries(boards).map(([id, rows]) => {
    const event = id.toLowerCase();
    const singles = new Map<string, number>();
    const averages = new Map<string, number>();
    let bestSingle: number | undefined;
    let bestAverage: number | undefined;
    // Use the actual leader's raw PB. The board's formatted strings lose precision
    // for FMC and encode multi-blind differently from the rating inputs.
    for (const row of rows) {
      if (row.BestRank === 1) bestSingle ??= ratingRecord(players.get(row.BestPersonWCAID)?.records, event)?.single?.best;
      if (row.AvgRank === 1) bestAverage ??= ratingRecord(players.get(row.AvgPersonWCAID)?.records, event)?.average?.best;
      if (row.BestPersonWCAID && row.BestRank > 0) singles.set(row.BestPersonWCAID, row.BestRank);
      if (row.AvgPersonWCAID && row.AvgRank > 0) averages.set(row.AvgPersonWCAID, row.AvgRank);
    }
    return { event, singles, averages, bestSingle, bestAverage };
  });
  return (wcaId: string): RatingRanks => {
    const ranks: RatingRanks = {};
    for (const { event, singles, averages, bestSingle, bestAverage } of events) {
      ranks[event] = {
        single: { rank: singles.get(wcaId) ?? 0, count: singles.size, best: bestSingle },
        average: { rank: averages.get(wcaId) ?? 0, count: averages.size, best: bestAverage },
      };
    }
    return ranks;
  };
}
