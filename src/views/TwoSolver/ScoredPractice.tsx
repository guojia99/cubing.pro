"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import { useI18n } from "@/contexts/I18nProvider";
import type { Difficulty } from "./engine/difficulty";
import { type CubeModel, getModel, parseMoves, type State } from "./engine/state";
import { COLORS, METHODS, type MethodId, type SearchOptions, type SearchResult } from "./engine/types";
import {
  averageScore, benchmarks, type Challenge, editAttempt, emptyAttempt, HISTORY_KEY, HISTORY_LIMIT,
  initialState, practiceRotation, readRecords, scoreAttempt, type TrainingMode, type TrainingRecord, TRAINING_VERSION,
} from "./engine/scoring";
import { useTwoSolver } from "./useTwoSolver";
import TrainingCube from "./TrainingCube";
import CubeKeyboard from "./CubeKeyboard";
import SolverCube from "./SolverCube";
import SolutionCards from "./SolutionCards";
import ui from "./TwoSolver.module.css";
import styles from "./ScoredPractice.module.css";

const colorKeys = { U: "two.main.color.U", R: "two.main.color.R", F: "two.main.color.F", D: "two.main.color.D", L: "two.main.color.L", B: "two.main.color.B" } as const;
type Round = { model: CubeModel; initial: State; question: Challenge; result: SearchResult };

function TargetLabel({ question }: { question: Challenge }) {
  const { t } = useI18n();
  return <span className={styles.target}>
    {t(`two.score.${question.mode}`)} · {question.method}
    <i style={{ backgroundColor: COLORS.find(c => c.id === question.color)?.hex }} />
    {t(colorKeys[question.color as keyof typeof colorKeys])} ↓ D
  </span>;
}

