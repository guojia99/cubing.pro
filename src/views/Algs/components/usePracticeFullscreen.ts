"use client";

import { useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import type { MessageKey } from "@/i18n";
import type { PracticeTimer } from "./formulaPracticeTimer";

export function usePracticeFullscreen(
  open: boolean,
  timer: PracticeTimer,
  controls: RefObject<{ canTime: boolean }>,
  timerButtonRef: RefObject<HTMLButtonElement | null>,
  setNotice: Dispatch<SetStateAction<MessageKey | null>>,
  actionLock?: RefObject<boolean>,
) {
  const [fullscreen, setFullscreen] = useState(false);
  const ownsFullscreen = useRef(false);
  const fullscreenPending = useRef(false);
  const practiceOpen = useRef(open);
  practiceOpen.current = open;

  useEffect(() => {
    if (!open) return;
    practiceOpen.current = true;
    const syncFullscreen = () => {
      if (ownsFullscreen.current) {
        const active = document.fullscreenElement === document.documentElement;
        ownsFullscreen.current = active;
        setFullscreen(active);
      }
      // Browser Escape/fullscreen transitions must never create a false result.
      timer.interrupt();
      if (controls.current.canTime) timerButtonRef.current?.focus({ preventScroll: true });
    };
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => {
      practiceOpen.current = false;
      document.removeEventListener("fullscreenchange", syncFullscreen);
      setFullscreen(false);
      if (ownsFullscreen.current && document.fullscreenElement === document.documentElement) {
        ownsFullscreen.current = false;
        void document.exitFullscreen().catch(() => {});
      }
    };
  }, [open, timer, controls, timerButtonRef]);

  async function toggleFullscreen() {
    if (fullscreenPending.current || (!fullscreen && timer.isBlocked()) || actionLock?.current) return;
    fullscreenPending.current = true;
    try {
      if (fullscreen) {
        if (ownsFullscreen.current && document.fullscreenElement === document.documentElement) {
          await document.exitFullscreen();
        } else {
          setFullscreen(false);
        }
      } else {
        // CSS fullscreen is immediate and works in embedded browsers that block the
        // Fullscreen API. Native fullscreen is an enhancement when the browser allows it.
        setFullscreen(true);
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
          ownsFullscreen.current = true;
          await document.documentElement.requestFullscreen();
          if (!practiceOpen.current && document.fullscreenElement === document.documentElement) {
            ownsFullscreen.current = false;
            await document.exitFullscreen();
          }
        } else setNotice("algs.practice.fullscreenUnavailable");
      }
      if (fullscreen) setNotice((current) => current === "algs.practice.fullscreenUnavailable" ? null : current);
    } catch {
      if (document.fullscreenElement !== document.documentElement) ownsFullscreen.current = false;
      if (practiceOpen.current) setNotice(fullscreen ? "algs.practice.actionError" : "algs.practice.fullscreenUnavailable");
    } finally {
      fullscreenPending.current = false;
      if (controls.current.canTime) timerButtonRef.current?.focus({ preventScroll: true });
    }
  }

  return { fullscreen, toggleFullscreen };
}
