import { VisuallyHidden } from "@chakra-ui/react";
import { useState } from "react";
import { useI18n } from "@/contexts/I18nProvider";
import { CSP_SIDE_ORDER, PRACTICE_TRACE_STARTS, traceCsp, type CspTrace, type CspTraceStep } from "@/services/cubing-pro/algs/csp";
import { renderSq1Svg } from "@/vendor/puzzle-drawing/puzzle-render-core/src/sq1-svg";
import type { Sq1State } from "@/vendor/puzzle-drawing/shared/src/sq1_notation";
import "./cspTrace.css";

const colors = { U: "#15171a", D: "#ffffff", L: "#1856d1", B: "#ff961c", R: "#087f47", F: "#d32937" };
const colorNames = {
  U: "csp.trace.black", D: "puzzleExtra.white", L: "puzzleExtra.blue",
  B: "puzzleExtra.orange", R: "puzzleExtra.green", F: "puzzleExtra.red",
} as const;

function Swatch({ color, number, inferred }: { color: keyof typeof colors; number: number; inferred?: boolean }) {
  const { t } = useI18n();
  const name = t(colorNames[color]);
  return <span className="csp-trace-swatch" data-inferred={inferred || undefined} title={name}
    style={{ background: colors[color], color: color === "D" || color === "B" ? "#14171c" : "#fff" }}>
    <VisuallyHidden>{name} </VisuallyHidden>{number}
  </span>;
}

// The renderer names stickers by their solved piece IDs, even after a slice.
// Reveal the face and, for side groups, just the first clockwise side sticker.
function traceMask(state: Sq1State, step: CspTraceStep) {
  const ids = new Set<string>();
  for (const p of state.pieces) {
    ids.add(`${p < 8 ? "U" : "D"}${p}`);
    ids.add(`SA${p}`);
    ids.add(`SB${p}`);
  }
  for (const p of step.pieces.slice(0, step.kind === "mixed" ? 4 : 3)) {
    ids.delete(`${p < 8 ? "U" : "D"}${p}`);
    if (step.kind === "side") ids.delete(`${p >= 8 && p % 2 === 1 ? "SB" : "SA"}${p}`);
  }
  return { ids, color: "#c5cbd3" };
}

function Diagram({ state, trace, step }: { state: Sq1State; trace: CspTrace; step?: CspTraceStep }) {
  const svg = renderSq1Svg(state, colors, {
    sideBySide: true, mask: step && traceMask(state, step),
    countingStarts: { top: trace.top.slot, bottom: trace.bottom.slot },
  }, false);
  return <div className="csp-trace-diagram" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />;
}

export default function CspTracePanel({ state }: { state: Sq1State }) {
  const { t, tf } = useI18n();
  const [starts, setStarts] = useState<{ top: number; bottom: number }>(PRACTICE_TRACE_STARTS);
  const trace = traceCsp(state, starts);
  const { steps, count, baseline, offsets, shift, adjustment, parity } = trace;
  const parityLabel = (n: number) => t(n % 2 ? "csp.practice.odd" : "csp.practice.even");
  return <div className="csp-trace">
    <div className="csp-trace-intro">
      <Diagram state={state} trace={trace} />
      <div>
        <p>{t("csp.trace.direction")}</p>
        <div className="csp-trace-starts">
          {(["top", "bottom"] as const).map(layer => <label key={layer}>
            {t(`csp.trace.${layer}`)}
            <select value={trace[layer].start} onChange={event => setStarts({ ...starts, [layer]: Number(event.target.value) })}>
              {trace[layer].positions.map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>)}
        </div>
      </div>
    </div>
    <div className="csp-trace-rules">
      <p>{t("csp.trace.mixedRule")}</p>
      <p><span className="csp-trace-swatches">{CSP_SIDE_ORDER.map((color, i) => <Swatch key={color} color={color} number={i + 1} />)}</span>
        {t("csp.trace.sideRule")}</p>
    </div>
    <ol className="csp-trace-steps">
      {(Object.keys(steps) as (keyof typeof steps)[]).map(key => {
        const step = steps[key];
        return <li key={key}>
          <div className="csp-trace-heading">
            <strong>{t(`csp.trace.${key}`)}</strong>
            <span data-bit={step.bit}>{parityLabel(step.bit)} · {step.bit}</span>
          </div>
          <Diagram state={state} trace={trace} step={step} />
          <div className="csp-trace-swatches">
            {step.colors.map((color, i) => <Swatch key={i} color={color} number={step.numbers[i]} inferred={step.kind === "side" && i === 3} />)}
          </div>
          <p>{tf(step.kind === "mixed" ? "csp.trace.blacks" : "csp.trace.inversions", {
            count: `${(step.kind === "mixed" ? step.numbers : step.terms).join(" + ")} = ${step.value}`,
          })}</p>
        </li>;
      })}
    </ol>
    <div className="csp-trace-total" aria-live="polite" aria-atomic="true">
      <div><strong>{t("csp.trace.sum")}</strong> {Object.values(steps).map(step => step.bit).join(" + ")} = {count}</div>
      {baseline !== null && adjustment !== null && parity && <>
        <details>
          <summary>{tf("csp.trace.correction", { base: baseline, shift, value: adjustment })}</summary>
          <p>{t("csp.trace.offsetRule")}</p>
          {(["corners", "edges"] as const).map(key => <p key={key}>
            {t(`csp.trace.${key}`)} {offsets[key].numbers.join(" ")} → {tf("csp.trace.inversions", { count: offsets[key].inversions })}
          </p>)}
          <p>{tf("csp.trace.offset", { corners: offsets.corners.inversions, edges: offsets.edges.inversions, shift })}</p>
        </details>
        <strong>{t("csp.practice.parity")}　{count} + {adjustment} = {count + adjustment} ({t(parity === "Odd" ? "csp.practice.odd" : "csp.practice.even")})</strong>
      </>}
    </div>
  </div>;
}
