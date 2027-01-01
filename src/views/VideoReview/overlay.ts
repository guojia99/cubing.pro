import { isRotation, turnCount } from "./project";
import type { createPuzzleRenderer } from "../Wca/Summary/threePuzzle";
import type { Scan } from "./media";
import { nearest, type Range, type TimedMove } from "./recognition";
import { stageLabel, type Marker, type Model, type Note, type Translate } from "./stages";
import { phaseAt, type Analysis } from "./statistics";
import { stickerPoint } from "./motion";
import { previewGrids } from "./diagnostics";
import { fingertips } from "./hands";
import { calibrate, facelets } from "./pose";
import type { ModelView } from "./inspectionView";
import { cubeProgress, paintCube, paintReplay, pageSeconds, type Replay } from "./replay";
import { layoutFinish, paintFinish, type Finish } from "./finish";
import type { Point, Observation } from "./vision";

export type Renderer = ReturnType<typeof createPuzzleRenderer>;
export type Scene = {
  width: number;
  height: number;
  ratio: number;
  fill: boolean;
  zoom: number;
  range: Range;
  model?: Model;
  modelView?: ModelView;
  moves: TimedMove[];
  markers: Marker[];
  notes: Note[];
  scan?: Scan;
  tr: Translate;
  showModel: boolean;
  showPanel: boolean;
  auto: boolean;
  complete: boolean;
  pendingStart?: boolean;
  analysis?: Analysis;
  panel?: Point;
  replay?: Replay;
  finish?: Finish;
};
const overlayScale = ({ width, height }: Scene) => Math.min(width / 680, height / 720);
const panelHeight = 234;
export function framing(scene: Scene) {
  const { ratio, fill, zoom } = scene;
  const width = scene.replay?.video.w ?? scene.width,
    height = scene.replay?.video.h ?? scene.height;
  const h = (fill ? Math.max : Math.min)(height, width / ratio) * zoom,
    w = h * ratio;
  return { x: (width - w) / 2, y: (height - h) / 2, w, h };
}

export function clipFootage(c: CanvasRenderingContext2D, scene: Scene) {
  if (!scene.replay) return;
  const { x, y, w, h } = scene.replay.video;
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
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
  const scale = overlayScale(scene);
  const cardWidth = showModel && (model || scan?.size) ? 492 : 306;
  const right = width / scale - 26 - cardWidth,
    bottom = height / scale - 26 - panelHeight;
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
      const dy = Math.min(bottom, p.y + panelHeight) - Math.max(top, p.y);
      if (dx > 0 && dy > 0) overlap[i] += dx * dy;
    }
  }
  return positions[overlap.indexOf(Math.min(...overlap))];
}

export function prepareFinish(scene: Scene) {
  if (!scene.complete || scene.pendingStart || !scene.analysis?.complete) return;
  // Stay inside the footage, clear of the caption row, timer and 3D rail.
  const scale = overlayScale(scene);
  const sw = (scene.replay?.video.w ?? scene.width) / scale;
  const sh = (scene.replay?.video.h ?? scene.height) / scale;
  const panel = !scene.replay && scene.showPanel ? scene.panel ?? panelPosition(scene) : undefined;
  const top = panel && panel.y < sh / 2 ? panel.y + panelHeight + 14 : 98;
  const bottom = panel && panel.y >= sh / 2 ? panel.y - 14 : sh - 26;
  const w = Math.min(sw - 52, Math.max(960, sw * 0.75));
  const h = Math.min(bottom - top, Math.max(348, Math.min(590, sh * 0.52)));
  return layoutFinish(scene.analysis, { x: sw - 26 - w, y: bottom - h, w, h });
}

