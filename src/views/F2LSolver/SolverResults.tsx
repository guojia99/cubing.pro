import { Portal } from "@chakra-ui/react";
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { FiBookOpen, FiBox, FiCheck, FiCopy, FiX } from "react-icons/fi";
import { CATEGORY_NAMES } from "./engine/catalog";
import type { SearchResult, SearchSolution } from "./engine/search";
import { color } from "./CubeNet";
import { RouteReplay, routeFrames } from "./RouteReplay";
import type { Copy } from "./messages";
import styles from "./f2lSolver.module.css";

const AlgsModal = dynamic(() => import("../Algs/components/AlgsModal"), { ssr: false });

type Props = { result: SearchResult; skipped: number; copy: Copy; cross: string };

export function SolverResults({ result, skipped, copy, cross }: Props) {
  const [direction, setDirection] = useState("");
  const [byGrip, setByGrip] = useState(false);
  const [source, setSource] = useState<{ solution: SearchSolution; index: number } | null>(null);
  const active = source?.solution.steps[source.index].record;
  const directions = [...new Set(result.solutions.map(({ bottom, front }) => `${bottom}/${front}`))];
  const visible = result.solutions.filter((item) => !direction || `${item.bottom}/${item.front}` === direction)
    .sort((a, b) => byGrip ? b.gripScore - a.gripScore || a.moves - b.moves : a.moves - b.moves || b.gripScore - a.gripScore);
  const empty = !result.initialDirections ? copy.noCross
    : result.alreadySolvedDirections === result.initialDirections ? copy.solved : copy.noSolution;
  return <section className={styles.results}>
    {skipped > 0 && <p role="status">{copy.skipped}: {skipped}</p>}
    {result.timedOut && <p role="status">{copy.timedOut}</p>}
    {!visible.length ? <p role="status">{empty}</p> : <>
      <div className={styles.row}>
        <h2>{copy.routes} · {visible.length}</h2>
        <div className={styles.controls}>
          <select aria-label={copy.all} value={direction} onChange={(event) => setDirection(event.target.value)}>
            <option value="">{copy.all}</option>
            {directions.map((pair) => <option value={pair} key={pair}>{copy.bottom} {pair[0]} · {copy.front} {pair[2]}</option>)}
          </select>
          <select aria-label={copy.routes} value={byGrip ? "grip" : "moves"} onChange={(event) => setByGrip(event.target.value === "grip")}>
            <option value="moves">{copy.byMoves}</option><option value="grip">{copy.byGrip}</option>
          </select>
        </div>
      </div>
      {visible.map((solution, index) => <Route key={solution.id} solution={solution} number={index + 1} copy={copy} cross={cross}
        suspended={source !== null} onSource={(index) => setSource({ solution, index })} />)}
      <Portal>
        <AlgsModal open={source !== null} onClose={() => setSource(null)} cube="333" classId={active?.classId ?? ""}
          items={source?.solution.steps.map(({ record }) => record.item) ?? []} currentIndex={source?.index ?? 0}
          initialLibraryIndex={active?.libraryIndex} removeInitialAuf={false}
          onNavigate={(index) => source && setSource({ ...source, index })} />
      </Portal>
    </>}
  </section>;
}

type RouteProps = {
  solution: SearchSolution;
  cross: string;
  number: number;
  copy: Copy;
  suspended: boolean;
  onSource: (index: number) => void;
};

function Route({ solution, number, copy, cross, suspended, onSource }: RouteProps) {
  const { bottom, front, steps, leadIn } = solution;
  const [position, setPosition] = useState<number | null>(null);
  const expanded = position !== null;
  const frames = useMemo(() => expanded ? routeFrames(solution) : [], [expanded, solution]);
  const stage = position ? frames[position - 1].stage : 0;
  const [clipboard, setClipboard] = useState<"copied" | "fallback" | null>(null);
  const f2l = [leadIn, ...steps.map((step) => step.execution)].filter(Boolean).join(" ");
  const algorithm = cross ? `${cross}\n${f2l}` : f2l;
  async function copyRoute() {
    try { await navigator.clipboard.writeText(algorithm); setClipboard("copied"); }
    catch { setClipboard("fallback"); }
  }

  return <article className={styles.route} data-direction={`${bottom}/${front}`}>
    <header className={styles.row}>
      <h3><span>#{number}</span>
        <i style={{ backgroundColor: color(bottom) }} />{copy.bottom} {bottom}
        <i style={{ backgroundColor: color(front) }} />{copy.front} {front}
      </h3>
      <div className={styles.summary}>
        <b>{cross && `${CATEGORY_NAMES.f2l} `}{solution.moves} {copy.moves}</b>
        <span title={copy.scale}>{copy.grip} <b>{solution.gripScore}</b>/100</span>
        <button type="button" title={copy.replay} aria-label={copy.replay} aria-expanded={expanded}
          onClick={() => setPosition(expanded ? null : 0)}>{expanded ? <FiX /> : <FiBox />} 3D</button>
        <button type="button" className={styles.icon} title={clipboard === "copied" ? copy.copied : copy.copy}
          aria-label={clipboard === "copied" ? copy.copied : copy.copy} onClick={copyRoute}>{clipboard === "copied" ? <FiCheck /> : <FiCopy />}</button>
      </div>
    </header>
    {leadIn && <div className={styles.alignment}>{copy.alignment} <code>{leadIn}</code></div>}
    <ol>
      {steps.map(({ record, execution, moveCount, gripScore, slots, setup }, i) => <li key={i} aria-current={stage === i + 1 ? "step" : undefined}>
        <span>{i + 1}. {slots.join(" + ") || (record.category === "zbls" ? copy.edgeOrientation : copy.pseudoSlot)}</span>
        <div>
          <code>{execution}</code>
          {setup && <small>{copy.setup}: {setup}</small>}
        </div>
        <button type="button" className={styles.source} aria-haspopup="dialog" title={`${copy.source}: ${record.rawAlg}`}
          onClick={() => onSource(i)}>
          {CATEGORY_NAMES[record.category]} · {record.item.groupName === record.item.setName ? "" : `${record.item.groupName} / `}
          {record.item.alg.name} <FiBookOpen aria-hidden="true" />
        </button>
        <span>{moveCount} {copy.moves} · {gripScore}/100</span>
      </li>)}
    </ol>
    {clipboard === "fallback" && <textarea aria-label={copy.copy} readOnly onFocus={(event) => event.target.select()} value={algorithm} />}
    {expanded && <RouteReplay solution={solution} frames={frames} position={position} onSeek={setPosition} suspended={suspended} copy={copy} />}
  </article>;
}
