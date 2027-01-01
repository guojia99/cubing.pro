import { occludedCells, previewGrids, type occlusionAlerts } from "./diagnostics";
import { frameIndex } from "./frameRate";
import { sourceBox, type Scan, type Source } from "./media";
import type { Box, Observation } from "./vision";

export type Alerts = ReturnType<typeof occlusionAlerts>;
const perPage = 20;

// Slice the actual scan, including any clear frames between positive PTS.
// Pad both sides of a short event, moving the spare context to the other side
// at a clip boundary. Long events can span pages without dropping any hits.
export function occlusionPages(scan: Scan, alerts: Alerts) {
  const times = scan.samples.map(s => s.time);
  return alerts.windows.flatMap(event => {
    const first = frameIndex(times, event.start), last = frameIndex(times, event.end);
    const count = Math.ceil((last - first + 1) / perPage);
    const span = Math.min(times.length, count * perPage);
    const start = Math.max(0, Math.min(times.length - span, Math.floor((first + last + 1 - span) / 2)));
    return Array.from({ length: count }, (_, page) => {
      const from = start + page * perPage;
      const samples = scan.samples.slice(from, Math.min(start + span, from + perPage));
      const hits = samples.filter(s => s.time >= event.start && s.time <= event.end && alerts.times.has(s.time));
      if (!hits.length) return; // A long high-fps gap can contain a whole clear page.
      const peak = hits.reduce((a, b) => occludedCells(b) > occludedCells(a) ? b : a);
      return { event, samples, peak };
    }).filter(page => page !== undefined);
  });
}

function bounds(sample: Observation): Box | undefined {
  if (sample.box?.w && sample.box.h) return sample.box;
  const points = previewGrids(sample).faces.flatMap(face => face.corners);
  if (!points.length) return;
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

// Keep the framing still during the gesture. Neighbouring detections keep a
// single bad or missing grid from moving the crop onto a hand or the table.
export function occlusionCrop(source: Pick<Source, "width" | "height">, scan: Scan, samples: Observation[]): Box {
  const area = sourceBox(source, scan.region);
  const boxes = samples.map(bounds).filter((b): b is Box => !!b && b.w > 0 && b.h > 0);
  if (!boxes.length) return area;
  const sx = area.w / scan.width, sy = area.h / scan.height;
  const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
  const cx = area.x + median(boxes.map(b => b.x + b.w / 2)) * sx;
  const cy = area.y + median(boxes.map(b => b.y + b.h / 2)) * sy;
  const side = Math.ceil(2 * median(boxes.map(b => Math.max(b.w * sx, b.h * sy))));
  const w = Math.min(area.w, side), h = Math.min(area.h, side);
  return {
    x: Math.max(area.x, Math.min(area.x + area.w - w, Math.round(cx - w / 2))),
    y: Math.max(area.y, Math.min(area.y + area.h - h, Math.round(cy - h / 2))),
    w, h,
  };
}
