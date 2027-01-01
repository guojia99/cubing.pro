import type { Quaternion } from "three";
import { drawCube, type Cube } from "../Wca/Summary/cube";
import { cameraAxes } from "./inspectionView";
import { isRotation, type ReplayPosition } from "./project";
import type { atTime, Renderer, Scene } from "./overlay";
import type { Box } from "./vision";

export const pageSeconds = 3;

// Reserve real space, not a corner inferred from a single frame. Moving the
// footage off centre lets us use both margins of a letterboxed source.
export function replayLayout(width: number, height: number, ratio: number, position: ReplayPosition) {
  const bottom = Math.round(Math.min(height * 0.32, width * (264 / 720)));
  const right = Math.round(Math.min(width * 0.32, height * 0.5));
  const fitBottom = Math.min((height - bottom) * ratio, width);
  const fitRight = Math.min(height * ratio, width - right);
  const side = position === "auto" ? (fitRight > fitBottom ? "right" : "bottom") : position;
  const w = side === "right" ? width - right : width;
  const h = side === "right" ? height : height - bottom;
  const video: Box = { x: 0, y: 0, w, h };
  const rail: Box = side === "right" ? { x: w, y: 0, w: right, h: height } : { x: 0, y: h, w: width, h: bottom };
  return { video, rail, side };
}

export function scramblePages(scramble: string) {
  const words = scramble.trim().split(/\s+/);
  const pages: string[][] = [];
  for (let i = 0; i < words.length; ) {
    const lines: string[] = [];
    while (i < words.length && lines.length < 5) {
      let line = words[i++];
      for (let n = 1; n < 7 && i < words.length && line.length + words[i].length < 23; n++) {
        line += " " + words[i++];
      }
      lines.push(line);
    }
    pages.push(lines);
  }
  return pages;
}

export function prepareReplay(scene: Scene, scramble: string, position: ReplayPosition, setup?: string) {
  const { width, height, ratio, model, moves, auto, complete } = scene;
  if (model?.kind !== "cube" || !scramble.trim() || (auto && !complete)) return;
  const counts = [0];
  for (const { move } of moves) counts.push(counts.at(-1)! + Number(!isRotation(move)));
  const total = counts.at(-1)!;
  if (!total) return;
  const pages = scramblePages(scramble);
  return {
    ...replayLayout(width, height, ratio, position),
    model,
    setup,
    pages,
    duration: pages.length * pageSeconds,
    counts,
    total,
  };
}

export type Replay = NonNullable<ReturnType<typeof prepareReplay>>;
type Moment = ReturnType<typeof atTime>;

// The model samples the remaining fraction of the entire sequence, including
// the scramble and initial grip. Both layouts must start *after* that prefix.
export function cubeProgress(model: Cube, moves: number, { index, fraction }: Pick<Moment, "index" | "fraction">) {
  return (moves - index - fraction) / Math.max(1, model.turns.length);
}

export function replayStep(replay: Replay, { index, fraction }: Pick<Moment, "index" | "fraction">) {
  // The time on a move is its completion. Highlight that turn from the
  // start of its animation until the next one starts, even across a pause.
  const active = index - (fraction > 0 ? 0 : 1);
  const count = replay.counts[active + 1];
  const progress = cubeProgress(replay.model, replay.counts.length - 1, { index, fraction });
  return { active, count, progress };
}

const white = "#f8fafc",
  muted = "#a9bbce",
  mint = "#6ff1d7",
  ink = "#09151e";
export const mono = 'ui-monospace, "SFMono-Regular", Consolas, monospace';
type Context = CanvasRenderingContext2D;

export function text(
  c: Context,
  value: string,
  x: number,
  y: number,
  size: number,
  max: number,
  color = white,
  align: CanvasTextAlign = "left",
  weight = 650,
  family = "system-ui, sans-serif",
) {
  c.font = `${weight} ${size}px ${family}`;
  c.textAlign = align;
  c.textBaseline = "middle";
  c.fillStyle = color;
  c.fillText(value, x, y, max);
}

// Share one transparent render surface per model. A stationary cube needn't
// incur a WebGL readback for every frame of the source video.
const poses = new WeakMap<Cube, { canvas: HTMLCanvasElement; renderer: Renderer; progress: number; view?: Quaternion }>();
export function paintCube(
  c: Context, model: Cube, renderer: Renderer, x: number, y: number, size: number, progress: number, view?: Quaternion,
) {
  let pose = poses.get(model);
  if (!pose || pose.renderer !== renderer) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 512;
    pose = { canvas, renderer, progress: -1 };
    poses.set(model, pose);
  }
  if (pose.progress !== progress || (view ? !pose.view?.equals(view) : !!pose.view)) {
    const ctx = pose.canvas.getContext("2d")!;
    ctx.clearRect(0, 0, 512, 512);
    if (!renderer?.draw(ctx, model, 256, 262, 512 / 304, progress, 0, view)) {
      drawCube(ctx, model, 256, 262, 512 / 304, progress, 0, "right", view && cameraAxes(view));
    }
    pose.progress = progress;
    pose.view = view;
  }
  c.drawImage(pose.canvas, x - size / 2, y - size / 2, size, size);
}

