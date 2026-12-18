"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FiCheck, FiEdit3, FiGrid, FiPlus, FiRotateCcw, FiSettings, FiShuffle, FiX } from "react-icons/fi";
import { useI18n } from "@/contexts/I18nProvider";
import { CATEGORY_IDS, CATEGORY_NAMES, type CategoryId } from "./engine/catalog";
import { bottomView, FACES, inspectBottomStage, parseFaceletInput, parseScramble, SOLVED_FACELETS, type Face } from "./engine/cube";
import type { Reply, WorkerRequest } from "./solver.worker";
import { getF2LCopy } from "./messages";
import { CubeNet, color } from "./CubeNet";
import { BottomPicker, CrossFilters, CrossList, matchingCrosses, STAGES, type CrossFilter } from "./CrossOptions";
import type { CrossCandidate } from "./engine/cross";
import { CubeViewer } from "./CubeViewer";
import { SolverResults } from "./SolverResults";
import styles from "./f2lSolver.module.css";

const SCRAMBLES = [["3×3", null], ...STAGES] as const;
type Mode = "scramble" | "facelets";
type Entry = { value: string; cross?: string; autoBottom?: Face };
type WorkerInput = WorkerRequest extends infer Request
  ? Request extends { requestId: number } ? Omit<Request, "requestId"> : never
  : never;

