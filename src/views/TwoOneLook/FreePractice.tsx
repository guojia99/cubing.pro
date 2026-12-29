import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FiClock, FiDelete, FiShuffle, FiSquare } from "react-icons/fi";
import { useI18n } from "@/contexts/I18nProvider";
import { editAttempt } from "../TwoSolver/engine/scoring";
import { moveCount, parseMoves, SOLVED, type CubeModel } from "../TwoSolver/engine/state";
import { COLORS } from "../TwoSolver/engine/types";
import { formatTime } from "../TwoSolver/uiPractice";
import { useTwoSolver } from "../TwoSolver/useTwoSolver";
import Cube3D from "./Cube3D";
import CubeNet, { palette } from "./CubeNet";
import Practice, { TrackingFields } from "./Practice";
import { defaults, freeExample, type Tracking } from "./training";
import styles from "./TwoOneLook.module.css";

type Clock = { start: number; elapsed: number | null };
type Result = Tracking & { scramble: string; base: string; color: string; auto: boolean; time: number; correct: number };
const keys = [...["", "'", "2"].flatMap(suffix => [..."RUFLDB"].map(face => face + suffix)), "x", "y", "z"];

function readMoves(text: string) {
  if (!text.trim()) return [];
  try {
    const moves = parseMoves(text);
    return moves.length ? moves : null;
  } catch { return null; }
}

// Only the display ticks. Measure both stop paths directly against the same clock.
function Digits({ clock, visible }: { clock: Clock; visible: boolean }) {
  const [live, setLive] = useState(0);
  const { start, elapsed } = clock;
  useEffect(() => {
    if (!visible || elapsed !== null) return;
    const tick = () => setLive(performance.now() - start);
    tick();
    const interval = window.setInterval(tick, 30);
    return () => window.clearInterval(interval);
  }, [start, elapsed, visible]);
  return <strong role="timer">{formatTime(elapsed ?? live)}</strong>;
}

