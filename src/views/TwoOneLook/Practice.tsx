import { useEffect, useState, type ReactNode } from "react";
import { FiArrowRight, FiCheck, FiEdit2, FiPause, FiPlay, FiRotateCcw } from "react-icons/fi";
import { useI18n } from "@/contexts/I18nProvider";
import { moveCount, type CubeModel } from "../TwoSolver/engine/state";
import Cube3D from "./Cube3D";
import CubeNet, { palette, trackColors } from "./CubeNet";
import { address, place, question, verdict, type Example, type Picks, type Tracking } from "./training";
import styles from "./TwoOneLook.module.css";

export function Steps({ moves, step, change }: { moves: string[]; step: number; change: (step: number) => void }) {
  const { t } = useI18n();
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      change(step + 1);
      if (step + 1 === moves.length) setPlaying(false);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [playing, step, moves.length, change]);
  return <div className={styles.steps} role="group" aria-label={t("look.replay")}>
    <button type="button" data-play="" onClick={() => {
      if (step === moves.length) change(0);
      setPlaying(!playing);
    }}>{playing ? <FiPause /> : <FiPlay />}{t(playing ? "look.pause" : "look.play")}</button>
    {[t("look.startStep"), ...moves].map((move, i) =>
      <button key={i} type="button" aria-pressed={i === step} onClick={() => { setPlaying(false); change(i); }}>{move}</button>)}
  </div>;
}

export function TrackingFields({ mode, count, setMode, setCount }: Tracking & {
  setMode: (mode: Tracking["mode"]) => void; setCount: (count: Tracking["count"]) => void;
}) {
  const { t } = useI18n();
  return <>
    <label>{t("look.mode")}<select data-mode="" value={mode} onChange={e => setMode(e.target.value as Tracking["mode"])}>
      {(["position", "oll", "side"] as const).map(id => <option key={id} value={id}>{t(`look.${id}`)}</option>)}
    </select></label>
    <label>{t("look.count")}<select data-count="" value={count} onChange={e => setCount(Number(e.target.value) as Tracking["count"])}>
      {[3, 4].map(n => <option key={n}>{n}</option>)}
    </select></label>
  </>;
}

export function Method({ example }: { example: Example }) {
  const { t, tf } = useI18n();
  const label = example.method === "solved" ? t("look.solved") : example.method && (example.caseName ?? example.method);
  return <span className={styles.method} title={example.method && example.method !== "solved" ? t(`two.main.methodDescription.${example.method}`) : undefined}>
    <i style={{ backgroundColor: palette[example.color] }} />
    {tf("two.detail.bottomColor", { color: t(`two.main.color.${example.color as "U" | "R" | "F" | "D" | "L" | "B"}`) })}
    {label && <strong>{label}</strong>}
  </span>;
}

type Props = {
  model: CubeModel; example: Example; settings: Tracking; visible: boolean; onNext: () => void;
  timed?: { controls: ReactNode; edit: () => void; repeat: () => void; check: (correct: number) => void };
};

