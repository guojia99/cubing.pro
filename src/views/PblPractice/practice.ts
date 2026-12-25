import type { AlgClassDetail } from "@/services/cubing-pro/algs/algs";
import { playCspMoves } from "@/services/cubing-pro/algs/csp";
import { historyScope } from "@/services/cubing-pro/algs/formulaPracticeHistoryDb";
import { ClientMessageError } from "@/services/cubing-pro/clientError";
import { applySq1Scramble, invertSq1Alg, simplifySq1Alg, type Sq1State } from "@/vendor/puzzle-drawing/shared/src/sq1_notation";

export const PBL_SCOPE = ["sq1", "PBL-trainer"] as const;
export const PBL_KEY = historyScope(...PBL_SCOPE);
export const SETTINGS_KEY = `algs:formula_practice_config:${PBL_KEY}`;

// Alternating corner/edge permutations in SQ1 PBL notation, modulo AUF and
// color rotation. Only layers of matching parity combine without parity.
const EVEN = {
  "-": "01234567", Aa: "01436527", Ab: "01632547", E: "03654721", F: "01276543",
  Ga: "01476325", Gb: "01652743", Gc: "03472165", Gd: "05276341", H: "05274163",
  Ja: "01256347", Jb: "01236745", Na: "01674523", Nb: "05634127", Ra: "03216547",
  Rb: "01432765", T: "01472563", Ua: "01274365", Ub: "01254763", V: "01654327", Y: "01634725", Z: "03214765",
};
const ODD = {
  Adj: "01234765", Ba: "01436725", Bb: "03256147", Ca: "07216543", Cb: "03276541",
  Da: "03416527", Db: "01452763", Ka: "01476523", Kb: "03412765", M: "03652741",
  Oa: "07214365", Ob: "03254761", Opp: "01274563", Pa: "01276345", Pb: "01256743",
  pJ: "01236547", pN: "01634527", Q: "03614725", Sa: "03654127", Sb: "01654723", W: "03274165", X: "07654321",
};
export const LAYERS = { nP: Object.keys(EVEN), P: Object.keys(ODD) };
const LAYER_ORDERS: Record<string, string> = { ...EVEN, ...ODD };
const names = new Map(Object.entries(LAYER_ORDERS).map(([name, order]) => [order, name]));

// Use the same canonical permutation on both faces so the filter can preview
// either one independently of a particular scramble. Bottom IDs start on an
// edge (8), one piece before the first corner (9) in the PBL numbering.
export function pblLayerState(name: string): Sq1State {
  const order = Array.from(LAYER_ORDERS[name], Number);
  const pieces = applySq1Scramble("").pieces.map(piece => piece < 8
    ? order[piece]
    : 8 + (order[(piece + 7) % 8] + 1) % 8);
  return { pieces, sliceSolved: true };
}

function layerName(slots: number[], bottom: boolean) {
  // Corners occupy two consecutive slots. Number both layers starting at a
  // corner, then choose the smallest of the four possible starting corners.
  const pieces = slots.filter((piece, i) => piece !== slots[(i + 11) % 12]).map(piece => bottom ? (piece + 7) % 8 : piece);
  const orders = pieces.flatMap((piece, i) => piece % 2 ? [] : [pieces.map((_, j) => (pieces[(i + j) % 8] + 8 - piece) % 8).join("")]);
  return names.get(orders.sort()[0]);
}

export function pblName({ pieces }: Sq1State) {
  if (pieces.some((piece, i) => (i < 12) !== (piece < 8) ||
    (i % 3 === (i < 12 ? 0 : 1)) !== (piece === pieces[i + 1]))) return null;
  const top = layerName(pieces.slice(0, 12), false);
  const bottom = layerName(pieces.slice(12), true);
  return top && bottom ? `${top}/${bottom}` : null;
}

export type PblItem = {
  id: string;
  top: string;
  bottom: string;
  setName: string;
  groupName: string;
  algIdx: number;
  alg: { name: string; algs: string[]; scrambles: string[] };
};

