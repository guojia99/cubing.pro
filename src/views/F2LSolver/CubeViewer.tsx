import { useState, type CSSProperties } from "react";
import { FiMove } from "react-icons/fi";
import { LuMoveHorizontal } from "react-icons/lu";
import { CameraActions, CameraModes, useCubeCamera } from "@/components/puzzles/CubeCamera";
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
  const { flat, free } = display;
  const showNet = flat && !editing;
  const camera = useCubeCamera(free, (next) => setDisplay({ flat, free: next }));
  return <div className={styles.viewer}>
    {showNet ? <CubeNet facelets={facelets} /> : <div className={styles.scene} {...camera.scene}
      aria-label={`${copy.cube} · ${camera.description}`} data-facelets={facelets}>
      <div className={styles.cube} data-cube-view="" style={{ transform: camera.transform }}>
        <Layers facelets={facelets} motion={motion} />
      </div>
    </div>}
    <div className={styles.viewTools}>
      {!editing && <div className={styles.segment}>
        {(["3D", "2D"] as const).map((mode) => <button type="button" key={mode} aria-pressed={showNet === (mode === "2D")}
          onClick={() => setDisplay({ flat: mode === "2D", free })}>{mode}</button>)}
      </div>}
      {!showNet && <div className={styles.segment}><CameraModes camera={camera} /></div>}
    </div>
    {!showNet && <div className={styles.viewTools}>
      <div className={styles.viewActions}><CameraActions camera={camera} className={styles.icon} /></div>
      <span>{free ? <FiMove /> : <LuMoveHorizontal />}{camera.hint}</span>
    </div>}
  </div>;
}
