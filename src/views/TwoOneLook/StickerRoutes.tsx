import { useMemo } from "react";
import { FiArrowRight, FiCornerUpLeft, FiMinus } from "react-icons/fi";
import { useI18n } from "@/contexts/I18nProvider";
import { palette, trackColors } from "./CubeNet";
import { connectedWhites, faceOrigins, grid, right, routes } from "./net";
import { address, type Target } from "./training";
import styles from "./TwoOneLook.module.css";

type Props = { start: string[][]; end: string[][]; tracks: Target[]; focus: number | null; onFocus: (index: number | null) => void };

export default function StickerRoutes({ start, end, tracks, focus, onFocus }: Props) {
  const { t } = useI18n();
  const lines = useMemo(() => routes(tracks), [tracks]);
  const toggle = (i: number) => onFocus(focus === i ? null : i);
  const pins = lines.flatMap(({ from, to }, i) => [{ ...from, i }, { ...to, i }]);
  function connected(side: "from" | "to") {
    const groups = connectedWhites(lines.map(line => line[side]));
    return <div className={styles.connected} data-connected={side}>
      {groups.length ? t("look.connected") : t("look.separate")}
      {groups.map(({ face, indices }) => <span key={face} data-face={face}>
        {face}
        {indices.map(i => <button type="button" key={i} style={{ backgroundColor: trackColors[i] }} aria-pressed={focus === i}
          onClick={() => toggle(i)}>{i + 1}</button>)}
      </span>)}
    </div>;
  }
  return <div className={styles.routes} data-routes="">
    <div className={styles.titles}>
      <h2>{t("look.whiteStart")}</h2><FiArrowRight /><h2>{t("look.whiteEnd")}</h2>
      {connected("from")}<span />{connected("to")}
    </div>
    <svg viewBox="0 -35 609 268" aria-hidden="true">
      {[start, end].map((stickers, side) => <g key={side} data-map={side ? "end" : "start"} transform={`translate(${side * right} 0)`}>
        {grid.map(({ cell, slot, x, y }) => <rect key={cell} x={x - 15} y={y - 15} width="30" height="30" rx="4"
          fill={palette[stickers[slot][cell % 3]]} fillOpacity=".55" />)}
        {faceOrigins.map(({ face, x, y }) =>
          <text key={face} x={x + 16} y={y + 21} textAnchor="middle" fontSize="14" fontWeight="bold" fill="#425d6e" stroke="#eef5f8" strokeWidth="4" paintOrder="stroke">{face}</text>)}
      </g>)}
      {lines.map(({ from, to, d, tip, angle }, i) => <g key={i} data-route={i + 1} data-from={from.cell} data-to={to.cell}
        opacity={focus === null || focus === i ? 1 : .08} onClick={() => toggle(i)}>
        <path d={d} fill="none" stroke="white" strokeWidth="7" />
        <path data-curve="" d={d} fill="none" stroke={trackColors[i]} strokeWidth="3.5" strokeDasharray={from.cell === to.cell ? "7 5" : undefined} />
        <path data-arrow="" d="M-15 -8 L0 0 L-15 8 L-12 0 Z" transform={`translate(${tip.x} ${tip.y}) rotate(${angle})`}
          stroke="white" strokeWidth="3" strokeLinejoin="round" paintOrder="stroke" fill={trackColors[i]} />
      </g>)}
      {/* Draw the outlines together so adjacent white stickers on a face form one bar. */}
      {pins.map(({ cell, x, y }, k) => <rect key={k} x={x - 16} y={y - 16} width="32" height="32" rx="5" fill="white"
        stroke="#365a6b" strokeWidth="3.5" data-pin={cell} />)}
      {pins.map(({ x, y, i }, k) => <g key={k} transform={`translate(${x} ${y})`} onClick={() => toggle(i)}>
        <rect x="-16" y="-16" width="32" height="32" rx="5" fill="white" />
        <g opacity={focus === null || focus === i ? 1 : .25}>
          <circle r="10.6" fill={trackColors[i]} />
          <text y="5.5" fontSize="16" fontWeight="bold" fill="white" textAnchor="middle">{i + 1}</text>
        </g>
      </g>)}
    </svg>
    <div className={styles.paths}>
      {tracks.map(({ path }, i) => {
        const start = path[0], end = path.at(-1)!;
        const fixed = path.every(cell => cell === start);
        return <button key={i} type="button" aria-pressed={focus === i} onClick={() => toggle(i)} data-track={i + 1}>
          <b className={styles.number} style={{ backgroundColor: trackColors[i] }}>{i + 1}</b>
          <code>{address(start, "oll")}</code>
          {end !== start ? <><FiArrowRight /><code>{address(end, "oll")}</code></> : fixed
            ? <><FiMinus />{t("look.fixed")}</> : <><FiCornerUpLeft />{t("look.returns")}</>}
        </button>;
      })}
    </div>
  </div>;
}
