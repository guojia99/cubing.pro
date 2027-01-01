import { Quaternion } from "three/src/math/Quaternion.js";
import type { ViewKey } from "./inspectionView";
import { validRegion, type Box } from "./vision";
import { cubeSize, events, type Range, type TimedMove } from "./recognition";
import { prepareModel, stages, tokens, type Marker, type Note } from "./stages";

export { events } from "./recognition";
export const byTime = (a: { time: number }, b: { time: number }) => a.time - b.time;
export const isRotation = (move: string) => /^[xyz](?:2'?|')?$/.test(move);
export const replayPositions = ["auto", "bottom", "right"] as const;
export type ReplayPosition = (typeof replayPositions)[number];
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

// Source seconds followed by the orientation in the original scramble
// frame. Saving these, not screen coordinates, makes re-framing lossless.
type Attitude = [number, number, number, number, number];
const maxKeys = 10000;
export function packViews(keys?: ViewKey[]): Attitude[] | undefined {
  if (!keys?.length) return;
  const count = Math.min(keys.length, maxKeys);
  const round = (v: number) => Math.round(v * 1e6) / 1e6;
  return Array.from({ length: count }, (_, i) => {
    const { time, view: q } = keys[Math.round((i * (keys.length - 1)) / Math.max(1, count - 1))];
    return [time, round(q.x), round(q.y), round(q.z), round(q.w)];
  });
}
export function unpackViews(attitude?: Attitude[]): ViewKey[] | undefined {
  return attitude?.map(([time, x, y, z, w]) => ({ time, view: new Quaternion(x, y, z, w).normalize() }));
}

// A null list means the corresponding values will be inferred from the video.
// Keep the original media and pixel data out of downloadable project files.
export type Project = {
  version: 1;
  event: string;
  scramble: string;
  // Rotation from the original scramble to the initial filmed attitude.
  setup?: string;
  attitude?: Attitude[];
  range: Range;
  // Older projects recorded explicit timing and did not need this flag.
  pendingStart?: boolean;
  moves: TimedMove[] | null;
  markers: Marker[] | null;
  notes: Note[];
  view: {
    region?: Box;
    shape: string;
    zoom: number;
    fill: boolean;
    showModel: boolean;
    showPanel: boolean;
    showFinish?: boolean;
    replayPosition?: ReplayPosition;
  };
};
export function readProject(text: string, duration: number): Project {
  const data: Project = JSON.parse(text);
  const { version, event, range, view } = data;
  if (typeof data.scramble !== "string") throw Error("Invalid scramble");
  const scramble = data.scramble.replace(/[’′]/g, "'").trim();
  if (version !== 1 || !events.includes(event) || scramble.length > 12000) throw Error("Invalid project");
  const { inspection, start, execution, end } = range;
  if (
    (data.pendingStart !== undefined && typeof data.pendingStart !== "boolean") ||
    ![inspection, start, end].every(Number.isFinite) ||
    (execution !== undefined && (!Number.isFinite(execution) || execution <= start || execution >= end)) ||
    inspection < 0 ||
    inspection > start ||
    start >= end ||
    end > duration + 0.001
  )
    throw Error("Invalid interval");
  if (
    !["original", "landscape", "portrait"].includes(view.shape) ||
    (view.showFinish !== undefined && typeof view.showFinish !== "boolean") ||
    (view.replayPosition !== undefined && !replayPositions.includes(view.replayPosition)) ||
    !Number.isFinite(view.zoom) ||
    view.zoom < 1 ||
    view.zoom > 2 ||
    ![view.fill, view.showPanel, view.showModel].every((v) => typeof v === "boolean")
  )
    throw Error("Invalid framing");
  if (view.region !== undefined && !validRegion(view.region)) throw Error("Invalid detection region");
  const moves = data.moves === null ? null : parseMoves(event, data.moves, range);
  const { setup, attitude } = data;
  if (attitude !== undefined) {
    if (
      !moves?.length ||
      cubeSize(event) !== 3 ||
      !Array.isArray(attitude) ||
      !attitude.length ||
      attitude.length > maxKeys
    )
      throw Error("Invalid attitude");
    let last = -Infinity;
    for (const key of attitude) {
      if (
        !Array.isArray(key) ||
        key.length !== 5 ||
        !key.every(Number.isFinite) ||
        key[0] < inspection ||
        key[0] > end ||
        key[0] <= last ||
        Math.abs(Math.hypot(...key.slice(1)) - 1) > 0.00001
      )
        throw Error("Invalid attitude key");
      last = key[0];
    }
  }
  if (
    setup !== undefined &&
    (typeof setup !== "string" ||
      !moves?.length ||
      cubeSize(event) !== 3 ||
      !/^[xyz](?:2|')?(?: [xyz](?:2|')?)?$/.test(setup))
  )
    throw Error("Invalid starting grip");
  if (scramble) prepareModel(event, setup ? `${scramble} ${setup}` : scramble, moves ?? []);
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
  return {
    version,
    event,
    scramble,
    ...(setup && { setup }),
    ...(attitude && { attitude }),
    range: { inspection, start, ...(execution !== undefined && { execution }), end },
    ...(data.pendingStart !== undefined && { pendingStart: data.pendingStart }),
    view,
    moves,
    markers,
    notes,
  };
}