export default function Practice({ model, example, settings, visible, onNext, timed }: Props) {
  const { t, tf } = useI18n();
  const [round] = useState(() => question(model, example, settings));
  const { base, mode, targets, frames } = round;
  const [picks, setPicks] = useState<Picks>(() => targets.map(() => null));
  const [active, setActive] = useState(0);
  const [step, setStep] = useState<number | null>(null);
  const results = step === null ? null : verdict(round, picks);
  const start = targets.map(target => target.path[0]);
  const current = model.stickers(frames[step ?? 0]);
  const marks = targets.map(target => target.path[step ?? 0]);
  const actual = targets.map(target => target.path.at(-1)!);
  const allowBottom = !!timed || actual.some(cell => cell >= 12);

  function choose(cell: number) {
    const next = place(picks, active, cell);
    setPicks(next);
    const empty = next.indexOf(null);
    if (empty >= 0) setActive(empty);
  }
  function clear() {
    if (results) timed?.repeat();
    setPicks(targets.map(() => null));
    setActive(0);
    setStep(null);
  }
  function check() {
    timed?.check(verdict(round, picks).filter(result => result === "correct").length);
    setStep(base.length);
  }
  return <section className={styles.panel} data-round={round.method}>
    <div className={styles.problem}>
      <div className={styles.scramble}>
        <span>{t("two.main.scramble")}</span> <code>{round.scramble}</code>
        {round.grip && <><span>{t("two.score.afterScramble")}</span> <code>{round.grip}</code></>}
      </div>
      <div className={styles.base}>
        <span>{t("two.detail.stage.base")} · {tf("two.main.steps", { count: moveCount(base) })}</span>
        <code data-base="">{base.join(" ")}</code>
        <Method example={round} />
      </div>
    </div>
    {timed?.controls}
    <div className={styles.diagrams}>
      <Cube3D stickers={current} marks={marks} mode={mode} moves={base} step={step} />
      <div>
        <h2>{t("look.start")}</h2>
        <CubeNet stickers={model.stickers(frames[0])} marks={start} mode={mode} label={t("look.start")} />
      </div>
      <div>
        {step === null ? <>
          <h2>{t("look.predict")}</h2>
          <CubeNet marks={picks} mode={mode} allowBottom={allowBottom} onPlace={choose} label={t("look.predict")} />
        </> : <>
          <h2>{t("look.replay")} · {step} / {base.length}</h2>
          <CubeNet stickers={current} marks={marks} mode={mode} label={t("look.replay")} />
        </>}
      </div>
    </div>
    {results && step !== null ? <div className={styles.answers}>
      {visible && <Steps moves={base} step={step} change={setStep} />}
      <div role="status" className={styles.feedback}>
        <strong>{t("look.correct")} {results.filter(result => result === "correct").length} / {targets.length}</strong>
        {results.map((result, index) => <div key={index} data-result={result}>
          <b className={styles.number} style={{ backgroundColor: trackColors[index] }}>{index + 1}</b>
          <span>{t(`look.${result}`)}</span>
          <code>{address(picks[index]!, mode)}</code>
          <FiArrowRight aria-label={t("look.actual")} /> <code>{address(actual[index], mode)}</code>
        </div>)}
      </div>
      {round.method && round.method !== "solved" && <p className={styles.hint}>{t("two.score.referenceTitle")} · {round.caseName ?? round.method} <code>{round.finish}</code></p>}
    </div> : <div className={styles.answers}>
      <p className={styles.hint}>{timed
        ? t(mode === "position" ? "look.freePositionHint" : "look.freeStickerHint")
        : allowBottom
        ? t(mode === "position" ? "look.lsPositionHint" : "look.lsStickerHint")
        : t(mode === "position" ? "look.positionHint" : "look.stickerHint")}</p>
      <div className={styles.targets} role="group" aria-label={t("look.count")}>
        {targets.map(({ color }, i) => <button type="button" key={i} aria-pressed={i === active} data-target={i + 1} onClick={() => setActive(i)}>
          <b className={styles.number} style={{ backgroundColor: trackColors[i] }}>{i + 1}</b>
          {mode !== "position" && <i style={{ backgroundColor: palette[color] }} />}
          <code>{address(start[i], mode)}</code> <FiArrowRight /> <code>{picks[i] === null ? "?" : address(picks[i], mode)}</code>
        </button>)}
      </div>
    </div>}
    <div className={styles.actions}>
      {timed && <button type="button" className={styles.btn} onClick={timed.edit}><FiEdit2 />{t("look.editBase")}</button>}
      <button type="button" className={styles.btn} onClick={clear} disabled={!picks.some(pick => pick !== null)}>
        <FiRotateCcw />{t(results ? "two.main.repeat" : "two.score.reset")}
      </button>
      {!results && <button type="button" className={styles.primary} data-check="" disabled={picks.includes(null)} onClick={check}>
        <FiCheck />{t("look.check")}
      </button>}
      <button type="button" data-next="" className={results ? styles.primary : styles.btn} onClick={onNext}>{t("two.score.new")}<FiArrowRight /></button>
    </div>
  </section>;
}
