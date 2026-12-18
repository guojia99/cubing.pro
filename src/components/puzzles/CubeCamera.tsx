"use client";

import { useRef, useState, type HTMLAttributes, type PointerEvent } from "react";
import { FiCrosshair, FiRotateCcw, FiRotateCw } from "react-icons/fi";
import { useI18n } from "@/contexts/I18nProvider";
import { translatePuzzleExtra as extra } from "@/i18n/messages/puzzle-extra";

const homeYaw = -34;
const homePitch = -28;
// A fixed bottom stays upright, but can tilt just past level to reveal D.
const minPitch = -45, maxPitch = 15;
type Drag = { id: number; x: number; y: number; target: Element; moved: boolean };

/** Only the view rotates. A tap can perform a puzzle move, a drag never does. */
export function useCubeCamera(free: boolean, setFree: (free: boolean) => void, onTap?: (target: Element, shift: boolean) => void) {
  const { locale } = useI18n();
  const [yaw, setYaw] = useState(homeYaw);
  const [pitch, setPitch] = useState(homePitch);
  const [freeView, setFreeView] = useState<DOMMatrixReadOnly | null>(null);
  const drag = useRef<Drag | null>(null);
  const fixedView = `rotateX(${pitch}deg) rotateY(${yaw}deg)`;
  const fixedLabel = extra(locale, "puzzleExtra.fixedBottom");
  const freeLabel = extra(locale, "puzzleExtra.freeView");
  const hint = extra(locale, free ? "puzzleExtra.drag" : "puzzleExtra.dragFixed");

  function reset() {
    setYaw(homeYaw);
    setPitch(homePitch);
    setFreeView(null);
  }
  function rotate(x: number, y: number, z: number) {
    if (!free) {
      if (x) setPitch((angle) => Math.max(minPitch, Math.min(maxPitch, angle + x)));
      if (y) setYaw((angle) => (angle + y) % 360);
      return;
    }
    const angle = Math.hypot(x, y, z);
    if (!angle) return;
    // Apply deltas in screen coordinates so drags still follow the pointer
    // after a full flip. DOMMatrix is only needed on client interaction.
    const delta = new DOMMatrix().rotateAxisAngle(x, y, z, angle);
    setFreeView((previous) => delta.multiply(previous ?? new DOMMatrix(fixedView)));
  }
  function move(event: PointerEvent) {
    const current = drag.current;
    if (current?.id !== event.pointerId) return;
    const dx = event.clientX - current.x, dy = event.clientY - current.y;
    // Dragging against a pitch limit must still suppress a tap.
    if (!current.moved && onTap && Math.hypot(dx, dy) <= 6) return;
    current.moved = true;
    rotate(-dy * (free ? .65 : .4), dx * .65, 0);
    current.x = event.clientX;
    current.y = event.clientY;
  }
  // On touch screens, drag the cube to tilt it; swipe the margins to scroll.
  const cubeStyle = { transform: freeView?.toString() ?? fixedView, touchAction: "none" };
  const scene: HTMLAttributes<HTMLDivElement> = {
    role: "group", tabIndex: 0, style: { touchAction: free ? "none" : "pan-y" },
    onKeyDown(event) {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (!free && !["Home", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
      const pitchStep = free ? 15 : 5;
      switch (event.key) {
        case "Home": reset(); break;
        case "ArrowUp": rotate(pitchStep, 0, 0); break;
        case "ArrowDown": rotate(-pitchStep, 0, 0); break;
        case "ArrowLeft": rotate(0, -15, 0); break;
        case "ArrowRight": rotate(0, 15, 0); break;
        case "q": case "Q": rotate(0, 0, -15); break;
        case "e": case "E": rotate(0, 0, 15); break;
        default: return;
      }
      event.preventDefault();
    },
    onPointerDown(event) {
      if (!event.isPrimary || event.button !== 0) return;
      if (!free && event.pointerType === "touch" && event.target === event.currentTarget) return;
      drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, target: event.target as Element, moved: false };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: move,
    onPointerUp(event) {
      const current = drag.current;
      if (current?.id !== event.pointerId) return;
      move(event);
      drag.current = null;
      if (!current.moved) onTap?.(current.target, event.shiftKey);
    },
    onLostPointerCapture(event) { if (drag.current?.id === event.pointerId) drag.current = null; },
  };
  function selectMode(next: boolean) {
    if (!next) setFreeView(null);
    setFree(next);
  }
  return { scene, cubeStyle, reset, rotate, free, selectMode,
    fixedLabel, freeLabel, hint, description: `${free ? freeLabel : fixedLabel} · ${hint}` };
}

type CameraProps = { camera: ReturnType<typeof useCubeCamera>; className?: string };

export function CameraModes({ camera, className }: CameraProps) {
  return <>
    <button type="button" className={className} aria-pressed={!camera.free} onClick={() => camera.selectMode(false)}>{camera.fixedLabel}</button>
    <button type="button" className={className} aria-pressed={camera.free} onClick={() => camera.selectMode(true)}>{camera.freeLabel}</button>
  </>;
}

export function CameraActions({ camera, className }: CameraProps) {
  const { locale } = useI18n();
  const reset = extra(locale, "puzzleExtra.resetView");
  return <>
    {camera.free && (["Q", "E"] as const).map((key) => {
      const left = key === "Q";
      const label = extra(locale, left ? "puzzleExtra.rollLeft" : "puzzleExtra.rollRight");
      return <button type="button" key={key} className={className} title={`${label} (${key})`} aria-label={label}
        onClick={() => camera.rotate(0, 0, left ? -15 : 15)}>{left ? <FiRotateCcw /> : <FiRotateCw />}</button>;
    })}
    <button type="button" className={className} title={reset} aria-label={reset} onClick={camera.reset}><FiCrosshair /></button>
  </>;
}