export function pblCatalog(data: AlgClassDetail): PblItem[] {
  // Classify the actual setups. The library uses the opposite a/b convention
  // for U, S and O. A duplicated setup (M/Ba) gives M/Db in reverse.
  const setups = new Map<string, string>();
  const inverseSetups = new Map<string, string>();
  for (const set of data.sets) for (const group of set.groups) for (const item of group.algs) {
    for (const setup of item.scrambles ?? []) {
      const state = setup && playCspMoves(setup);
      const name = state && pblName(state);
      if (!name) continue;
      if (!setups.has(name)) setups.set(name, setup);
      if (name !== item.name) {
        const inverse = invertSq1Alg(setup);
        const other = playCspMoves(inverse);
        if (other && pblName(other) === item.name) inverseSetups.set(item.name, inverse);
      }
    }
  }
  const items: PblItem[] = [];
  for (const [family, layers] of Object.entries(LAYERS)) for (const top of layers) for (const bottom of layers) {
    const id = `${top}/${bottom}`;
    if (id === "-/-") continue;
    const setup = setups.get(id) ?? inverseSetups.get(id);
    // Never silently drop a user's selected IDs when an incomplete catalog loads.
    if (!setup) throw new Error(`Missing SQ1 PBL setup for ${id}`);
    items.push({ id, top, bottom, setName: "PBL", groupName: `${family}/${top}`, algIdx: items.length,
      alg: { name: id, algs: [simplifySq1Alg(invertSq1Alg(setup), "wca")], scrambles: [setup] } });
  }
  return items;
}

export type Question = { item: PblItem; scramble: string; answer: string };

export function makeQuestion(item: PblItem, scramble: string): Question {
  return { item, scramble, answer: simplifySq1Alg(invertSq1Alg(scramble), "wca") };
}

export function drawQuestion(pool: PblItem[], previous?: Question | null): Question | null {
  if (!pool.length) return null;
  const candidates = pool.length > 1 ? pool.filter(item => item !== previous?.item) : pool;
  const item = candidates[Math.floor(Math.random() * candidates.length)];
  // Independent quarter turns change the starting colors and final grip while
  // preserving the two relative permutations, even in a single-case drill.
  const turn = () => 3 * Math.floor(4 * Math.random());
  const pair = () => `(${turn()},${turn()})`;
  let setup = simplifySq1Alg(`${pair()} ${item.alg.scrambles[0]} ${pair()}`, "wca");
  if (setup === previous?.scramble) setup = simplifySq1Alg(`${setup} (3,0)`, "wca");
  return makeQuestion(item, setup);
}

export type PblSettings = {
  version: 1;
  selectedIds: string[];
  by: "top" | "bottom";
  layer: string;
  view: "flat" | "3d";
  inspection: boolean;
  holdMs: 0 | 300 | 550;
};

export function defaultSettings(items: PblItem[]): PblSettings {
  return { version: 1, selectedIds: items.filter(item => item.top === "-").map(item => item.id),
    by: "top", layer: "-", view: "flat", inspection: false, holdMs: 0 };
}

export function parseSettings(value: unknown, items: PblItem[]): PblSettings {
  const data = value as Partial<PblSettings> | null;
  const ids = new Set(items.map(item => item.id));
  if (data?.version !== 1 || !Array.isArray(data.selectedIds) || !data.selectedIds.every(id => ids.has(id)) ||
    (data.by !== "top" && data.by !== "bottom") || !data.layer || !items.some(item => item.top === data.layer) ||
    (data.view !== "flat" && data.view !== "3d") || typeof data.inspection !== "boolean" ||
    (data.holdMs !== 0 && data.holdMs !== 300 && data.holdMs !== 550)) throw new ClientMessageError("shared.error.backupFormat");
  return { version: 1, selectedIds: [...new Set(data.selectedIds)], by: data.by, layer: data.layer,
    view: data.view, inspection: data.inspection, holdMs: data.holdMs };
}
