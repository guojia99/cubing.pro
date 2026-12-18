import { FiCheck } from "react-icons/fi";
import { useI18n } from "@/contexts/I18nProvider";
import { translatePuzzleExtra } from "@/i18n/messages/puzzle-extra";
import { color } from "./CubeNet";
import { FACES, type Face } from "./engine/cube";
import type { CrossCandidate } from "./engine/cross";
import type { Copy } from "./messages";
import styles from "./f2lSolver.module.css";

const COLOR_NAMES = { U: "white", R: "red", F: "green", D: "yellow", L: "orange", B: "blue" } as const;
const OPPOSITE = { U: "D", R: "L", F: "B", D: "U", L: "R", B: "F" } as const;
export const STAGES = [["Cross", 0], ["X-Cross", 1], ["XX-Cross", 2], ["XXX-Cross", 3]] as const;

type BottomProps = { copy: Copy; bottoms: Face[]; onChange: (bottoms: Face[]) => void };
export function BottomPicker({ copy, bottoms, onChange }: BottomProps) {
  const { locale } = useI18n();
  const label = translatePuzzleExtra(locale, "puzzleExtra.bottom");
  const name = (face: Face) => `${translatePuzzleExtra(locale, `puzzleExtra.${COLOR_NAMES[face]}`)} ${face}`;
  const first = bottoms.length === 6 ? "D" : bottoms[0];
  return <fieldset className={styles.bottom} aria-label={label}>
    <div className={styles.segment}>
      <button type="button" aria-pressed={bottoms.length === 1} onClick={() => onChange([first])}>{copy.single}</button>
      <button type="button" aria-pressed={bottoms.length === 2} onClick={() => bottoms.length !== 2 && onChange([first, OPPOSITE[first]])}>{copy.dual}</button>
      <button type="button" aria-pressed={bottoms.length === 6} onClick={() => onChange([...FACES])}>{copy.neutral}</button>
    </div>
    {bottoms.length === 2 ? <div className={styles.dual}>
      {bottoms.map((face, i) => <label key={i}>
        <i style={{ backgroundColor: color(face) }} />
        <select aria-label={`${label} ${i + 1}`} value={face}
          onChange={({ target }) => onChange(bottoms.map((f, j) => i === j ? target.value as Face : f))}>
          {FACES.map((f) => <option key={f} value={f} disabled={f === bottoms[1 - i]}>{name(f)}</option>)}
        </select>
      </label>)}
    </div> : <div className={styles.faces}>
      {FACES.map((face) => <button type="button" key={face} title={name(face)} aria-label={name(face)}
        aria-pressed={bottoms.includes(face)} onClick={() => onChange([face])}>
        <i style={{ backgroundColor: color(face) }} />{face}
      </button>)}
    </div>}
  </fieldset>;
}

export type CrossFilter = { pairs: number | null; short: boolean; order: "recommended" | "moves" | "grip" };
export function matchingCrosses(candidates: CrossCandidate[], { pairs, short, order }: CrossFilter) {
  const matches = candidates.filter((item) => (pairs === null || item.slots.length === pairs) && (!short || item.next));
  if (order === "grip") return matches.sort((a, b) => b.gripScore - a.gripScore || a.moves - b.moves);
  // The engine already ranks by move count. Feature one of each stage by default
  // so that long extended crosses are visible even in a six-color search.
  if (order === "moves" || pairs !== null) return matches;
  const featured = new Map<number, CrossCandidate>();
  for (const item of matches) {
    if (!featured.has(item.slots.length)) featured.set(item.slots.length, item);
  }
  return [...new Set([...featured.values(), ...matches])];
}

type FilterProps = { copy: Copy; filter: CrossFilter; onChange: (value: CrossFilter) => void };
export function CrossFilters({ copy, filter, onChange }: FilterProps) {
  return <fieldset className={styles.filters}>
    <legend>{copy.candidates}</legend>
    <div className={styles.segment}>
      {([copy.anyStage, "Cross", "XC", "XXC", "XXXC"]).map((name, i) => {
        const pairs = i ? i - 1 : null;
        return <button type="button" key={name} aria-pressed={filter.pairs === pairs}
          onClick={() => onChange({ ...filter, pairs })}>{name}</button>;
      })}
    </div>
    <label><input type="checkbox" checked={filter.short}
      onChange={({ target }) => onChange({ ...filter, short: target.checked })} />{copy.shortPair}</label>
  </fieldset>;
}

type ListProps = {
  copy: Copy; candidates: CrossCandidate[]; selected?: Face; algorithm: string;
  order: CrossFilter["order"]; onOrder: (order: CrossFilter["order"]) => void;
  onChoose: (candidate: CrossCandidate) => void;
};
export function CrossList({ copy, candidates, selected, algorithm, order, onOrder, onChoose }: ListProps) {
  if (!candidates.length) return <p className={styles.noCandidate} role="status">{copy.noCandidate}</p>;
  return <section className={styles.crossList} aria-label={copy.candidates}>
    <div className={styles.row}>
      <h2>{copy.candidates} · {candidates.length}</h2>
      <select aria-label={copy.candidates} value={order} onChange={({ target }) => onOrder(target.value as CrossFilter["order"])}>
        <option value="recommended">{copy.recommended}</option>
        <option value="moves">{copy.byMoves}</option><option value="grip">{copy.byGrip}</option>
      </select>
    </div>
    <p>{copy.candidateHint}</p>
    <div className={styles.choices}>
      {candidates.map((item) => {
        const { bottom, slots, moves, next, gripScore } = item;
        const active = bottom === selected && item.algorithm === algorithm;
        return <button key={`${bottom}:${item.algorithm}`} type="button" aria-pressed={active} onClick={() => onChoose(item)}>
          <span><i style={{ backgroundColor: color(bottom) }} />{bottom}
            <b>{STAGES[slots.length]?.[0] ?? copy.solved}</b>{slots.join(" · ")}
            {active && <FiCheck />}
          </span>
          <code>{item.algorithm || "—"}</code>
          <span>{moves} {copy.moves} · {copy.grip} {gripScore}/100</span>
          {next && <span className={styles.nextPair}>{copy.nextPair} {next.slot} · {next.moves} {copy.moves} <code>{next.algorithm}</code></span>}
        </button>;
      })}
    </div>
  </section>;
}
