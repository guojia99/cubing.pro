import { useMemo, type CSSProperties } from "react";
import { playCspMoves } from "@/services/cubing-pro/algs/csp";
import { DEFAULT_SQ1_COLORS, renderSq1Svg } from "@/vendor/puzzle-drawing/puzzle-render-core/src/sq1-svg";
import type { ScramblePreviewSettings } from "./scramblePreview";

const solvedPreview = playCspMoves("");

export function useScramblePreview(
  scramble: string | undefined,
  { showScramblePreview, scramblePreviewScale }: ScramblePreviewSettings,
  colors: Record<string, string> = DEFAULT_SQ1_COLORS,
) {
  const scrambleState = useMemo(() => scramble === undefined ? null : playCspMoves(scramble), [scramble]);
  // The options dialog also shows a sample before the first question is drawn.
  const sample = scramble === undefined ? solvedPreview : scrambleState;
  const preview = useMemo(() => {
    if (!sample || !showScramblePreview) return null;
    const svg = renderSq1Svg(sample, colors, undefined, false);
    return <span className="csp-timer-scramble" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />;
  }, [sample, colors, showScramblePreview]);
  const previewStyle = { "--preview-scale": preview ? scramblePreviewScale / 100 : 0 } as CSSProperties;
  return { scrambleState, preview, previewStyle };
}
