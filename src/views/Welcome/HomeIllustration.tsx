"use client";

import { useEffect, useRef } from "react";
import { observeFrames } from "@/lib/observeFrames";
import type { createHomeCube } from "./homeCube";

export function HomeIllustration() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const node = canvas.current!;
    let active = true, requested = false;
    let player: ReturnType<typeof createHomeCube>;
    const loop = observeFrames(node, (delta, reduced) => {
      if (reduced) return false;
      if (!requested) {
        requested = true;
        import("./homeCube").then(({ createHomeCube }) => {
          if (!active) return;
          player = createHomeCube(node);
          loop.resume();
        }).catch(() => { /* Leave the first frame visible if the chunk is unavailable. */ });
      }
      if (!player) return false;
      player.draw(delta);
      return true;
    }, { minInterval: 15 });
    return () => {
      active = false;
      loop.dispose();
      player?.dispose();
    };
  }, []);

  return (
    <div className="welcome-illustration" aria-hidden="true">
      <svg viewBox="0 0 360 228" fill="none" focusable="false">
        <g stroke="currentColor" strokeWidth="1.5">
          <ellipse cx="180" cy="124" rx="168" ry="66" strokeDasharray="5 7" opacity=".32" transform="rotate(-16 180 124)" />
          <path d="M28 93h16m-8-8v16m261 41h14m-7-7v14M89 188h10m-5-5v10m176-157h12m-6-6v12" opacity=".7" />
          <path d="M60 49q24-23 64-27m-11-5 11 5-9 9m185 139q-24 23-64 27m11 5-11-5 9-9" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      </svg>
      <canvas ref={canvas} width={720} height={456} />
    </div>
  );
}
