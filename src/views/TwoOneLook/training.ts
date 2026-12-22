import { simplify } from "../TwoSolver/engine/cancellation";
import { describe, matchesStructure } from "../TwoSolver/engine/structure";
import { FACES, FACE_NAMES, SOLVED, invert, isRotation, moveCount, parseMoves, type CubeModel, type State } from "../TwoSolver/engine/state";
import { METHODS, type MethodId, type SearchOptions, type Solution } from "../TwoSolver/engine/types";

export type Family = "EG" | "TCLL" | "LS";
export type Mode = "position" | "oll" | "side";
export type Settings = {
  family: Family; length: 3 | 4 | 5 | "5+"; count: 3 | 4; mode: Mode; color: string;
};
export const defaults: Settings = { family: "EG", length: 3, count: 3, mode: "oll", color: "D" };
export type Tracking = Pick<Settings, "mode" | "count">;
export type Example = {
  scramble: string; grip: string; base: string[]; color: string; frames: State[];
} & ({ method: MethodId; finish: string } | { method: null; finish: null });
export type Target = { color: string; path: number[] };
export type Round = Example & { targets: Target[]; mode: Mode };

// A cell is a spatial address (slot * 3 + face index), independent of sticker color.
export const corner = (cell: number) => Math.floor(cell / 3);
export function address(cell: number, mode: Mode) {
  const slot = FACES[corner(cell)];
  return mode === "position" ? slot : `${slot}·${slot[cell % 3]}`;
}

export function optionsFor(settings: Settings, random = Math.random): SearchOptions {
  return {
    methods: METHODS.filter(m => m.family === settings.family).map(m => m.id),
    colors: settings.color ? [settings.color] : [...FACE_NAMES],
    maxDepth: settings.length === "5+" ? (random() < 0.5 ? 5 : 6) : settings.length,
    moveSet: "ruf", timeLimitMs: 2200, maxSolutions: 180, forbidTransitionRotations: false,
  };
}