export default function FreePractice({ model, visible }: { model: CubeModel; visible: boolean }) {
  const { t, tf } = useI18n();
  const { generate, error } = useTwoSolver();
  const generator = useRef(generate);
  useEffect(() => { generator.current = generate; });
  const [scramble, setScramble] = useState<string>();
  const [input, setInput] = useState("");
  const [color, setColor] = useState("");
  const [mode, setMode] = useState(defaults.mode);
  const [count, setCount] = useState(defaults.count);
  const [clock, setClock] = useState<Clock | null>(null);
  const startedAt = clock?.start;
  const [history, setHistory] = useState<Result[]>([]);
  const panel = useRef<HTMLDivElement>(null);
  const initial = useMemo(() => readMoves(scramble ?? ""), [scramble]);
  const base = useMemo(() => readMoves(input), [input]);
  const example = useMemo(() => initial?.length && base?.length ? freeExample(model, initial, base, color) : null,
    [model, initial, base, color]);

  // Generate only on entry or explicit reshuffle, independent of the guided
  // solver's current filters. Never overwrite a draft with a late response.
  useEffect(() => {
    if (!visible || scramble !== undefined) return;
    let active = true;
    generator.current().then(text => { if (active) setScramble(text ?? ""); });
    return () => { active = false; };
  }, [visible, scramble]);

  function next() {
    setClock(null);
    setScramble(undefined);
    setInput("");
  }
  function restore(result: Result) {
    setClock(null);
    setScramble(result.scramble);
    setInput(result.base);
    setColor(result.auto ? "" : result.color);
    setMode(result.mode);
    setCount(result.count);
    panel.current?.scrollIntoView({ block: "nearest" });
  }
  function start() {
    if (!example) return;
    setClock({ start: performance.now(), elapsed: null });
  }
  // Repeats and edits can start at the bottom of a long replay on a phone.
  useLayoutEffect(() => {
    const el = panel.current;
    if (!el || !visible) return;
    const { top } = el.getBoundingClientRect();
    if (top < parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || (startedAt !== undefined && innerWidth <= 760)) {
      el.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }, [startedAt, visible]);
  function stop(correct?: number) {
    if (!clock || !example) return;
    const elapsed = clock.elapsed ?? performance.now() - clock.start;
    setClock({ ...clock, elapsed });
    if (correct !== undefined) {
      const entry = { mode, count, scramble: example.scramble, base: example.base.join(" "), color: example.color, auto: !color, time: elapsed, correct };
      setHistory(previous => [entry, ...previous].slice(0, 5));
    }
  }
  useEffect(() => {
    if (!visible || !example || (clock && clock.elapsed !== null)) return;
    function space(event: KeyboardEvent) {
      if (event.code !== "Space" || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable], [role="dialog"], a, button')) {
        // Enter still activates the focused answer. Space freezes the clock
        // even if tapping an answer left focus on the grid or target picker.
        if (!clock || !event.target.closest('button[data-cell], button[data-target]')) return;
      }
      event.preventDefault();
      if (!event.repeat) {
        if (clock) stop(); else start();
      }
    }
    window.addEventListener("keydown", space);
    return () => window.removeEventListener("keydown", space);
  });

  function modifier(type: "double" | "prime" | "undo") {
    if (base?.length) setInput(editAttempt({ moves: base, boundary: null }, { type }).moves.join(" "));
    else if (type === "undo") setInput(input.trimEnd().replace(/\S+$/, "").trimEnd());
  }
  const stickers = initial?.length ? model.stickers(example?.frames[0] ?? model.applySequence(SOLVED, initial)) : null;
  const bottom = color || example?.color;
  const name = (id: string) => t(`two.main.color.${id as "U" | "R" | "F" | "D" | "L" | "B"}`);
  const startButton = <button type="submit" className={styles.primary} disabled={!example}><FiClock />{t("two.main.startTimer")}</button>;
  return <div hidden={!visible} data-free="" ref={panel} className={styles.free}>
    {clock && example ? <Practice model={model} example={example} settings={{ mode, count }} visible={visible} onNext={next} timed={{
      edit: () => setClock(null), repeat: start, check: stop,
      controls: <div className={styles.timer} data-running={clock.elapsed === null} data-hide-mobile-nav={visible && clock.elapsed === null}>
        <Digits key={clock.start} clock={clock} visible={visible} />
        {clock.elapsed === null && <>
          <button type="button" className={styles.primary} onClick={() => stop()}><FiSquare />{t("two.main.stopTimer")}</button>
          <span className={styles.hint}>{t("look.stopHint")}</span>
        </>}
      </div>,
    }} /> : <form className={styles.panel} onSubmit={event => { event.preventDefault(); start(); }}>
      <div className={styles.scrambleEntry}>
        <label htmlFor="free-scramble">{t("two.main.scramble")}</label>
        <input id="free-scramble" data-free-scramble="" value={scramble ?? ""} onChange={e => setScramble(e.target.value)}
          autoCapitalize="off" autoCorrect="off" spellCheck={false} aria-invalid={!initial}
          placeholder={t(scramble === undefined ? "two.main.preparingScramble" : "two.main.reviewPlaceholder")} />
        <button type="button" className={styles.btn} disabled={scramble === undefined} onClick={next}><FiShuffle />{t("two.main.randomScramble")}</button>
      </div>
      {(!initial || (error && !scramble)) && <p role="alert" className={styles.invalid}>{!initial ? t("two.score.invalid") : error}</p>}
      <div className={styles.diagrams}>
        {stickers ? <>
          <Cube3D stickers={stickers} marks={[]} mode={mode} moves={[]} step={null} />
          <div><h2>{t("look.start")}</h2><CubeNet stickers={stickers} marks={[]} mode={mode} label={t("look.start")} /></div>
        </> : <div className={styles.waiting} role="status">{t(!initial ? "two.main.previewInvalid" : "two.main.waitingScramble")}</div>}
        <div className={styles.editor}>
          <div className={styles.entryLabel}>
            <label htmlFor="free-base">{t("look.myBase")}</label>
            {base && <span>{tf("two.main.steps", { count: moveCount(base) })}</span>}
            <button type="button" onClick={() => setInput("")} disabled={!input}>{t("two.main.clear")}</button>
          </div>
          <div className={styles.baseEntry}>
            <input id="free-base" data-free-base="" value={input} onChange={e => setInput(e.target.value)}
              placeholder={t("look.basePlaceholder")} autoCapitalize="off" autoCorrect="off" spellCheck={false} aria-invalid={!base} />
            {startButton}
          </div>
          {!base && <p role="alert" className={styles.invalid}>{t("two.score.invalid")}</p>}
          <div className={styles.keys} role="group" aria-label={t("two.score.keyboard")}>
            {keys.map(move => <button key={move} type="button" data-key={move}
              onClick={() => setInput([input.trim(), move].filter(Boolean).join(" "))}>{move}</button>)}
            <button type="button" disabled={!base?.length} onClick={() => modifier("prime")}>′</button>
            <button type="button" disabled={!base?.length} onClick={() => modifier("double")}>2</button>
            <button type="button" disabled={!input} onClick={() => modifier("undo")} aria-label={t("two.score.undo")}><FiDelete /></button>
          </div>
          <div className={styles.entryLabel}>
            <span>{t("two.main.color")}</span>
            {bottom && <span data-bottom={bottom}><i style={{ backgroundColor: palette[bottom] }} />
              {tf(example?.tentative ? "look.tentative" : "two.detail.bottomColor", { color: name(bottom) })}</span>}
          </div>
          <div className={styles.colors} role="group" aria-label={t("two.main.color")}>
            <button type="button" aria-pressed={!color} onClick={() => setColor("")}>{t("look.auto")}</button>
            {COLORS.map(({ id, hex }) => <button key={id} type="button" data-bottom-choice={id} aria-pressed={color === id}
              aria-label={name(id)} title={name(id)} onClick={() => setColor(id)}><i style={{ backgroundColor: hex }} /></button>)}
          </div>
          <div className={styles.filters}>
            <TrackingFields mode={mode} count={count} setMode={setMode} setCount={setCount} />
          </div>
        </div>
      </div>
      <div className={styles.timer}>
        <strong>0.00</strong>
        {startButton}
        <span className={styles.hint}>{t("look.freeHint")}</span>
      </div>
    </form>}
    {history.length > 0 && <section className={styles.recent} aria-label={t("look.recent")}>
      <h2>{t("look.recent")}</h2>
      {history.map((r, i) => <button type="button" key={i} className={styles.btn} disabled={clock?.elapsed === null}
        title={`${name(r.color)} · ${t(`look.${r.mode}`)} · ${r.scramble} → ${r.base}`} onClick={() => restore(r)}>
        <i style={{ backgroundColor: palette[r.color] }} /><b>{formatTime(r.time)}</b> {r.correct}/{r.count} <code>{r.base}</code>
      </button>)}
    </section>}
  </div>;
}
