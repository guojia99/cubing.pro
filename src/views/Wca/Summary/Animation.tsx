import { Modal, Segmented } from "antd";
import { useEffect, useRef, useState } from "react";
import { LuPause, LuPlay, LuRotateCcw } from "react-icons/lu";
import { siteMeta } from "@/config/defaultSettings";
import { speedFor } from "./settings";
import type { Story } from "./charts";
import { drawOpeningFrame, openingCopy, openingSeconds } from "./opening";
import { clamp, type Context } from "./draw";
import { musicGain, musicUrl, playLocalMusic } from "./music";
import type { useMusicPicker } from "./MusicPicker";
import { duration, frame, videoFormats, videoSizes, type VideoFormat } from "./story";

export type Paint = (c: Context, k: number, t: number, focus: number) => void;

// The first frame after returning to the page has zero elapsed time.
export function observeFrames(node: HTMLCanvasElement, advance: (delta: number, reduced: boolean) => boolean,
  { prerender = false, minInterval = 0 } = {}) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  let visible = false, last = 0, raf = 0;
  const tick = (now: number) => {
    const delta = last ? now - last : 0;
    if (!last || delta >= minInterval) {
      last = now;
      if (!advance(delta / 1000, query.matches)) return;
    }
    raf = requestAnimationFrame(tick);
  };
  const resume = () => {
    cancelAnimationFrame(raf); last = 0;
    if ((visible || (query.matches && prerender)) && !document.hidden) raf = requestAnimationFrame(tick);
  };
  const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; resume(); });
  observer.observe(node);
  document.addEventListener("visibilitychange", resume);
  query.addEventListener("change", resume);
  const dispose = () => {
    observer.disconnect(); cancelAnimationFrame(raf);
    document.removeEventListener("visibilitychange", resume);
    query.removeEventListener("change", resume);
  };
  return { resume, dispose };
}

