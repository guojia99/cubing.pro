import { Box } from "@chakra-ui/react";
import { memo } from "react";
import AlgsCubeDiagram from "@/views/Algs/components/AlgsCubeDiagram";
import type { CspPracticeItem } from "./practice";

export default memo(function CspCasePreview({ item, small }: { item: CspPracticeItem; small?: boolean }) {
  return <Box w={small ? "20" : "full"} flexShrink={0} pointerEvents="none" aria-hidden="true">
    <AlgsCubeDiagram cube="sq1" classId="CSP" setName={item.setName} groupName={item.groupName}
      imageSvg={item.alg.image} scramble={item.reference} stateSource="scramble" hideSetupDetails
      maxWidth={small ? 80 : 148} maxHeight={small ? 72 : 144} />
  </Box>;
});
