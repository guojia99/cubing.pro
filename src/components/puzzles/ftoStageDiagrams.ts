import { ftoEifStickerState, type FtoEifStickerState } from "@/vendor/puzzle-drawing/shared/src/fto_notation";

type Sticker = keyof FtoEifStickerState;
const gray = "#808080";
const yellow = "#ffed00";
const green = "#00b050";

function diagram(viewBox: string, content: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" stroke="#191919" stroke-width="0.8" stroke-linejoin="round" fill="${gray}">${content}</svg>`;
}

/** Top view, front corner pointing down. The outer tips are side centers,
 * and the two triangles immediately inside each tip share a corner. */
export function renderFtoLp(setup: string): string {
  const state = ftoEifStickerState(setup);
  const triangle = (id: Sticker, points: string) =>
    `<polygon data-sticker="${id}" fill="${state[id] === "u" ? yellow : gray}" points="${points}"/>`;
  // Sticker order in each sector runs from the central hexagon out to the tip.
  const sectors = [
    ["u8", "u4", "u9", "r1", "r3"], // front
    ["u6", "u7", "u5", "l1", "l3"], // upper left
    ["u3", "u2", "u1", "b9", "b7"], // upper right
  ] as const;
  return diagram("-47 -28 94 82", sectors.map(([center, edge, corner, side, tip], i) => `
    <g transform="rotate(${i * 120})">
      <path d="M-10 17.32V34.64L0 26Z M10 17.32V34.64L0 26Z
        M10 34.64L10 17.32 20 0 35 -8.66Z"/>
      <path d="M10 17.32L22.5 12.99 20 0" fill="none"/>
      ${triangle(center, "0,0 -10,17.32 10,17.32")}
      ${triangle(edge, "0,0 10,17.32 20,0")}
      ${triangle(corner, "-10,17.32 10,17.32 0,26")}
      ${triangle(side, "-10,34.64 10,34.64 0,26")}
      ${triangle(tip, "-10,34.64 10,34.64 0,51.96")}
    </g>`).join(""));
}

/** Two center hexagons only, clockwise from 12 o'clock in the training grip. */
export function renderFtoL2c(setup: string): string {
  const state = ftoEifStickerState(setup);
  const vertices = ["0,-20", "17.32,-10", "17.32,10", "0,20", "-17.32,10", "-17.32,-10"];
  const wedges = [3, 4, 8, 7, 6, 2] as const;
  return diagram("-19 -22 38 88", (["u", "r"] as const).map((face, i) => {
    const pieces = wedges.map((n, j) => {
      const id = `${face}${n}` as const;
      const fill = state[id] === "r" ? green : gray;
      return `<polygon data-sticker="${id}" fill="${fill}" points="0,0 ${vertices[j]} ${vertices[(j + 1) % 6]}"/>`;
    });
    // The three already solved wedges read as one solid half of the lower center.
    if (face === "r" && state.r7 === "r" && state.r6 === "r" && state.r2 === "r") {
      pieces.splice(3, 3, `<polygon fill="${green}" stroke="none" points="0,20 -17.32,10 -17.32,-10 0,-20"/>`);
    }
    return `<g transform="translate(0 ${i * 44})">${pieces.join("")}</g>`;
  }).join(""));
}
