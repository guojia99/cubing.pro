/// <reference lib="webworker" />
import { getImage, getScramble } from "cstimer_module";
import { FmError, fmDiagramScramble } from "@/services/333-fm";
import type { DiagramRequest, DiagramResult } from "./scrambles";

const worker = self as unknown as DedicatedWorkerGlobalScope;
const eventCode = "333fm";

// csTimer installs its own onmessage handler on import.
worker.onmessage = ({ data }: MessageEvent<DiagramRequest>) => {
  let result: DiagramResult;
  try {
    const scrambles = data.kind === "random" ? [getScramble(eventCode, 0).trim()] : data.scrambles;
    const diagrams = scrambles.map(scramble => {
      const svg = getImage(fmDiagramScramble(scramble), eventCode);
      if (typeof svg !== "string" || !svg.startsWith("<svg")) throw new FmError("diagramFailed");
      return { scramble, svg };
    });
    result = { kind: "success", diagrams };
  } catch (error) {
    result = { kind: "error", code: error instanceof FmError && error.code === "invalidData" ? "invalidData" : "diagramFailed" };
  }
  worker.postMessage(result);
};
