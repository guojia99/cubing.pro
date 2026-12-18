"use client";

import { useState, type CSSProperties } from "react";
import { CameraActions, CameraModes, useCubeCamera } from "@/components/puzzles/CubeCamera";
import { useI18n } from "@/contexts/I18nProvider";
import { FACES } from "./engine/state";
import { COLORS } from "./engine/types";
import styles from "./ScoredPractice.module.css";

// Face-local row-major positions as viewed from outside the KPuzzle frame.
const faces = [
  ["F", "rotateY(0deg)", [3, 0, 5, 4]], ["B", "rotateY(180deg)", [1, 2, 7, 6]],
  ["R", "rotateY(90deg)", [0, 1, 4, 7]], ["L", "rotateY(-90deg)", [2, 3, 6, 5]],
  ["U", "rotateX(90deg)", [2, 1, 3, 0]], ["D", "rotateX(-90deg)", [5, 4, 6, 7]],
] as const;
const palette = Object.fromEntries(COLORS.map(c => [c.id, c.hex]));

/** The camera has no effect on notation. The parent owns all puzzle state. */
export default function TrainingCube({ stickers, onTurn, free, setFree }: {
  stickers: string[][]; onTurn: (move: string) => void; free: boolean; setFree: (next: boolean) => void;
}) {
  const { t } = useI18n();
  const [suffix, setSuffix] = useState("");
  const camera = useCubeCamera(free, setFree, (target, shift) => {
    const face = target.closest<HTMLElement>("[data-face]")?.dataset.face;
    if (face) onTurn(face + (shift ? "'" : suffix));
  });
  return <div className={styles.viewer}>
    <div className={styles.cameraTools}>
      <div className={styles.cameraModes}><CameraModes camera={camera} /></div>
      <div className={styles.cameraActions}><CameraActions camera={camera} className={styles.toggle} /></div>
    </div>
    <div className={styles.scene} data-training-cube="" {...camera.scene} aria-label={`${t("two.score.cube")} · ${camera.description}`}>
      <div className={styles.cube} data-cube-view="" style={{ transform: camera.transform }}>
        {faces.map(([face, rotation, positions]) => <button type="button" className={styles.face} key={face} data-face={face}
          style={{ transform: `${rotation} translateZ(calc(var(--edge) / 2))` }} aria-label={face + suffix}
          onClick={e => { if (e.detail === 0) onTurn(face + suffix); }}>
          {positions.map(pos => {
            const color = stickers[pos][FACES[pos].indexOf(face)];
            return <span key={pos} data-color={color} style={{ "--sticker": palette[color] } as CSSProperties} />;
          })}
          <b aria-hidden="true">{face}</b>
        </button>)}
      </div>
    </div>
    <div className={styles.row}>
      {["", "'", "2"].map((s, index) => <button type="button" key={s} aria-pressed={suffix === s} className={styles.toggle}
        onClick={() => setSuffix(s)}>{["↻", "↺", "180°"][index]}</button>)}
      <span className={styles.hint}>{camera.hint}</span>
    </div>
    <p className={styles.hint}>{t("two.score.turnHint")}</p>
  </div>;
}
