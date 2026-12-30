import { useEffect, useId, useRef, useState } from "react";
import { LuBox, LuChevronDown, LuOrbit, LuPause, LuPlay, LuSparkles } from "react-icons/lu";
import { WcaPlayerLink } from "@/components/Link/WcaLinks";
import { observeFrames } from "@/lib/observeFrames";
import { formatWcaPersonName } from "../utils/personName";
import type { Story } from "./charts";
import { clamp } from "./draw";
import type { BackgroundFade, PeerBackground } from "./peerBackground";
import { drawPeers, orbitTurn } from "./peers";

const backgrounds = [["cubes", LuBox], ["stars", LuSparkles], ["plain", LuOrbit]] as const;

export function PeerChart({ story, speed, replay, onBackground }: {
  story: Story; speed: number; replay: number; onBackground?: (choice: PeerBackground) => void;
}) {
  const { p, label, report } = story;
  const group = useId();
  const scene = useRef(story);
  const [selected, select] = useState(0);
  const [paused, setPaused] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const motion = useRef({ selected: 0, paused: false, hover: false, pinned: false, focus: false });
  const repaint = useRef<(align?: boolean) => void>(undefined);
  const peer = p.peers[selected];

  // A change of scenery also repaints a paused scene without moving anyone.
  useEffect(() => {
    scene.current = story;
    repaint.current?.();
  }, [story]);

  useEffect(() => {
    const node = canvas.current, state = motion.current;
    if (!node || !p.peers.length) return;
    const c = node.getContext("2d")!;
    const seconds = 2.25, count = p.peers.length;
    let time = 0, pulse = 1, turn = state.selected / count;
    let from = turn, target = turn, transition = 1, duration = 1;
    let background = scene.current.peerBackground, fade: BackgroundFade | undefined;
    delete node.dataset.settled;
    const loop = observeFrames(node, (elapsed, reduced) => {
      const delta = elapsed * speed;
      const moving = !reduced && !state.paused && !state.hover && !state.focus;
      if (reduced && !replay) time = seconds;
      else if (time < seconds || moving || transition < 1) time += delta;
      const progress = clamp(time / seconds);
      if (background !== scene.current.peerBackground) {
        fade = { from: background ?? "cubes", opacity: 1 };
        background = scene.current.peerBackground;
      }
      if (reduced || state.paused) {
        transition = pulse = 1;
        fade = undefined;
      } else {
        if (fade) {
          fade.opacity -= delta / 0.36;
          if (fade.opacity <= 0) fade = undefined;
        }
        pulse = clamp(pulse + delta / 0.38);
        if (transition < 1) {
          transition = clamp(transition + delta / duration);
          turn = orbitTurn(from, target, transition);
        } else if (progress === 1 && moving) turn = (turn - delta / 96) % 1;
      }
      c.setTransform(2, 0, 0, 2, 0, 0); c.clearRect(0, 0, 480, 268);
      const layout = drawPeers(c, scene.current, progress, time, state.selected, pulse, turn, fade);
      if (progress === 1) {
        // Each circular button follows its label, including the small idle motion.
        layout.forEach(({ x, y, r }, i) => {
          const element = buttons.current[i];
          if (!element) return;
          element.style.left = `${x / 4.8}%`;
          element.style.top = `${y / 2.68}%`;
          if (node.dataset.settled === undefined) element.style.width = `${2 * r / 4.8}%`;
        });
        if (node.dataset.settled === undefined) node.dataset.settled = "";
      }
      return progress < 1 || moving || pulse < 1 || transition < 1 || !!fade;
    }, { prerender: true, minInterval: 32 });
    repaint.current = (align) => {
      if (align) {
        from = turn; target = state.selected / count; transition = 0;
        duration = 0.45 + 2 * Math.abs(orbitTurn(from, target, 1) - from);
      }
      if (align !== undefined) pulse = 0;
      loop.resume();
    };
    return () => { repaint.current = undefined; loop.dispose(); };
  }, [p, replay, speed]);

  const choose = (i: number, pin = false) => {
    const state = motion.current;
    if (pin) state.pinned = true;
    if (i === state.selected && !pin) return;
    state.selected = i; select(i); repaint.current?.(pin);
  };
  if (!peer) return null;
  return <>
    <div className="recap-bubble-chart" data-background={story.peerBackground}>
      <div className="recap-bubbles" onPointerLeave={() => {
        motion.current.hover = motion.current.pinned = false; repaint.current?.();
      }} onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) { motion.current.focus = false; repaint.current?.(); }
      }}>
        <canvas ref={canvas} width={960} height={536} aria-label={label("topPeers", p.peers.length)} role="img" className="recap-drawing" />
        {p.peers.map((person, i) => <button key={person.wca_id} ref={(node) => { buttons.current[i] = node; }}
          type="button" aria-pressed={selected === i}
          aria-label={`${person.name || person.wca_id} · ${label("together")} ${person.competitions}`}
          onClick={() => choose(i, true)} onFocus={(e) => { motion.current.focus = e.currentTarget.matches(":focus-visible"); choose(i); }}
          onPointerEnter={(e) => { if (e.pointerType === "mouse") motion.current.hover = true; }}
          onPointerLeave={() => { motion.current.hover = false; repaint.current?.(); }}
          onPointerMove={(e) => {
            if (!motion.current.pinned && e.pointerType === "mouse") choose(i);
          }} />)}
      </div>
      <button type="button" className="recap-bubble-action" aria-label={label(paused ? "resumeBubbles" : "pauseBubbles")}
        title={label(paused ? "resumeBubbles" : "pauseBubbles")} onClick={() => {
          motion.current.paused = !paused; setPaused(!paused); repaint.current?.();
        }}>{paused ? <LuPlay /> : <LuPause />}</button>
    </div>
    {onBackground && <div className="recap-backgrounds" role="radiogroup" aria-label={label("background")}>
      <span>{label("background")}</span>
      {backgrounds.map(([choice, Icon]) => <label key={choice}>
        <input type="radio" name={group} value={choice} checked={(story.peerBackground ?? "cubes") === choice}
          onChange={() => onBackground(choice)} />
        <Icon aria-hidden />{label(choice)}
      </label>)}
    </div>}
    <div className="recap-peer" aria-live="polite">
      <WcaPlayerLink wcaId={peer.wca_id}>
        {peer.name ? <>{formatWcaPersonName(peer.name)} <span>{peer.wca_id}</span></> : peer.wca_id}
      </WcaPlayerLink>
      <b>{label("together")} × {peer.competitions}</b>
    </div>
    <details className="recap-list recap-meets">
      <summary>{label("sharedMeets")} · {peer.competitions}<LuChevronDown /></summary>
      <ol key={peer.wca_id}>{peer.meet_ids.map((id) => {
        const meet = report.meets[id];
        return <li key={id}><time dateTime={meet.date}>{meet.date}</time>{meet.name}</li>;
      })}</ol>
    </details>
  </>;
}
