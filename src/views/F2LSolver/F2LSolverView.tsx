"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FiCheck, FiEdit3, FiGrid, FiPlus, FiRotateCcw, FiSearch, FiShuffle, FiX } from "react-icons/fi";
import { useI18n } from "@/contexts/I18nProvider";
import { translatePuzzleExtra } from "@/i18n/messages/puzzle-extra";
import { CATEGORY_IDS, CATEGORY_NAMES, type CategoryId } from "./engine/catalog";
import { bottomView, FACES, inspectBottomStage, parseFaceletInput, parseScramble, SOLVED_FACELETS, type Face } from "./engine/cube";
import type { Reply, WorkerRequest } from "./solver.worker";
import { getF2LCopy } from "./messages";
import { CubeNet, color } from "./CubeNet";
import { CubeViewer } from "./CubeViewer";
import { SolverResults } from "./SolverResults";
import styles from "./f2lSolver.module.css";

const STAGES = [["Cross", 0], ["X-Cross", 1], ["XX-Cross", 2]] as const;
const SCRAMBLES = [["3×3", null], ...STAGES] as const;
const COLOR_NAMES = { U: "white", R: "red", F: "green", D: "yellow", L: "orange", B: "blue" } as const;
type Mode = "scramble" | "facelets";
type Entry = { value: string; cross?: string; autoBottom?: Face };

