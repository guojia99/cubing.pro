import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FiChevronDown, FiChevronLeft, FiChevronRight, FiColumns, FiGrid, FiPlay } from "react-icons/fi";
import { useI18n } from "@/contexts/I18nProvider";
import type { CubeModel } from "../TwoSolver/engine/state";
import type { MethodData, MethodId } from "../TwoSolver/engine/types";
import Cube3D from "./Cube3D";
import CubeNet, { Thumbnail } from "./CubeNet";
import StickerRoutes from "./StickerRoutes";
import { Method, Steps } from "./Practice";
import { patterns } from "./patterns";
import { stickerTracks, studyExample, type Example } from "./training";
import { studyMethods, studySubsets, type StudyCase, type Subset } from "./studyCases";
import styles from "./TwoOneLook.module.css";

const all = patterns();
const groups = [...new Set(all.map(p => p.group))];
const lengths = [...new Set(all.map(p => p.moves))].sort((a, b) => a - b);
const initialFilters = { group: "", length: "", query: "", mirrors: true };
const normalize = (alg: string) => alg.replace(/[’′‘]/g, "'").replace(/\s/g, "").toUpperCase();
type Props = { model: CubeModel; visible: boolean; train: (example: Example) => void };
type Goal = MethodId | "solved";

function useSubsets(model: CubeModel, method: Goal) {
  const [catalog, setCatalog] = useState<Partial<Record<MethodId, Subset[] | null>>>({});
  const subsets = method === "solved" ? undefined : catalog[method];
  useEffect(() => {
    if (method === "solved" || subsets !== undefined) return;
    const controller = new AbortController();
    async function load(id: MethodId) {
      const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
      const response = await fetch(`${base}/two-solver/data/${encodeURIComponent(id)}.json`, { signal: controller.signal });
      if (!response.ok) throw new Error(String(response.status));
      const data: MethodData = await response.json();
      if (data.method !== id || !Array.isArray(data.records)) throw new Error(id);
      const groups = studySubsets(model, data);
      if (!groups.length) throw new Error(id);
      return groups;
    }
    load(method).catch(() => null).then(groups => {
      if (!controller.signal.aborted) setCatalog(current => ({ ...current, [method]: groups }));
    });
    return () => controller.abort();
  }, [model, method, subsets]);
  return { subsets, retry: () => setCatalog(current => ({ ...current, [method]: undefined })) };
}

function Detail({ model, alg, target, train, visible }: Props & { alg: string; target: StudyCase | null }) {
  const { t } = useI18n();
  const [example] = useState(() => studyExample(model, alg, target));
  const [tracks] = useState(() => stickerTracks(model, example));
  const [focus, setFocus] = useState<number | null>(null);
  const { frames, base } = example;
  const [step, setStep] = useState(0);
  const current = model.stickers(frames[step]);
  const marks = tracks.map(({ path }, i) => focus === null || focus === i ? path[step] : null);
  return <section className={`${styles.panel} ${styles.detail}`} data-study-detail={alg} data-goal={target?.name ?? "solved"}>
    <div>
      <StickerRoutes tracks={tracks} focus={focus} onFocus={setFocus}
        start={model.stickers(frames[0])} end={model.stickers(frames.at(-1)!)} />
      <p className={styles.hint}>{t("look.studyHint")}</p>
    </div>
    <div className={styles.replay}>
      <div className={styles.base}>
        <Method example={example} />{target ? t(`two.main.methodDescription.${target.method}`) : t("look.solvedHint")}
      </div>
      <div className={styles.diagrams}>
        <Cube3D stickers={current} marks={marks} mode="oll" moves={base} step={step} />
        <div>
          <h2>{t(step === 0 ? "look.start" : "look.replay")} · {step} / {base.length}</h2>
          <CubeNet label={t(step === 0 ? "look.start" : "look.replay")} stickers={current} marks={marks} mode="oll" />
        </div>
      </div>
      {visible && <Steps moves={base} step={step} change={setStep} />}
      {target && <p className={styles.hint} data-finish="">{t("two.score.referenceTitle")} · {target.name} <code>{example.finish}</code></p>}
      <button type="button" className={styles.primary} data-train="" onClick={() => train(example)}>
        <FiPlay />{t("look.train")}
      </button>
    </div>
  </section>;
}

type Card = { alg: string; description: string };
type NavigationProps = { model: CubeModel; target: StudyCase | null; cards: Card[]; selected: number; select: (index: number) => void };

const PatternThumbnail = memo(function PatternThumbnail({ model, target, alg }: Pick<NavigationProps, "model" | "target"> & { alg: string }) {
  const start = studyExample(model, alg, target).frames[0];
  return <Thumbnail stickers={model.stickers(start)} />;
});

const PatternGrid = memo(function PatternGrid({ model, target, cards, selected, select }: NavigationProps) {
  const { t } = useI18n();
  const grid = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const list = grid.current!;
    const item = list.children[selected] as HTMLElement;
    // Keep the focus ring in view on jumps and column changes without scrolling the page.
    function reveal() {
      const padding = parseFloat(getComputedStyle(list).paddingTop);
      const top = item.offsetTop - padding;
      const bottom = item.offsetTop + item.offsetHeight + padding;
      if (top < list.scrollTop) list.scrollTop = top;
      else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
    }
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(list);
    return () => observer.disconnect();
  }, [cards, selected]);

  return <div ref={grid} className={styles.patternGrid} role="radiogroup" aria-label={t("look.choose")}>
    {cards.map(({ alg, description }, index) =>
      <label className={styles.tile} key={alg}>
        <input type="radio" name="study-pattern" value={alg} checked={index === selected} onChange={() => select(index)} />
        <PatternThumbnail model={model} target={target} alg={alg} />
        <small><b>{index + 1}</b> {description}</small>
        <code>{alg}</code>
      </label>)}
  </div>;
});

