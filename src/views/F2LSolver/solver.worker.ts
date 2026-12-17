import { loadFormulaCatalog, type CatalogLoad, type CatalogProgress } from "./engine/catalog";
import { searchF2LSolutions, type SearchProgress, type SearchResult, type SearchSettings } from "./engine/search";
import { parseFaceletInput, parseScramble } from "./engine/cube";

export type SolveRequest = SearchSettings & { mode: "scramble" | "facelets"; value: string };
export type Reply =
  | { type: "catalog-progress"; progress: CatalogProgress }
  | { type: "search-progress"; progress: SearchProgress }
  | { type: "result"; result: SearchResult; skipped: number }
  | { type: "error"; stage: "input" | "data" | "solver" };

let catalog: CatalogLoad | undefined;
function send(message: Reply) { self.postMessage(message); }

// The UI allows a single active search. Cancellation terminates the worker;
// successful searches reuse both the library and its lookup tables.
self.onmessage = async ({ data }: MessageEvent<SolveRequest>) => {
  const parsed = data.mode === "scramble" ? parseScramble(data.value) : parseFaceletInput(data.value);
  if ("error" in parsed) return send({ type: "error", stage: "input" });
  try {
    catalog ??= await loadFormulaCatalog((progress) => send({ type: "catalog-progress", progress }));
    if (!catalog.records.length) return send({ type: "error", stage: "data" });
    const result = searchF2LSolutions(parsed, catalog.records, data, (progress) => send({ type: "search-progress", progress }));
    send({ type: "result", result, skipped: catalog.skipped });
  } catch {
    send({ type: "error", stage: catalog ? "solver" : "data" });
  }
};