export function atTime(scene: Scene, time: number) {
  const { range, moves, markers, notes, tr } = scene;
  const elapsed = scene.pendingStart ? 0 : Math.max(0, Math.min(time, range.end) - range.start);
  const index = moves.filter((m) => m.time <= time).length;
  const last = moves[index - 1]?.time ?? (moves[0]?.time < range.start ? range.inspection : range.start);
  // Timestamps mark completed turns. Leave the easing to the 3D model and
  // never start a layer turn during inspection, even just after a regrip.
  const next = moves[index];
  let fraction = 0;
  if (next) {
    const rotation = isRotation(next.move);
    const duration = rotation ? 0.24 : /2'?$/.test(next.move) ? 0.2 : 0.14;
    const from = Math.max(last, rotation ? range.inspection : range.start, next.time - duration);
    if (time > from) fraction = (time - from) / (next.time - from);
  }
  const marker = markers.filter((m) => m.time <= time).at(-1);
  const label = scene.pendingStart
    ? tr("观察 · 起手待定", "Inspection · Start unknown")
    : time < range.start
      ? stageLabel("inspection", tr)
      : time >= range.end
        ? scene.complete
          ? stageLabel("finish", tr)
          : tr("计时结束", "Timer stopped")
        : marker?.stage === "finish"
          ? tr("等待停表", "Awaiting stop")
          : marker
            ? (marker.estimated ? "≈ " : "") + stageLabel(marker.stage, tr)
            : stageLabel("solve", tr);
  const note = notes.filter((n) => n.time <= time && time < n.time + 3).at(-1)?.text;
  const phase = marker?.stage === "finish" ? undefined : phaseAt(scene.analysis, time);
  return { time, label, elapsed, index, fraction, note, last, phase };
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
  const moment = atTime(scene, time);
  const { label, elapsed, index, fraction, note, phase } = moment;
  const replay = scene.replay;
  if (replay) {
    c.save();
    clipFootage(c, scene);
    draw(x, y, w, h);
    c.restore();
    if (scene.showPanel) paintReplay(c, scene, replay, moment, renderer);
  } else draw(x, y, w, h);
  const scale = overlayScale(scene);
  c.save();
  c.scale(scale, scale);
  const sw = (replay?.video.w ?? width) / scale;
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
  if (scene.finish) paintFinish(c, scene.finish, time, tr);
  if (!replay && scene.showPanel) {
    const panel = scene.panel ?? panelPosition(scene);
    c.translate(panel.x, panel.y);
    const gap = !!model && !scene.complete && time > (moves.at(-1)?.time ?? scene.range.start) + 0.65;
    const unavailable = scene.auto && !!model && !scene.complete && time > scene.range.start;
    const live = unavailable || !model;
    const show = scene.showModel && (!!model || !!scan?.size);
    bg(0, 0, show ? 492 : 306, panelHeight);
    text("CUBING PRO", 22, 33, 18, "#78e5ee", 180, 800);
    text(label, 22, 69, 25, "#fff", phase?.tps != null ? 139 : 249);
    if (phase?.tps != null) {
      c.textAlign = "right";
      const approximate = phase.marker.estimated || (!scene.complete && phase === scene.analysis?.phases.at(-1));
      text(`${approximate ? "≈ " : ""}${phase.tps.toFixed(2)} TPS`, 276, 68, 20, "#53eef6", 106);
      c.textAlign = "left";
    }
    text(scene.pendingStart ? "—" : elapsed.toFixed(2), 20, 133, 60, "#fff", 246, 750);
    const count = turnCount(moves.slice(0, index));
    const stats = unavailable
      ? model.kind === "cube"
        ? tr("全程核验未通过", "Sequence unverified")
        : tr("无法识别", "Unable to recognize")
      : gap
        ? tr("记录不全", "Incomplete · review")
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
        py = 106;
      let caption = scene.auto ? tr("已核验", "Verified") : tr("录入解法", "Entered moves");
      if (live) {
        caption = !model ? tr("待确认打乱", "Choose scramble") : tr("未核验", "Unverified");
        c.textAlign = "center";
        text("—", px, py, 38, "#8195b0", 150);
        c.textAlign = "left";
      } else if (model) {
        const progress = cubeProgress(model, moves.length, moment);
        paintCube(c, model, renderer, px, py, 204, progress, scene.modelView?.(time, progress));
        // Calibration can confirm the state, but never replace the mesh with
        // measured polygons or snap a partly rotated layer back into place.
        const observed = !fraction && !gap && scan?.size && time >= scene.range.inspection
          ? nearest(scan.samples, time)?.faces
          : undefined;
        if (observed?.length && calibrate(model.size, facelets(model, model.turns.length - moves.length + index), observed))
          caption = !index
            ? tr("初态与画面匹配", "Initial state matched")
            : scene.auto
              ? tr("已核验 · 状态相符", "Verified · Matched")
              : tr("录入解法 · 状态相符", "Entered · Matched");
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

// Preview-only layer. No cube, pose or scramble is required to see a hand.
export function drawHands(
  c: CanvasRenderingContext2D,
  scene: Scene,
  sample: Observation,
  skeleton: boolean,
  tracks: boolean,
) {
  if (!scene.scan || !sample.hands?.length || !(skeleton || tracks)) return;
  const { samples, width, height } = scene.scan;
  const { x, y, w, h } = scanFrame(scene);
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.translate(x, y);
  c.scale(w / width, h / height);
  const px = Math.max(0.85, (1.5 * width) / w);
  c.lineCap = "round";
  c.lineJoin = "round";
  const firstId = Math.min(...sample.hands.map(h => h.id));
  for (const hand of sample.hands) {
    const colour = (hand.id === firstId) === (firstId % 2 === 1) ? "#66eaff" : "#ff91d0";
    if (tracks) {
      c.strokeStyle = colour;
      c.lineWidth = 2.4 * px;
      c.beginPath();
      let previous = sample;
      for (let k = 1; k <= 6; k++) {
        const prior = nearest(samples, sample.time - k * 0.02);
        const points = prior?.hands?.find((v) => v.id === hand.id)?.points;
        const from = previous.hands?.find((v) => v.id === hand.id)?.points;
        if (!prior || !points || !from || previous.time - prior.time > 0.055) break;
        for (const tip of fingertips) {
          c.moveTo(from[tip].x, from[tip].y);
          c.lineTo(points[tip].x, points[tip].y);
        }
        previous = prior;
      }
      c.stroke();
    }
    if (skeleton) {
      const trace = (indices: number[]) => {
        const start = hand.points[indices[0]];
        c.moveTo(start.x, start.y);
        for (const i of indices.slice(1)) c.lineTo(hand.points[i].x, hand.points[i].y);
      };
      c.beginPath();
      trace([0, 1, 2, 3, 4]);
      trace([0, 5, 9, 13, 17, 0]);
      for (const tip of fingertips.slice(1)) trace([tip - 3, tip - 2, tip - 1, tip]);
      c.strokeStyle = "#09192bd9";
      c.lineWidth = 4.2 * px;
      c.stroke();
      c.strokeStyle = colour;
      c.lineWidth = 2.2 * px;
      c.stroke();
      const wrist = hand.points[0];
      c.font = `bold ${13 * px}px system-ui`;
      c.fillStyle = colour;
      c.strokeStyle = "#09192b";
      c.lineWidth = 3.5 * px;
      const id = `H${hand.id}`;
      const u = Math.max(2 * px, Math.min(width - c.measureText(id).width - 2 * px, wrist.x + 6 * px));
      const v = Math.max(15 * px, Math.min(height - 3 * px, wrist.y - 8 * px));
      c.strokeText(id, u, v);
      c.fillText(id, u, v);
    }
    c.strokeStyle = "#09192b";
    c.lineWidth = 1.2 * px;
    for (const [i, p] of hand.points.entries()) {
      const tip = fingertips.includes(i);
      if (!skeleton && !tip) continue;
      const touch = sample.contacts?.some((v) => v.hand === hand.id && v.tip === i);
      c.fillStyle = touch ? "#ffe968" : tip || !i ? colour : "#fff";
      c.beginPath();
      c.arc(p.x, p.y, (touch ? 5 : tip || !i ? 3.6 : 2.5) * px, 0, 2 * Math.PI);
      c.fill();
      c.stroke();
    }
  }
  c.restore();
}

// Preview only. Project the covered sticker itself, not the hand bounding box.
export function drawOcclusion(c: CanvasRenderingContext2D, scene: Scene, sample?: Observation) {
  const { faces } = previewGrids(sample);
  if (!scene.scan?.size || !faces.some((f) => f.occluded?.length)) return;
  const { x, y, w, h } = scanFrame(scene);
  const { width, height, size } = scene.scan;
  c.save();
  c.lineJoin = "round";
  c.fillStyle = "rgba(240, 15, 47, 0.38)";
  c.beginPath();
  for (const face of faces) {
    for (const cell of face.occluded ?? []) {
      for (let i = 0; i < 4; i++) {
        const du = i === 1 || i === 2 ? 0.45 : -0.45;
        const p = stickerPoint(face, size, cell, du, i < 2 ? -0.45 : 0.45);
        const u = x + (p.x * w) / width,
          v = y + (p.y * h) / height;
        if (!i) c.moveTo(u, v);
        else c.lineTo(u, v);
      }
      c.closePath();
    }
  }
  c.fill();
  c.strokeStyle = "#fff";
  c.lineWidth = 5;
  c.stroke();
  c.strokeStyle = "#ed1138";
  c.lineWidth = 3;
  c.stroke();
  c.restore();
}

export function drawGuide(c: CanvasRenderingContext2D, scene: Scene, sample: Observation | undefined) {
  if (!scene.scan) return;
  const { x, y, w, h } = scanFrame(scene),
    { width, height } = scene.scan;
  const { faces: grids, partial } = previewGrids(sample);
  const faces = !partial && grids[0]?.quality >= 0.56 ? grids.map((f) => f.corners) : [];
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
  for (const face of faces) {
    c.beginPath();
    for (const p of face) {
      const u = x + (p.x * w) / width,
        v = y + (p.y * h) / height;
      c.lineTo(u, v);
      c.fillRect(u - 5, v - 5, 10, 10);
    }
    c.closePath();
    c.stroke();
  }
  if (partial || faces.length) {
    const n = scene.scan.size;
    c.lineWidth = 1.6;
    c.strokeStyle = "#0c203a";
    for (const f of grids)
      for (const [i, colour] of f.cells.entries()) {
        if (colour < 0) continue;
        const p = stickerPoint(f, n, i);
        c.beginPath();
        c.arc(x + (p.x * w) / width, y + (p.y * h) / height, 3.4, 0, 2 * Math.PI);
        c.fillStyle = ["#ff3232", "#fff", "#35e37e", "#ff9014", "#ffdf27", "#369bff"][colour];
        c.fill();
        c.stroke();
      }
  }
  if (sample && (partial || faces.length || sample.stroke)) {
    c.strokeStyle = sample.stroke ? "#6fe8ff" : "#ffe968";
    c.lineWidth = 3;
    for (const p of sample.stroke ? [sample.stroke] : sample.contacts ?? []) {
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
  const title = scene.replay?.pages ?? [];
  const grip = scene.replay?.setup ? ` · ${scene.tr("起始摆放", "Initial grip")} ${scene.replay.setup}` : "";
  const offset = title.length * pageSeconds * 1000;
  const intro = title.map((lines, i) =>
    `${i + 1}\n${stamp(i * pageSeconds * 1000)} --> ${stamp((i + 1) * pageSeconds * 1000)}\n${scene.tr("打乱", "Scramble")}${grip}\n${lines.join("\n")}\n`,
  );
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
  const footage = sorted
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
          ? (scene.pendingStart ? `${label} · ` : "") + scene.tr("无法识别", "Unrecognized")
          : label,
        move && move.time + 0.65 > t && t < scene.range.end ? move.move : "",
        note,
      ]
        .filter(Boolean)
        .join(" · ");
      return `${title.length + i + 1}\n${stamp(ms + offset)} --> ${stamp(sorted[i + 1] + offset)}\n${content}\n`;
    });
  return [...intro, ...footage].join("\n");
}
