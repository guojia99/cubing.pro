"use client";

import { Button } from "@chakra-ui/react";
import { useEffect, useRef, useState, type RefObject } from "react";
import { LuCheck, LuKeyboard, LuPointer, LuTimer } from "react-icons/lu";
import { useI18n } from "@/contexts/I18nProvider";
import type { MessageKey } from "@/i18n";
import { formatPracticeTime, INSPECTION_MS, parsePracticeTime, type PracticeTimer, type PreparedQuestion, type TimerView } from "./formulaPracticeTimer";

const PHASE_LABELS: Record<TimerView["phase"], MessageKey> = {
  holding: "algs.practice.holding", inspecting: "algs.practice.inspecting",
  ready: "algs.practice.ready", armed: "algs.practice.armed", running: "algs.practice.running",
  saving: "algs.practice.saving", loading: "algs.practice.loading", error: "algs.practice.error", clearing: "algs.practice.clearing",
};

interface Props {
  timer: PracticeTimer;
  state: TimerView;
  open: boolean;
  buttonRef: RefObject<HTMLButtonElement | null>;
  controls: RefObject<{ canTime: boolean; question: PreparedQuestion | null }>;
  previousTime?: number;
}

// Keep the sixty tick marks out of the animation loop.
const dialTicks = Array.from({ length: 60 }, (_, i) => (
  <line key={i} x1="100" x2="100" y1="6" y2={i % 5 ? 9 : 13}
    className={i % 5 ? "fp-tick" : "fp-tick-major"} transform={`rotate(${i * 6} 100 100)`} />
));

// Only the clock face renders on animation frames. History and diagrams stay static.
function TimerDigits({ timer, state, open }: Pick<Props, "timer" | "state" | "open">) {
  const { phase, startedAt, inspectionEnd, elapsed, readyAt } = state;
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!open || (phase !== "running" && phase !== "holding" && inspectionEnd === null)) return;
    let frame = 0;
    const tick = () => {
      timer.advance();
      setNow(performance.now());
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [open, timer, phase, startedAt, inspectionEnd]);
  const remaining = inspectionEnd === null ? null : Math.min(INSPECTION_MS, Math.max(0, inspectionEnd - now));
  const ms = phase === "running" ? Math.max(0, now - startedAt) : elapsed;
  const [seconds, fraction] = remaining !== null ? [String(Math.ceil(remaining / 1000))] : formatPracticeTime(ms).split(".");
  const progress = phase === "holding" ? 1 - (readyAt - now) / (state.snapshot?.holdMs || 1)
    : phase === "armed" ? 1 : remaining !== null ? remaining / INSPECTION_MS : (ms % 60000) / 60000;
  const ratio = Math.min(1, Math.max(0, progress));
  return <span aria-hidden="true" className="fp-dial">
    <svg viewBox="0 0 200 200" fill="none" className="fp-meter">
      {dialTicks}
      <circle cx="100" cy="100" r="98" className="fp-track" />
      <circle cx="100" cy="100" r="98" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - ratio} transform="rotate(-90 100 100)" />
      <circle cx="100" cy="2" r="1.9" fill="currentColor" transform={`rotate(${ratio * 360} 100 100)`} />
    </svg>
    <span className="fp-digits" style={{ fontSize: `${fraction ? 132 / (seconds.length + 2) : 38}cqi` }}>
      {seconds}{fraction && <span>.{fraction}</span>}
    </span>
  </span>;
}

function ManualEntry({ timer, controls, state }: Pick<Props, "timer" | "controls" | "state">) {
  const { t } = useI18n();
  const [raw, setRaw] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const parsed = parsePracticeTime(raw);
  const ready = state.phase === "ready" && controls.current.canTime;
  useEffect(() => {
    if (ready) input.current?.focus({ preventScroll: true });
  }, [ready]);
  return <form className="fp-manual" onSubmit={(event) => {
    event.preventDefault();
    const { question, canTime } = controls.current;
    if (canTime && question && timer.submitTime(raw, question)) setRaw("");
  }}>
    <label htmlFor="fp-manual-time">{t("algs.practice.manual")}</label>
    <input id="fp-manual-time" ref={input} type="text" inputMode="decimal" enterKeyHint="done" autoComplete="off" placeholder="00.00"
      disabled={!ready} aria-invalid={!!raw && parsed === null} aria-describedby="fp-input-hint" value={raw}
      onChange={(event) => setRaw(event.target.value)} onKeyDown={(event) => {
        if (event.key === "Enter" && (event.repeat || event.nativeEvent.isComposing)) event.preventDefault();
      }} />
    <p id="fp-input-hint" className="fp-meta" aria-live="polite">{raw && parsed === null ? t("algs.practice.invalidTime") : t("algs.practice.timeHint")}</p>
    <Button className="fp-primary" type="submit" disabled={!ready || parsed === null}><LuCheck />{t("algs.practice.saveTime")} {parsed !== null && formatPracticeTime(parsed)}</Button>
  </form>;
}

