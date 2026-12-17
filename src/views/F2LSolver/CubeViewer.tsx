import { useRef, useState, type CSSProperties } from "react";
import { FiCrosshair, FiMove } from "react-icons/fi";
import { useI18n } from "@/contexts/I18nProvider";
import { translatePuzzleExtra } from "@/i18n/messages/puzzle-extra";
import { CubeNet, color } from "./CubeNet";
import { FACES, type TurnFrame } from "./engine/cube";
import type { Copy } from "./messages";
import styles from "./f2lSolver.module.css";

// Each URFDLB grid is row-major as seen from outside. CSS axes point right,
// down and toward the viewer, respectively.
const faces = {
  U: ["rotateX(90deg)", "Y", -1], R: ["rotateY(90deg)", "X", 1], F: ["", "Z", 1],
  D: ["rotateX(-90deg)", "Y", 1], L: ["rotateY(-90deg)", "X", -1], B: ["rotateY(180deg)", "Z", -1],
} as const;
const stickers = FACES.flatMap((face) => Array.from({ length: 9 }, (_, offset) => {
  const x = offset % 3 - 1, y = Math.floor(offset / 3) - 1;
  return `${faces[face][0]} translate3d(${x * 100}%, ${y * 100}%, calc(1.5 * var(--tile)))`;
}));
const home = { pitch: -28, yaw: -34 };
const arrows: Record<string, [number, number]> = {
  ArrowLeft: [-15, 0], ArrowRight: [15, 0], ArrowUp: [0, 15], ArrowDown: [0, -15],
};
function orbit(start: typeof home, dx: number, dy: number) {
  return { yaw: start.yaw + dx, pitch: Math.max(-90, Math.min(90, start.pitch + dy)) };
}

type Motion = { frame: TurnFrame; direction: number; position: number };
function Layers({ facelets, motion }: { facelets: string; motion?: Motion }) {
  const tiles = stickers.map((transform, i) => <span key={i} className={styles.tile} data-sticker={i} data-color={facelets[i]}
    style={{ transform, color: color(facelets[i]) }} />);
  if (!motion) return tiles;

  // Render the destination colors from the inverse angle back to rest. No
  // pending animation needs to finish before seeking, closing or reversing.
  const { frame: { face, moving, move }, direction, position } = motion;
  const [normal, axis, sign] = faces[face];
  const degrees = -direction * sign * (move.amount === 3 ? -1 : move.amount) * 90;
  const cuts = /^[xyz]$/.test(move.family) ? [] : /^[MES]$/.test(move.family) ? [-1, 1] : [move.family.endsWith("w") ? -1 : 1];
  const caps = cuts.map((side) => <span key={side} className={styles.cut}
    style={{ transform: `${normal} translateZ(calc(${side * 0.5} * var(--tile)))` }} />);
  return <>
    {caps}{tiles.filter((_, i) => !moving[i])}
    <div key={position} className={styles.turn} style={{ "--from": `rotate${axis}(${degrees}deg)` } as CSSProperties}>
      {caps}{tiles.filter((_, i) => moving[i])}
    </div>
  </>;
}

type Props = { facelets: string; copy: Copy; editing?: boolean; motion?: Motion };

/** Camera changes never mutate the solver's orientation or the sticker editor. */
export function CubeViewer({ facelets, copy, editing, motion }: Props) {
  const { locale } = useI18n();
  const reset = translatePuzzleExtra(locale, "puzzleExtra.resetView");
  const [view, setView] = useState(home);
  const [flat, setFlat] = useState(false);
  const showNet = flat && !editing;
  const drag = useRef<{ id: number; x: number; y: number; start: typeof home } | null>(null);
  return <div className={styles.viewer}>
    {showNet ? <CubeNet facelets={facelets} /> : <div className={styles.scene} role="group" tabIndex={0}
      aria-label={`${copy.cube} · ${copy.drag}`} data-facelets={facelets}
      onKeyDown={(event) => {
        const delta = arrows[event.key];
        if (event.key === "Home") setView(home);
        else if (delta) setView((previous) => orbit(previous, ...delta));
        else return;
        event.preventDefault();
      }}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return;
        drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, start: view };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const current = drag.current;
        if (current?.id !== event.pointerId) return;
        setView(orbit(current.start, (event.clientX - current.x) * .65, (current.y - event.clientY) * .65));
      }}
      onLostPointerCapture={(event) => { if (drag.current?.id === event.pointerId) drag.current = null; }}>
      <div className={styles.cube} data-cube-view="" style={{ transform: `rotateX(${view.pitch}deg) rotateY(${view.yaw}deg)` }}>
        <Layers facelets={facelets} motion={motion} />
      </div>
    </div>}
    <div className={styles.viewTools}>
      {!editing && <div className={styles.segment}>
        {(["3D", "2D"] as const).map((mode) => <button type="button" key={mode} aria-pressed={showNet === (mode === "2D")}
          onClick={() => setFlat(mode === "2D")}>{mode}</button>)}
      </div>}
      {!showNet && <>
        <span><FiMove />{copy.drag}</span>
        <button type="button" className={styles.icon} title={reset} aria-label={reset} onClick={() => setView(home)}><FiCrosshair /></button>
      </>}
    </div>
  </div>;
}
