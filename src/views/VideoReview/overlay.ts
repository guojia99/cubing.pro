import { turnCount } from "./project";
import { drawCube } from "../Wca/Summary/cube";
import { drawSkewb } from "../Wca/Summary/skewb";
import type { createPuzzleRenderer } from "../Wca/Summary/threePuzzle";
import { ftoEifDrawElements } from "@/vendor/puzzle-drawing/puzzle-render-core/src/fto-eif-image";
import type { Scan } from "./media";
import { nearest, type Range, type TimedMove } from "./recognition";
import { stageLabel, type Marker, type Model, type Note, type Translate } from "./stages";
import { phaseAt, type Analysis } from "./statistics";
import { gridPoint } from "./motion";
import { alignedFaces, palette } from "./pose";
import type { Point, Face } from "./vision";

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
  panel?: Point;
};
export function framing(scene: Scene) {
  const { width, height, ratio, fill, zoom } = scene;
  const h = (fill ? Math.max : Math.min)(height, width / ratio) * zoom,
    w = h * ratio;
  return { x: (width - w) / 2, y: (height - h) / 2, w, h };
}

// Guide coordinates are relative to the analysis crop. The preview and
// exported film always retain the original video framing.
export function scanFrame(scene: Scene) {
  const full = framing(scene),
    region = scene.scan?.region;
  if (!region) return full;
  return { x: full.x + region.x * full.w, y: full.y + region.y * full.h, w: full.w * region.w, h: full.h * region.h };
}

