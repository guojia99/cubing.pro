import { validRegion, type Box } from "./vision";
import { cubeSize, type Range, type TimedMove } from "./recognition";
import { prepareModel, stages, tokens, type Marker, type Note } from "./stages";

export const events = [
  "222",
  "333",
  "444",
  "555",
  "666",
  "777",
  "333oh",
  "333bf",
  "444bf",
  "555bf",
  "sq1",
  "pyram",
  "skewb",
  "minx",
  "fto",
  "clock",
];
export const byTime = (a: { time: number }, b: { time: number }) => a.time - b.time;
export const isRotation = (move: string) => /^[xyz](?:2'?|')?$/.test(move);
export const turnCount = (moves: TimedMove[]) => moves.filter((m) => !isRotation(m.move)).length;
export function fitsRange(event: string, { time, move }: TimedMove, range: Range) {
  const earliest = cubeSize(event) && isRotation(move) ? range.inspection : range.start;
  return Number.isFinite(time) && time >= earliest && time <= range.end;
}

export function parseMoves(event: string, entries: TimedMove[], range: Range) {
  if (!Array.isArray(entries) || entries.length > 1500) throw Error("Invalid move list");
  const sorted = [...entries].sort(byTime);
  return sorted.map((entry, i) => {
    const turns = tokens(event, entry.move);
    if (turns.length !== 1 || !fitsRange(event, entry, range) || (i && entry.time === sorted[i - 1].time))
      throw Error("Invalid timed move");
    return { time: entry.time, move: turns[0] };
  });
}

// A null list means the corresponding values will be inferred from the video.
// Keep the original media and pixel data out of downloadable project files.
export type Project = {
  version: 1;
  event: string;
  scramble: string;
  range: Range;
  moves: TimedMove[] | null;
  markers: Marker[] | null;
  notes: Note[];
  view: { region?: Box; shape: string; zoom: number; fill: boolean; showModel: boolean; showPanel: boolean };
};
export function readProject(text: string, duration: number): Project {
  const data: Project = JSON.parse(text);
  const { version, event, range, view } = data;
  if (typeof data.scramble !== "string") throw Error("Invalid scramble");
  const scramble = data.scramble.replace(/[’′]/g, "'").trim();
  if (version !== 1 || !events.includes(event) || scramble.length > 12000) throw Error("Invalid project");
  const { inspection, start, end } = range;
  if (
    ![inspection, start, end].every(Number.isFinite) ||
    inspection < 0 ||
    inspection > start ||
    start >= end ||
    end > duration + 0.001
  )
    throw Error("Invalid interval");
  if (
    !["original", "landscape", "portrait"].includes(view.shape) ||
    !Number.isFinite(view.zoom) ||
    view.zoom < 1 ||
    view.zoom > 2 ||
    ![view.fill, view.showPanel, view.showModel].every((v) => typeof v === "boolean")
  )
    throw Error("Invalid framing");
  if (view.region !== undefined && !validRegion(view.region)) throw Error("Invalid detection region");
  const moves = data.moves === null ? null : parseMoves(event, data.moves, range);
  if (scramble) prepareModel(event, scramble, moves ?? []);
  else if (moves?.length) throw Error("Missing scramble");
  const available = stages(event);
  if (data.markers !== null && (!Array.isArray(data.markers) || data.markers.length > 1500))
    throw Error("Invalid markers");
  const markers =
    data.markers
      ?.map(({ time, stage, estimated }) => {
        if (!Number.isFinite(time) || time < start || time > end || !available.includes(stage))
          throw Error("Invalid phase");
        return { time, stage, estimated: estimated === true };
      })
      .sort(byTime) ?? null;
  if (!Array.isArray(data.notes) || data.notes.length > 3000) throw Error("Invalid captions");
  const notes = data.notes
    .map(({ time, text }) => {
      if (!Number.isFinite(time) || time < 0 || time > duration || typeof text !== "string" || text.length > 100)
        throw Error("Invalid caption");
      return { time, text: text.replace(/[\r\n]+/g, " ") };
    })
    .sort(byTime);
  return { version, event, scramble, range: { inspection, start, end }, view, moves, markers, notes };
}
