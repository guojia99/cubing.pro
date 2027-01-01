import type { Box, Pixels } from "./vision";

// A landscape recording is sometimes embedded in a portrait title card.
// Look for a *continuous*, full-width picture between two mostly black
// margins. A row of text in either margin must not extend the picture.
export function pictureBand({ data, width, height }: Pixels) {
  let start = 0, longest = 0, top = 0, black = 0;
  for (let y = 0; y < height; y++) {
    let lit = 0;
    for (let p = 4 * y * width; p < 4 * (y + 1) * width; p += 4) {
      if (Math.max(data[p], data[p + 1], data[p + 2]) >= 28) lit++;
    }
    if (lit < width * 0.04) black++;
    if (lit < width * 0.55) start = y + 1;
    else if (y + 1 - start > longest) {
      top = start;
      longest = y + 1 - start;
    }
  }
  if (longest < height * 0.22 || top < height * 0.1 || top + longest > height * 0.9 ||
      black < (height - longest) * 0.6) return;
  return { top, bottom: top + longest };
}

export function stableBand(bands: ReturnType<typeof pictureBand>[], height: number): Box | undefined {
  // Require the same edges across the recording, not merely a dark scene.
  const valid = bands.filter(b => b != null);
  const median = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1];
  const top = median(valid.map(b => b.top)), bottom = median(valid.map(b => b.bottom));
  const matching = valid.filter(b => Math.abs(b.top - top) <= 2 && Math.abs(b.bottom - bottom) <= 2);
  if (matching.length < Math.max(3, bands.length * 0.7)) return;
  // Keep an even extent for the video decoder's chroma planes.
  return { x: 0, y: top / height, w: 1, h: (2 * Math.floor((bottom - top) / 2)) / height };
}
