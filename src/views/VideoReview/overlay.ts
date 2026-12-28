import { turnCount } from "./project";
import { drawCube, prepareCube } from "../Wca/Summary/cube";
import { drawSkewb } from "../Wca/Summary/skewb";
import type { createPuzzleRenderer } from "../Wca/Summary/threePuzzle";
import { ftoEifDrawElements } from "@/vendor/puzzle-drawing/puzzle-render-core/src/fto-eif-image";
import type { Scan } from "./media";
import { inspectionPose, nearest, type Range, type TimedMove } from "./recognition";
import { stageLabel, type Marker, type Model, type Note, type Translate } from "./stages";
import { phaseAt, type Analysis } from "./statistics";
import type { Point } from "./vision";

export type Renderer = ReturnType<typeof createPuzzleRenderer>;
export type Scene = {
  width: number;
  height: number;
  ratio: number;
  fill: boolean;
  zoom: number;
  range: Range;
  model?: Model;
  moves: TimedMove[];
  markers: Marker[];
  notes: Note[];
  scan?: Scan;
  tr: Translate;
  showModel: boolean;
  showPanel: boolean;
  auto: boolean;
  complete: boolean;
  analysis?: Analysis;
};
export function framing(scene: Scene) {
  const { width, height, ratio, fill, zoom } = scene;
  const h = (fill ? Math.max : Math.min)(height, width / ratio) * zoom,
    w = h * ratio;
  return { x: (width - w) / 2, y: (height - h) / 2, w, h };
}

export function atTime(scene: Scene, time: number) {
  const { range, moves, markers, notes, tr } = scene;
  const elapsed = Math.max(0, Math.min(time, range.end) - range.start);
  const index = moves.filter((m) => m.time <= time).length;
  const last = moves[index - 1]?.time ?? (moves[0]?.time < range.start ? range.inspection : range.start);
  const next = moves[index]?.time;
  const fraction = next != null ? Math.max(0, 1 - (next - time) / Math.min(0.14, next - last || 0.01)) : 0;
  const marker = markers.filter((m) => m.time <= time).at(-1);
  const label =
    time < range.start
      ? stageLabel("inspection", tr)
      : time >= range.end
        ? scene.complete
          ? stageLabel("finish", tr)
          : tr("计时结束", "Timer stopped")
        : marker
          ? (marker.estimated ? "≈ " : "") + stageLabel(marker.stage, tr)
          : stageLabel("solve", tr);
  const note = notes.filter((n) => n.time <= time && time < n.time + 3).at(-1)?.text;
  const phase = marker?.stage === "finish" ? undefined : phaseAt(scene.analysis, time);
  return { label, elapsed, index, fraction, note, last, phase };
}

