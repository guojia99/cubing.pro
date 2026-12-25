import { Box } from "@chakra-ui/react";
import { memo } from "react";
import { renderSq1Svg } from "@/vendor/puzzle-drawing/puzzle-render-core/src/sq1-svg";
import { applySq1Scramble, type Sq1State } from "@/vendor/puzzle-drawing/shared/src/sq1_notation";
import { pblLayerState, type PblSettings } from "./practice";

// The PBL catalog always has square, oriented layers. Each slot of a corner
// carries one side sticker, in clockwise order as viewed from its own face.
const SIDES = ["FL", "L", "LB", "B", "BR", "R", "RF", "F", "F", "FR", "R", "RB", "B", "BL", "L", "LF"];
const FACES = [
  [0, 11, 10, 23, 12, 13], [9, 8, 7, 14, 15, 16],
  [6, 5, 4, 17, 18, 19], [3, 2, 1, 20, 21, 22],
];
const cuts = [0, 36.6, 63.4, 100];
const projections = [
  "matrix(.46 .18 0 .58 0 18)", "matrix(.46 -.18 0 .58 46 36)",
  "matrix(-.46 -.18 0 -.58 92 12)", "matrix(-.46 .18 0 -.58 46 -6)",
];

type DiagramProps = { view: PblSettings["view"]; colors: Record<string, string> };

function LayerFace({ color }: { color: string }) {
  return <g fill={color}>
    <path d="M0 18 46 0 92 18 46 36Z" />
    <path d="M17 11.35 75 24.65M29 6.65 63 29.35M63 6.65 29 29.35M75 11.35 17 24.65" fill="none" />
  </g>;
}

// Draw opposite views in one SVG. A grid of independent WebGL players would
// exhaust mobile context limits. The solution dialog has the interactive player.
function Isometric({ state, colors, layer }: { state: Sq1State; colors: Record<string, string>; layer?: PblSettings["by"] }) {
  const stickers = state.pieces.map((piece, slot, pieces) => SIDES[piece][piece === pieces[slot - 1] ? 1 : 0]);
  const row = (face: number, bottom: boolean, y: number) => {
    const start = bottom ? 3 : 0;
    return FACES[face].slice(start, start + 3).map((slot, i) => <rect key={slot} x={cuts[i]} y={y}
      width={cuts[i + 1] - cuts[i]} height="36.6" fill={colors[stickers[slot]]} />);
  };
  if (layer) {
    // Unfold the two hidden sticker rows behind the face so all four sides
    // are visible even on a single small filter button.
    const bottom = layer === "bottom";
    return <svg viewBox="-3 -34 98 98" stroke="#151b22" strokeWidth="1.6" strokeLinejoin="round" style={{ width: "100%", height: "100%" }}>
      <g transform={bottom ? "translate(0 30) scale(1 -1)" : undefined}>
        <LayerFace color={colors[bottom ? "D" : "U"]} />
        {projections.map((transform, face) => <g key={face} transform={transform} strokeWidth="3">{row(face, bottom, 0)}</g>)}
      </g>
    </svg>;
  }
  return <svg viewBox="-3 -3 204 100" stroke="#151b22" strokeWidth="1.6" strokeLinejoin="round" width="100%" height="100%">
    {[false, true].map(back => <g key={String(back)} transform={back ? "translate(106 94) scale(1 -1)" : undefined}>
      <LayerFace color={colors[back ? "D" : "U"]} />
      {[0, 1].map(side => {
        const face = (back ? 2 : 0) + side;
        const middle = "FRBL"[face];
        return <g key={face} transform={projections[side]} strokeWidth="3">
          {row(face, false, back ? 63.4 : 0)}
          {row(face, true, back ? 0 : 63.4)}
          <rect y="36.6" width="100" height="26.8" fill={colors[middle]} />
          {!side && <rect x={back ? 0 : 36.6} y="36.6" width="63.4" height="26.8"
            fill={colors[state.sliceSolved ? middle : back ? "F" : "B"]} />}
        </g>;
      })}
    </g>)}
  </svg>;
}

export const PblLayerDiagram = memo(function PblLayerDiagram({ name, by, view, colors }: DiagramProps & {
  name: string; by: PblSettings["by"];
}) {
  const state = pblLayerState(name);
  return <Box as="span" aria-hidden="true" display="block" boxSize={{ base: "12", lg: "14" }} pointerEvents="none">
    {view === "3d" ? <Isometric state={state} colors={colors} layer={by} /> :
      <span dangerouslySetInnerHTML={{ __html: renderSq1Svg(state, colors, { singleLayer: by, compactFaces: true }) }} />}
  </Box>;
});

export default memo(function PblDiagram({ scramble, view, colors }: DiagramProps & { scramble: string }) {
  const state = applySq1Scramble(scramble);
  return <Box aria-hidden="true" w="full" aspectRatio={2} pointerEvents="none">
    {view === "3d" ? <Isometric state={state} colors={colors} /> :
      <Box h="full" dangerouslySetInnerHTML={{ __html: renderSq1Svg(state, colors, { sideBySide: true, compactFaces: true }, false) }} />}
  </Box>;
});