function backdrop(c: Context, w: number, h: number) {
  const gradient = c.createLinearGradient(0, 0, w, h);
  gradient.addColorStop(0, "#15323b");
  gradient.addColorStop(0.62, "#101e2c");
  gradient.addColorStop(1, "#101922");
  c.fillStyle = gradient;
  c.fillRect(0, 0, w, h);
}

export function paintTitle(c: Context, scene: Scene, renderer: Renderer, page: number) {
  const { width, height, tr, replay, moves, complete } = scene;
  if (!replay) return;
  const { model, pages, total } = replay;
  const wide = width > height;
  const w = wide ? 1200 : 720,
    h = wide ? 680 : 1100;
  const scale = Math.min(width / w, height / h);
  c.save();
  backdrop(c, width, height);
  c.translate((width - w * scale) / 2, (height - h * scale) / 2);
  c.scale(scale, scale);
  const x = wide ? 538 : 50;
  const y = wide ? 90 : 535;
  const label = `${model.size}×${model.size} ${tr("魔方复盘", "Solve replay")}`;
  const lines = pages[page];
  text(c, "CUBING PRO", 50, 50, 24, 230, mint, "left", 800);
  text(
    c,
    `${total} ${tr("步", "moves")}${complete ? "" : tr(" · 片段", " · Partial")}`,
    w - 50,
    50,
    24,
    310,
    muted,
    "right",
  );
  const progress = moves.length / model.turns.length;
  const view = scene.modelView?.(scene.range.inspection, progress);
  paintCube(c, model, renderer, wide ? 263 : 360, wide ? 350 : 295, wide ? 490 : 455, progress, view);
  text(c, label, x, y + 55, 62, 610, white, "left", 800);
  c.fillStyle = mint;
  c.fillRect(x, y + 126, 40, 5);
  const grip = replay.setup ? `  ·  ${tr("起始摆放", "Initial grip")} ${replay.setup}` : "";
  text(c, tr("打乱", "Scramble") + grip, x, y + 181, 28, w - x - 160, mint);
  if (pages.length > 1) text(c, `${page + 1} / ${pages.length}`, w - 50, y + 181, 23, 180, muted, "right");
  lines.forEach((line, i) => text(c, line, x, y + 247 + i * 57, 39, w - x - 50, white, "left", 650, mono));
  c.restore();
}

export function paintReplay(c: Context, scene: Scene, replay: Replay, moment: Moment, renderer: Renderer) {
  const { tr, moves, complete } = scene;
  const { side, rail, model, total } = replay;
  const { elapsed, index, fraction, label } = moment;
  const { active, count, progress } = replayStep(replay, moment);
  const finished = index === moves.length && complete && moment.time >= scene.range.end;
  const vertical = side === "right";
  const w = vertical ? 360 : 720,
    h = vertical ? 720 : 264;
  const scale = Math.min(rail.w / w, rail.h / h);
  c.save();
  c.translate(rail.x, rail.y);
  backdrop(c, rail.w, rail.h);
  c.translate((rail.w - w * scale) / 2, (rail.h - h * scale) / 2);
  c.scale(scale, scale);
  if (vertical) {
    text(c, "CUBING PRO", 28, 43, 19, 180, mint, "left", 800);
    text(c, `${model.size}×${model.size}`, 332, 43, 21, 86, muted, "right");
  }
  const view = scene.modelView?.(moment.time, progress);
  paintCube(c, model, renderer, vertical ? 180 : 132, vertical ? 240 : 132, vertical ? 342 : 253, progress, view);
  c.translate(vertical ? 26 : 269, vertical ? 426 : 0);
  const span = vertical ? 308 : 423;
  const phase = !complete ? tr("录入片段", "Partial") : finished ? tr("已还原", "Solved") : label;
  const tps = elapsed > 0.2 ? (replay.counts[index] / elapsed).toFixed(2) : "0.00";
  text(c, phase, 0, 43, 25, span * 0.55, mint);
  text(c, `${count} / ${total} ${tr("步", "moves")}`, span, 43, 23, span * 0.43, muted, "right");
  text(c, `${elapsed.toFixed(2)}s`, -2, 101, 54, span * 0.57, white, "left", 760);
  text(c, `${tps} TPS`, span, 111, 24, span * 0.39, muted, "right");
  c.fillStyle = "#415463";
  c.fillRect(0, 149, span, 5);
  c.fillStyle = mint;
  const amount = replay.counts[index] + (count - replay.counts[index]) * fraction;
  c.fillRect(0, 149, (span * amount) / total, 5);
  const cell = span / 5;
  const y = vertical ? 221 : 207;
  for (let i = -2; i <= 2; i++) {
    const x = span / 2 + i * cell;
    const move = moves[active + i]?.move;
    if (!i) {
      c.fillStyle = mint;
      c.beginPath();
      c.roundRect(x - cell * 0.49, y - 32, cell * 0.98, 64, 12);
      c.fill();
    }
    if (move) text(c, move, x, y, i ? 31 : 40, cell * 0.85, !i ? ink : i < 0 ? muted : white, "center", i ? 600 : 800);
    else if (!i) text(c, tr("准备", "Ready"), x, y, 25, cell * 0.85, ink, "center", 800);
  }
  c.restore();
}
