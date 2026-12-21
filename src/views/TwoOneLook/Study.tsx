import { useRef, useState } from "react";
import { FiArrowRight, FiChevronLeft, FiChevronRight, FiPlay } from "react-icons/fi";
import { useI18n } from "@/contexts/I18nProvider";
import type { CubeModel } from "../TwoSolver/engine/state";
import CubeNet, { Thumbnail, palette } from "./CubeNet";
import { Method, Steps } from "./Practice";
import { patterns, type Group, type Pattern } from "./patterns";
import { address, finishes, follow, studyExample, type Finish } from "./training";
import styles from "./TwoOneLook.module.css";

const all = patterns();
const groups = [...new Set(all.map(p => p.group))];
const lengths = [...new Set(all.map(p => p.moves))].sort((a, b) => a - b);
const pageSize = 8;
const normalize = (alg: string) => alg.replace(/[’′‘]/g, "'").replace(/\s/g, "").toUpperCase();
export type Drill = { alg: string; method: Finish };
type Props = { model: CubeModel; train: (drill: Drill) => void };

function Detail({ model, pattern, method, train }: Props & { pattern: Pattern; method: Finish }) {
  const { t } = useI18n();
  const example = studyExample(model, pattern.alg, method);
  const { frames, base } = example;
  const [step, setStep] = useState(base.length);
  const top = model.stickers(frames.at(-1)!).slice(0, 4);
  // Follow all four U-layer corners, including the incoming yellow LS piece.
  const tracks = top.map((colors, slot) => follow(frames, 3 * slot + colors.indexOf(colors.includes("U") ? "U" : "D")));
  return <section className={styles.detail}>
    <div className={styles.base}><code>{pattern.alg}</code><Method example={example} /></div>
    <p className={styles.hint}>{t(`two.main.methodDescription.${method}`)}</p>
    <div className={styles.diagrams}>
      <div>
        <h2>{t("look.start")}</h2>
        <CubeNet label={t("look.start")} stickers={model.stickers(frames[0])} marks={tracks.map(({ path }) => path[0])} mode="oll" />
      </div>
      <div>
        <h2>{t("look.replay")} · {step} / {base.length}</h2>
        <CubeNet label={t("look.replay")} stickers={model.stickers(frames[step])} marks={tracks.map(({ path }) => path[step])} mode="oll" />
      </div>
    </div>
    <Steps moves={base} step={step} change={setStep} />
    <div className={styles.paths}>
      {tracks.map(({ path, color }, i) => <div key={i}>
        <b className={styles.number}>{i + 1}</b><i style={{ backgroundColor: palette[color] }} />
        <code>{address(path[0], "oll")}</code> <FiArrowRight /> <code>{address(path[step], "oll")}</code>
      </div>)}
    </div>
    <p className={styles.hint}>{t("two.score.referenceTitle")} · {method} <code>{example.finish}</code></p>
    <button type="button" className={styles.primary} data-train="" onClick={() => train({ alg: pattern.alg, method })}>
      <FiPlay />{t("look.train")}
    </button>
  </section>;
}

export default function Study({ model, train }: Props) {
  const { t, tf } = useI18n();
  const [filters, setFilters] = useState({ group: "", length: "", query: "", mirrors: true });
  const [method, setMethod] = useState<Finish>("CLL");
  const [selected, setSelected] = useState(0);
  const library = useRef<HTMLDivElement>(null);
  const query = normalize(filters.query);
  const filtered = all.filter(p => (!filters.group || p.group === filters.group) && (!filters.length || String(p.moves) === filters.length)
    && (filters.mirrors || !p.mirror) && normalize(p.alg).includes(query));
  const page = Math.floor(selected / pageSize);
  const rows = filtered.slice(page * pageSize, (page + 1) * pageSize);
  function update(patch: Partial<typeof filters>) {
    setFilters({ ...filters, ...patch });
    setSelected(0);
  }
  return <section className={styles.panel} data-study="">
    <div className={styles.filters}>
      <label>{t("two.main.method")}<select value={method} data-study-method="" onChange={e => setMethod(e.target.value as Finish)}>
        {Object.keys(finishes).map(id => <option key={id}>{id}</option>)}
      </select></label>
      <label>{t("two.main.group")}<select data-group="" value={filters.group} onChange={e => update({ group: e.target.value as Group })}>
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
    <p className={styles.hint}>{t("look.studyHint")}</p>
    <div className={styles.library} ref={library}>
      <section className={styles.list}>
        <div className={styles.pager}>
          <strong>{tf("look.results", { count: filtered.length })}</strong>
          {filtered.length > pageSize && <>
            <button type="button" className={styles.btn} aria-label={t("two.main.previous")} disabled={page === 0} onClick={() => setSelected((page - 1) * pageSize)}><FiChevronLeft /></button>
            <span>{page + 1} / {Math.ceil(filtered.length / pageSize)}</span>
            <button type="button" className={styles.btn} aria-label={t("two.main.next")} disabled={(page + 1) * pageSize >= filtered.length} onClick={() => setSelected((page + 1) * pageSize)}><FiChevronRight /></button>
          </>}
        </div>
        {rows.map((p, i) => <button key={p.alg} type="button" data-pattern={p.alg} className={styles.row} aria-pressed={p === filtered[selected]}
          onClick={() => {
            setSelected(page * pageSize + i);
            if (window.matchMedia("(max-width: 855px)").matches) library.current?.scrollIntoView({ block: "start" });
          }}>
          <Thumbnail stickers={model.stickers(studyExample(model, p.alg, method).frames[0])} />
          <span><code>{p.alg}</code><small>{t(`look.group.${p.group}`)}{p.mirror && ` · ${t("look.mirrored")}`}</small></span>
          <small>{tf("two.main.steps", { count: p.moves })}</small>
        </button>)}
      </section>
      {filtered[selected] && <Detail key={`${method}:${filtered[selected].alg}`} pattern={filtered[selected]} model={model} method={method} train={train} />}
    </div>
  </section>;
}