export default function F2LSolverView() {
  const { locale, t } = useI18n();
  const copy = getF2LCopy(locale);
  const [mode, setMode] = useState<Mode>("scramble");
  const [entries, setEntries] = useState<Record<Mode, Entry>>({ scramble: { value: "" }, facelets: { value: SOLVED_FACELETS } });
  const importedFacelets = useRef("");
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
  const { value, cross = "", autoBottom } = entries[mode];
  const start = useMemo(() => editing ? parseFaceletInput(value) : parseScramble(value), [editing, value]);
  const cube = useMemo(() => "error" in start || !cross.trim() ? start : parseScramble(cross, start.inputFacelets), [start, cross]);
  const ready = !!value.trim() && !("error" in start);
  const input = "error" in start ? (editing ? value : "") : "error" in cube ? start.inputFacelets : cube.inputFacelets;
  const previewBottom = bottom ?? autoBottom;
  const preview = bottomView(input, previewBottom).facelets;
  const bases = "error" in cube || !ready ? [] : (bottom ? [bottom] : FACES).flatMap((face) => {
    const stage = inspectBottomStage(cube.state, face);
    const count = stage.solvedSlots.length;
    return stage.crossSolved ? [{ face, label: STAGES[count]?.[0] ?? (count === 3 ? copy.lastSlot : copy.solved) }] : [];
  });
  const missingCross = ready && !("error" in cube) && !bases.length;

  function updateInput(entry: Entry) {
    setReply(null);
    setEntries((current) => ({ ...current, [mode]: entry }));
  }
  function changeBottom(face?: Face) {
    if (bottom === face) return;
    setBottom(face);
    setReply(null);
    // Keep player-entered moves. A generated solution belongs to its own bottom.
    const keep = (entry: Entry) => entry.autoBottom && face && entry.autoBottom !== face ? { value: entry.value } : entry;
    setEntries({ scramble: keep(entries.scramble), facelets: keep(entries.facelets) });
  }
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
        if (data.type === "scrambled") updateInput({ value: data.scramble });
        else if (data.type === "cross") updateInput({ value, cross: data.algorithm, autoBottom: data.bottom });
        else setReply(data);
        if (data.type !== "search-progress" && data.type !== "catalog-progress") setPending(null);
      };
      instance.onerror = () => {
        if (worker.current === instance) fail();
      };
      instance.postMessage(request);
    } catch {
      fail();
    }
  }
  function changeMode(next: Mode) {
    if (next === mode) return;
    if (next === "facelets" && ready && !("error" in cube) && importedFacelets.current !== cube.inputFacelets) {
      importedFacelets.current = cube.inputFacelets;
      setEntries({ ...entries, facelets: { value: cube.inputFacelets } });
    }
    setReply(null);
    setMode(next);
  }
  function paintSticker(index: number) {
    const current = value.length === 54 ? value : SOLVED_FACELETS;
    updateInput({ value: current.slice(0, index) + paint + current.slice(index + 1) });
  }
  const problem = reply?.type === "error" ? copy[reply.stage]
    : "error" in start ? (editing ? copy.invalidCube : copy.invalidAlg)
    : "error" in cube ? copy.invalidCross
    : missingCross ? (bottom ? copy.missingBottomCross : copy.crossNeeded)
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
          <button type="button" className={styles.icon} title={copy.reset} aria-label={copy.reset}
            onClick={() => updateInput({ value: editing ? SOLVED_FACELETS : "" })}><FiRotateCcw /></button>
        </div>
        <textarea value={value} rows={editing ? 2 : 3} maxLength={2000} spellCheck={false} autoCapitalize="off"
          aria-label={editing ? `${copy.facelets} ${FACES.join("")}` : copy.scramble} placeholder={editing ? FACES.join("") : copy.scrambleHint}
          onChange={({ target }) => updateInput({ value: editing ? target.value.toUpperCase().replace(/\s/g, "") : target.value })} />
        <fieldset className={styles.bottom}>
          <legend>{translatePuzzleExtra(locale, "puzzleExtra.bottom")}</legend>
          <div>
            {[undefined, ...FACES].map((face) => {
              const label = translatePuzzleExtra(locale, face ? `puzzleExtra.${COLOR_NAMES[face]}` : "puzzleExtra.auto");
              return <button type="button" key={face ?? "auto"} title={label} aria-label={face ? `${label} ${face}` : label}
                aria-pressed={bottom === face} onClick={() => changeBottom(face)}>
                {face ? <><i style={{ backgroundColor: color(face) }} />{face}</> : label}</button>;
            })}
          </div>
        </fieldset>
        {editing ? <div className={styles.palette} aria-label={copy.colors}>
          {FACES.map((face) => <button key={face} type="button" aria-pressed={face === paint} aria-label={face} title={face}
            style={{ backgroundColor: color(face) }} onClick={() => setPaint(face)}>{face === paint ? <FiCheck /> : face}</button>)}
        </div> : <div className={styles.random} role="group" aria-label={copy.random}>
          <span><FiShuffle />{copy.random}</span>
          <div>{SCRAMBLES.map(([name, solvedSlots]) => <button key={name} type="button" onClick={() => run({
            mode: "random", bottom, solvedSlots, previousFacelets: "error" in start ? undefined : start.facelets,
          })}>{name}</button>)}</div>
        </div>}
        {editing && <CubeNet facelets={value} onPaint={paintSticker} />}
        <div className={styles.cross}>
          <div className={styles.row}>
            <label htmlFor="f2l-cross">{copy.cross}</label>
            {autoBottom && <span role="status"><i style={{ backgroundColor: color(autoBottom) }} />{autoBottom} · {cross ? cross.split(" ").length : 0} {copy.moves}</span>}
            <button type="button" disabled={!ready} onClick={() => ready && run({ mode: "cross", cube: start, bottom })}>
              <FiPlus />{copy.solveCross}
            </button>
          </div>
          <textarea id="f2l-cross" value={cross} rows={1} maxLength={2000} spellCheck={false} autoCapitalize="off"
            disabled={!ready} aria-invalid={ready && "error" in cube} placeholder={bases.length ? copy.crossDone : copy.crossHint}
            onChange={({ target }) => updateInput({ value, cross: target.value })} />
          {ready && previewBottom && start.inputFacelets[31] !== previewBottom && (cross || missingCross) && <small>{copy.crossGrip}</small>}
        </div>
      </div>
      <div className={styles.preview} aria-label={copy.input}>
        <CubeViewer bottom={previewBottom} facelets={preview} copy={copy} editing={editing} />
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
        : <button type="button" className={styles.primary} disabled={!bases.length || !categories.length}
          onClick={() => !("error" in cube) && run({ mode: "solve", cube, bottom, categories, limit, timeoutMs })}>
          <FiSearch />{copy.solve}
        </button>}
      {busy && <span role="status">{pending === "random" ? copy.generating : pending === "cross" ? copy.solvingCross : reply?.type === "search-progress"
        ? `${copy.searching} ${reply.progress.direction}/${reply.progress.totalDirections} · ${reply.progress.bottom}/${reply.progress.front}`
        : reply?.type === "catalog-progress" ? `${copy.loading} ${CATEGORY_NAMES[reply.progress.category]} ${reply.progress.done}/${reply.progress.total}` : copy.loading}</span>}
      {!busy && problem && <span className={missingCross && !cross ? undefined : styles.error} role="alert">{problem}</span>}
    </div>
    {reply?.type === "result" && <SolverResults result={reply.result} skipped={reply.skipped} copy={copy} cross={cross.trim()} />}
  </div>;
}
