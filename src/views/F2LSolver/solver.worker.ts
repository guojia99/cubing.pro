import cstimer from "cstimer_module";
import { loadFormulaCatalog, type CatalogLoad, type CatalogProgress } from "./engine/catalog";
import { searchF2LSolutions, type SearchProgress, type SearchResult, type SearchSettings } from "./engine/search";
import { generateF2LScramble, type ScrambleSettings } from "./engine/scramble";
import { searchCrossCandidates, type CrossCandidate } from "./engine/cross";
import type { CubeCheck, Face } from "./engine/cube";

export type WorkerRequest =
  | (SearchSettings & { mode: "solve"; cube: CubeCheck })
  | { mode: "cross"; cube: CubeCheck; bottoms: Face[] }
  | (ScrambleSettings & { mode: "random" });
export type Reply =
  | { type: "scrambled"; scramble: string }
  | { type: "cross"; candidates: CrossCandidate[] }
  | { type: "catalog-progress"; progress: CatalogProgress }
  | { type: "search-progress"; progress: SearchProgress }
  | { type: "result"; result: SearchResult; skipped: number }
  | { type: "error"; stage: "data" | "solver" | "scrambleError" };

let catalog: CatalogLoad | undefined;
function send(message: Reply) { self.postMessage(message); }

// Reuse the csTimer, cross and formula tables. Only F2L needs the catalogs.
self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  try {
    if (data.mode === "random") {
      const scramble = generateF2LScramble(data, cstimer.getScramble);
      return send(scramble ? { type: "scrambled", scramble } : { type: "error", stage: "scrambleError" });
    }
    if (data.mode === "cross") return send({ type: "cross", candidates: searchCrossCandidates(data.cube, data.bottoms) });
    catalog ??= await loadFormulaCatalog((progress) => send({ type: "catalog-progress", progress }));
    if (!catalog.records.length) return send({ type: "error", stage: "data" });
    const result = searchF2LSolutions(data.cube, catalog.records, data, (progress) => send({ type: "search-progress", progress }));
    send({ type: "result", result, skipped: catalog.skipped });
  } catch {
    send({ type: "error", stage: data.mode === "random" ? "scrambleError" : data.mode === "solve" && !catalog ? "data" : "solver" });
  }
};
