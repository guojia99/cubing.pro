"use client";

import { useEffect, useState, type Dispatch } from "react";
import { useI18n } from "@/contexts/I18nProvider";
import { moveCount, parseMoves } from "./engine/state";
import { type Attempt, type InputAction } from "./engine/scoring";
import ui from "./TwoSolver.module.css";
import styles from "./ScoredPractice.module.css";

const turns = ["", "'", "2"].flatMap(suffix => [..."RLUDFB"].map(face => face + suffix));

export default function CubeKeyboard({ attempt, edit, full, enabled }: {
  attempt: Attempt; edit: Dispatch<InputAction>; full: boolean; enabled: boolean;
}) {
  const { t } = useI18n();
  const { moves, boundary } = attempt;
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.metaKey || event.ctrlKey
        || (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable], [role="dialog"]'))) return;
      const key = event.key;
      let action: InputAction;
      if (/^[rludfbxyz]$/i.test(key)) {
        const face = /[xyz]/i.test(key) ? key.toLowerCase() : key.toUpperCase();
        action = { type: "append", moves: [face + (event.shiftKey ? "'" : "")] };
      } else if (key === "Backspace") action = { type: "undo" };
      else if (key === "2") action = { type: "double" };
      else if (key === "'") action = { type: "prime" };
      else if (key === "/" && full) action = { type: "mark", at: moves.length };
      else return;
      event.preventDefault();
      if (!event.repeat) edit(action);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [edit, enabled, full, moves.length]);

  return <section className={styles.keyboard} aria-label={t("two.score.keyboard")}>
    <div className={styles.between}><h3>{t("two.score.keyboard")}</h3><strong>{moveCount(moves)} HTM</strong></div>
    <output className={styles.notation} data-moves={moves.join(" ")}>
      {boundary === null ? moves.join(" ") || "…" : <>{moves.slice(0, boundary).join(" ")} <b>/</b> {moves.slice(boundary).join(" ")}</>}
    </output>
    <div className={styles.keys}>
      {turns.map(move => <button type="button" key={move} data-key={move} onClick={() => edit({ type: "append", moves: [move] })}>{move}</button>)}
    </div>
    <div className={styles.row}>
      {["x", "y", "z"].map(move => <button key={move} type="button" className={styles.toggle} data-key={move} onClick={() => edit({ type: "append", moves: [move] })}>{move}</button>)}
      <button type="button" className={styles.toggle} disabled={!moves.length} onClick={() => edit({ type: "prime" })}>′</button>
      <button type="button" className={styles.toggle} disabled={!moves.length} onClick={() => edit({ type: "double" })}>2</button>
      <button type="button" className={ui.button} data-undo="" disabled={!moves.length} onClick={() => edit({ type: "undo" })}>{t("two.score.undo")}</button>
      <button type="button" className={ui.button} onClick={() => edit({ type: "clear" })}>{t("two.main.clear")}</button>
    </div>
    {full && <div className={styles.row}>
      <button type="button" className={ui.button} data-mark="" onClick={() => edit({ type: "mark", at: moves.length })}>{t("two.score.mark")} /</button>
      <select aria-label={t("two.score.mark")} value={boundary ?? ""} data-boundary=""
        onChange={e => edit({ type: "mark", at: e.target.value === "" ? null : Number(e.target.value) })}>
        <option value="">{t("two.score.selectBoundary")}</option>
        <option value={0}>0</option>{moves.map((move, i) => <option key={i} value={i + 1}>{i + 1} · {move}</option>)}
      </select>
    </div>}
    <p className={styles.hint}>{t("two.score.shortcuts")}</p>
    <details data-paste=""><summary>{t("two.score.paste")}</summary>
      <form className={styles.row} onSubmit={e => {
        e.preventDefault();
        const field = e.currentTarget.elements.namedItem("alg") as HTMLInputElement;
        try {
          const tokens = parseMoves(field.value);
          if (!tokens.length || tokens.length + moves.length > 200 || moveCount([...moves, ...tokens]) > 100) { setInvalid(true); return; }
          edit({ type: "append", moves: tokens }); field.value = ""; setInvalid(false);
        } catch { setInvalid(true); }
      }}>
        <input name="alg" aria-label={t("two.score.paste")} placeholder="R U R′ U′" autoCapitalize="off" spellCheck={false} />
        <button className={ui.button} type="submit">{t("two.score.append")}</button>
      </form>
      {invalid && <p role="alert" className={ui.warning}>{t("two.score.invalid")}</p>}
    </details>
    {(moves.length >= 200 || moveCount(moves) >= 100) && <p role="alert" className={ui.warning}>{t("two.score.invalid")}</p>}
  </section>;
}
