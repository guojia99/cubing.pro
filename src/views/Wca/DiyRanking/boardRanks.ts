import { ratingEventIds, ratingRecord, type RatingRanks, type RatingRecords } from "../PlayerComponents/ratingScores";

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

// Use the raw WCA PBs for both the standings and the Kinch benchmark. Lower
// values win, including the encoded multi-blind result and its tie-breaks.
type BoardPlayer = { member: { wca_id: string }; records: RatingRecords };

function metricRanks(players: readonly BoardPlayer[], event: string, metric: "single" | "average") {
  const entries: { id: string; best: number }[] = [];
  if (metric !== "average" || event !== "333mbf") {
    for (const { member, records } of players) {
      const best = ratingRecord(records, event)?.[metric]?.best;
      if (best && best > 0) entries.push({ id: member.wca_id, best });
    }
  }
  entries.sort((a, b) => a.best - b.best);
  const ranks = new Map<string, number>();
  let rank = 0;
  entries.forEach(({ id, best }, index) => {
    if (best !== entries[index - 1]?.best) rank = index + 1;
    ranks.set(id, rank);
  });
  const best = entries[0]?.best;
  return (id: string) => ({ rank: ranks.get(id) ?? 0, count: ranks.size, best });
}

export function indexBoardRanks(players: readonly BoardPlayer[]) {
  const events = ratingEventIds.map(event => ({
    event, single: metricRanks(players, event, "single"), average: metricRanks(players, event, "average"),
  }));
  return (id: string): RatingRanks => {
    const ranks: RatingRanks = {};
    for (const { event, single, average } of events) {
      ranks[event] = { single: single(id), average: average(id) };
    }
    return ranks;
  };
}
