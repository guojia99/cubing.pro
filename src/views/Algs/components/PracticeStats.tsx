"use client";

import { LuChartNoAxesCombined } from "react-icons/lu";
import { useI18n } from "@/contexts/I18nProvider";
import { computeTrimmedMean, practiceShortAverage, type FormulaPracticeHistorySummary } from "@/services/cubing-pro/algs/formulaPracticeHistory";
import { formatPracticeTime } from "./formulaPracticeTimer";

function RecentTrend({ times }: { times: number[] }) {
  if (times.length < 2) return null;
  const min = Math.min(...times);
  const range = Math.max(...times) - min;
  const points = times.map((time, index) => {
    const x = 3 + 114 * index / (times.length - 1);
    const y = range ? 35 - (time - min) * 30 / range : 20;
    return [x, y];
  });
  return <svg viewBox="0 0 120 40" aria-hidden className="fp-trend">
    <polyline points={points.join(" ")} stroke="currentColor" strokeWidth="2" fill="none" strokeLinejoin="round" />
    {points.map(([x, y], index) => <circle key={index} cx={x} cy={y} r={index === times.length - 1 ? 3 : 1.75} fill="currentColor" />)}
  </svg>;
}

interface Props {
  summary: FormulaPracticeHistorySummary | null;
  busy: boolean;
  trim: number;
}

export default function PracticeStats({ summary, busy, trim }: Props) {
  const { t, tf } = useI18n();
  const records = summary?.recentRecords ?? [];
  const mean = computeTrimmedMean(records.map(record => record.timeMs), 0);
  return <section className="fp-stats" aria-busy={busy}>
    <h3><LuChartNoAxesCombined />{t("algs.practice.stats")}</h3>
    <div className="fp-stats-heading">
      <div><p className="fp-meta"><span className="fp-mean-long">{tf("algs.practice.mean", { count: records.length })}</span>
        <span className="fp-mean-short">{t("algs.practice.meanShort")}</span></p>
        <strong className="fp-mean">{mean === null ? "—" : formatPracticeTime(mean)}</strong>
      </div>
      <RecentTrend times={records.slice(0, 12).reverse().map(record => record.timeMs)} />
    </div>
    <dl className="fp-averages">{([5, 12, 50, 100, 1000] as const).map(n => {
      const label = t(`algs.practice.ao${n}`);
      const value = n === 5 || n === 12 ? practiceShortAverage(records, n) : summary?.averages[`ao${n}`];
      const progress = tf("algs.practice.progress", { count: records.length, total: n });
      return <div key={n}>
        <dt>{label}</dt>
        <dd>{value != null ? formatPracticeTime(value) : records.length >= n ? "—" : <>
          <small>{progress}</small><progress max={n} value={records.length} aria-label={label} />
        </>}</dd>
      </div>;
    })}</dl>
    <p className="fp-meta">{trim === 50 && records.length >= 50 ? t("algs.practice.trimUnavailable") : tf("algs.practice.statistics", { trim })}</p>
  </section>;
}
