import { Switch } from "antd";
import { useEffect, useRef, useState } from "react";
import type { Story } from "./charts";
import { drawQR } from "./qr";
import { artUrl, loadArtwork, summaryLink, themes, themeStyle, type Artwork, type Theme } from "./themes";
import { drawIllustration } from "./illustration";

export function useArtwork(theme: Theme) {
  const [result, setResult] = useState<{ key: Theme; art: Artwork }>();
  useEffect(() => {
    let active = true;
    void loadArtwork(theme).then(art => { if (active) setResult({ key: theme, art }); });
    return () => { active = false; };
  }, [theme]);
  return result?.key === theme ? result.art : undefined;
}

export function ThemePicker({ theme, qr, label, change }: {
  theme: Theme; qr: boolean; label: Story["label"]; change: (key: Theme, qr: boolean) => void;
}) {
  return <div className="recap-style-bar">
    <div className="recap-styles" role="group" aria-label={label("theme")}>
      {themes.map(key => <button key={key} type="button" data-style={key} style={themeStyle(key)}
        aria-pressed={theme === key} onClick={() => change(key, qr)}>
        <i aria-hidden style={{ backgroundImage: `url(${artUrl(key)})` }} />
        {label(key === "plain" ? "classic" : key)}
      </button>)}
    </div>
    <label><Switch size="small" checked={qr} aria-label={label("qr")} onChange={value => change(theme, value)} />{label("qr")}</label>
  </div>;
}

export function ShareCode({ story }: { story: Story }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!.getContext("2d")!;
    c.clearRect(0, 0, 424, 424);
    drawQR(c, story, 0, 0, 424);
  }, [story]);
  return <a className="recap-qr" href={summaryLink(story)} target="_blank" rel="noreferrer">
    <canvas width={424} height={424} ref={ref} aria-hidden />{story.label("scan")}
  </a>;
}

export function Illustration({ story }: { story: Story }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const wide = story.theme === "ink" || story.theme === "pixel";
  const width = wide ? 1240 : 720;
  useEffect(() => {
    const c = ref.current!.getContext("2d")!;
    c.clearRect(0, 0, width, c.canvas.height);
    drawIllustration(c, story, 0, 0, width, c.canvas.height);
  }, [story, width]);
  return <canvas className="recap-illustration" ref={ref} width={width} height={wide ? 428 : 572} aria-hidden />;
}
