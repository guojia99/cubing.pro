import { Box } from "@chakra-ui/react";
import type { InitialAufParts } from "../utils/initialAuf";

export default function FormulaWithAuf({ parts }: { parts: InitialAufParts }) {
  return <>
    {parts.beforeAuf}
    {parts.leadingAuf && <Box as="span" color="fg.muted">{parts.leadingAuf}</Box>}
    {parts.afterAuf}
  </>;
}