function PatternNavigation({ model, target, cards, selected, select, showAll, setShowAll }: NavigationProps & {
  showAll: boolean; setShowAll: (show: boolean) => void;
}) {
  const { t, tf } = useI18n();
  const count = cards.length;
  const options = useMemo(() => cards.map(({ alg, description }, i) =>
    <option key={alg} value={alg}>{`${i + 1}. ${alg} · ${description}`}</option>), [cards]);
  const chooser = <select aria-label={t("look.choose")} data-pattern-select="" value={cards[selected].alg}
    onChange={e => select(e.currentTarget.selectedIndex)}>{options}</select>;
  const position = `${selected + 1} / ${tf("look.results", { count })}`;

  function preview(index: number, title: string) {
    const { alg, description } = cards[index];
    return <>
      <PatternThumbnail model={model} target={target} alg={alg} />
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

  return <>
    <div className={styles.patternBar}>
      <div className={styles.tabs}>
        <button type="button" aria-pressed={showAll} onClick={() => setShowAll(true)}><FiGrid />{t("look.allPatterns")}</button>
        <button type="button" aria-pressed={!showAll} onClick={() => setShowAll(false)}><FiColumns />{t("look.nearbyPatterns")}</button>
      </div>
      {showAll && <label className={styles.jump}>
        <span aria-live="polite" aria-atomic="true">{position} <code>{cards[selected].alg}</code></span>
        <FiChevronDown />{chooser}
      </label>}
    </div>
    {showAll ? <PatternGrid model={model} target={target} cards={cards} selected={selected} select={select} /> :
      <nav className={styles.deck} aria-label={t("look.study")}>
        {neighbor("previous")}
        <label className={styles.current}>
          <span className={styles.selection} aria-live="polite" aria-atomic="true">{preview(selected, position)}</span>
          {chooser}
        </label>
        {neighbor("next")}
      </nav>}
  </>;
}

export default function Study({ model, train, visible }: Props) {
  const { t, tf } = useI18n();
  const [filters, setFilters] = useState(initialFilters);
  const [method, setMethod] = useState<Goal>("solved");
  const [subsetName, setSubsetName] = useState("");
  const [caseNumber, setCaseNumber] = useState("");
  const { subsets, retry } = useSubsets(model, method);
  const subset = subsets?.find(group => group.name === subsetName) ?? subsets?.[0];
  const target = subset?.cases.find(item => item.number === caseNumber) ?? subset?.cases[0] ?? null;
  const [selected, setSelected] = useState(0);
  const [showAll, setShowAll] = useState(true);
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
    <div className={`${styles.filters} ${styles.studyFilters}`}>
      <div className={styles.goalFields}>
        <label>{t("look.afterBase")}<select value={method} data-study-method="" onChange={e => {
          setMethod(e.target.value as Goal);
          setSubsetName("");
          setCaseNumber("");
        }}>
          <option value="solved">{t("look.solved")}</option>
          {studyMethods.map(({ id }) => <option key={id}>{id}</option>)}
        </select></label>
        {method !== "solved" && <>
          <label>{t("look.subset")}<select data-study-subset="" value={subset?.name ?? ""} disabled={!subset}
            onChange={e => { setSubsetName(e.target.value); setCaseNumber(""); }}>
            {subsets?.map(({ name }) => <option key={name}>{name}</option>)}
          </select></label>
          <label>{t("look.subCase")}<select data-study-case="" value={target?.number ?? ""} disabled={!target}
            onChange={e => setCaseNumber(e.target.value)}>
            {subset?.cases.map(({ number }) => <option key={number}>{number}</option>)}
          </select></label>
        </>}
      </div>
      <label>{t("look.patternGroup")}<select data-group="" value={filters.group} onChange={e => update({ group: e.target.value })}>
        <option value="">{t("look.all")}</option>
        {groups.map(group => <option key={group} value={group}>{t(`look.group.${group}`)}</option>)}
      </select></label>
      <label>{t("look.length")}<select data-study-length="" value={filters.length} onChange={e => update({ length: e.target.value })}>
        <option value="">{t("look.all")}</option>
        {lengths.map(count => <option key={count} value={count}>{tf("two.main.steps", { count })}</option>)}
      </select></label>
      <label>{t("two.main.search")}<input type="search" placeholder="R U R'" value={filters.query} onChange={e => update({ query: e.target.value })} /></label>
      <label className={styles.mirrors}><input type="checkbox" checked={filters.mirrors} onChange={e => update({ mirrors: e.target.checked })} />{t("look.mirror")}</label>
    </div>
    {method !== "solved" && !target ? <div className={styles.loading} role="status">
      {subsets === null ? <>{t("look.caseError")} <button type="button" className={styles.btn} onClick={retry}>{t("two.main.retry")}</button></>
        : tf("two.engine.progress.loading", { method })}
    </div> : current ? <>
      {visible && <PatternNavigation model={model} target={target} cards={cards} selected={selected} select={setSelected}
        showAll={showAll} setShowAll={setShowAll} />}
      <Detail key={`${target?.name}:${current.alg}`} alg={current.alg} model={model} target={target} train={train} visible={visible} />
    </> : <div className={styles.loading} role="status">
      {t("look.noMatches")}
      <button type="button" className={styles.btn} onClick={() => update(initialFilters)}>{t("puzzleExtra.resetFilters")}</button>
    </div>}
  </section>;
}
