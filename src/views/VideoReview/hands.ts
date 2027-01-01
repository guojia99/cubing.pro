import type { Box, Point } from "./vision";

// MediaPipe indices, in the same cropped analysis pixels as the face grids.
// A track is local to this scan, not anatomical handedness (mirrored videos).
export type Hand = { id: number; points: Point[]; span: number };
export const fingertips = [4, 8, 12, 16, 20];

export function nearestFingertip(hand: Hand, box: Box) {
  let gap = Infinity,
    point = hand.points[fingertips[0]];
  for (const tip of fingertips) {
    const { x, y } = hand.points[tip];
    const dx = Math.max(box.x - x, x - box.x - box.w, 0);
    const dy = Math.max(box.y - y, y - box.y - box.h, 0);
    const distance = Math.hypot(dx, dy);
    if (distance < gap) {
      point = hand.points[tip];
      gap = distance;
    }
  }
  return { point, gap };
}

// A judge can occupy one detector slot for the entire solve. Locate the
// puzzle with all the palms first, then keep the two closest to that box.
export function handsAtCube(hands: Hand[], box?: Box) {
  if (hands.length <= 2) return hands;
  if (!box) return hands.slice(0, 2);
  return hands.slice().sort((a, b) => nearestFingertip(a, box).gap - nearestFingertip(b, box).gap).slice(0, 2);
}

// Allow for the finger pad and landmark noise, but not a wrist or sleeve.
export function gripContact(hand: Hand, box: Box) {
  const side = Math.max(box.w, box.h);
  if (side < hand.span * 0.45 || side > hand.span * 2.5) return;
  const tip = nearestFingertip(hand, box);
  if (tip.gap <= Math.min(side, hand.span) * 0.18) return { hand, ...tip };
}

export const handModelUrl =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

export async function readHandModel(file: File) {
  if (file.size !== 7819105) throw Error("Invalid hand model size");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  if (hex !== "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1")
    throw Error("Unexpected hand model");
  return bytes;
}

const palm = [0, 5, 9, 13, 17];
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function palmDistance(a: Hand, b: Hand) {
  const ratio = a.span / b.span;
  if (ratio < 0.55 || ratio > 1.8) return Infinity;
  return (
    palm.reduce((sum, i) => sum + distance(a.points[i], b.points[i]), 0) / (palm.length * Math.max(a.span, b.span))
  );
}

export function handTracker(width: number, height: number) {
  let previous: Hand[] = [],
    last = -Infinity,
    id = 0;
  return (landmarks: Point[][], time: number) => {
    const hands: Hand[] = [];
    for (const raw of landmarks.slice(0, 3)) {
      if (raw.length !== 21 || raw.some(({ x, y }) => !Number.isFinite(x) || !Number.isFinite(y))) continue;
      const points = raw.map(({ x, y }) => ({ x: Math.round(x * width * 4) / 4, y: Math.round(y * height * 4) / 4 }));
      const span = Math.max(distance(points[0], points[9]), distance(points[5], points[17]));
      if (span < 8 || span > Math.hypot(width, height) * 0.8) continue;
      if (!palm.some((i) => points[i].x >= 0 && points[i].y >= 0 && points[i].x < width && points[i].y < height))
        continue;
      const hand = { id: 0, points, span: Math.round(span * 4) / 4 };
      if (!hands.some((other) => palmDistance(other, hand) < 0.18)) hands.push(hand);
    }
    // Require mutual, unambiguous nearest palms. Never carry an undetected
    // hand over a gap or use a predicted point as a measured contact.
    if (time > last && time - last <= 0.09) {
      const pairs = hands.flatMap((current) =>
        previous.map((prior) => ({ current, prior, cost: palmDistance(current, prior) })),
      );
      for (const pair of pairs) {
        if (
          pair.cost > 0.75 ||
          pairs.some(
            (p) => p !== pair && (p.current === pair.current || p.prior === pair.prior) && p.cost < pair.cost + 0.15,
          )
        )
          continue;
        pair.current.id = pair.prior.id;
      }
    }
    for (const hand of hands) if (!hand.id) hand.id = ++id;
    previous = hands;
    last = time;
    return hands;
  };
}

// Distance to the last phalanx, not the whole hand bounding rectangle.
export function fingerDistance(hand: Hand, tip: number, x: number, y: number) {
  const a = hand.points[tip - 1],
    b = hand.points[tip];
  const u = b.x - a.x,
    v = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((x - a.x) * u + (y - a.y) * v) / Math.max(1, u * u + v * v)));
  return Math.hypot(x - a.x - u * t, y - a.y - v * t) / hand.span;
}

// At most one inference in flight. Terminating a private worker also frees
// its WASM heap on cancellation, including while loading or inside detect().
export function handDetector(width: number, height: number, signal: AbortSignal, model?: Uint8Array, numHands = 2) {
  const track = handTracker(width, height);
  let worker: Worker | undefined;
  let pending: ((data?: Point[][]) => void) | undefined;
  function dispose() {
    signal.removeEventListener("abort", dispose);
    worker?.terminate();
    worker = undefined;
    pending?.();
  }
  function request(data: { pixels: ImageData; time: number } | { model?: Uint8Array; numHands: number }) {
    return new Promise<Point[][] | undefined>((resolve) => {
      if (!worker) return resolve(undefined);
      const timeout = setTimeout(dispose, "pixels" in data ? 5000 : 30000);
      pending = (result) => {
        clearTimeout(timeout);
        pending = undefined;
        resolve(result);
      };
      try {
        worker.postMessage(data);
      } catch {
        dispose();
      }
    });
  }
  signal.throwIfAborted();
  try {
    worker = new Worker("/video-review-hands.js");
    signal.addEventListener("abort", dispose, { once: true });
    worker.onerror = (event) => {
      event.preventDefault();
      dispose();
    };
    worker.onmessageerror = dispose;
    worker.onmessage = ({ data }) => (Array.isArray(data) ? pending?.(data) : dispose());
  } catch {
    dispose();
  }
  let loading = true;
  const ready = request({ model, numHands }).then(() => {
    loading = false;
  });
  return {
    async detect(pixels: ImageData, time: number) {
      if (loading) await ready;
      const points = await request({ pixels, time });
      signal.throwIfAborted();
      return points && track(points, time);
    },
    dispose,
  };
}