export default function PracticeTimerPanel({ timer, state, open, controls, buttonRef, previousTime }: Props) {
  const { t } = useI18n();
  const [manual, setManual] = useState(false);
  const { phase, snapshot, inspectionEnd } = state;
  const { canTime, question } = controls.current;
  const firstPress = snapshot?.inspection && inspectionEnd === null && (phase === "ready" || phase === "armed" || phase === "holding");
  const solved = phase === "ready" && state.elapsed > 0;
  const difference = solved && previousTime != null ? Math.floor(state.elapsed / 10) - Math.floor(previousTime / 10) : null;
  const label = t(solved ? "algs.practice.lastSolve" : firstPress && phase === "armed" ? "algs.practice.releaseInspect" : PHASE_LABELS[phase]);
  const inspecting = inspectionEnd !== null;
  const instructions = t(phase === "running" ? "algs.practice.stopHint" : inspecting ? "algs.practice.startEarly"
    : firstPress ? "algs.practice.inspectHint" : "algs.practice.controls");
  const touchHint = phase === "running" ? t("algs.practice.tapToStop") : firstPress || inspecting ? instructions : t("algs.practice.touchHint");

  useEffect(() => {
    if (!open || manual) return;
    const eligible = (event: KeyboardEvent) => {
      if (!controls.current.canTime || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return false;
      const target = event.target;
      const button = buttonRef.current;
      if (!button || !(target instanceof Element) || target.closest('[role="dialog"]') !== button.closest('[role="dialog"]')) return false;
      return target === button || !target.closest('input, textarea, select, button, a, [contenteditable]:not([contenteditable="false"]), [role="button"], [role="slider"]');
    };
    const down = (event: KeyboardEvent) => {
      if (!eligible(event)) return;
      if (event.repeat) {
        if (event.code === "Space" || event.code === "Enter") event.preventDefault();
        return;
      }
      const phase = timer.getSnapshot().phase;
      if (phase === "running") {
        event.preventDefault();
        event.stopPropagation();
        if (event.code === "Escape") timer.interrupt();
        else timer.stop();
      } else if ((event.code === "Space" || event.code === "Enter") && (phase === "ready" || phase === "inspecting" || phase === "armed" || phase === "holding")) {
        event.preventDefault();
        timer.arm(event.code, controls.current.question);
      } else if (phase === "ready" && (event.code === "ArrowUp" || event.code === "ArrowDown")) {
        event.preventDefault();
        timer.navigate(event.code === "ArrowUp" ? -1 : 1);
      }
    };
    const up = (event: KeyboardEvent) => {
      if (event.code !== "Space" && event.code !== "Enter") return;
      if (eligible(event)) { event.preventDefault(); timer.release(event.code); }
      else timer.cancelArm(event.code);
    };
    const interrupt = () => timer.interrupt();
    const visibility = () => { if (document.hidden) interrupt(); };
    document.addEventListener("keydown", down);
    document.addEventListener("keyup", up);
    window.addEventListener("blur", interrupt);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      document.removeEventListener("keydown", down);
      document.removeEventListener("keyup", up);
      window.removeEventListener("blur", interrupt);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [open, timer, controls, manual, buttonRef]);

  return <div className={`fp-clock fp-clock-${phase}`}>
    <Button size="sm" variant="ghost" className="fp-input-switch" aria-label={t(manual ? "algs.formulaPractice.timerZone" : "algs.practice.manual")} disabled={timer.isBlocked()} onClick={() => {
      setManual(!manual);
      if (manual) requestAnimationFrame(() => buttonRef.current?.focus({ preventScroll: true }));
    }}>
      {manual ? <LuTimer /> : <LuKeyboard />}<span>{t(manual ? "algs.formulaPractice.timerZone" : "algs.practice.manual")}</span>
    </Button>
    {manual ? <ManualEntry key={`${state.sessionId}:${state.index}`} timer={timer} controls={controls} state={state} /> :
      <button type="button" ref={buttonRef} className={`fp-timer fp-timer-${phase}`} aria-label={solved ? `${label} ${formatPracticeTime(state.elapsed)}` : label} aria-describedby="fp-instructions"
        aria-disabled={!canTime} disabled={!open || (!timer.isActive() && phase !== "ready")}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0 || !canTime) return;
          event.preventDefault();
          event.currentTarget.focus({ preventScroll: true });
          if (timer.getSnapshot().phase === "running") { timer.stop(); return; }
          if (timer.arm(`pointer:${event.pointerId}`, question)) event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerUp={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          event.preventDefault();
          if (controls.current.canTime) timer.release(`pointer:${event.pointerId}`);
          else timer.cancelArm(`pointer:${event.pointerId}`);
          if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
        }}
        onPointerCancel={(event) => timer.cancelArm(`pointer:${event.pointerId}`)}
        onLostPointerCapture={(event) => timer.cancelArm(`pointer:${event.pointerId}`)}
        onBlur={() => { timer.cancelArm("Space"); timer.cancelArm("Enter"); }}
        onClick={(event) => {
          // Screen-reader activation may have no physical key or pointer sequence.
          if (event.detail !== 0 || !canTime) return;
          if (timer.getSnapshot().phase === "running") timer.stop();
          else if (timer.arm("activation", question)) timer.release("activation");
        }}>
        <span className="fp-timer-label" aria-live="polite">{label}</span>
        <TimerDigits timer={timer} state={state} open={open} />
        {difference !== null && <span className="fp-comparison">
          <span>{t("algs.practice.comparison")}</span> <strong className={difference > 0 ? "fp-slower" : ""}>
            {difference > 0 ? "+" : difference < 0 ? "−" : ""}{(Math.abs(difference) / 100).toFixed(2)}
          </strong>
        </span>}
        <span id="fp-instructions" className="fp-instructions"><LuPointer aria-hidden />
          <span className="fp-key-hint">{instructions}</span><span className="fp-touch-hint">{touchHint}</span>
        </span>
      </button>}
  </div>;
}