function Review({ record, result }: { record: TrainingRecord; result?: SearchResult }) {
  const { t, tf } = useI18n();
  const { score, benchmarks: refs, moves, boundary, mode, scramble } = record;
  const setup = [scramble, record.options.setupRotation].filter(Boolean).join(" ");
  const [replay, setReplay] = useState<"mine" | "base" | "full">(mode === "base" ? "base" : "full");
  const [replayOpen, setReplayOpen] = useState(false);
  const alg = replay === "mine" ? moves.join(" ") : refs[replay].alg;
  const delta = (n: number) => n > 0 ? `+${n}` : `${n}`;
  const feedback = score.failure ? t(`two.score.fail.${score.failure}`) : score.base > refs.base.count ? t("two.score.shorterBase")
    : mode === "full" && score.total > refs.full.count ? t("two.score.shorterFull") : null;
  return <section className={styles.panel} data-score={score.value ?? "DNF"}>
    <div className={styles.between}>
      <div role="status"><span className={styles.hint}>{t("two.score.grade")}</span>
        <div className={styles.score}>{score.value ?? "DNF"}{score.value !== null && <small> / 100</small>}</div>
      </div>
      <div><TargetLabel question={record} /><p className={styles.hint}>{tf("two.main.seconds", { count: (record.elapsedMs / 1000).toFixed(2) })} · {t("two.score.timeHint")}</p></div>
    </div>
    {feedback && <p>{feedback}</p>}
    <div className={styles.metrics}>
      <div>{t("two.score.baseEfficiency")} · {mode === "base" ? 75 : 35}%<strong>{score.failure ? "—" : Math.round(score.baseEfficiency)}</strong>
        <small>{score.base} HTM · Δ {delta(score.base - refs.base.count)}</small></div>
      {mode === "full" && <div>{t("two.score.totalEfficiency")} · 40%<strong>{score.failure ? "—" : Math.round(score.totalEfficiency)}</strong>
        <small>{score.total} HTM · Δ {delta(score.total - refs.full.count)}</small></div>}
      <div>{t("two.score.smoothness")} · 25%<strong>{Math.round(score.smoothness)}</strong></div>
    </div>
    <p className={styles.myMoves}>{t("two.score.mine")} · <code>{boundary === null ? moves.join(" ") || t("two.score.noMoves") : `${moves.slice(0, boundary).join(" ")} / ${moves.slice(boundary).join(" ")}`}</code></p>
    <section className={styles.references} data-comparison="" aria-labelledby="score-references-title">
      <div className={styles.referenceHeading}>
        <h3 id="score-references-title">{t("two.score.referenceTitle")}</h3>
        <span className={styles.hint}>{t("two.score.referenceHint")}</span>
      </div>
      <div className={styles.referenceList}>
        {(["base", "full"] as const).map(key => <article className={styles.reference} key={key} data-reference={key}>
          <div className={styles.referenceMeta}>
            <strong>{t(`two.score.${key}`)}</strong>
            <span>{refs[key].count} HTM · {refs[key].name || "—"}</span>
            <button type="button" className={styles.referencePlay} data-reference-play={key}
              aria-label={`${t("two.score.compare")} · ${t(`two.score.${key}`)}`}
              onClick={() => { setReplay(key); setReplayOpen(true); }}>{t("two.score.compare")}</button>
          </div>
          <code>{refs[key].alg || t("two.score.noMoves")}</code>
        </article>)}
      </div>
    </section>
    <details className={styles.scoreDetails}>
      <summary>{t("two.score.rulesTitle")}</summary>
      <p>{tf(`two.main.reason.${refs.reason}`, { count: record.options.maxSolutions })} {t("two.main.notOptimal")}</p>
      <p>{t("two.score.grip")}</p>
    </details>
    <details className={styles.replayPanel} open={replayOpen} onToggle={event => setReplayOpen(event.currentTarget.open)} data-replay-panel>
      <summary data-reveal-score="" aria-expanded={replayOpen}>{t("two.score.compare")} · {t(`two.score.${replay}`)}</summary>
      {/* The native player lives outside <details>. Release it while closed so it cannot cover the next round controls. */}
      {replayOpen && <div className={styles.review}>
        <div className={styles.row}>{(["mine", "base", "full"] as const).map(key => <button key={key} type="button" className={styles.toggle}
          aria-pressed={key === replay} data-replay={key} onClick={() => setReplay(key)}>{t(`two.score.${key}`)}</button>)}</div>
        <SolverCube setup={setup} alg={alg} label={t(`two.score.${replay}`)} height={240} />
        {result && <details><summary>{t("two.main.solutions")} · {result.solutions.length}</summary>
          <SolutionCards solutions={result.solutions} scramble={setup} />
        </details>}
      </div>}
    </details>
  </section>;
}

