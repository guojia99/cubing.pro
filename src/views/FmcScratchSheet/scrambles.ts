import {
  FmError, loadFmCompetition, loadFmOngoing, parseFmLink,
  type FmCompetition, type FmScramble, type FmSource,
} from "@/services/333-fm";

export type ImportRequest =
  | FmSource
  | { kind: "link"; url: string }
  | { kind: "ongoing"; competition: "daily" | "weekly" }
  | { kind: "random" };

export type DiagramRequest = { kind: "random" } | { kind: "draw"; scrambles: string[] };
export type Diagram = { scramble: string; svg: string };
export type DiagramResult =
  | { kind: "success"; diagrams: Diagram[] }
  | { kind: "error"; code: "invalidData" | "diagramFailed" };

export interface ScratchScramble extends FmScramble {
  image: string;
}

export interface ScratchBatch extends FmCompetition {
  scrambles: ScratchScramble[];
}

export function localDate(date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function localIsoWeek(date = new Date()) {
  const thursday = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  thursday.setUTCDate(thursday.getUTCDate() + 3 - ((thursday.getUTCDay() + 6) % 7));
  const year = thursday.getUTCFullYear();
  const daysSinceNewYear = (thursday.getTime() - Date.UTC(year, 0, 1)) / 86_400_000;
  return { year, week: Math.floor(daysSinceNewYear / 7) + 1 };
}

function renderDiagrams(request: DiagramRequest, signal: AbortSignal): Promise<Diagram[]> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    let worker: Worker;
    try {
      worker = new Worker(new URL("./scrambles.worker.ts", import.meta.url), { type: "module" });
    } catch {
      reject(new FmError("diagramFailed"));
      return;
    }

    function dispose() {
      window.clearTimeout(timeout);
      signal.removeEventListener("abort", abort);
      worker.terminate();
    }

    function abort() {
      dispose();
      reject(signal.reason);
    }

    function failed() {
      dispose();
      reject(new FmError("diagramFailed"));
    }

    const timeout = window.setTimeout(failed, 30_000);
    signal.addEventListener("abort", abort, { once: true });
    worker.onerror = failed;
    worker.onmessageerror = failed;
    worker.onmessage = ({ data }: MessageEvent<DiagramResult>) => {
      dispose();
      if (data.kind === "error") reject(new FmError(data.code));
      else resolve(data.diagrams);
    };

    try {
      worker.postMessage(request);
    } catch {
      failed();
    }
  });
}

function diagramUrl(svg: string) {
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export async function createScratchBatch(request: ImportRequest, signal: AbortSignal): Promise<ScratchBatch> {
  if (request.kind === "random") {
    const [diagram] = await renderDiagrams(request, signal);
    return {
      source: { kind: "random", date: localDate() },
      name: "csTimer 333fm",
      scrambles: [{ id: 1, number: 1, scramble: diagram.scramble, image: diagramUrl(diagram.svg) }],
    };
  }

  const competition = request.kind === "ongoing"
    ? await loadFmOngoing(request.competition, signal)
    : await loadFmCompetition(request.kind === "link" ? parseFmLink(request.url) : request, signal);
  const diagrams = await renderDiagrams({
    kind: "draw",
    scrambles: competition.scrambles.map(({ scramble }) => scramble),
  }, signal);
  return {
    ...competition,
    scrambles: competition.scrambles.map((scramble, index) => ({
      ...scramble,
      image: diagramUrl(diagrams[index].svg),
    })),
  };
}