function shuffle<T>(values: T[], random: () => number) {
  for (let i = values.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}

function trace(model: CubeModel, initial: State, moves: string[]) {
  const frames = [initial];
  for (const move of moves) frames.push(model.apply(frames[frames.length - 1], move));
  return frames;
}

// Three stickers on D cover LS and twisted bases. With fewer, four corners
// of one color in the lower layer also identify a base regardless of twist.
// A partial base is only a suggestion. It still gets a usable set of targets.
export function suggestBottom(model: CubeModel, state: State) {
  const lower = model.stickers(state).slice(4);
  const candidates = [...FACE_NAMES].map(color => {
    const down = lower.filter(row => row[0] === color).length;
    const corners = lower.filter(row => row.includes(color)).length;
    return { color, down, corners };
  });
  const complete = candidates.find(c => c.down >= 3) ?? candidates.find(c => c.corners === 4);
  const best = complete ?? candidates.sort((a, b) => b.down - a.down || b.corners - a.corners)[0];
  return { color: best.color, tentative: !complete };
}

/** User moves define the entire trajectory, including rotations and cancellations.
 * The color selects which corners to follow and never changes the user's grip. */
export function freeExample(model: CubeModel, scramble: string[], base: string[], color: string) {
  const frames = trace(model, model.applySequence(SOLVED, scramble), base);
  const suggestion = suggestBottom(model, frames.at(-1)!);
  return {
    scramble: scramble.join(" "), grip: "", base, frames, method: null, finish: null,
    color: color || suggestion.color, tentative: !color && suggestion.tentative,
  };
}

/** Sample distinct bases, not the potentially many AUFs/finishes for one base.
 * The optimized execution can cancel across the boundary. Only the original
 * grip, base and finish describe the intermediate state the user will see. */
export function pickExample(model: CubeModel, scramble: string, solutions: Solution[], options: SearchOptions, random = Math.random) {
  const initial = model.applySequence(SOLVED, parseMoves(scramble));
  const candidates = new Map<string, { solution: Solution; grip: string; finish: string }>();
  for (const s of solutions) {
    if (s.baseMoves !== options.maxDepth || !options.methods.includes(s.method) || !options.colors.includes(s.color)) continue;
    if (/(?:^| )U[2']?$/.test(s.base)) continue; // A final AUF is not part of the base.
    const finish = [s.preAuf, s.algorithm, s.postAuf].filter(Boolean).join(" ");
    const tail = [s.base, finish].filter(Boolean).join(" ");
    if (s.original !== tail && !s.original.endsWith(` ${tail}`)) continue;
    const grip = s.original.slice(0, -tail.length).trim();
    const key = `${s.color}:${grip}:${s.base}`;
    if (!candidates.has(key)) candidates.set(key, { solution: s, grip, finish });
  }
  for (const { solution: s, grip, finish } of shuffle([...candidates.values()], random)) {
    const base = parseMoves(s.base), rotations = parseMoves(grip);
    if (moveCount(base) !== options.maxDepth || !rotations.every(isRotation)) continue;
    const frames = trace(model, model.applySequence(initial, rotations), base);
    const complete = (state: State) => matchesStructure(s.method, describe(model, state, s.color));
    if (!complete(frames.at(-1)!) || frames.slice(0, -1).some(complete) || !model.solved(model.applySequence(frames.at(-1)!, parseMoves(finish)))) continue;
    return { scramble, grip, base, finish, frames, method: s.method, color: s.color } satisfies Example;
  }
  return null;
}

/** Follow a physical sticker backwards from its destination. Multiple
 * corners can have the same sticker color, so match the cubie identity first. */
export function follow(frames: State[], destination: number): Target {
  const code = frames.at(-1)![corner(destination)];
  const piece = corner(code);
  const sticker = (destination % 3 - code % 3 + 3) % 3;
  const path = frames.map(state => {
    const slot = state.findIndex(v => corner(v) === piece);
    return slot * 3 + (sticker + state[slot]) % 3;
  });
  return { path, color: FACES[piece][sticker] };
}

/** In LS, the fourth opposite-color sticker finishes in the open bottom slot. */
export function stickerTracks(model: CubeModel, example: Example, mode: Mode = "oll", random = Math.random): Target[] {
  const opposite = FACE_NAMES[(FACE_NAMES.indexOf(example.color) + 3) % 6];
  return model.stickers(example.frames.at(-1)!).flatMap((colors, slot) => {
    const index = colors.indexOf(opposite);
    if (index < 0) return [];
    const face = mode === "side" ? (index + (random() < .5 ? 1 : 2)) % 3 : index;
    return [follow(example.frames, slot * 3 + face)];
  });
}

export function question(model: CubeModel, example: Example, { count, mode }: Tracking, random = Math.random): Round {
  const candidates = stickerTracks(model, example, mode, random);
  shuffle(candidates, random);
  // Prefer upper corners (including the three in LS), then moving stickers.
  // A free sequence can leave any number of the four in the lower layer.
  if (count < candidates.length) {
    const priority = ({ path }: Target) => (corner(path.at(-1)!) >= 4 ? 2 : 0) + Number(path.every(cell => cell === path[0]));
    candidates.sort((a, b) => priority(a) - priority(b));
  }
  return { ...example, mode, targets: candidates.slice(0, count) };
}

export type Picks = (number | null)[];
export function place(picks: Picks, active: number, cell: number): Picks {
  return picks.map((current, i) => {
    if (i === active) return current === cell ? null : cell;
    return current !== null && corner(current) === corner(cell) ? null : current;
  });
}

export function verdict(round: Round, picks: Picks) {
  return round.targets.map(({ path }, i) => {
    const guess = picks[i], actual = path.at(-1)!;
    if (guess == null || corner(guess) !== corner(actual)) return "wrong";
    return round.mode === "position" || actual === guess ? "correct" : "twist";
  });
}

// Representative finishes from public/two-solver/data. With the last slot
// at DFR and the incoming corner at URF these give repeatable study diagrams.
export const finishes = {
  "CLL": ["R2 U2 R U2 R2", "F R U R' U' F'", "R' F' U' F U R", "F U R U' R' F'"],
  "EG1": ["F' R F2 U2 R F'", "F R' U2 F2 R' F", "R U' R2 F R2 U' R'", "F' U2 R U2 R' U2 F"],
  "EG2": ["R2 U2 R U2 B2 R2", "R' U2 R' F2 R F2 R", "R2 F U2 F2 R2 F' R2", "F R2 F' R2 F' R U' R"],
  "LEG1": ["R' F U2 R2 F R'", "R F' R2 U2 F' R", "R' U2 F R2 F' U2 R", "R U2 R U2 R U R2"],
  "TCLL+": ["F2 R U R' U2 F", "R U' R2 F R F'", "R' F R F2 U' F", "R U' R' F' U' F"],
  "TCLL-": ["F' U2 R U' R' F2", "F R' F' R2 U R'", "F' R' F2 R U' F", "R U R' U' R U R'"],
  "LS1": ["R2 U R2 U' R2", "F' R' F2 R F", "R U2 R' U F' U2 F", "F R F2 R2 U2 R F'"],
  "LS2": ["F' U F U' R U' R'", "R U2 R' U' R U R'", "R' U R F' U F U2 R'", "F' U F U2 R' F R F'"],
  "LS3": ["R F R' F' U' R'", "R2 U R2 U R U2 R2", "R U' R' U F' U F", "R U' R' U2 F R' F' R"],
  "LS4": ["R' U2 R' U2 R", "R' F R' F' U' F R' F'", "R' F' R U R' F2 R F2", "F' R U R U' R' F R'"],
  "LS5": ["R' F2 R F2 R' F2 R", "F' R U' R' F2 R U' R'", "R' F' R U2 R U2 R' F", "R F' R U R' U2 R' F2"],
  "LS6": ["R' F R F'", "R' U' R' U R", "y' R' U' R", "R' F R2 U R' U' F'"],
  "LS7": ["R' U R2 U R2 U' R", "R2 F R F' U R U2 R2", "R U' R' F2 R U R' F", "R U R' F R U R' U' F'"],
  "LS8": ["R U R'", "F R' F' R", "R U' R' U2 F' U' F", "R' F' U' F R U R"],
  "LS9": ["R U' R' U' R U' R'", "F U2 R2 F R U' R", "R U' R' U2 R' F R F'", "R2 U' R' U R' F R2 F'"],
} satisfies Partial<Record<MethodId, string[]>>;
export type Finish = keyof typeof finishes;

export function studyExample(model: CubeModel, alg: string, method: Finish, variant = 0, auf = ""): Example {
  const base = alg.split(" ");
  const finish = finishes[method][variant];
  // Vary the solved U alignment *before* setup. This relabels upper pieces
  // without changing the shape, incoming LS corner orientation or method.
  const inverse = invert([...base, ...finish.split(" ")]);
  let offset = auf ? [auf] : [];
  let start = model.applySequence(SOLVED, [...offset, ...inverse]);
  // Some LS finishes exactly undo the selected base. A different U alignment
  // keeps the requested shape and avoids starting with a solved cube.
  if (model.solved(start)) {
    offset = auf ? [] : ["U"];
    start = model.applySequence(SOLVED, [...offset, ...inverse]);
  }
  const scramble = simplify(model, [...offset, ...inverse]).join(" ");
  return { scramble, grip: "", base, finish: [finish, ...invert(offset)].join(" "), method, color: "D", frames: trace(model, start, base) };
}
