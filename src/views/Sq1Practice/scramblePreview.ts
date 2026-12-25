import { ClientMessageError } from "@/services/cubing-pro/clientError";

export const SCRAMBLE_PREVIEW_SCALE = { min: 50, max: 400, step: 10 } as const;
export const DEFAULT_SCRAMBLE_PREVIEW = { showScramblePreview: true, scramblePreviewScale: 100 };
export type ScramblePreviewSettings = typeof DEFAULT_SCRAMBLE_PREVIEW;

// Older settings omit one or both fields. Ignore corrupt local values but
// reject invalid backups before replacing a user's current settings.
export function parseScramblePreview(data: { showScramblePreview?: unknown; scramblePreviewScale?: unknown }, strict: boolean) {
  const { showScramblePreview, scramblePreviewScale } = data;
  const { min, max, step } = SCRAMBLE_PREVIEW_SCALE;
  const validScale = typeof scramblePreviewScale === "number" && scramblePreviewScale >= min && scramblePreviewScale <= max
    && (scramblePreviewScale - min) % step === 0;
  if (strict && ((showScramblePreview !== undefined && typeof showScramblePreview !== "boolean") ||
    (scramblePreviewScale !== undefined && !validScale))) throw new ClientMessageError("shared.error.backupFormat");
  return {
    showScramblePreview: typeof showScramblePreview === "boolean" ? showScramblePreview : DEFAULT_SCRAMBLE_PREVIEW.showScramblePreview,
    scramblePreviewScale: validScale ? scramblePreviewScale : DEFAULT_SCRAMBLE_PREVIEW.scramblePreviewScale,
  };
}
