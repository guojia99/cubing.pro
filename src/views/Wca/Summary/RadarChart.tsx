import { Button, Slider } from "antd";
import { useCallback, useState } from "react";
import { LuRadar, LuRotateCcw } from "react-icons/lu";
import { EventName } from "./eventName";
import { SpeedPicker, type Preferences } from "./SettingsPanel";
import { speedFor } from "./settings";
import { Animation } from "./Animation";
import type { Story } from "./charts";
import type { Context } from "./draw";
import { drawRadar, radarColors, radarHeight, type RadarSeries } from "./radar";

export function RadarChart({ story, chapter, prefs }: { story: Story; chapter: "radar" | "averageRadar"; prefs: Preferences }) {
  const { label, locale } = story;
  const kind = chapter === "radar" ? "single" : "average";
  const radar = story[chapter];
  const title = label(chapter);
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
  return <section className="recap-card recap-radar" data-chapter={chapter}>
    <div className="recap-card-head">
      <h2><LuRadar />{title}</h2>
      <div className="recap-chart-actions">
        <Button size="small" type="text" icon={<LuRotateCcw />} aria-label={label("replay")} title={label("replay")}
          onClick={() => { reset(); setReplay((n) => n + 1); }} />
        <SpeedPicker scene={chapter} label={label} prefs={prefs} />
      </div>
    </div>
    <div className="recap-radar-content">
      <div className="recap-figure">
        <div className="recap-radar-legend">
          {(["first", "last", "best"] as const).map((series) => <button key={series} type="button" aria-pressed={selected === series}
            style={{ color: radarColors(story.theme)[series] }} onClick={() => { setSeek(cursor); setSelected(selected === series ? undefined : series); }}>
            <svg width="28" height="16" viewBox="0 0 28 16" aria-hidden>
              <path d="M0 8H28" stroke="currentColor" strokeWidth="2.5" strokeDasharray={series === "first" ? "5 4" : undefined} />
              {series === "best" ? <path d="M14 1 21 8 14 15 7 8Z" fill="currentColor" /> :
                <circle cx="14" cy="8" r="4" strokeWidth="1.6" stroke={series === "first" ? "currentColor" : "white"} fill={series === "first" ? "white" : "currentColor"} />}
            </svg>
            {legends[series]}
          </button>)}
        </div>
        <Animation key={`${kind}-${replay}`} replay={replay > 0} paint={paint} focus={seek} height={radarHeight} seconds={3.4} speed={speedFor(prefs.settings, chapter)} label={`${title} · ${selected ? legends[selected] : label(kind)}`} />
        <div className="recap-dates" style={{ color: "var(--sub, #51635a)", paddingInline: 8 }}>
          <span>{cursor + 1} / {timeline.length}</span>
          <Slider min={0} max={end} value={cursor} onChange={setSeek} ariaLabelForHandle={`${title} · ${label("meetResults")}`}
            ariaValueTextFormatterForHandle={meetTitle} tooltip={{ formatter: (i) => i === undefined ? null : meetTitle(i) }}
            style={{ flex: 1, minWidth: 52 }} styles={{ track: { background: "var(--accent, #648b75)" } }} />
          <time style={{ color: "inherit" }} title={meetTitle(cursor)}>{timeline[cursor].date}</time>
        </div>
      </div>
      <table aria-label={title}>
        <thead><tr>
          <th scope="col">{label("events")}</th>
          <th scope="col">{legends.first}</th>
          <th scope="col">{legends.last}</th>
          <th scope="col">{legends.best}</th>
        </tr></thead>
        <tbody>{radar.map((axis) => <tr key={axis.id}>
          <th scope="row"><EventName id={axis.id} locale={locale} /></th>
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
