import { gripContact, type Hand } from "./hands";
import { tintedWhite, type WhiteAnchor } from "./whiteFace";
import type { Box, Pixels } from "./vision";

type Location = { box: Box; side: number; partial?: boolean };

// A hand can hide all but the top row for several frames. Follow a dense
// group of current sticker pixels at the measured scale, not the largest
// remaining coloured rectangle. Never propagate sticker identities.
function visiblePart(frame: Pixels, labels: Int8Array, last: Box, side: number) {
  const { width, height, data } = frame;
  const cx = last.x + last.w / 2, cy = last.y + last.h / 2;
  const step = Math.max(4, Math.round(side / 13));
  const x0 = Math.max(0, Math.floor(cx - side * 1.32)), y0 = Math.max(0, Math.floor(cy - side * 1.32));
  const x1 = Math.min(width, Math.ceil(cx + side * 1.32)), y1 = Math.min(height, Math.ceil(cy + side * 1.32));
  const cols = Math.ceil((x1 - x0) / step) + 2, rows = Math.ceil((y1 - y0) / step) + 2;
  const bins = new Uint16Array(cols * rows);
  const inside = new Uint32Array(6);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const k = y * width + x, c = labels[k];
    if (c < 0 && !(c === tintedWhite && data[4*k + 1] >= 160)) continue;
    if (c === 3 && data[4*k + 2] > data[4*k] * 0.32) continue;
    if (x >= last.x && y >= last.y && x < last.x + last.w && y < last.y + last.h) inside[c < 0 ? 1 : c]++;
    bins[(1 + Math.floor((y - y0) / step)) * cols + 1 + Math.floor((x - x0) / step)]++;
  }
  const area = side * side, minimum = step * step * 0.34;
  let best: Box | undefined, score = 0;
  for (let i = 0; i < bins.length; i++) {
    if (bins[i] < minimum) continue;
    let l = cols, r = 0, t = rows, b = 0, count = 0, sx = 0, sy = 0;
    const stack = [i];
    while (stack.length) {
      const k = stack.pop()!;
      if (bins[k] < minimum) continue;
      const u = k % cols, v = Math.floor(k / cols);
      count += bins[k]; sx += u * bins[k]; sy += v * bins[k]; bins[k] = 0;
      l = Math.min(l, u); r = Math.max(r, u); t = Math.min(t, v); b = Math.max(b, v);
      for (const d of [-cols, 0, cols]) for (let j = k+d-1; j <= k+d+1; j++) if (bins[j] >= minimum) stack.push(j);
    }
    // Reject a wall or a table before clipping the component to the cube.
    if (count < area * 0.12 || count > area * 2.5) continue;
    // A slim link to a timer or sleeve can extend the bounding rectangle.
    // Discard tails more than a projected half-diagonal from the mass.
    const radius = 0.86 * side / step;
    l = Math.max(l, Math.round(sx / count - radius)); r = Math.min(r, Math.round(sx / count + radius));
    t = Math.max(t, Math.round(sy / count - radius)); b = Math.min(b, Math.round(sy / count + radius));
    const x = x0 + (l - 1) * step, y = y0 + (t - 1) * step, w = (r - l + 1) * step, h = (b - t + 1) * step;
    const distance = Math.hypot(x + w / 2 - cx, y + h / 2 - cy) / side;
    if (distance > 0.85 || Math.max(w, h) < 0.54 * side) continue;
    const rank = count / (1 + 4 * distance ** 2);
    if (rank > score) { best = { x, y, w, h }; score = rank; }
  }
  if (best) return { box: best, partial: false };
  // Split islands under a crossing finger can support the old *location*
  // briefly. They cannot refresh its timestamp or support a grid fit.
  if (inside.filter(count => count >= area * 0.025).length >= 3 && inside.reduce((a, b) => a + b) >= area * 0.16)
    return { box: last, partial: true };
}

// Only complete the *bounds*. Project the last centre into the range that
// contains this frame's visible stickers, preserving a clipped lower edge
// during pickup without lagging behind a fully visible moving cube.
function bounds(start: number, span: number, center: number, size: number, limit: number) {
  size = Math.min(limit, Math.max(span, Math.round(size)));
  const pos = Math.max(start + span - size, Math.min(start, Math.round(center - size / 2)));
  return [Math.min(limit - size, Math.max(0, pos)), size];
}

export function closeTracker() {
  let last: { time: number; box: Box; side: number; anchor: Box } | undefined;
  return (frame: Pixels, time: number, labels: Int8Array, anchor?: WhiteAnchor, hands?: Hand[]): Location | undefined => {
    if (anchor) {
      last = { time, box: anchor.box, side: anchor.side, anchor: anchor.box };
      return last;
    }
    if (!last || time <= last.time || time - last.time > 0.12) {
      last = undefined;
      return;
    }
    const { box, side } = last;
    const visible = visiblePart(frame, labels, box, side);
    if (!visible) return;
    if (visible.partial) return { box, side, partial: true };
    const part = visible.box;
    const pitch = Math.max(side, Math.max(part.w, part.h) / 1.45);
    const [x, w] = bounds(part.x, part.w, box.x + box.w / 2, Math.max(pitch, last.anchor.w, box.w * 0.94), frame.width);
    const [y, h] = bounds(part.y, part.h, box.y + box.h / 2, Math.max(pitch, last.anchor.h, box.h * 0.94), frame.height);
    const measured = { x, y, w, h };
    if (hands?.length && !hands.some(hand => gripContact(hand, measured)) &&
        (Math.min(part.w, part.h) < side * 0.65 || Math.hypot(x - box.x, y - box.y) > side * 0.5)) return;
    last = { ...last, time, box: measured };
    return { box: measured, side: pitch };
  };
}
