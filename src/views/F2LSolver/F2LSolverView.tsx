"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FiCheck, FiEdit3, FiGrid, FiRotateCcw, FiSearch, FiShuffle, FiX } from "react-icons/fi";
import { useI18n } from "@/contexts/I18nProvider";
import { translatePuzzleExtra } from "@/i18n/messages/puzzle-extra";
import { CATEGORY_IDS, CATEGORY_NAMES, type CategoryId } from "./engine/catalog";
import { bottomView, FACES, inspectBottomStage, parseFaceletInput, parseScramble, SOLVED_FACELETS, type Face } from "./engine/cube";
import type { Reply, SolveRequest, WorkerRequest } from "./solver.worker";
import { getF2LCopy } from "./messages";
import { CubeNet, color } from "./CubeNet";
import { CubeViewer } from "./CubeViewer";
import { SolverResults } from "./SolverResults";
import styles from "./f2lSolver.module.css";

const STAGES = [["Cross", 0], ["X-Cross", 1], ["XX-Cross", 2]] as const;
const COLOR_NAMES = { U: "white", R: "red", F: "green", D: "yellow", L: "orange", B: "blue" } as const;

export default function F2LSolverView() {
  const { locale, t } = useI18n();
  const copy = getF2LCopy(locale);
  const [mode, setMode] = useState<SolveRequest["mode"]>("scramble");
  const [scramble, setScramble] = useState("");
  const [facelets, setFacelets] = useState(SOLVED_FACELETS);
  const importedScramble = useRef("");
  const [paint, setPaint] = useState<Face>("U");
  const [bottom, setBottom] = useState<Face>();
  const [categories, setCategories] = useState<CategoryId[]>([...CATEGORY_IDS]);
  const [limit, setLimit] = useState(20);
  const [timeoutMs, setTimeoutMs] = useState(8000);
  const [reply, setReply] = useState<Reply | null>(null);
  const [pending, setPending] = useState<WorkerRequest["mode"] | null>(null);
  const busy = pending !== null;
  const worker = useRef<Worker | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);

  const editing = mode === "facelets";
  const value = editing ? facelets : scramble;
  const cube = useMemo(() => editing ? parseFaceletInput(value) : parseScramble(value), [editing, value]);
  const invalid = "error" in cube;
  const input = editing ? facelets : invalid ? "" : cube.inputFacelets;
  const preview = bottomView(input, bottom).facelets;
  const bases = invalid || !value.trim() ? [] : (bottom ? [bottom] : FACES).flatMap((face) => {
    const stage = inspectBottomStage(cube.state, face);
    const count = stage.solvedSlots.length;
    return stage.crossSolved ? [{ face, label: STAGES[count]?.[0] ?? (count === 3 ? copy.lastSlot : copy.solved) }] : [];
  });
  const missingBottomCross = !!bottom && !invalid && !!value.trim() && !bases.length;

  function cancel() {
    worker.current?.terminate();
    worker.current = null;
    setPending(null);
    setReply(null);
  }
  function run(request: WorkerRequest) {
    setPending(request.mode);
    setReply(null);
    function fail() {
      cancel();
      setReply({ type: "error", stage: request.mode === "random" ? "scrambleError" : "solver" });
    }
    try {
      const instance = worker.current ??= new Worker(new URL("./solver.worker.ts", import.meta.url), { type: "module" });
      instance.onmessage = ({ data }: MessageEvent<Reply>) => {
        if (worker.current !== instance) return;
        if (data.type === "scrambled") setScramble(data.scramble);
        else setReply(data);
        if (data.type === "result" || data.type === "scrambled" || data.type === "error") setPending(null);
      };
      instance.onerror = () => {
        if (worker.current === instance) fail();
      };
      instance.postMessage(request);
    } catch {
      fail();
    }
  }
  function changeMode(next: SolveRequest["mode"]) {
    if (next === mode) return;
    if (next === "facelets" && !invalid && scramble.trim() && importedScramble.current !== scramble) {
      importedScramble.current = scramble;
      setFacelets(cube.inputFacelets);
    }
    setReply(null);
    setMode(next);
  }
  function paintSticker(index: number) {
    setReply(null);
    const current = facelets.length === 54 ? facelets : SOLVED_FACELETS;
    setFacelets(current.slice(0, index) + paint + current.slice(index + 1));
  }
  const problem = reply?.type === "error" && reply.stage !== "input" ? copy[reply.stage]
    : invalid || reply?.type === "error" ? (editing ? copy.invalidCube : copy.invalidAlg)
    : missingBottomCross ? copy.missingBottomCross
    : !categories.length ? copy.noCategory : null;

  return <div className={styles.page}>
    <h1>{t("shell.route.tool-f2l-solver")}</h1>
    <fieldset disabled={busy} className={styles.workbench}>
      <div className={styles.input}>
        <div className={styles.row}>
          <div className={styles.segment}>
            <button type="button" aria-pressed={!editing} onClick={() => changeMode("scramble")}><FiEdit3 />{copy.scramble}</button>
            <button type="button" aria-pressed={editing} onClick={() => changeMode("facelets")}><FiGrid />{copy.facelets}</button>
          </div>
          <button type="button" className={styles.icon} title={copy.reset} aria-label={copy.reset} onClick={() => {
            setReply(null);
            if (editing) setFacelets(SOLVED_FACELETS); else setScramble("");
          }}><FiRotateCcw /></button>
        </div>
        <textarea value={value} rows={editing ? 2 : 3} maxLength={2000} spellCheck={false} autoCapitalize="off"
          aria-label={editing ? `${copy.facelets} ${FACES.join("")}` : copy.scramble} placeholder={editing ? FACES.join("") : copy.scrambleHint}
          onChange={({ target }) => {
            setReply(null);
            if (editing) setFacelets(target.value.toUpperCase().replace(/\s/g, "")); else setScramble(target.value);
          }} />
        <fieldset className={styles.bottom}>
          <legend>{translatePuzzleExtra(locale, "puzzleExtra.bottom")}</legend>
          <div>
            {[undefined, ...FACES].map((face) => {
              const label = translatePuzzleExtra(locale, face ? `puzzleExtra.${COLOR_NAMES[face]}` : "puzzleExtra.auto");
              return <button type="button" key={face ?? "auto"} title={label} aria-label={face ? `${label} ${face}` : label}
                aria-pressed={bottom === face} onClick={() => {
                  if (bottom === face) return;
                  setBottom(face);
                  setReply(null);
                }}>{face ? <><i style={{ backgroundColor: color(face) }} />{face}</> : label}</button>;
            })}
          </div>
        </fieldset>
        {editing ? <div className={styles.palette} aria-label={copy.colors}>
          {FACES.map((face) => <button key={face} type="button" aria-pressed={face === paint} aria-label={face} title={face}
            style={{ backgroundColor: color(face) }} onClick={() => setPaint(face)}>{face === paint ? <FiCheck /> : face}</button>)}
        </div> : <div className={styles.random} role="group" aria-label={copy.random}>
          <span><FiShuffle />{copy.random}</span>
          <div>{STAGES.map(([name, solvedSlots]) => <button key={name} type="button" onClick={() => run({
            mode: "random", bottom, solvedSlots, previousFacelets: invalid ? undefined : cube.facelets,
          })}>{name}</button>)}</div>
        </div>}
        {editing && <CubeNet facelets={facelets} onPaint={paintSticker} />}
      </div>
      <div className={styles.preview} aria-label={copy.input}>
        <CubeViewer bottom={bottom} facelets={preview} copy={copy} editing={editing} />
        <div className={styles.stage}>
          {bases.map(({ face, label }) => <span key={face}><i style={{ backgroundColor: color(face) }} />{face} · {label}</span>)}
        </div>
      </div>
      <div className={styles.settings} onChange={() => setReply(null)}>
        <fieldset className={styles.categories}>
          <legend>{copy.categories}</legend>
          {CATEGORY_IDS.map((id) => <label key={id}>
            <input type="checkbox" checked={categories.includes(id)} onChange={({ target }) => setCategories(target.checked
              ? [...categories, id] : categories.filter((category) => category !== id))} />{CATEGORY_NAMES[id]}
          </label>)}
        </fieldset>
        <div className={styles.controls}>
          <label>{copy.limit}<select value={limit} onChange={(event) => setLimit(Number(event.target.value))}>
            {[8, 20, 40, 80].map((n) => <option key={n}>{n}</option>)}
          </select></label>
          <label>{copy.timeout}<select value={timeoutMs} onChange={(event) => setTimeoutMs(Number(event.target.value))}>
            {[2, 8, 15, 30].map((s) => <option value={s * 1000} key={s}>{s} {copy.seconds}</option>)}
          </select></label>
        </div>
      </div>
    </fieldset>
    <div className={styles.actions}>
      {busy ? <button type="button" onClick={cancel}><FiX />{pending === "random" ? copy.cancelScramble : copy.cancel}</button>
        : <button type="button" className={styles.primary} disabled={!value.trim() || invalid || missingBottomCross || !categories.length}
          onClick={() => run({ mode, value, bottom, categories, limit, timeoutMs })}>
          <FiSearch />{copy.solve}
        </button>}
      {busy && <span role="status">{pending === "random" ? copy.generating : reply?.type === "search-progress"
        ? `${copy.searching} ${reply.progress.direction}/${reply.progress.totalDirections} · ${reply.progress.bottom}/${reply.progress.front}`
        : reply?.type === "catalog-progress" ? `${copy.loading} ${CATEGORY_NAMES[reply.progress.category]} ${reply.progress.done}/${reply.progress.total}` : copy.loading}</span>}
      {problem && <span className={styles.error} role="alert">{problem}</span>}
    </div>
    {reply?.type === "result" && <SolverResults result={reply.result} skipped={reply.skipped} copy={copy} />}
  </div>;
}
