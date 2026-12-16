/// <reference lib="webworker" />
import { generateCspScramble, type CspScrambleRequest } from "./scramble";

const worker = self as unknown as DedicatedWorkerGlobalScope;
worker.onmessage = ({ data }: MessageEvent<CspScrambleRequest>) => {
  worker.postMessage(generateCspScramble(data));
};
