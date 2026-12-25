import { Tooltip } from "antd";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { SpeedPicker, type Preferences } from "./SettingsPanel";
import { speedFor } from "./settings";
import type { Story } from "./charts";
import { elapsedLabel, milestones } from "./milestones";

export function Timeline({ story, prefs }: { story: Story; prefs: Preferences }) {
  const speed = speedFor(story.settings, "timeline");
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const node = ref.current!;
    const size = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    const view = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      node.dataset.visible = "";
      view.disconnect();
    });
    size.observe(node);
    view.observe(node);
    return () => { size.disconnect(); view.disconnect(); };
  }, []);
  const { p, label } = story;
  const stops = milestones(story, width);
  const single = stops.length === 1;
  const elapsed = elapsedLabel(story);
  return <div ref={ref} className="recap-endpoints" data-single={single || undefined} style={{ "--recap-speed": speed } as CSSProperties}>
    <div className="recap-card-head"><h2>{label("timeline")}</h2><SpeedPicker scene="timeline" prefs={prefs} label={label} /></div>
    <div className="recap-time-labels">
      <span>{label("first")}</span>
      {elapsed && <span>{elapsed}</span>}
      {!single && <span>{label("last")}</span>}
    </div>
    <div key={speed} className="recap-track">
      {stops.map((meet, i) => {
        const edge = i === 0 || i === stops.length - 1;
        const date = <time dateTime={meet.date}>{meet.date}</time>;
        const style = { animationDelay: `${1050 * i / speed / Math.max(1, stops.length - 1)}ms` };
        return edge ? <b className="recap-stop" key={meet.id} style={style}>{date}</b> :
          <Tooltip key={meet.id} title={meet.name} trigger={["hover", "focus"]} color="#38443e" classNames={{ root: "recap-stop-tip" }}>
            <button type="button" className="recap-stop" style={style} aria-label={`${meet.date} · ${meet.name}`}>{date}</button>
          </Tooltip>;
      })}
    </div>
    <div className="recap-time-meets"><b>{p.first.name}</b>{!single && <b>{p.last.name}</b>}</div>
  </div>;
}
