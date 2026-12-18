import cstimer from "cstimer_module";
import { loadFormulaCatalog, type CatalogLoad, type CatalogProgress } from "./engine/catalog";
import { searchF2LSolutions, type SearchProgress, type SearchResult, type SearchSettings } from "./engine/search";
import { generateF2LScramble, type ScrambleSettings } from "./engine/scramble";
import { parseFaceletInput, parseScramble } from "./engine/cube";

export type SolveRequest = SearchSettings & { mode: "scramble" | "facelets"; value: string };
export type WorkerRequest = SolveRequest | (ScrambleSettings & { mode: "random" });
export type Reply =
  | { type: "scrambled"; scramble: string }
  | { type: "catalog-progress"; progress: CatalogProgress }
  | { type: "search-progress"; progress: SearchProgress }
  | { type: "result"; result: SearchResult; skipped: number }
  | { type: "error"; stage: "input" | "data" | "solver" | "scrambleError" };

let catalog: CatalogLoad | undefined;
function send(message: Reply) { self.postMessage(message); }

// Reuse the csTimer tables and formula indexes across requests. A scramble
// doesn't need to load any catalogs. Cancellation terminates the worker.
self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  try {
    if (data.mode === "random") {
      const scramble = generateF2LScramble(data, cstimer.getScramble);
      return send(scramble ? { type: "scrambled", scramble } : { type: "error", stage: "scrambleError" });
    }
    const parsed = data.mode === "scramble" ? parseScramble(data.value) : parseFaceletInput(data.value);
    if ("error" in parsed) return send({ type: "error", stage: "input" });
    catalog ??= await loadFormulaCatalog((progress) => send({ type: "catalog-progress", progress }));
    if (!catalog.records.length) return send({ type: "error", stage: "data" });
    const result = searchF2LSolutions(parsed, catalog.records, data, (progress) => send({ type: "search-progress", progress }));
    send({ type: "result", result, skipped: catalog.skipped });
  } catch {
    send({ type: "error", stage: data.mode === "random" ? "scrambleError" : catalog ? "solver" : "data" });
  }
};
