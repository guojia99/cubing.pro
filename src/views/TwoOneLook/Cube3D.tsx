import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FiMaximize2, FiMinimize2, FiRotateCcw } from "react-icons/fi";
import { useCubeCamera } from "@/components/puzzles/CubeCamera";
import { translatePuzzleExtra as extra } from "@/i18n/messages/puzzle-extra";
import { useI18n } from "@/contexts/I18nProvider";
import { FACES, isRotation } from "../TwoSolver/engine/state";
import { markIndex, palette, trackColors } from "./CubeNet";
import type { Mode, Picks } from "./training";
import styles from "./Cube3D.module.css";

// Axes point right, down and towards the viewer. A corner is 100 units wide.
type Vector = [number, number, number];
const faceRotations: Record<string, Vector> = {
  U: [90, 0, 0], R: [0, 90, 0], F: [0, 0, 0],
  D: [-90, 0, 0], L: [0, -90, 0], B: [0, 180, 0],
};
const planes = Object.entries(faceRotations);
const offsets = FACES.map((slot): Vector => [
  slot.includes("R") ? 50 : -50, slot.includes("D") ? 50 : -50, slot.includes("F") ? 50 : -50,
]);

type Turn = { face: string; rotation: Vector };
function useTurn(moves: string[], step: number | null) {
  const [turn, setTurn] = useState<Turn | null>(null);
  const previous = useRef(step);
  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = step;
    if (step === null || from === null || Math.abs(step - from) !== 1 || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setTurn(null);
      return;
    }
    // Stickers already describe the destination. Start one turn back so that
    // seeking or interrupting an animation never changes the puzzle state.
    const move = moves[Math.min(step, from)];
    const face = move[0];
    const axis = "RLx".includes(face) ? 0 : "UDy".includes(face) ? 1 : 2;
    const angle = (from - step) * ("LUBy".includes(face) ? -90 : 90) * (move.endsWith("2") ? 2 : move.endsWith("'") ? -1 : 1);
    const duration = Math.abs(angle) === 180 ? 440 : 320;
    let frame: number;
    const start = performance.now();
    function animate(time: number) {
      const t = Math.max(0, (time - start) / duration);
      if (t >= 1) return setTurn(null);
      const rotation: Vector = [0, 0, 0];
      rotation[axis] = angle * (1 + Math.cos(Math.PI * t)) / 2;
      setTurn({ face, rotation });
      frame = requestAnimationFrame(animate);
    }
    animate(start);
    return () => cancelAnimationFrame(frame);
  }, [moves, step]);
  return turn;
}

// Project each plane onto the screen. Keep numbers upright and shrink them
// near the silhouette. SVG also works without a GPU or CSS 3D compositing.
function badge(matrix: DOMMatrix, label: string | number) {
  const guide = typeof label === "string";
  return <g className={guide ? styles.guide : styles.mark} transform={`scale(${Math.min(1, Math.max(0, matrix.m33) * 2.3)})`}>
    <circle r={guide ? 13 : 19} fill={guide ? "#142c40" : trackColors[label - 1]} />
    <text y=".35em" textAnchor="middle">{label}</text>
  </g>;
}

type Props = { stickers: string[][]; marks: Picks; mode: Mode; moves: string[]; step: number | null };

export default function Cube3D({ stickers, marks, mode, moves, step }: Props) {
  const { t, locale } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const zoom = t(expanded ? "look.shrink" : "look.enlarge");
  const camera = useCubeCamera(true, () => {});
  const view = useMemo(() => new DOMMatrix(camera.cubeStyle.transform), [camera.cubeStyle.transform]);
  const turn = useTurn(moves, step);
  const rotated = turn ? view.rotate(...turn.rotation) : view;
  // Paint the far layer first, then sort its corners by depth. The two layers
  // can overlap in projection while one turns past the other.
  const bias = turn && !isRotation(turn.face) ? 200 * Math.sign(view.rotate(...faceRotations[turn.face]).m33) : 0;
  const pieces = FACES.map((slot, i) => {
    const moving = turn && (isRotation(turn.face) || slot.includes(turn.face));
    const center = (moving ? rotated : view).translate(...offsets[i]);
    return { slot, i, center, depth: center.m43 + (moving ? bias : 0) };
  }).sort((a, b) => a.depth - b.depth);
  const sheen = useId();

  return <div className={styles.viewer} data-cube-step={step ?? 0} data-expanded={expanded}>
    <h2>{t("look.cube")}<button type="button" className={styles.zoom} aria-label={zoom} title={zoom}
      onClick={() => setExpanded(!expanded)}>{expanded ? <FiMinimize2 /> : <FiMaximize2 />}</button></h2>
    <div className={styles.stage} {...camera.scene} aria-label={t("look.rotateKeys")}>
      <svg viewBox="-220 -186 440 372" aria-hidden="true" data-turning={turn?.face}>
        <defs>
          <linearGradient id={sheen} x2="25%" y2="100%">
            <stop stopColor="white" stopOpacity=".14" /><stop offset=".6" stopColor="white" stopOpacity="0" /><stop offset="1" stopOpacity=".06" />
          </linearGradient>
        </defs>
        {pieces.map(({ slot, i, center }) => <g key={slot}>
          {planes.map(([face, rotation]) => {
            const j = slot.indexOf(face);
            // The dark interior is only exposed at the turning layer's seam.
            if (j < 0 && !turn) return null;
            const cell = i * 3 + j;
            const index = j < 0 ? -1 : markIndex(marks, mode, cell);
            const side = center.rotate(...rotation).translate(0, 0, 50);
            const { a, b, c, d, m41, m42, m33 } = side;
            return <g key={face} transform={`translate(${m41} ${m42})`} visibility={m33 > 0 ? "visible" : "hidden"}
              data-cube-cell={j < 0 ? undefined : cell} fill={j < 0 ? undefined : palette[stickers[i][j]]}>
              <g transform={`matrix(${a} ${b} ${c} ${d} 0 0)`}>
                <rect x="-50" y="-50" width="100" height="100" rx="4" fill="#182633" stroke="#182633" strokeWidth="2" />
                {j >= 0 && <>
                  <rect x="-46" y="-46" width="92" height="92" rx="12" />
                  <rect x="-46" y="-46" width="92" height="92" rx="12" fill={`url(#${sheen})`} />
                </>}
              </g>
              {index >= 0 && badge(side, index + 1)}
            </g>;
          })}
        </g>)}
        {!turn && planes.map(([face, rotation]) => {
          const side = view.rotate(...rotation).translate(0, 0, 100);
          return side.m33 > 0 && <g key={face} transform={`translate(${side.m41} ${side.m42})`}>{badge(side, face)}</g>;
        })}
      </svg>
    </div>
    <div className={styles.controls}>
      <span>{camera.hint}</span>
      <button type="button" data-reset-view="" onClick={camera.reset}><FiRotateCcw />{extra(locale, "puzzleExtra.resetView")}</button>
    </div>
  </div>;
}
