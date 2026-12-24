import { Button, Segmented, Slider } from "antd";
import { useCallback, useState } from "react";
import { LuRadar, LuRotateCcw } from "react-icons/lu";
import { CubeIcon } from "@/components/CubeIcon/cube_icon";
import { Animation } from "./Animation";
import type { Story } from "./charts";
import type { Context } from "./draw";
import { drawRadar, hasRadar, radarColors, radarHeight, type RadarSeries } from "./radar";
import type { ResultKind } from "./results";

export function RadarChart({ story }: { story: Story }) {
  const { label, locale } = story;
  const [kind, setKind] = useState<ResultKind>(hasRadar(story.radar) ? "single" : "average");
  const average = kind === "average", radar = average ? story.averageRadar : story.radar;
  const title = label(average ? "averageRadar" : "radar"), scale = label(average ? "averageScale" : "radarScale");
  const [replay, setReplay] = useState(0);
  const [selected, setSelected] = useState<RadarSeries>();
  const [seek, setSeek] = useState(-1), [playingAt, setPlayingAt] = useState(-1);
  const { timeline } = radar[0], end = timeline.length - 1;
  const cursor = seek >= 0 ? seek : playingAt >= 0 ? Math.min(playingAt, end) : end;
  const meetTitle = (index: number) => {
    const meet = timeline[index];
    return meet ? `${meet.date} · ${story.report.meets[meet.id]?.name ?? meet.id}` : "";
  };
  const legends = { first: label("radarFirst"), last: label(cursor === end ? "radarLast" : "radarLatest"), best: label(kind) };
  const reset = () => { setSeek(-1); setPlayingAt(0); setSelected(undefined); };
  const paint = useCallback((c: Context, k: number, _t: number, focus: number) => {
    const frame = drawRadar(c, story, k, false, kind, focus, selected);
    if (focus < 0 && frame !== undefined) setPlayingAt(frame);
  }, [story, kind, selected]);
  return <section className="recap-card recap-radar">
    <div className="recap-card-head">
      <h2><LuRadar />{title}</h2>
      {hasRadar(story.radar) && hasRadar(story.averageRadar) && <Segmented<ResultKind> size="small" value={kind} onChange={(value) => { reset(); setKind(value); }}
        options={(["single", "average"] as const).map((value) => ({ value, label: label(value) }))} />}
      <Button size="small" type="text" icon={<LuRotateCcw />} onClick={() => { reset(); setReplay((n) => n + 1); }}>{label("replay")}</Button>
    </div>
    <p className="recap-note">{label(average ? "averageRadarNote" : "radarNote", radar.length)} {scale}</p>
    <div className="recap-radar-content">
      <div className="recap-figure">
        <div className="recap-radar-legend">
          {(["first", "last", "best"] as const).map((series) => <button key={series} type="button" aria-pressed={selected === series}
            style={{ color: radarColors[series] }} onClick={() => { setSeek(cursor); setSelected(selected === series ? undefined : series); }}>
            <svg width="28" height="16" viewBox="0 0 28 16" aria-hidden>
              <path d="M0 8H28" stroke="currentColor" strokeWidth="2.5" strokeDasharray={series === "first" ? "5 4" : undefined} />
              {series === "best" ? <path d="M14 1 21 8 14 15 7 8Z" fill="currentColor" /> :
                <circle cx="14" cy="8" r="4" strokeWidth="1.6" stroke={series === "first" ? "currentColor" : "white"} fill={series === "first" ? "white" : "currentColor"} />}
            </svg>
            {legends[series]}
          </button>)}
        </div>
        <Animation key={`${kind}-${replay}`} replay={replay > 0} paint={paint} focus={seek} height={radarHeight} seconds={3.4} label={`${title} · ${selected ? legends[selected] : scale}`} />
        <div className="recap-dates" style={{ color: "#51635a", paddingInline: 8 }}>
          <span>{cursor + 1} / {timeline.length}</span>
          <Slider min={0} max={end} value={cursor} onChange={setSeek} ariaLabelForHandle={`${title} · ${label("meetResults")}`}
            ariaValueTextFormatterForHandle={meetTitle} tooltip={{ formatter: (i) => i === undefined ? null : meetTitle(i) }}
            style={{ flex: 1, minWidth: 52 }} styles={{ track: { background: "#648b75" } }} />
          <time style={{ color: "inherit" }} title={meetTitle(cursor)}>{timeline[cursor].date}</time>
        </div>
        <p style={{ fontSize: 12, color: "#676e6b", textAlign: "center", padding: "0 8px 8px" }}>{label("radarSeek")}</p>
      </div>
      <table aria-label={title}>
        <thead><tr>
          <th scope="col">{label("events")}</th>
          <th scope="col">{legends.first}</th>
          <th scope="col">{legends.last}</th>
          <th scope="col">{legends.best}</th>
        </tr></thead>
        <tbody>{radar.map((axis) => <tr key={axis.id}>
          <th scope="row"><span aria-hidden>{CubeIcon(axis.id, axis.id, {}, locale)}</span>{axis.name}</th>
          {(["first", "last", "best"] as const).map((key) => {
            const item = key === "last" ? axis.frames[cursor] : axis[key];
            if (!item) return <td key={key}>—</td>;
            const { value, date } = item;
            return <td key={key}>{value}{date && <time dateTime={date}>{date}</time>}</td>;
          })}
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}