// The model is sampled by timestamp, so seeking and export share the exact
// same move index, note lifetime and animation, including variable-rate video.
export function paint(
  c: CanvasRenderingContext2D,
  scene: Scene,
  time: number,
  renderer: Renderer,
  draw: (x: number, y: number, w: number, h: number) => void,
) {
  const { width, height, model, moves, tr, scan } = scene;
  const { x, y, w, h } = framing(scene);
  c.fillStyle = "#0a1120";
  c.fillRect(0, 0, width, height);
  draw(x, y, w, h);
  const { label, elapsed, index, fraction, note, phase } = atTime(scene, time);
  const scale = Math.min(width / 680, height / 720);
  c.save();
  c.scale(scale, scale);
  const sw = width / scale,
    sh = height / scale;
  function text(s: string, x: number, y: number, size: number, color: string, max: number, weight = 600) {
    c.font = `${weight} ${size}px system-ui, sans-serif`;
    c.fillStyle = color;
    c.fillText(s, x, y, max);
  }
  function bg(x: number, y: number, w: number, h: number) {
    c.fillStyle = "rgba(7,19,37,.82)";
    c.beginPath();
    c.roundRect(x, y, w, h, 18);
    c.fill();
  }
  if (note) {
    c.textAlign = "center";
    bg(24, 24, sw - 48, 60);
    text(note, sw / 2, 65, 30, "white", sw - 82);
    c.textAlign = "left";
  }
  if (scene.showPanel) {
    const bottom = sh - 26;
    c.translate(26, bottom - 234);
    const gap = !!model && !scene.complete && time > (moves.at(-1)?.time ?? scene.range.start) + 0.65;
    const observed = scan?.size && nearest(scan.samples, time, 0.68)?.faces[0];
    const live = (gap && scene.auto) || !model;
    const show = scene.showModel && (!!model || !!scan?.size);
    bg(0, 0, show ? 492 : 306, 234);
    text("CUBING PRO", 22, 33, 18, "#78e5ee", 180, 800);
    text(label, 22, 69, 25, "#fff", phase?.tps != null ? 139 : 249);
    if (phase?.tps != null) {
      c.textAlign = "right";
      const approximate = phase.marker.estimated || (!scene.complete && phase === scene.analysis?.phases.at(-1));
      text(`${approximate ? "≈ " : ""}${phase.tps.toFixed(2)} TPS`, 276, 68, 20, "#53eef6", 106);
      c.textAlign = "left";
    }
    text(elapsed.toFixed(2), 20, 133, 60, "#fff", 246, 750);
    const count = turnCount(moves.slice(0, index));
    const stats = gap
      ? tr("记录不全 · 待校正", "Incomplete · review")
      : !moves.length
        ? tr("待标注转动", "Add moves")
        : `${scene.auto ? "≈ " : ""}${count} ${tr("步", "moves")}${scene.complete && elapsed > 0.2 ? `  ·  ${(count / elapsed).toFixed(2)} TPS` : ""}`;
    text(stats, 22, 169, 21, "#d1e5f9", 263, 500);
    c.fillStyle = "#43546c";
    c.fillRect(22, 185, 254, 4);
    c.fillStyle = "#50e2ef";
    c.fillRect(22, 185, (254 * elapsed) / Math.max(0.01, scene.range.end - scene.range.start), 4);
    const recent = moves.slice(Math.max(0, index - 5), index);
    if (!gap) {
      const current = recent.pop()?.move;
      text(recent.map((m) => m.move).join("  "), 22, 218, 20, "#d1e5f9", 179);
      if (current) text(current, 215, 218, 22, "#53eef6", 60, 800);
    }
    if (show) {
      const px = 380,
        py = 116;
      let caption = scene.auto ? tr("推测转动", "Estimated") : tr("转动记录", "Moves");
      if (live && observed && scan) {
        const partial = prepareCube(scan.size, "");
        for (const tile of partial.states[0]) {
          const [x, y] = tile.center,
            n = scan.size;
          tile.home = tile.home === 2 ? observed.cells[((n - 1 - y) / 2) * n + (x + n - 1) / 2] : -1;
        }
        drawCube(c, partial, px, py, 0.62, 0, 0);
        caption = tr("可见面 · 推测", "Visible face ≈");
      } else if (live) {
        caption = tr("可见面不清晰", "No clear face");
        c.textAlign = "center";
        text("—", px, py, 38, "#8195b0", 150);
        c.textAlign = "left";
      } else if (model?.kind === "fto") {
        c.save();
        c.translate(px - 75, py - 86);
        c.scale(0.54, 0.54);
        for (const el of ftoEifDrawElements(model.algorithms[index])) {
          c.fillStyle = el.defaultFill;
          c.fill(new Path2D(el.d));
        }
        c.restore();
        caption = "FTO";
      } else if (model) {
        const progress = (moves.length - index - fraction) / Math.max(1, model.turns.length);
        const pose =
          model.kind === "cube" &&
          observed &&
          time >= scene.range.inspection &&
          time < scene.range.start &&
          !index &&
          !fraction
            ? inspectionPose(model, model.turns.length - moves.length, observed)
            : undefined;
        if (model.kind === "cube") drawCube(c, pose ?? model, px, py, 0.62, progress, 0);
        else if (model.kind === "skewb") drawSkewb(c, model, px, py, 0.62, progress, 0);
        else if (!renderer?.draw(c, model, px, py, 0.65, progress, 0)) caption = tr("需要 WebGL 2", "WebGL 2 required");
        if (pose) caption = tr("观察朝向 · 推测", "View estimate");
        else if (!index && !fraction) caption = tr("初始打乱", "Scramble");
        else if (gap) caption = tr("上次记录", "Last recorded");
      }
      c.textAlign = "center";
      text(caption, px, 219, 17, "#bbcee6", 190);
      c.textAlign = "left";
    }
  }
  c.restore();
}

export function drawGuide(c: CanvasRenderingContext2D, scene: Scene, time: number, points: Point[] | null) {
  if (!scene.scan) return;
  const { x, y, w, h } = framing(scene),
    { width, height, samples } = scene.scan;
  const sample = nearest(samples, time);
  const faces = points ? [points] : (sample?.faces.filter((f) => f.quality >= 0.57).map((f) => f.corners) ?? []);
  c.save();
  c.strokeStyle = c.fillStyle = "#4debd5";
  c.lineWidth = 3;
  if (!faces.length && sample?.box) {
    const b = sample.box;
    c.strokeRect(x + (b.x * w) / width, y + (b.y * h) / height, (b.w * w) / width, (b.h * h) / height);
  }
  for (const face of faces) {
    c.beginPath();
    for (const p of face) {
      const u = x + (p.x * w) / width,
        v = y + (p.y * h) / height;
      c.lineTo(u, v);
      c.fillRect(u - 5, v - 5, 10, 10);
    }
    if (!points) c.closePath();
    c.stroke();
  }
  c.restore();
}

function stamp(ms: number) {
  return new Date(ms).toISOString().slice(11, 23).replace(".", ",");
}
export function srt(scene: Scene, duration: number) {
  const times = [
    0,
    scene.range.start,
    scene.range.end,
    duration,
    ...[...scene.markers, ...scene.moves, ...scene.notes].map((item) => item.time),
    ...scene.notes.map((n) => n.time + 3),
  ];
  scene.moves.forEach(({ time }, i) => {
    if (time + 0.65 < (scene.moves[i + 1]?.time ?? scene.range.end)) times.push(time + 0.65);
  });
  const sorted = Array.from(
    new Set(times.filter((t) => t >= 0 && t <= duration).map((t) => Math.round(t * 1000))),
  ).sort((a, b) => a - b);
  return sorted
    .slice(0, -1)
    .map((ms, i) => {
      const t = (ms + 0.5) / 1000;
      const { label, index, note } = atTime(scene, t);
      const move = scene.moves[index - 1];
      const content = [
        label,
        move && move.time + 0.65 > t && t < scene.range.end ? (scene.auto ? "≈ " : "") + move.move : "",
        note,
      ]
        .filter(Boolean)
        .join(" · ");
      return `${i + 1}\n${stamp(ms)} --> ${stamp(sorted[i + 1])}\n${content}\n`;
    })
    .join("\n");
}
