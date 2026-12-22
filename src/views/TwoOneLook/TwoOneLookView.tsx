"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { FiArrowUpRight, FiBookOpen, FiTarget } from "react-icons/fi";
import { useI18n } from "@/contexts/I18nProvider";
import { getModel, type CubeModel } from "../TwoSolver/engine/state";
import { COLORS } from "../TwoSolver/engine/types";
import { useTwoSolver } from "../TwoSolver/useTwoSolver";
import { defaults, finishes, optionsFor, pickExample, studyExample, type Example, type Settings } from "./training";
import Practice from "./Practice";
import Study, { type Drill } from "./Study";
import styles from "./TwoOneLook.module.css";

type Request = { settings: Settings; drill?: Drill };

function useSample(request: Request) {
  const solver = useTwoSolver();
  const engine = useRef(solver);
  useEffect(() => { engine.current = solver; });
  const [model, setModel] = useState<CubeModel>();
  const [sample, setSample] = useState<{ request: Request; example: Example | null }>();
  useEffect(() => {
    let active = true;
    async function prepare() {
      const cube = await getModel();
      if (!active) return null;
      setModel(cube);
      const { drill, settings } = request;
      if (drill) {
        const auf = ["", "U", "U2", "U'"][Math.floor(Math.random() * 4)];
        const variant = Math.floor(Math.random() * finishes[drill.method].length);
        return studyExample(cube, drill.alg, drill.method, variant, auf);
      }
      const options = optionsFor(settings);
      // Only about one in five scrambles has a three-move EG base for a
      // specific color. Allow more fresh scrambles for this narrow filter.
      const attempts = settings.color && settings.length === 3 ? 96 : 24;
      for (let i = 0; i < attempts; i++) {
        const scramble = await engine.current.generate();
        if (!active || !scramble) return null;
        const result = await engine.current.solve(scramble, options);
        if (!active || !result) return null;
        const example = pickExample(cube, scramble, result.solutions, options);
        if (example) return example;
      }
      return null;
    }
    prepare().catch(() => null).then(example => {
      if (active) setSample({ request, example });
    });
    // generate/solve cancel any previous worker task when a new request starts.
    return () => { active = false; };
  }, [request]);
  return { model, example: sample?.request === request ? sample.example : undefined, error: solver.error, progress: solver.progress };
}

export default function TwoOneLookView() {
  const { t, tf } = useI18n();
  const [study, setStudy] = useState(false);
  const [request, setRequest] = useState<Request>({ settings: defaults });
  const [mode, setMode] = useState(defaults.mode);
  const [count, setCount] = useState(defaults.count);
  const { model, example, error, progress } = useSample(request);
  const { settings, drill } = request;
  const next = () => setRequest({ ...request });
  function update(patch: Partial<Settings>) {
    setRequest({ settings: { ...settings, ...patch } });
  }
  return <main className={styles.page}>
    <header className={styles.header}>
      <h1>{t("shell.route.tool-two-one-look")}</h1>
      <div className={styles.tabs}>
        <button type="button" aria-pressed={!study} onClick={() => setStudy(false)}><FiTarget />{t("look.practice")}</button>
        <button type="button" aria-pressed={study} onClick={() => setStudy(true)}><FiBookOpen />{t("look.study")}</button>
      </div>
      <Link href="/tools/solver/222">{t("nav.tools.twoSolver")} <FiArrowUpRight /></Link>
    </header>
    <div hidden={study}>
      <div className={styles.filters}>
        {drill ? <button type="button" className={styles.btn} onClick={() => update({})}>{t("look.random")}</button> : <>
          <label>{t("two.main.method")}<select data-family="" value={settings.family} onChange={e => update({ family: e.target.value as Settings["family"] })}>
            {["EG", "TCLL", "LS"].map(id => <option key={id}>{id}</option>)}
          </select></label>
          <label>{t("look.length")}<select data-length="" value={settings.length} onChange={e => update({ length: e.target.value === "5+" ? "5+" : Number(e.target.value) as 3 | 4 | 5 })}>
            {[3, 4, 5, "5+"].map(n => <option key={n} value={n}>{tf("two.main.steps", { count: n })}</option>)}
          </select></label>
          <label>{t("two.main.color")}<select data-color-filter="" value={settings.color} onChange={e => update({ color: e.target.value })}>
            <option value="">{t("two.main.allColors")}</option>
            {COLORS.map(({ id }) => <option key={id} value={id}>{t(`two.main.color.${id as "U" | "R" | "F" | "D" | "L" | "B"}`)}</option>)}
          </select></label>
        </>}
        <label>{t("look.mode")}<select data-mode="" value={mode} onChange={e => setMode(e.target.value as Settings["mode"])}>
          {(["position", "oll", "side"] as const).map(id => <option key={id} value={id}>{t(`look.${id}`)}</option>)}
        </select></label>
        <label>{t("look.count")}<select data-count="" value={count} onChange={e => setCount(Number(e.target.value) as Settings["count"])}>
          {[3, 4].map(n => <option key={n}>{n}</option>)}
        </select></label>
      </div>
      {model && example && <Practice visible={!study} key={`${count}:${mode}`} model={model} example={example} settings={{ ...settings, mode, count }} onNext={next} />}
    </div>
    {model && <div hidden={!study}>
      <Study visible={study} model={model} train={selected => {
        setStudy(false);
        setRequest({ settings, drill: selected });
        window.scrollTo({ top: 0 });
      }} />
    </div>}
    {(!study || !model) && !example && <div className={styles.loading} role="status">
      {example === null ? <>{error || t("two.score.loadError")} <button type="button" className={styles.btn} onClick={next}>{t("two.main.retry")}</button></>
        : <>{t("two.main.preparingScramble")} {progress}</>}
    </div>}
  </main>;
}
