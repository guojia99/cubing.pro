import type { Story } from "./charts";
import type { PlayerSummary, SummaryPeriod } from "@/services/cubing-pro/wca/summary";

type TimelineData = {
  p: Pick<SummaryPeriod, "first" | "last" | "timeline_ids">;
  report: Pick<PlayerSummary, "meets">;
};

// Keep both bookends. On narrow surfaces, show a spread of dates from the
// server's sample, preserving the order for both playback and export.
export function milestones({ p, report }: TimelineData, width: number) {
  if (!p.first.id) return [];
  if (p.first.id === p.last.id) return [p.first];
  const capacity = width >= 700 ? 5 : width >= 450 ? 3 : width >= 320 ? 2 : width >= 224 ? 1 : 0;
  const ids = p.timeline_ids ?? [];
  const count = Math.min(capacity, ids.length);
  const middle = Array.from({ length: count }, (_, i) => {
    const index = count === 1 ? Math.floor(ids.length / 2) : Math.round(i * (ids.length - 1) / (count - 1));
    return report.meets[ids[index]];
  });
  return [p.first, ...middle, p.last];
}

export function elapsedLabel({ p, label, locale }: Story) {
  return p.career && p.elapsed_days > 0 ? label("elapsed", p.elapsed_days.toLocaleString(locale)) : "";
}
