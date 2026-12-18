import { useRef, useState, type CSSProperties } from "react";
import { FiCrosshair, FiMove, FiRotateCcw, FiRotateCw } from "react-icons/fi";
import { LuMoveHorizontal } from "react-icons/lu";
import { useI18n } from "@/contexts/I18nProvider";
import { translatePuzzleExtra } from "@/i18n/messages/puzzle-extra";
import { CubeNet, color } from "./CubeNet";
import { FACES, type Face, type TurnFrame } from "./engine/cube";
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
const homeYaw = -34;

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
type Display = { flat: boolean; free: boolean };

export function CubeViewer({ bottom, ...props }: Props & { bottom?: Face }) {
  // A new bottom resets the camera, but keeps both display preferences.
  const [display, setDisplay] = useState<Display>({ flat: false, free: false });
  return <CubeDisplay key={bottom} {...props} display={display} setDisplay={setDisplay} />;
}

/** Camera changes never mutate the solver's orientation or the sticker editor. */
function CubeDisplay({ facelets, copy, editing, motion, display, setDisplay }: Props & {
  display: Display; setDisplay: (display: Display) => void;
}) {
  const { locale } = useI18n();
  const reset = translatePuzzleExtra(locale, "puzzleExtra.resetView");
  const { flat, free } = display;
  const showNet = flat && !editing;
  const hint = free ? copy.drag : copy.dragHorizontal;
  const [yaw, setYaw] = useState(homeYaw);
  const [freeView, setFreeView] = useState<DOMMatrixReadOnly | null>(null);
  // Yaw around the cube's own vertical axis, before applying the viewing tilt.
  const fixedView = `rotateX(-28deg) rotateY(${yaw}deg)`;
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  function resetView() {
    setYaw(homeYaw);
    setFreeView(null);
  }
  function rotate(x: number, y: number, z: number) {
    if (!free) {
      if (y) setYaw((angle) => (angle + y) % 360);
      return;
    }
    const angle = Math.hypot(x, y, z);
    if (!angle) return;
    // Apply each drag in screen coordinates so the cube follows the pointer
    // even after a full flip. Construct matrices only on client interaction.
    const delta = new DOMMatrix().rotateAxisAngle(x, y, z, angle);
    setFreeView((previous) => delta.multiply(previous ?? new DOMMatrix(fixedView)));
  }
  return <div className={styles.viewer}>
    {showNet ? <CubeNet facelets={facelets} /> : <div className={styles.scene} role="group" tabIndex={0}
      aria-label={`${copy.cube} · ${free ? copy.freeView : copy.fixedBottom} · ${hint}`} data-facelets={facelets}
      style={{ touchAction: free ? "none" : "pan-y" }}
      onKeyDown={(event) => {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        if (!free && !["Home", "ArrowLeft", "ArrowRight"].includes(event.key)) return;
        switch (event.key) {
          case "Home": resetView(); break;
          case "ArrowUp": rotate(15, 0, 0); break;
          case "ArrowDown": rotate(-15, 0, 0); break;
          case "ArrowLeft": rotate(0, -15, 0); break;
          case "ArrowRight": rotate(0, 15, 0); break;
          case "q": case "Q": rotate(0, 0, -15); break;
          case "e": case "E": rotate(0, 0, 15); break;
          default: return;
        }
        event.preventDefault();
      }}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return;
        drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const current = drag.current;
        if (current?.id !== event.pointerId) return;
        rotate((current.y - event.clientY) * .65, (event.clientX - current.x) * .65, 0);
        current.x = event.clientX;
        current.y = event.clientY;
      }}
      onLostPointerCapture={(event) => { if (drag.current?.id === event.pointerId) drag.current = null; }}>
      <div className={styles.cube} data-cube-view="" style={{ transform: freeView?.toString() ?? fixedView }}>
        <Layers facelets={facelets} motion={motion} />
      </div>
    </div>}
    <div className={styles.viewTools}>
      {!editing && <div className={styles.segment}>
        {(["3D", "2D"] as const).map((mode) => <button type="button" key={mode} aria-pressed={showNet === (mode === "2D")}
          onClick={() => setDisplay({ flat: mode === "2D", free })}>{mode}</button>)}
      </div>}
      {!showNet && <div className={styles.segment}>
        <button type="button" aria-pressed={!free} onClick={() => {
          setFreeView(null);
          setDisplay({ flat, free: false });
        }}>{copy.fixedBottom}</button>
        <button type="button" aria-pressed={free} onClick={() => setDisplay({ flat, free: true })}>{copy.freeView}</button>
      </div>}
    </div>
    {!showNet && <div className={styles.viewTools}>
      <div className={styles.viewActions}>
        {free && (["Q", "E"] as const).map((key) => {
          const left = key === "Q";
          const label = left ? copy.rollLeft : copy.rollRight;
          return <button type="button" key={key} className={styles.icon} title={`${label} (${key})`} aria-label={label}
            onClick={() => rotate(0, 0, left ? -15 : 15)}>{left ? <FiRotateCcw /> : <FiRotateCw />}</button>;
        })}
        <button type="button" className={styles.icon} title={reset} aria-label={reset} onClick={resetView}><FiCrosshair /></button>
      </div>
      <span>{free ? <FiMove /> : <LuMoveHorizontal />}{hint}</span>
    </div>}
  </div>;
}