// Run only while visible, and leave static charts at their final frame.
export function Animation({ paint, label, speed = 1, seconds = 1.45, replay = false, focus = -1, height = 268 }: {
  paint: Paint; label: string; speed?: number; seconds?: number; replay?: boolean; focus?: number; height?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const selected = useRef(focus);
  const repaint = useRef<() => void>(undefined);
  // Change focus on the existing scene without restarting its entrance.
  useEffect(() => {
    if (focus === selected.current) return;
    selected.current = focus;
    repaint.current?.();
  }, [focus]);
  useEffect(() => {
    const node = ref.current!, c = node.getContext("2d")!;
    let elapsed = 0;
    delete node.dataset.settled;
    const loop = observeFrames(node, (delta, reduceMotion) => {
      elapsed += delta * speed;
      const reduced = reduceMotion && !replay;
      const k = reduced || selected.current >= 0 ? 1 : clamp(elapsed / seconds);
      c.setTransform(2, 0, 0, 2, 0, 0); c.clearRect(0, 0, 480, height);
      c.save(); paint(c, k, reduced ? seconds : elapsed, selected.current); c.restore();
      if (k >= 0.82 && node.dataset.settled === undefined) node.dataset.settled = "";
      return k < 1;
    }, { prerender: !replay });
    repaint.current = loop.resume;
    return () => {
      repaint.current = undefined;
      loop.dispose();
    };
  }, [paint, seconds, height, replay, speed]);
  return <canvas ref={ref} width={960} height={2 * height} aria-label={label} role="img" className="recap-drawing" />;
}

const solveActions = { idle: "playSolve", playing: "pauseSolve", paused: "resumeSolve", finished: "replaySolve" } as const;

export function CoverArt({ story }: { story?: Story }) {
  const speed = speedFor(story?.settings, "opening");
  const opening = story?.opening;
  const canvas = useRef<HTMLCanvasElement>(null);
  const ring = useRef<SVGCircleElement>(null);
  const [state, setState] = useState<keyof typeof solveActions>("idle");
  const playing = state === "playing";
  const orbit = useRef(0);
  const turnSeconds = openingSeconds(opening) - 2;
  const cursor = useRef(turnSeconds);
  useEffect(() => {
    const node = canvas.current!, c = node.getContext("2d")!;
    const loop = observeFrames(node, (delta, reduced) => {
      if (!reduced) orbit.current += delta * speed;
      if (playing) cursor.current += delta * speed;
      const progress = clamp(cursor.current / turnSeconds);
      const sway = Math.sin(orbit.current * 0.78);
      c.setTransform(2, 0, 0, 2, 0, 0); c.clearRect(0, 0, 480, 300);
      drawOpeningFrame(c, opening, 240, 150 + (opening?.frames ? 3 * sway : 0), 0.98, progress, 0.55 * sway);
      if (playing && ring.current) ring.current.style.strokeDashoffset = String(1 - progress);
      if (playing && progress === 1) { setState("finished"); return false; }
      return playing || (!reduced && (!opening || Boolean(opening.cube || opening.frames)));
    }, { minInterval: playing ? 0 : 32 });
    return loop.dispose;
  }, [opening, playing, turnSeconds, speed]);

  const toggle = () => {
    if (playing) { setState("paused"); return; }
    // Briefly show the selected scramble before the first turn.
    if (state !== "paused") cursor.current = -0.35;
    setState("playing");
  };
  const action = story?.label(solveActions[state]);
  return <div className="recap-art">
    <canvas ref={canvas} width={960} height={600} className="recap-drawing" role="img"
      aria-label={(story && openingCopy(story)?.result) ?? siteMeta.name} />
    {(opening?.cube || opening?.frames) && <button type="button" className="recap-solve" aria-label={action} title={action} onClick={toggle}>
      {(playing || state === "paused") && <svg className="recap-solve-progress" viewBox="0 0 36 36" aria-hidden="true">
        <circle ref={ring} cx="18" cy="18" r="17" pathLength="1" strokeDasharray="1" strokeDashoffset="1" />
      </svg>}
      {playing ? <LuPause aria-hidden="true" fill="currentColor" strokeWidth={1.5} /> : state === "finished" ? <LuRotateCcw aria-hidden="true" /> :
        <LuPlay aria-hidden="true" className="recap-solve-play" fill="currentColor" strokeWidth={1.5} />}
    </button>}
  </div>;
}

function clock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

export type VideoChoice = {
  format: VideoFormat; onChange: (format: VideoFormat) => void;
  music: ReturnType<typeof useMusicPicker>;
};

export function Preview({ story, close, video }: { story: Story; close: () => void; video: VideoChoice }) {
  const { format, onChange, music: { choice: music } } = video;
  const { width, height } = videoSizes[format];
  const canvas = useRef<HTMLCanvasElement>(null);
  // The modal mounts its portal after Preview. Wait for the actual media element.
  const [player, setPlayer] = useState<HTMLAudioElement | null>(null);
  const audioOffset = useRef(0);
  const localPlayer = useRef<ReturnType<typeof playLocalMusic> | null>(null);
  const [musicError, setMusicError] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [position, setPosition] = useState(0);
  const cursor = useRef(0);
  const total = duration(story);
  const { label } = story;
  useEffect(() => {
    if (!playing) return;
    let active = true;
    const pauseInBackground = () => { if (document.hidden) setPlaying(false); };
    document.addEventListener("visibilitychange", pauseInBackground);
    const fail = () => { if (active) setMusicError(true); };
    if (typeof music === "object" && !musicError) {
      try { localPlayer.current = playLocalMusic(music.audio, cursor.current, total, fail); }
      catch { fail(); }
    } else player?.play().catch(fail);
    return () => {
      active = false;
      player?.pause();
      void localPlayer.current?.close();
      localPlayer.current = null;
      document.removeEventListener("visibilitychange", pauseInBackground);
    };
  }, [playing, player, music, musicError, total]);
  useEffect(() => {
    let id: number, last = 0;
    const tick = (now: number) => {
      // Use the audio clock so waiting for data or changing formats cannot cause drift.
      if (playing && localPlayer.current) cursor.current = localPlayer.current.time();
      else if (playing && player) {
        // A slow recap can span multiple loops of the same recording.
        if (audioOffset.current + player.currentTime < cursor.current - player.duration / 2) {
          audioOffset.current += player.duration;
        }
        if (player.readyState) cursor.current = Math.min(total, audioOffset.current + player.currentTime);
        player.volume = musicGain(total - cursor.current);
      } else if (last && playing) cursor.current = Math.min(total, cursor.current + (now - last) / 1000);
      last = now;
      if (canvas.current) frame(canvas.current.getContext("2d")!, story, cursor.current);
      setPosition(cursor.current);
      if (cursor.current === total) setPlaying(false);
      else if (playing) id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, story, total, format, player]);
  const syncPlayer = (audio: HTMLAudioElement, seconds: number) => {
    if (!audio.duration) return;
    const offset = seconds % audio.duration;
    audioOffset.current = seconds - offset;
    audio.currentTime = offset;
    audio.volume = musicGain(total - seconds);
  };
  const seek = (s: number) => {
    cursor.current = s; setPosition(s);
    localPlayer.current?.seek(s);
    if (player) syncPlayer(player, s);
    frame(canvas.current!.getContext("2d")!, story, s);
  };
  return (
    <Modal centered open zIndex={1500} footer={null} onCancel={close} className="recap-preview"
      width={`min(96vw, ${format === "landscape" ? 1040 : 480}px, max(300px, calc((100dvh - 144px) * ${width} / ${height} + 32px)))`}
      title={<Segmented<VideoFormat> value={format} onChange={onChange} aria-label={label("play")}
        options={videoFormats.map((value) => ({ value, label: `${label(value)} ${videoSizes[value].ratio}` }))} />}>
      <canvas ref={canvas} width={width * 0.75} height={height * 0.75} aria-label={label("play")} />
      {typeof music === "string" && music !== "noMusic" && !musicError &&
        <audio ref={setPlayer} loop src={musicUrl(music)} onLoadedMetadata={(e) => syncPlayer(e.currentTarget, cursor.current)}
          onError={() => setMusicError(true)} />}
      {musicError && <p role="status">{label("musicError")}</p>}
      <div className="recap-playbar">
        <button type="button" aria-label={label(playing ? "pause" : "play")} onClick={() => {
          if (position === total) seek(0);
          setPlaying(!playing);
        }}>{playing ? <LuPause /> : <LuPlay />}</button>
        <input aria-label={label("progress")} type="range" min={0} max={total} value={position} step="0.01" onChange={(e) => seek(+e.currentTarget.value)} />
        <span>{clock(position)} / {clock(total)}</span>
      </div>
    </Modal>
  );
}