export default function ScoredPractice({ options, settingsOpen, active: visible, difficulty }: { options: SearchOptions; difficulty: Difficulty; settingsOpen: boolean; active: boolean }) {
  const { t, tf, locale } = useI18n();
  const solver = useTwoSolver();
  const [mode, setMode] = useState<TrainingMode>("base");
  const [selectedMethod, setMethod] = useState<MethodId>(options.methods[0]);
  const [color, setColor] = useState("D");
  const [freeView, setFreeView] = useState(false);
  const method = options.methods.includes(selectedMethod) ? selectedMethod : options.methods[0];
  const [custom, setCustom] = useState("");
  const [round, setRound] = useState<Round | null>(null);
  const [record, setRecord] = useState<TrainingRecord | null>(null);
  const [records, setRecords] = useState<TrainingRecord[]>([]);
  const [storageError, setStorageError] = useState<"readFailed" | "writeFailed" | null>(null);
  const [problem, setProblem] = useState<"invalid" | "noBenchmark" | "loadError" | null>(null);
  const [attempt, edit] = useReducer(editAttempt, emptyAttempt);
  const [reset, setReset] = useState(0);
  const start = useRef(0);
  const sequence = useRef(0);
  const cancelSolver = useRef(solver.cancel);
  const question = record ?? round?.question;
  const roundActive = round && !record;
  const mean = averageScore(records);
  const selected = record ? round?.question.scramble === record.scramble && round.question.benchmarks === record.benchmarks : false;

  useEffect(() => {
    try { setRecords(readRecords(localStorage.getItem(HISTORY_KEY))); }
    catch { setStorageError("readFailed"); }
  }, []);

  useEffect(() => { cancelSolver.current = solver.cancel; });

  useEffect(() => {
    if (!visible) {
      sequence.current++;
      if (solver.busy) cancelSolver.current();
    }
  }, [visible, solver.busy]);

  function restart() {
    setRecord(null); edit({ type: "clear" }); setReset(n => n + 1);
    start.current = performance.now();
  }

  async function prepare(text?: string) {
    if (!visible || solver.busy || !method || !color) return;
    const id = ++sequence.current;
    setProblem(null);
    const snapshot = structuredClone({ ...options, methods: [method], colors: [color] });
    let fixed: string | undefined;
    if (text !== undefined) {
      try {
        fixed = parseMoves(text).join(" ");
        if (!/[URFDLB]/.test(fixed)) throw new Error("empty");
      } catch { setProblem("invalid"); return; }
    }
    try {
      const model = await getModel();
      // A random scramble may have no indexed finish at this family's depth.
      for (let i = 0; i < (fixed ? 1 : 4); i++) {
        if (id !== sequence.current) return;
        const scramble = fixed ?? await solver.generate(difficulty);
        if (!scramble || id !== sequence.current) return;
        snapshot.setupRotation = practiceRotation(model, scramble, color);
        const initial = initialState(model, scramble, snapshot.setupRotation);
        const result = await solver.solve(scramble, snapshot);
        if (!result || id !== sequence.current) return;
        const refs = benchmarks(model, initial, { method, color }, result);
        if (refs) {
          setRound({ model, initial, question: { mode, method, color, scramble, options: snapshot, benchmarks: refs }, result });
          restart(); return;
        }
        if (result.reason === "time") break;
      }
      setProblem("noBenchmark");
    } catch { if (id === sequence.current) setProblem("loadError"); }
  }

  function submit() {
    if (!round || record || (round.question.mode === "full" && attempt.boundary === null)) return;
    const row: TrainingRecord = { ...round.question, ...attempt, id: crypto.randomUUID(), date: Date.now(),
      version: TRAINING_VERSION, elapsedMs: performance.now() - start.current, score: scoreAttempt(round.model, round.question, attempt) };
    const next = [row, ...records].slice(0, HISTORY_LIMIT);
    setRecord(row); setRecords(next);
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(next)); setStorageError(null); }
    catch { setStorageError("writeFailed"); }
  }

  if (!visible) return null;

  return <section className={styles.training} aria-label={t("two.score.title")}>
    {!question && <form className={styles.panel} onSubmit={event => { event.preventDefault(); void prepare(custom.trim() || undefined); }}>
      <h2 className={styles.setupTitle}>{t("two.score.title")}</h2>
      <p className={`${styles.hint} ${styles.setupIntro}`}>{t("two.score.intro")}</p>
      <details className={styles.setupRules}><summary>{t("two.score.rulesTitle")}</summary><p className={styles.hint}>{t("two.score.rules")}</p></details>
      <div className={styles.row}>
        {(["base", "full"] as const).map(key => <button type="button" className={styles.toggle} key={key} data-training-mode={key} disabled={solver.busy}
          aria-pressed={mode === key} onClick={() => setMode(key)}>{t(`two.score.${key}`)}</button>)}
        <label>{t("two.main.method")} <select data-method="" value={method} disabled={solver.busy} onChange={event => setMethod(event.target.value as MethodId)}>
          {METHODS.filter(m => options.methods.includes(m.id)).map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select></label>
      </div>
      <div className={styles.colorRow} role="group" aria-label={t("two.main.color")}>
        <span>{t("two.main.color")}</span>
        <div className={styles.colorChoices}>
          {COLORS.map(c => <button type="button" key={c.id} data-base-color={c.id} className={styles.toggle}
            aria-pressed={color === c.id} disabled={solver.busy} onClick={() => setColor(c.id)}>
            <i style={{ backgroundColor: c.hex }} />{t(colorKeys[c.id as keyof typeof colorKeys])}
          </button>)}
        </div>
      </div>
      <div className={styles.row}>
        <input data-training-scramble="" value={custom} disabled={solver.busy} aria-label={t("two.main.scramble")} placeholder={t("two.score.custom")} autoCapitalize="off" spellCheck={false} onChange={event => setCustom(event.target.value)} />
        <button type="submit" className={ui.primaryButton} data-prepare="" disabled={solver.busy || !method || !color}>{t("two.score.start")}</button>
      </div>
    </form>}
    {solver.busy && <div role="status" className={styles.row}>{t("two.main.preparingScramble")}<button type="button" className={ui.button} onClick={() => { sequence.current++; solver.cancel(); }}>{t("two.main.cancel")}</button></div>}
    {(problem || solver.error) && <p role="alert" className={ui.warning}>{problem ? t(`two.score.${problem}`) : solver.error}</p>}
    {question && <div className={ui.practiceScramble} data-sticky-scramble="">
      <TargetLabel question={question} />
      {question.options.setupRotation && <span className={styles.grip} data-setup-rotation={question.options.setupRotation}>
        {t("two.score.afterScramble")} <b>{question.options.setupRotation}</b>
      </span>}
      <code>{question.scramble}</code>
    </div>}
    {roundActive && <div className={styles.stage} key={reset}>
      <TrainingCube stickers={round.model.stickers(round.model.applySequence(round.initial, attempt.moves))}
        free={freeView} setFree={setFreeView}
        onTurn={move => edit({ type: "append", moves: [move] })} />
      <div className={styles.entry}>
        {round.question.mode === "full" && <p className={styles.hint}>{t("two.score.boundaryHint")}</p>}
        <CubeKeyboard attempt={attempt} edit={edit} full={round.question.mode === "full"} enabled={visible && !settingsOpen} />
        <div className={styles.row}>
          <button type="button" className={ui.primaryButton} data-submit-score="" disabled={round.question.mode === "full" && attempt.boundary === null} onClick={submit}>{t("two.score.submit")}</button>
          <button type="button" className={ui.button} onClick={restart} data-reset-score="">{t("two.score.reset")}</button>
        </div>
      </div>
    </div>}
    {record && <Review key={record.id} record={record} result={selected ? round?.result : undefined} />}
    {question && <div className={styles.row}>
      {selected && <button type="button" className={ui.button} data-repeat-score="" onClick={restart}>{t("two.main.repeat")}</button>}
      <button type="button" className={ui.button} data-new-score="" onClick={() => { setRound(null); setRecord(null); setCustom(""); setProblem(null); }}>{t("two.score.new")}</button>
      {record && <button type="button" disabled={solver.busy} className={ui.primaryButton} data-next-score="" onClick={() => void prepare()}>{t("two.main.randomScramble")}</button>}
    </div>}
    {storageError && <p role="alert" className={ui.warning}>{t(`two.engine.storage.${storageError}`)}</p>}
    {!roundActive && records.length > 0 && <details className={styles.history} data-score-history="">
      <summary>{tf("two.main.records", { count: records.length })} · {t("two.score.average")} {mean ?? "—"}</summary>
      {records.map(row => <button type="button" key={row.id} disabled={solver.busy} className={styles.historyRow} onClick={() => { setProblem(null); setRecord(row); }}>
        <strong>{row.score.value ?? "DNF"}</strong><TargetLabel question={row} /><code>{row.scramble}</code>
        <time>{new Date(row.date).toLocaleString(locale)}</time>
      </button>)}
    </details>}
  </section>;
}