// Keep a single position throughout playback and export. Score all four
// corners in output coordinates so reframing and portrait crops also work.
export function panelPosition(scene: Scene) {
  const { width, height, scan, model, showModel } = scene;
  const scale = Math.min(width / 680, height / 720);
  const cardWidth = showModel && (model || scan?.size) ? 492 : 306;
  const right = width / scale - 26 - cardWidth,
    bottom = height / scale - 260;
  const positions = [
    { x: 26, y: bottom },
    { x: right, y: bottom },
    { x: 26, y: 98 },
    { x: right, y: 98 },
  ];
  if (!scan || !scene.showPanel) return positions[0];
  const { x, y, w, h } = scanFrame(scene);
  const overlap = positions.map(() => 0);
  for (const { faces } of scan.samples) {
    if (!(faces[0]?.quality >= 0.56)) continue;
    const corners = faces.flatMap((f) => f.corners);
    const xs = corners.map((p) => (x + (p.x * w) / scan.width) / scale);
    const ys = corners.map((p) => (y + (p.y * h) / scan.height) / scale);
    const left = Math.min(...xs),
      top = Math.min(...ys),
      right = Math.max(...xs),
      bottom = Math.max(...ys);
    for (const [i, p] of positions.entries()) {
      const dx = Math.min(right, p.x + cardWidth) - Math.max(left, p.x);
      const dy = Math.min(bottom, p.y + 234) - Math.max(top, p.y);
      if (dx > 0 && dy > 0) overlap[i] += dx * dy;
    }
  }
  return positions[overlap.indexOf(Math.min(...overlap))];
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

// Use the observed projection for the miniature, including the orientation
// of the adjacent faces. It never participates in colour measurement.
function drawAligned(c: CanvasRenderingContext2D, faces: Face[], n: number, x: number, y: number) {
  const points = faces.flatMap((f) => f.corners);
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  const left = Math.min(...xs),
    top = Math.min(...ys),
    w = Math.max(...xs) - left,
    h = Math.max(...ys) - top;
  const scale = 166 / Math.max(w, h, 1);
  c.save();
  c.translate(x - (w * scale) / 2, y - (h * scale) / 2);
  c.strokeStyle = "#102035";
  c.lineWidth = 1;
  for (const {
    corners: [a, b, d, e],
    cells,
  } of faces) {
    for (const [i, value] of cells.entries()) {
      c.beginPath();
      for (const offset of [0, 1, 2, 3]) {
        const u = ((i % n) + Number(offset === 1 || offset === 2)) / n,
          v = (Math.floor(i / n) + Number(offset > 1)) / n;
        const project = (k: "x" | "y") => ((1 - u) * a[k] + u * b[k]) * (1 - v) + ((1 - u) * e[k] + u * d[k]) * v;
        c.lineTo((project("x") - left) * scale, (project("y") - top) * scale);
      }
      c.closePath();
      c.fillStyle = palette[value];
      c.fill();
      c.stroke();
    }
  }
  c.restore();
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
  const sw = width / scale;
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
    const panel = scene.panel ?? panelPosition(scene);
    c.translate(panel.x, panel.y);
    const gap = !!model && !scene.complete && time > (moves.at(-1)?.time ?? scene.range.start) + 0.65;
    const observed = scan?.size && nearest(scan.samples, time)?.faces;
    const unavailable = scene.auto && !scene.complete && time > scene.range.start;
    const live = unavailable || !model;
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
    const stats = unavailable
      ? tr("无法识别", "Unable to recognize")
      : gap
        ? tr("记录不全 · 待校正", "Incomplete · review")
        : !moves.length
          ? tr("待标注转动", "Add moves")
          : `${count} ${tr("步", "moves")}${scene.complete && elapsed > 0.2 ? `  ·  ${(count / elapsed).toFixed(2)} TPS` : ""}`;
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
      let caption = scene.auto ? tr("已核验", "Verified") : tr("录入解法", "Entered moves");
      if (live) {
        caption = model ? tr("无法识别", "Unrecognized") : tr("待确认打乱", "Choose scramble");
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
        const aligned =
          model.kind === "cube" && observed && time >= scene.range.inspection && !gap
            ? alignedFaces(model, model.turns.length - moves.length + index, observed)
            : undefined;
        if (model.kind === "cube") {
          if (aligned) drawAligned(c, aligned, model.size, px, py);
          else drawCube(c, model, px, py, 0.62, progress, 0);
        } else if (model.kind === "skewb") drawSkewb(c, model, px, py, 0.62, progress, 0);
        else if (!renderer?.draw(c, model, px, py, 0.65, progress, 0)) caption = tr("需要 WebGL 2", "WebGL 2 required");
        if (aligned)
          caption = !index
            ? tr("初态已校准", "Calibrated")
            : scene.auto
              ? tr("已核验 · 对齐画面", "Verified · Aligned")
              : tr("录入解法 · 对齐画面", "Entered · Aligned");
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
  const { x, y, w, h } = scanFrame(scene),
    { width, height, samples } = scene.scan;
  const sample = nearest(samples, time);
  const faces = points
    ? [points]
    : sample && sample.faces[0]?.quality >= 0.56
      ? sample.faces.map((f) => f.corners)
      : [];
  c.save();
  c.strokeStyle = c.fillStyle = "#4debd5";
  c.lineWidth = 3;
  if (scene.scan.region) {
    c.save();
    c.setLineDash([8, 6]);
    c.lineWidth = 2;
    c.strokeRect(x, y, w, h);
    c.restore();
  }
  if (!faces.length && sample?.box) {
    const b = sample.box;
    c.strokeRect(x + (b.x * w) / width, y + (b.y * h) / height, (b.w * w) / width, (b.h * h) / height);
  }
  if (sample?.dials && sample.dialCenters) {
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = `bold ${Math.max(13, Math.min(25, w / 45))}px system-ui`;
    c.strokeStyle = "#0c203a";
    for (const [i, p] of sample.dialCenters.entries()) {
      const hour = sample.dials[i];
      if (!p || hour < 0) continue;
      const label = String(hour || 12);
      const u = x + (p.x * w) / width,
        v = y + (p.y * h) / height;
      c.strokeText(label, u, v);
      c.fillText(label, u, v);
    }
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
  if (!points && sample && faces.length) {
    const n = scene.scan.size;
    c.lineWidth = 1.6;
    c.strokeStyle = "#0c203a";
    for (const f of sample.faces)
      for (const [i, colour] of f.cells.entries()) {
        if (colour < 0) continue;
        const p = gridPoint(f.corners, n, i);
        c.beginPath();
        c.arc(x + (p.x * w) / width, y + (p.y * h) / height, 3.4, 0, 2 * Math.PI);
        c.fillStyle = ["#ff3232", "#fff", "#35e37e", "#ff9014", "#ffdf27", "#369bff"][colour];
        c.fill();
        c.stroke();
      }
    c.strokeStyle = "#ffe968";
    c.lineWidth = 3;
    for (const p of sample.contacts ?? []) {
      const a = x + (p.x * w) / width,
        b = y + (p.y * h) / height;
      c.save();
      c.translate(a, b);
      c.rotate(Math.atan2(p.dy, p.dx));
      const len = Math.min(34, Math.max(14, ((Math.hypot(p.dx, p.dy) * w) / width) * 1.6));
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(len, 0);
      c.lineTo(len - 7, -5);
      c.moveTo(len, 0);
      c.lineTo(len - 7, 5);
      c.stroke();
      c.restore();
    }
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
        scene.auto &&
        scene.model &&
        !scene.complete &&
        t >= scene.range.start &&
        t < scene.range.end &&
        !scene.markers.length
          ? scene.tr("无法识别", "Unrecognized")
          : label,
        move && move.time + 0.65 > t && t < scene.range.end ? move.move : "",
        note,
      ]
        .filter(Boolean)
        .join(" · ");
      return `${i + 1}\n${stamp(ms)} --> ${stamp(sorted[i + 1])}\n${content}\n`;
    })
    .join("\n");
}
