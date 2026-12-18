import cstimer from "cstimer_module";
import { loadFormulaCatalog, type CatalogLoad, type CatalogProgress } from "./engine/catalog";
import { searchF2LSolutions, type SearchProgress, type SearchResult, type SearchSettings } from "./engine/search";
import { generateF2LScramble, type ScrambleSettings } from "./engine/scramble";
import { searchCrossCandidates, type CrossCandidate } from "./engine/cross";
import type { CubeCheck, Face } from "./engine/cube";

export type WorkerInput =
  | (SearchSettings & { mode: "solve"; cube: CubeCheck })
  | { mode: "cross"; cube: CubeCheck; bottoms: Face[] }
  | (ScrambleSettings & { mode: "random" });
type ReplyPayload =
  | { type: "scrambled"; scramble: string }
  | { type: "cross"; candidates: CrossCandidate[] }
  | { type: "catalog-progress"; progress: CatalogProgress }
  | { type: "search-progress"; progress: SearchProgress }
  | { type: "result"; result: SearchResult; skipped: number }
  | { type: "error"; stage: "data" | "solver" | "scrambleError" };
export type WorkerRequest = WorkerInput & { requestId: number };
export type Reply = ReplyPayload & { requestId: number };

let catalog: CatalogLoad | undefined;
let catalogPromise: Promise<CatalogLoad> | undefined;
function send(requestId: number, message: ReplyPayload) { self.postMessage({ ...message, requestId }); }

// Reuse the csTimer, cross and formula tables. Only F2L needs the catalogs.
self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  try {
    if (data.mode === "random") {
      const scramble = generateF2LScramble(data, cstimer.getScramble);
      return send(data.requestId, scramble ? { type: "scrambled", scramble } : { type: "error", stage: "scrambleError" });
    }
    if (data.mode === "cross") return send(data.requestId, { type: "cross", candidates: searchCrossCandidates(data.cube, data.bottoms) });
    catalogPromise ??= loadFormulaCatalog((progress) => send(data.requestId, { type: "catalog-progress", progress }));
    catalog = await catalogPromise;
    if (!catalog.records.length) return send(data.requestId, { type: "error", stage: "data" });
    const result = searchF2LSolutions(data.cube, catalog.records, data, (progress) => send(data.requestId, { type: "search-progress", progress }));
    send(data.requestId, { type: "result", result, skipped: catalog.skipped });
  } catch {
    if (data.mode === "solve" && !catalog) catalogPromise = undefined;
    send(data.requestId, { type: "error", stage: data.mode === "random" ? "scrambleError" : data.mode === "solve" && !catalog ? "data" : "solver" });
  }
};
