import { useCallback, useEffect, useState } from "react";
import { FiChevronLeft, FiChevronRight, FiPause, FiPlay, FiSkipBack, FiSkipForward } from "react-icons/fi";
import { useI18n } from "@/contexts/I18nProvider";
import { translatePuzzleExtra } from "@/i18n/messages/puzzle-extra";
import { CubeViewer } from "./CubeViewer";
import { turnFrames } from "./engine/cube";
import type { SearchSolution } from "./engine/search";
import type { Copy } from "./messages";
import styles from "./f2lSolver.module.css";

export function routeFrames({ steps, stages }: SearchSolution) {
  // The worker has already applied the lead-in and verified each formula boundary.
  return steps.flatMap(({ execution }, i) => turnFrames(stages[i], execution).map((frame, offset, turns) => ({
    ...frame, stage: i + 1, offset, remaining: turns.length - offset,
  })));
}

type Props = {
  solution: SearchSolution;
  frames: ReturnType<typeof routeFrames>;
  position: number;
  onSeek: (position: number) => void;
  suspended: boolean;
  copy: Copy;
};

export function RouteReplay({ solution, frames, position, onSeek, suspended, copy }: Props) {
  const { locale } = useI18n();
  const [playing, setPlaying] = useState(false);
  const [direction, setDirection] = useState(0);
  const current = frames[position - 1], next = frames[position];
  const finished = position === frames.length;
  const playLabel = translatePuzzleExtra(locale, playing ? "puzzleExtra.pause" : "puzzleExtra.play");
  const seek = useCallback((target: number, autoplay = false) => {
    setPlaying(autoplay && target < frames.length);
    setDirection(target - position);
    onSeek(target);
  }, [frames.length, position, onSeek]);
  useEffect(() => {
    if (!playing || suspended) return;
    const timer = window.setTimeout(() => seek(position + 1, true), 520);
    return () => window.clearTimeout(timer);
  }, [playing, position, seek, suspended]);

  const frame = direction === 1 ? current : direction === -1 ? next : undefined;
  return <div className={styles.replay}>
    <CubeViewer facelets={current?.facelets ?? solution.stages[0]} copy={copy}
      motion={frame && { frame, direction, position }} />
    <div className={styles.transport}>
      <div className={styles.controls}>
        <button type="button" disabled={!current} aria-label={copy.previousFormula} title={copy.previousFormula}
          onClick={() => seek(position - current.offset - 1)}><FiSkipBack /></button>
        <button type="button" disabled={!current} aria-label={copy.previous} title={copy.previous}
          onClick={() => seek(position - 1)}><FiChevronLeft /></button>
        <button type="button" className={styles.primary} aria-label={playLabel} title={playLabel}
          onClick={() => finished ? seek(0, true) : setPlaying(!playing)}>{playing ? <FiPause /> : <FiPlay />}</button>
        <button type="button" disabled={!next} aria-label={copy.next} title={copy.next}
          onClick={() => seek(position + 1)}><FiChevronRight /></button>
        <button type="button" disabled={!next} aria-label={copy.nextFormula} title={copy.nextFormula}
          onClick={() => seek(position + next.remaining)}><FiSkipForward /></button>
      </div>
      <label className={styles.progress}>
        <input type="range" min={0} max={frames.length} value={position} aria-label={translatePuzzleExtra(locale, "puzzleExtra.progress")}
          onChange={(event) => seek(Number(event.target.value))} />
        {position} / {frames.length}
      </label>
      <code>{current ? frames.filter((item) => item.stage === current.stage).map((item) =>
        <span key={item.offset} aria-current={item === current ? "step" : undefined}>{item.move.text}</span>
      ) : solution.leadIn || copy.input}</code>
      {finished && <b>{copy.solved}</b>}
    </div>
  </div>;
}
