import { useMemo, useState } from "react";
import { FiChevronDown, FiChevronLeft, FiChevronRight, FiPlay } from "react-icons/fi";
import { useI18n } from "@/contexts/I18nProvider";
import type { CubeModel } from "../TwoSolver/engine/state";
import Cube3D from "./Cube3D";
import CubeNet, { Thumbnail } from "./CubeNet";
import StickerRoutes from "./StickerRoutes";
import { Method, Steps } from "./Practice";
import { patterns } from "./patterns";
import { finishes, stickerTracks, studyExample, type Finish } from "./training";
import styles from "./TwoOneLook.module.css";

const all = patterns();
const groups = [...new Set(all.map(p => p.group))];
const lengths = [...new Set(all.map(p => p.moves))].sort((a, b) => a - b);
const initialFilters = { group: "", length: "", query: "", mirrors: true };
const normalize = (alg: string) => alg.replace(/[’′‘]/g, "'").replace(/\s/g, "").toUpperCase();
export type Drill = { alg: string; method: Finish };
type Props = { model: CubeModel; visible: boolean; train: (drill: Drill) => void };

function Detail({ model, alg, method, train, visible }: Props & Drill) {
  const { t } = useI18n();
  const [example] = useState(() => studyExample(model, alg, method));
  const [tracks] = useState(() => stickerTracks(model, example));
  const [focus, setFocus] = useState<number | null>(null);
  const { frames, base } = example;
  const [step, setStep] = useState(0);
  const current = model.stickers(frames[step]);
  const marks = tracks.map(({ path }, i) => focus === null || focus === i ? path[step] : null);
  return <section className={`${styles.panel} ${styles.detail}`} data-study-detail={alg}>
    <div>
      <StickerRoutes tracks={tracks} focus={focus} onFocus={setFocus} />
      <p className={styles.hint}>{t("look.studyHint")}</p>
    </div>
    <div className={styles.replay}>
      <div className={styles.base}><Method example={example} />{t(`two.main.methodDescription.${method}`)}</div>
      <div className={styles.diagrams}>
        <Cube3D stickers={current} marks={marks} mode="oll" moves={base} step={step} />
        <div>
          <h2>{t(step === 0 ? "look.start" : "look.replay")} · {step} / {base.length}</h2>
          <CubeNet label={t(step === 0 ? "look.start" : "look.replay")} stickers={current} marks={marks} mode="oll" />
        </div>
      </div>
      {visible && <Steps moves={base} step={step} change={setStep} />}
      <p className={styles.hint}>{t("two.score.referenceTitle")} · {method} <code>{example.finish}</code></p>
      <button type="button" className={styles.primary} data-train="" onClick={() => train({ alg, method })}>
        <FiPlay />{t("look.train")}
      </button>
    </div>
  </section>;
}

type Card = { alg: string; description: string };
type NavigationProps = { model: CubeModel; method: Finish; cards: Card[]; selected: number; select: (index: number) => void };

function PatternNavigation({ model, method, cards, selected, select }: NavigationProps) {
  const { t, tf } = useI18n();
  const count = cards.length;
  const options = useMemo(() => cards.map(({ alg, description }, i) =>
    <option key={alg} value={alg}>{`${i + 1}. ${alg} · ${description}`}</option>), [cards]);

  function preview(index: number, title: string) {
    const { alg, description } = cards[index];
    const start = studyExample(model, alg, method).frames[0];
    return <>
      <Thumbnail stickers={model.stickers(start)} />
      <span className={styles.summary}>
        <span>
          {title}
          {index === selected && <span className={styles.dropLabel}>{t("look.choose")}<FiChevronDown /></span>}
        </span>
        <code>{alg}</code>
        <small title={description}>{description}</small>
      </span>
    </>;
  }

  function neighbor(direction: "previous" | "next") {
    const previous = direction === "previous";
    const index = (selected + (previous ? -1 : 1) + count) % count;
    const label = t(`two.main.${direction}`);
    return <button type="button" className={styles.neighbor} data-direction={direction}
      disabled={count === 1} onClick={() => select(index)}>
      {previous && <FiChevronLeft />}
      {count === 1 ? label : preview(index, `${label} · ${index + 1}`)}
      {!previous && <FiChevronRight />}
    </button>;
  }

  return <nav className={styles.deck} aria-label={t("look.study")}>
    {neighbor("previous")}
    <label className={styles.current}>
      <span className={styles.selection} aria-live="polite" aria-atomic="true">
        {preview(selected, `${selected + 1} / ${tf("look.results", { count })}`)}
      </span>
      <select aria-label={t("look.choose")} data-pattern-select="" value={cards[selected].alg}
        onChange={e => select(e.currentTarget.selectedIndex)}>{options}</select>
    </label>
    {neighbor("next")}
  </nav>;
}

export default function Study({ model, train, visible }: Props) {
  const { t, tf } = useI18n();
  const [filters, setFilters] = useState(initialFilters);
  const [method, setMethod] = useState<Finish>("CLL");
  const [selected, setSelected] = useState(0);
  const cards = useMemo(() => {
    const query = normalize(filters.query);
    return all.filter(p => (!filters.group || p.group === filters.group) && (!filters.length || String(p.moves) === filters.length)
      && (filters.mirrors || !p.mirror) && normalize(p.alg).includes(query)).map(p => ({
      alg: p.alg,
      description: [t(`look.group.${p.group}`), tf("two.main.steps", { count: p.moves }), p.mirror && t("look.mirrored")].filter(Boolean).join(" · "),
    }));
  }, [filters, t, tf]);
  function update(patch: Partial<typeof filters>) {
    setFilters({ ...filters, ...patch });
    setSelected(0);
  }
  const current = cards[selected];
  return <section data-study="">
    <div className={styles.filters}>
      <label>{t("two.main.method")}<select value={method} data-study-method="" onChange={e => setMethod(e.target.value as Finish)}>
        {Object.keys(finishes).map(id => <option key={id}>{id}</option>)}
      </select></label>
      <label>{t("two.main.group")}<select data-group="" value={filters.group} onChange={e => update({ group: e.target.value })}>
        <option value="">{t("two.main.allGroups")}</option>
        {groups.map(group => <option key={group} value={group}>{t(`look.group.${group}`)}</option>)}
      </select></label>
      <label>{t("look.length")}<select data-study-length="" value={filters.length} onChange={e => update({ length: e.target.value })}>
        <option value="">{t("look.all")}</option>
        {lengths.map(count => <option key={count} value={count}>{tf("two.main.steps", { count })}</option>)}
      </select></label>
      <label>{t("two.main.search")}<input type="search" placeholder="R U R'" value={filters.query} onChange={e => update({ query: e.target.value })} /></label>
      <label className={styles.mirrors}><input type="checkbox" checked={filters.mirrors} onChange={e => update({ mirrors: e.target.checked })} />{t("look.mirror")}</label>
    </div>
    {current ? <>
      {visible && <PatternNavigation model={model} method={method} cards={cards} selected={selected} select={setSelected} />}
      <Detail key={`${method}:${current.alg}`} alg={current.alg} model={model} method={method} train={train} visible={visible} />
    </> : <div className={styles.loading} role="status">
      {t("look.noMatches")}
      <button type="button" className={styles.btn} onClick={() => update(initialFilters)}>{t("puzzleExtra.resetFilters")}</button>
    </div>}
  </section>;
}
