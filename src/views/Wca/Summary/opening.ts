import { CubesCn } from "@/components/CubeIcon/cube";
import { formatRoundName } from "@/i18n/messages/domain";
import type { SummaryEvent } from "@/services/cubing-pro/wca/summary";
import { formatRankingResult } from "../CustomRanking/ranking";
import type { Story } from "./charts";
import { maxOpeningSeconds } from "./settings";
import { drawCube, plainCube, prepareCube } from "./cube";
import { drawSkewb, prepareSkewb } from "./skewb";
import type { Puzzle } from "./puzzleModel";
import { normalizeTurns, prepareClock, preparePolyhedron, prepareSquare1 } from "./specialPuzzles";
import { box, clamp, ink, muted, text, type Context } from "./draw";

const diagrams: Record<string, string> = { clock: "clkwca", minx: "mgmo", pyram: "pyrm", sq1: "sq1" };
export type Opening = {
  event: SummaryEvent;
  group?: string;
  moves?: string;
  candidate: boolean;
  selected: boolean;
  cube?: Puzzle;
  diagram?: string;
  frames?: HTMLImageElement[];
};

// A unique ordinary scramble is preferable to guessing a competitor's group.
// Keep the most played events first within each category.
export function chooseOpening(events: SummaryEvent[], requested: string | null, group: string | null, webGL = true): Opening | undefined {
  const choices = events.filter((e) => e.source);
  const event = choices.find((e) => e.event_id === requested) ??
    choices.find((e) => e.source?.scrambles.length === 1 && !isMulti(e.event_id)) ??
    choices.find((e) => e.source?.scrambles.length) ?? choices[0];
  if (!event) return;
  const list = event.source!.scrambles;
  const selected = event.event_id === requested && list.some((s) => s.group === group);
  const match = (selected && list.find((s) => s.group === group)) || list[0];
  const opening: Opening = { event, ...match, selected, candidate: list.length > 1 };
  if (match?.moves.trim()) {
    try {
      const { event_id: id } = event, { moves } = match;
      if (id === "skewb") opening.cube = prepareSkewb(moves);
      else if (/^([2-7])\1\1/.test(id)) opening.cube = prepareCube(Number(id[0]), moves);
      else if (id === "pyram" || id === "minx" || id === "sq1" || id === "clock") {
        const puzzle = id === "clock" ? prepareClock(moves) : id === "sq1" ? prepareSquare1(moves) : preparePolyhedron(id, moves);
        if (webGL) opening.cube = puzzle;
        else opening.diagram = diagrams[id];
      }
    } catch { /* Keep the original notation visible when a legacy move is unsupported. */ }
  }
  return opening;
}
export function isMulti(id: string) { return id === "333mbf" || id === "333mbo"; }
export function hasDiagrams(o?: Opening) { return !!o?.diagram; }

// Without WebGL2 use the site's installed csTimer diagrams. Rendering
// every prefix once means a reverse seek and a forward encode agree exactly.
export async function diagramFrames(opening: Opening) {
  const { default: timer } = await import("cstimer_module");
  const id = opening.event.event_id;
  const tokens = normalizeTurns(opening.moves!).match(/\([^)]*\)|\/|[^\s(/]+/g)!;
  return Promise.all(Array.from({ length: tokens.length + 1 }, async (_, i) => {
    let prefix = tokens.slice(0, i).join(" ");
    if (id === "clock" && !prefix.includes("y2")) prefix += " y2";
    const svg = timer.getImage(prefix, opening.diagram!);
    if (!svg || svg.includes("NaN")) throw Error("Invalid puzzle diagram");
    const image = new Image();
    const source = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    try { image.src = source; await image.decode(); return image; }
    finally { URL.revokeObjectURL(source); }
  }));
}
export function openingSeconds(o?: Opening) {
  if (!o?.cube && !o?.frames) return 4;
  const rate = o.event.event_id === "clock" ? 2 : o.event.event_id === "sq1" ? 4 : o.event.event_id === "minx" ? 6 : 8;
  return Math.min(maxOpeningSeconds, Math.max(6, 2 + Math.ceil((o.cube?.turns.length ?? o.frames!.length - 1) / rate)));
}
export function openingCopy({ opening: o, label, locale }: Story) {
  if (!o) return;
  const { event, group, candidate, selected } = o;
  const source = event.source!;
  const result = `${CubesCn(event.event_id, locale)}   ${formatRankingResult(event.best, event.event_id, "single")}`;
  const groupLabel = group ? `${label(candidate ? selected ? "chosenGroup" : "possibleGroup" : "group")} ${group}` : "";
  const origin = [formatRoundName(source.round, locale), source.attempt ? label("attempt", source.attempt) : "", groupLabel,
    isMulti(event.event_id) ? label("firstCube") : ""].filter(Boolean).join(" · ");
  const note = label(!o.moves ? "noScramble" : !o.cube && !o.frames ? "noDrawing" : "inverse");
  return { result, origin, note, source };
}

// Load Three.js only for the summary route. The existing canvas projection
// stays available on devices without WebGL2 or if the module cannot load.
let renderer: ReturnType<typeof import("./threePuzzle").createPuzzleRenderer>;
export function loadPuzzleRenderer(ready: (webGL: boolean) => void) {
  let active = true;
  import("./threePuzzle").then(({ createPuzzleRenderer }) => {
    if (active) renderer = createPuzzleRenderer(ready);
  }).catch(() => { /* Keep the canvas fallback. */ }).finally(() => { if (active) ready(!!renderer); });
  return () => {
    active = false;
    renderer?.dispose(); renderer = undefined;
  };
}

export function drawOpening(c: Context, o: Opening | undefined, x: number, y: number, scale: number, seconds: number) {
  const k = clamp((seconds - 1) / (openingSeconds(o) - 2));
  drawOpeningFrame(c, o, x, y, scale, k, seconds);
}

// A film has one timeline. The interactive cover can orbit a fixed turn.
export function drawOpeningFrame(c: Context, o: Opening | undefined, x: number, y: number, scale: number, k: number, seconds: number) {
  if (!o || o.cube) {
    const puzzle = o?.cube ?? plainCube;
    if (renderer?.draw(c, puzzle, x, y, scale, k, seconds)) return;
    if (puzzle.kind === "skewb") return drawSkewb(c, puzzle, x, y, scale, k, seconds);
    if (puzzle.kind === "cube") return drawCube(c, puzzle, x, y, scale, k, seconds);
  }
  if (!o) return;
  if (o.frames) {
    const image = o.frames[Math.round((1 - k) * (o.frames.length - 1))];
    const ratio = scale * Math.min(340 / image.naturalWidth, 214 / image.naturalHeight);
    const w = image.naturalWidth * ratio, h = image.naturalHeight * ratio;
    c.drawImage(image, x - w / 2, y - h / 2, w, h);
  } else {
    // A missing or unsupported set must never be replaced by a made-up cube.
    c.save(); c.translate(x, y); c.scale(scale, scale);
    box(c, -121, -77, 242, 154, 20, "#fffefa");
    text(c, o.event.event_id.toUpperCase(), 0, -39, 20, muted, 600, "center");
    text(c, formatRankingResult(o.event.best, o.event.event_id, "single"), 0, 14, 50, ink, 700, "center", 216);
    c.restore();
  }
}
