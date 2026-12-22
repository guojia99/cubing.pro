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

const MAX_ALT = 3;
const ALT_FORMULA_FONT_OFFSET = 2;

interface AlgsFormulaCardWideProps {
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
  hideAltFormulas?: boolean;
  removeInitialAuf?: boolean;
  refreshVersion?: number;
  onOpenModal: () => void;
}

export default function AlgsFormulaCardWide({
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
  hideAltFormulas = false,
  removeInitialAuf = true,
  refreshVersion = 0,
  onOpenModal,
}: AlgsFormulaCardWideProps) {
  const { locale } = useI18n();
  const { formulas, solutionZ2, selectedIdx, formula: displayFormula, scramble: displayScramble } = useMemo(() => {
    void refreshVersion;
    return selectedFormula(cube, classId, setName, groupName, alg);
  }, [cube, classId, setName, groupName, alg, refreshVersion]);
  const previewFormula = useMemo(
    () => splitInitialAuf(cube, classId, displayFormula, removeInitialAuf).formula,
    [cube, classId, displayFormula, removeInitialAuf],
  );

  const formulaRows = useMemo(() => {
    if (formulas.length === 0) return [];
    const safeIdx = Math.min(selectedIdx, formulas.length - 1);
    const selected = { index: safeIdx, text: formulas[safeIdx] ?? "", isSel: true };
    if (hideAltFormulas || formulas.length <= 1) return [selected];
    const alts = formulas
      .map((text, index) => ({ text, index }))
      .filter((r) => r.index !== safeIdx)
      .slice(0, MAX_ALT)
      .map((r) => ({ ...r, isSel: false }));
    return [selected, ...alts];
  }, [formulas, selectedIdx, hideAltFormulas]);

  const fontCss = getFormulaFontFamilyCSSValue(formulaFontFamily);
  const displayName = getAlgDisplayName(alg, locale, setName);
  const diagramDims = getDiagramDimensions(diagramSize, "square");

  return (
    <Card.Root
      className={`algs-formula-card algs-formula-card--wide${hideFormulaDiagram ? " algs-formula-card--no-diagram" : ""}`}
      position="relative"
      variant="outline"
      borderRadius="lg"
      bg="bg.elevated"
      borderColor="border"
    >
      <Card.Body className="algs-formula-wide-body">
          <button
            type="button"
            onClick={onOpenModal}
            className="algs-formula-wide-preview"
            aria-label={displayName}
          >
            <Text className="algs-formula-card-title" title={displayName} fontSize="xs" fontWeight="semibold" color="accent">{displayName} <span aria-hidden="true">↗</span></Text>
            {!hideFormulaDiagram && (
              <Box className="algs-formula-card-diagram">
                <AlgsCubeDiagram
                  cube={cube}
                  classId={classId}
                  setName={setName}
                  groupName={groupName}
                  imageSvg={alg.image}
                  scramble={displayScramble}
                  formula={previewFormula}
                  useVisualCube={useVisualCube}
                  maxWidth={diagramDims.maxWidth}
                  maxHeight={diagramDims.maxHeight}
                />
              </Box>
            )}
          </button>

          <Box className="algs-formula-wide-formulas">
            {formulaRows.map((row, i) => {
              const parts = splitInitialAuf(cube, classId, row.text, removeInitialAuf);
              return (
                <Text
                  key={row.isSel ? "selected" : `alt-${i}`}
                  fontFamily={fontCss}
                  className="algs-formula-card-formula"
                  title={parts.formula}
                  fontSize={`${row.isSel ? formulaFontSize : Math.max(8, formulaFontSize - ALT_FORMULA_FONT_OFFSET)}px`}
                  lineHeight={1.45}
                  fontWeight={row.isSel ? "semibold" : "normal"}
                  color={row.isSel ? "accent" : "fg.muted"}
                  overflowWrap="anywhere"
                  whiteSpace="normal"
                  userSelect="text"
                >
                  {solutionZ2 && <Text as="span" display="block" color="fg.muted" fontSize="xs">
                    <CspSolutionLabel moves={row.text} z2={solutionZ2[row.index]} />
                  </Text>}
                  <span><FormulaWithAuf parts={parts} /></span>
                </Text>
              );
            })}
          </Box>
      </Card.Body>
    </Card.Root>
  );
}