export default function F2LSolverView() {
  const { locale, t } = useI18n();
  const copy = getF2LCopy(locale);
  const [mode, setMode] = useState<Mode>("scramble");
  const [entries, setEntries] = useState<Record<Mode, Entry>>({ scramble: { value: "" }, facelets: { value: SOLVED_FACELETS } });
  const importedFacelets = useRef("");
  const [paint, setPaint] = useState<Face>("U");
  const [bottoms, setBottoms] = useState<Face[]>([...FACES]);
  const [filter, setFilter] = useState<CrossFilter>({ pairs: null, short: false, order: "recommended" });
  const [candidates, setCandidates] = useState<CrossCandidate[] | null>(null);
  const [dialog, setDialog] = useState<"settings" | "candidates" | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [categories, setCategories] = useState<CategoryId[]>([...CATEGORY_IDS]);
  const [limit, setLimit] = useState(20);
  const [timeoutMs, setTimeoutMs] = useState(8000);
  const [reply, setReply] = useState<Reply | null>(null);
  const [pending, setPending] = useState<WorkerRequest["mode"] | null>(null);
  const busy = pending !== null;
  const worker = useRef<Worker | null>(null);
  const requestSequence = useRef(0);
  const activeSolveKey = useRef<string | null>(null);
  const lastAutoSolveKey = useRef<string | null>(null);
  const cancelledSolveKey = useRef<string | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);
  useEffect(() => {
    const element = dialogRef.current;
    if (!element) return;
    if (dialog && !element.open) element.showModal();
    else if (!dialog && element.open) element.close();
  }, [dialog]);

  const editing = mode === "facelets";
  const { value, cross = "", autoBottom } = entries[mode];
  const start = useMemo(() => editing ? parseFaceletInput(value) : parseScramble(value), [editing, value]);
  const cube = useMemo(() => "error" in start || !cross.trim() ? start : parseScramble(cross, start.inputFacelets), [start, cross]);
  const ready = !!value.trim() && !("error" in start);
  const input = "error" in start ? (editing ? value : "") : "error" in cube ? start.inputFacelets : cube.inputFacelets;
  const targets = useMemo(() => autoBottom ? [autoBottom] : bottoms, [autoBottom, bottoms]);
  const bases = "error" in cube || !ready ? [] : targets.flatMap((face) => {
    const stage = inspectBottomStage(cube.state, face);
    const count = stage.solvedSlots.length;
    return stage.crossSolved ? [{ face, label: STAGES[count]?.[0] ?? copy.solved }] : [];
  });
  const previewBottom = targets.length === 1 ? targets[0] : bases.length === 1 ? bases[0].face : undefined;
  const preview = bottomView(input, previewBottom).facelets;
  const missingCross = ready && !("error" in cube) && !bases.length;
  const hasBase = bases.length > 0;
  const autoSolve = useMemo(() => {
    if (!ready || "error" in cube || !hasBase || !categories.length) return null;
    const key = JSON.stringify([cube.inputFacelets, targets, categories, limit, timeoutMs]);
    return {
      key,
      request: { mode: "solve" as const, cube, bottoms: targets, categories, limit, timeoutMs },
    };
  }, [ready, cube, hasBase, targets, categories, limit, timeoutMs]);

  function invalidate() {
    requestSequence.current += 1;
    if (pending) {
      worker.current?.terminate();
      worker.current = null;
    }
    activeSolveKey.current = null;
    lastAutoSolveKey.current = null;
    cancelledSolveKey.current = null;
    setPending(null);
    setReply(null);
  }

  function updateInput(entry: Entry) {
    invalidate();
    setEntries((current) => ({ ...current, [mode]: entry }));
  }
  function changePosition(value: string) {
    setCandidates(null);
    updateInput({ value });
  }
  function chooseCross(item?: CrossCandidate) {
    updateInput({ value, cross: item?.algorithm, autoBottom: item?.bottom });
  }
  function changeFilter(next: CrossFilter) {
    setFilter(next);
    // Preserve manual edits, including deliberately clearing the input. When
    // the previous filter found nothing, automatically select the first match.
    if (!candidates || (!autoBottom && entries[mode].cross !== undefined)) return;
    const matches = matchingCrosses(candidates, next);
    if (matches.some((item) => item.bottom === autoBottom && item.algorithm === cross)) return;
    chooseCross(matches[0]);
  }
  function changeBottom(next: Face[]) {
    if (bottoms.join("") === next.join("")) return;
    invalidate();
    setBottoms(next);
    setCandidates(null);
    // Keep player-entered moves. A generated solution belongs to its own bottom.
    const keep = (entry: Entry) => entry.autoBottom && !next.includes(entry.autoBottom) ? { value: entry.value } : entry;
    setEntries({ scramble: keep(entries.scramble), facelets: keep(entries.facelets) });
  }
  function cancel() {
    if (pending === "solve" && activeSolveKey.current) cancelledSolveKey.current = activeSolveKey.current;
    requestSequence.current += 1;
    activeSolveKey.current = null;
    worker.current?.terminate();
    worker.current = null;
    setPending(null);
    setReply(null);
  }
  function run(request: WorkerInput, solveKey?: string) {
    if (pending) {
      worker.current?.terminate();
      worker.current = null;
    }
    const requestId = ++requestSequence.current;
    activeSolveKey.current = request.mode === "solve" ? solveKey ?? null : null;
    setPending(request.mode);
    setReply(null);
    const payload = { ...request, requestId } as WorkerRequest;
    function fail() {
      if (requestSequence.current !== requestId) return;
      worker.current?.terminate();
      worker.current = null;
      requestSequence.current += 1;
      activeSolveKey.current = null;
      setPending(null);
      setReply({ requestId, type: "error", stage: request.mode === "random" ? "scrambleError" : "solver" });
    }
    try {
      const instance = worker.current ??= new Worker(new URL("./solver.worker.ts", import.meta.url), { type: "module" });
      instance.onmessage = ({ data }: MessageEvent<Reply>) => {
        if (worker.current !== instance || data.requestId !== requestSequence.current) return;
        if (data.type === "scrambled") changePosition(data.scramble);
        else if (data.type === "cross") {
          setCandidates(data.candidates);
          const [first] = matchingCrosses(data.candidates, filter);
          if (first || autoBottom) chooseCross(first);
        } else setReply(data);
        if (data.type !== "search-progress" && data.type !== "catalog-progress" && data.requestId === requestSequence.current) {
          activeSolveKey.current = null;
          setPending(null);
        }
      };
      instance.onerror = () => {
        if (worker.current === instance) fail();
      };
      instance.postMessage(payload);
    } catch {
      fail();
    }
  }
  const runRef = useRef(run);
  runRef.current = run;
  useEffect(() => {
    if (dialog || !autoSolve || autoSolve.key === lastAutoSolveKey.current || autoSolve.key === cancelledSolveKey.current) return;
    const timer = window.setTimeout(() => {
      if (dialogRef.current?.open) return;
      lastAutoSolveKey.current = autoSolve.key;
      runRef.current(autoSolve.request, autoSolve.key);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [dialog, autoSolve]);
  function changeMode(next: Mode) {
    if (next === mode) return;
    if (next === "facelets" && ready && !("error" in cube) && importedFacelets.current !== cube.inputFacelets) {
      importedFacelets.current = cube.inputFacelets;
      setEntries({ ...entries, facelets: { value: cube.inputFacelets } });
    }
    invalidate();
    setCandidates(null);
    setMode(next);
  }
  function paintSticker(index: number) {
    const current = value.length === 54 ? value : SOLVED_FACELETS;
    changePosition(current.slice(0, index) + paint + current.slice(index + 1));
  }
  function changeCategories(next: CategoryId[]) {
    invalidate();
    setCategories(next);
  }
  function changeLimit(next: number) {
    if (next === limit) return;
    invalidate();
    setLimit(next);
  }
  function changeTimeout(next: number) {
    if (next === timeoutMs) return;
    invalidate();
    setTimeoutMs(next);
  }
  const problem = reply?.type === "error" ? copy[reply.stage]
    : "error" in start ? (editing ? copy.invalidCube : copy.invalidAlg)
    : "error" in cube ? copy.invalidCross
    : missingCross ? (bottoms.length < 6 ? copy.missingBottomCross : copy.crossNeeded)
    : !categories.length ? copy.noCategory : null;

  return <div className={styles.page}>
    <h1>{t("shell.route.tool-f2l-solver")}</h1>
    <fieldset className={styles.workbench}>
      <div className={styles.input}>
        <div className={styles.row}>
          <div className={styles.segment}>
            <button type="button" aria-pressed={!editing} onClick={() => changeMode("scramble")}><FiEdit3 />{copy.scramble}</button>
            <button type="button" aria-pressed={editing} onClick={() => changeMode("facelets")}><FiGrid />{copy.facelets}</button>
          </div>
          <button type="button" className={styles.settingsButton} aria-label={copy.settings} onClick={() => setDialog("settings")}><FiSettings /><span>{copy.settings}</span></button>
          <button type="button" className={styles.icon} title={copy.reset} aria-label={copy.reset}
            onClick={() => changePosition(editing ? SOLVED_FACELETS : "")}><FiRotateCcw /></button>
        </div>
        <textarea value={value} rows={editing ? 2 : 3} maxLength={2000} spellCheck={false} autoCapitalize="off"
          aria-label={editing ? `${copy.facelets} ${FACES.join("")}` : copy.scramble} placeholder={editing ? FACES.join("") : copy.scrambleHint}
          onChange={({ target }) => changePosition(editing ? target.value.toUpperCase().replace(/\s/g, "") : target.value)} />
        {editing ? <div className={styles.palette} aria-label={copy.colors}>
          {FACES.map((face) => <button key={face} type="button" aria-pressed={face === paint} aria-label={face} title={face}
            style={{ backgroundColor: color(face) }} onClick={() => setPaint(face)}>{face === paint ? <FiCheck /> : face}</button>)}
        </div> : <div className={styles.random} role="group" aria-label={copy.random}>
          <span><FiShuffle />{copy.random}</span>
          <div>{SCRAMBLES.map(([name, solvedSlots]) => <button key={name} type="button" disabled={pending === "random"} onClick={() => run({
            mode: "random", bottom: bottoms[Math.floor(Math.random() * bottoms.length)], solvedSlots,
            previousFacelets: "error" in start ? undefined : start.facelets,
          })}>{name}</button>)}</div>
        </div>}
        {editing && <CubeNet facelets={value} onPaint={paintSticker} />}
        <div className={styles.cross}>
          <div className={styles.row}>
            <label htmlFor="f2l-cross">{copy.cross}</label>
            {autoBottom && <span role="status"><i style={{ backgroundColor: color(autoBottom) }} />{autoBottom} · {cross ? cross.split(" ").length : 0} {copy.moves}</span>}
            {candidates && <button type="button" onClick={() => setDialog("candidates")}>
              {copy.candidates} · {candidates.length}
            </button>}
            <button type="button" disabled={!ready} onClick={() => ready && run({ mode: "cross", cube: start, bottoms })}>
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
    </fieldset>
    <dialog ref={dialogRef} className={styles.dialog} aria-labelledby="f2l-dialog-title"
      onCancel={() => setDialog(null)} onClose={() => setDialog(null)}
      onClick={(event) => { if (event.target === event.currentTarget) setDialog(null); }}>
      <div className={styles.dialogPanel}>
        <header className={styles.dialogHeader}>
          <h2 id="f2l-dialog-title">{dialog === "settings" ? copy.settings : copy.candidates}</h2>
          <button type="button" onClick={() => setDialog(null)}><FiX />{copy.close}</button>
        </header>
        {dialog === "settings" ? <div className={styles.dialogBody}>
          <BottomPicker copy={copy} bottoms={bottoms} onChange={changeBottom} />
          <fieldset className={styles.categories}>
            <legend>{copy.categories}</legend>
            {CATEGORY_IDS.map((id) => <label key={id}>
              <input type="checkbox" checked={categories.includes(id)} onChange={({ target }) => changeCategories(target.checked
                ? [...categories, id] : categories.filter((category) => category !== id))} />{CATEGORY_NAMES[id]}
            </label>)}
          </fieldset>
          <div className={styles.controls}>
            <label>{copy.limit}<select value={limit} onChange={(event) => changeLimit(Number(event.target.value))}>
              {[8, 20, 40, 80].map((n) => <option key={n}>{n}</option>)}
            </select></label>
            <label>{copy.timeout}<select value={timeoutMs} onChange={(event) => changeTimeout(Number(event.target.value))}>
              {[2, 8, 15, 30].map((s) => <option value={s * 1000} key={s}>{s} {copy.seconds}</option>)}
            </select></label>
          </div>
        </div> : candidates && <div className={styles.dialogBody}>
          <CrossFilters copy={copy} filter={filter} onChange={changeFilter} />
          <CrossList copy={copy} candidates={matchingCrosses(candidates, filter)} selected={autoBottom} algorithm={cross}
            onChoose={(candidate) => { chooseCross(candidate); setDialog(null); }}
            order={filter.order} onOrder={(order) => setFilter({ ...filter, order })} />
        </div>}
      </div>
    </dialog>
    <div className={styles.actions}>
      {busy && <button type="button" onClick={cancel}><FiX />{pending === "random" ? copy.cancelScramble : copy.cancel}</button>}
      {busy && <span role="status">{pending === "random" ? copy.generating : pending === "cross" ? copy.solvingCross : reply?.type === "search-progress"
        ? `${copy.searching} ${reply.progress.direction}/${reply.progress.totalDirections} · ${reply.progress.bottom}/${reply.progress.front}`
        : reply?.type === "catalog-progress" ? `${copy.loading} ${CATEGORY_NAMES[reply.progress.category]} ${reply.progress.done}/${reply.progress.total}` : copy.loading}</span>}
      {!busy && problem && <span className={missingCross && !cross ? undefined : styles.error} role="alert">{problem}</span>}
    </div>
    {reply?.type === "result" && <SolverResults result={reply.result} skipped={reply.skipped} copy={copy} cross={cross.trim()} />}
  </div>;
}
