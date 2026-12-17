"use client";

import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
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
const home = { pitch: -26, yaw: -34 };

/** The camera has no effect on notation. The parent owns all puzzle state. */
export default function TrainingCube({ stickers, onTurn }: { stickers: string[][]; onTurn: (move: string) => void }) {
  const { t } = useI18n();
  const [view, setView] = useState(home);
  const [suffix, setSuffix] = useState("");
  const drag = useRef<{ id: number; x: number; y: number; face?: string; moved: boolean; start: typeof home } | null>(null);
  function move(event: PointerEvent) {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    const dx = event.clientX - current.x, dy = event.clientY - current.y;
    if (Math.hypot(dx, dy) > 6) current.moved = true;
    if (current.moved) setView({ pitch: Math.max(-90, Math.min(90, current.start.pitch - dy * .65)), yaw: current.start.yaw + dx * .65 });
  }
  return <div className={styles.viewer}>
    <div className={styles.scene} data-training-cube="" role="group" aria-label={t("two.score.cube")}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        const face = (event.target as Element).closest<HTMLElement>("[data-face]")?.dataset.face;
        drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, face, moved: false, start: view };
        event.currentTarget.setPointerCapture(event.pointerId);
      }} onPointerMove={move} onLostPointerCapture={event => { if (drag.current?.id === event.pointerId) drag.current = null; }}
      onPointerUp={event => {
        const current = drag.current;
        if (!current || current.id !== event.pointerId) return;
        move(event);
        if (!current.moved && current.face) onTurn(current.face + (event.shiftKey ? "'" : suffix));
        drag.current = null;
      }}>
      <div className={styles.cube} data-cube-view="" style={{ transform: `rotateX(${view.pitch}deg) rotateY(${view.yaw}deg)` }}>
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
      <button type="button" className={styles.toggle} onClick={() => setView(home)}>{t("two.score.camera")}</button>
    </div>
    <p className={styles.hint}>{t("two.score.turnHint")}</p>
  </div>;
}
