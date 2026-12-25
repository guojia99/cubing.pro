import { useState, type ReactNode } from "react";
import { LuChevronDown } from "react-icons/lu";
import { EventName } from "./eventName";
import { formatRankingResult } from "../CustomRanking/ranking";
import type { Story } from "./charts";
import { gainBaseline, gainPercent, gainRows, gapLabel, nearRows, resultKind, scores } from "./results";
import { calendarPeak, type Chapter } from "./story";

function Table({ title, columns, extra, children }: { title: string; columns: ReactNode[]; extra?: ReactNode; children: () => ReactNode }) {
  // A long career can have hundreds of rows per event. Build them only on demand.
  const [open, setOpen] = useState(false);
  return <details className="recap-list" onToggle={(e) => setOpen(e.currentTarget.open)}>
    <summary>{title}<LuChevronDown /></summary>
    {open && extra}
    {open && <div className="recap-table"><table>
      <thead><tr>{columns.map((name, i) => <th key={i} scope="col">{name}</th>)}</tr></thead>
      <tbody>{children()}</tbody>
    </table></div>}
  </details>;
}

export function ResultDetails({ story, chapter }: { story: Story; chapter: Chapter }) {
  const { p, label, locale, report } = story;
  const name = (id: string) => <EventName id={id} locale={locale} />;
  const meet = (id?: string) => {
    const item = id && report.meets[id];
    return item ? <span className="recap-result-meet"><time dateTime={item.date}>{item.date}</time>{item.name}</span> : null;
  };
  if (chapter === "gains" || chapter === "averageGains") {
    const rows = gainRows(story, chapter), kind = resultKind(chapter), baseline = gainBaseline(rows);
    return <Table title={label("fullList", rows.length)} columns={[label("events"), label(baseline === "fromFirst" ? "fromFirst" : "before"), label(chapter)]}>
      {() => rows.map(({ event_id: id, from_first, before, best, percent }) => {
        const event = p.events.find((e) => e.event_id === id);
        return <tr key={id}>
          <th scope="row">{name(id)}{baseline === "mixedFirst" && from_first && " *"}
            {meet(kind === "average" ? event?.average_meet_id : event?.source?.id)}</th>
          <td>{formatRankingResult(before, id, kind)} → {formatRankingResult(best, id, kind)}</td>
          <td className="recap-gain">{gainPercent(percent)}</td>
        </tr>;
      })}
    </Table>;
  }
  if (chapter === "history" || chapter === "averageHistory") {
    const event = story[chapter]!, kind = resultKind(chapter), { points, best } = scores(event, kind);
    return <Table title={`${label("meetResults")} · ${points.length}`} columns={[name(event.event_id), label(kind)]}>
      {() => points.map((point) => <tr key={point.meet_id}>
        <th scope="row">{meet(point.meet_id)}</th>
        <td className={point.best === best ? "recap-best" : undefined}>{formatRankingResult(point.best, event.event_id, kind)}</td>
      </tr>)}
    </Table>;
  }
  if (chapter === "singleNearPB" || chapter === "averageNearPB") {
    const rows = nearRows(p, chapter);
    return <Table title={`${label("meetResults")} · ${rows.length}`} columns={[label("events"), label("before"), label("pbGap")]}>
      {() => rows.map((row) => <tr key={row.event_id}>
        <th scope="row">{name(row.event_id)}{meet(row.meet_id)}</th>
        <td>{formatRankingResult(row.before, row.event_id, row.kind)} → {formatRankingResult(row.best, row.event_id, row.kind)}</td>
        <td>{gapLabel(story, row)}</td>
      </tr>)}
    </Table>;
  }
  if (chapter === "consistency") return <Table title={label("fullList", p.consistency.length)}
    columns={[label("events"), label("average"), label("median"), label("nearBest"), label("share")]}>
    {() => p.consistency.map(({ event_id: id, best, median, near_best, rounds, percent }) => <tr key={id}>
      <th scope="row">{name(id)}</th><td>{formatRankingResult(best, id, "average")}</td>
      <td>{formatRankingResult(median, id, "average")}</td><td>{near_best} / {rounds}</td><td>{percent.toFixed(1)}%</td>
    </tr>)}
  </Table>;
  if (chapter === "placements") return <Table title={label("fullList", p.placements.length)}
    columns={[label("events"), label("bestPlace"), label("placedFinals"), label("podiums")]}>
    {() => p.placements.map(({ event_id: id, place, meet_id, finals, podiums }) => <tr key={id}>
      <th scope="row">{name(id)}{meet(meet_id)}</th><td>#{place}</td><td>{finals}</td><td>{podiums}</td>
    </tr>)}
  </Table>;
  if (chapter === "favorites") return <Table title={label("fullList", p.events.length)}
    columns={(["events", "single", "average", "singlePB", "averagePB", "solved", "attempts", "rate", "cleanRounds"] as const).map((k) => label(k))}>
    {() => p.events.map((row) => <tr key={row.event_id}>
      <th scope="row">{name(row.event_id)}</th>
      <td>{row.best ? formatRankingResult(row.best, row.event_id, "single") : "—"}</td>
      <td>{row.average ? formatRankingResult(row.average, row.event_id, "average") : "—"}</td>
      <td>{row.single_pbs}</td><td>{row.average_pbs}</td><td>{row.solved}</td><td>{row.attempts}</td>
      <td>{row.attempts ? `${row.success_rate.toFixed(1)}%` : "—"}</td><td>{row.clean_rounds} / {row.rounds}</td>
    </tr>)}
  </Table>;
  if (chapter === "calendar" || chapter === "singlePB" || chapter === "averagePB") {
    const unit = label(p.years === 1 ? "monthly" : "yearly");
    const keys = chapter === "singlePB" ? ["single_pbs"] as const : chapter === "averagePB" ? ["average_pbs"] as const :
      ["competitions", "rounds", "solved", "pbs", "finals", "podiums"] as const;
    const columns = [unit, ...keys.map((k) => label(k === "single_pbs" ? "singlePB" : k === "average_pbs" ? "averagePB" : k))];
    const extra = chapter === "calendar" && <div className="recap-calendar-stats">
      {p.longest_streak > 1 && !!p.peaks.length && <span>{calendarPeak(story)}</span>}
      {!!p.pb_meets && <span>{label("pbMeets")} × {p.pb_meets}</span>}
      {!!p.double_pbs && <span>{label("doublePB")} × {p.double_pbs}</span>}
      {p.top_pb_event && <span>{label("topPB")} · {name(p.top_pb_event.event_id)} × {p.top_pb_event.pbs}</span>}
    </div>;
    return <Table title={`${unit} · ${label(chapter)}`} columns={columns} extra={extra}>
      {() => p.trend.map((v) => <tr key={v.label}><th scope="row">{v.label}</th>{keys.map((k) => <td key={k}>{v[k]}</td>)}</tr>)}
    </Table>;
  }
  return null;
}
