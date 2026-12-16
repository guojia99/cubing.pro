import { Box } from "@chakra-ui/react";
import { renderSq1ScrambleSvg, SQ1_FACE_KEYS } from "@/vendor/puzzle-drawing/puzzle-render-core/src/sq1-svg";
import { cspLayers } from "./caseNames";
import type { CspPracticeItem } from "./practice";

const white = Object.fromEntries(SQ1_FACE_KEYS.map(face => [face, "#fff"]));

export function layerPreviews(items: CspPracticeItem[]) {
  const layers = new Map<string, { image: string; position: string }>();
  for (const item of items) {
    const ids = cspLayers(item.shapeName);
    if (ids.every(id => layers.has(id))) continue;
    // Crop one face from the same monochrome SQ-1 drawing used by the cards.
    let image = "";
    try {
      const svg = renderSq1ScrambleSvg(item.reference, white, { sideBySide: true }, false);
      image = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
    } catch {
      // Keep the shape label usable even if its diagram is unavailable.
    }
    ids.forEach((id, index) => {
      if (!layers.has(id)) layers.set(id, { image, position: index ? "right" : "left" });
    });
  }
  return [...layers].sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }));
}

export function CspLayerPreview({ image, position, small }: { image: string; position: string; small?: boolean }) {
  return <Box as="span" aria-hidden boxSize={small ? "8" : "14"} flexShrink={0} bgRepeat="no-repeat" bgSize="auto 100%"
    style={{ backgroundImage: image, backgroundPosition: position }} />;
}
