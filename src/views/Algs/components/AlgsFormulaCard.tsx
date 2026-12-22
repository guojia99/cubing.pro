"use client";

import { Box, Card, Text } from "@chakra-ui/react";
import { useMemo } from "react";
import type { AlgItem } from "@/services/cubing-pro/algs/algs";
import { selectedFormula } from "../utils/selectedFormula";
import { getFormulaFontFamilyCSSValue, type FormulaFontFamilyId } from "../utils/formulaFontFamily";
import { getAlgDisplayName } from "../utils/algDisplayName";
import { useI18n } from "@/contexts/I18nProvider";
import AlgsCubeDiagram from "./AlgsCubeDiagram";
import { getDiagramDimensions } from "../utils/diagramDisplay";
import { splitInitialAuf } from "../utils/initialAuf";
import CspSolutionLabel from "./CspSolutionLabel";
import FormulaWithAuf from "./FormulaWithAuf";
import "../styles/algsDetail.css";

interface AlgsFormulaCardProps {
  cube: string;
  classId: string;
  setName: string;
  groupName: string;
  alg: AlgItem;
  setColorIndex?: number;
  formulaFontSize?: number;
  formulaFontFamily?: FormulaFontFamilyId;
  useVisualCube?: boolean;
  diagramSize?: number;
  hideFormulaDiagram?: boolean;
  removeInitialAuf?: boolean;
  refreshVersion?: number;
  onClick: () => void;
}

export default function AlgsFormulaCard({
  cube,
  classId,
  setName,
  groupName,
  alg,
  formulaFontSize = 14,
  formulaFontFamily,
  useVisualCube = true,
  diagramSize = 160,
  hideFormulaDiagram = false,
  removeInitialAuf = true,
  refreshVersion = 0,
  onClick,
}: AlgsFormulaCardProps) {
  const { locale } = useI18n();
  const { solutionZ2, selectedIdx, formula: displayAlg, scramble: displayScramble } = useMemo(() => {
    void refreshVersion;
    return selectedFormula(cube, classId, setName, groupName, alg);
  }, [cube, classId, setName, groupName, alg, refreshVersion]);
  const formulaParts = useMemo(
    () => splitInitialAuf(cube, classId, displayAlg, removeInitialAuf),
    [cube, classId, displayAlg, removeInitialAuf],
  );

  const fontCss = getFormulaFontFamilyCSSValue(formulaFontFamily);
  const diagramDims = getDiagramDimensions(diagramSize, "square");
  const displayName = getAlgDisplayName(alg, locale, setName);

  return (
    <Card.Root
      as="button"
      className={`algs-formula-card algs-formula-card--tile${hideFormulaDiagram ? " algs-formula-card--no-diagram" : ""}`}
      aria-label={displayName}
      position="relative"
      cursor="pointer"
      onClick={onClick}
      variant="outline"
      borderRadius="lg"
      bg="bg.elevated"
      borderColor="border"
      transition="border-color 0.15s, background-color 0.15s"
      _hover={{
        borderColor: "accent",
        bg: "algs.card.bg",
      }}
    >
      <Text className="algs-formula-card-title" title={displayName} fontSize="xs" fontWeight="semibold" color="accent">{displayName}</Text>
      <Card.Body className="algs-formula-card-body">
        {!hideFormulaDiagram && (
          <Box className="algs-formula-card-diagram">
            <AlgsCubeDiagram
              cube={cube}
              classId={classId}
              setName={setName}
              groupName={groupName}
              imageSvg={alg.image}
              scramble={displayScramble}
              formula={formulaParts.formula}
              useVisualCube={useVisualCube}
              maxWidth={diagramDims.maxWidth}
              maxHeight={diagramDims.maxHeight}
            />
          </Box>
        )}
          <Box
            fontFamily={fontCss}
            className="algs-formula-card-formula"
            title={formulaParts.formula}
            fontSize={`${formulaFontSize}px`}
            lineHeight={1.4}
            color="fg"
          >
            {solutionZ2 && <Text as="span" display="block" color="fg.muted" fontSize="xs">
              <CspSolutionLabel moves={displayAlg} z2={solutionZ2[selectedIdx]} />
            </Text>}
            <span><FormulaWithAuf parts={formulaParts} /></span>
          </Box>
      </Card.Body>
    </Card.Root>
  );
}
