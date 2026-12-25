import { Box } from "@chakra-ui/react";
import { memo } from "react";
import { renderSq1Svg } from "@/vendor/puzzle-drawing/puzzle-render-core/src/sq1-svg";
import { applySq1Scramble, type Sq1State } from "@/vendor/puzzle-drawing/shared/src/sq1_notation";
import { pblArrows, pblLayerState, type PblSettings } from "./practice";

// The PBL catalog always has square, oriented layers. Each slot of a corner
// carries one side sticker, in clockwise order as viewed from its own face.
const SIDES = ["FL", "L", "LB", "B", "BR", "R", "RF", "F", "F", "FR", "R", "RB", "B", "BL", "L", "LF"];
const FACES = [
  [0, 11, 10, 23, 12, 13], [9, 8, 7, 14, 15, 16],
  [6, 5, 4, 17, 18, 19], [3, 2, 1, 20, 21, 22],
];
const cuts = [0, 36.6, 63.4, 100];

// At 30° to the horizontal, each projected edge (46, ±rise) is 2 * rise long.
// Give vertical edges that same length; arrows only overlay the projection.
const rise = 46 / Math.sqrt(3);
const cubeHeight = 4 * rise;
const pairWidth = 204;
const pairHeight = cubeHeight + 6;

type DiagramProps = Pick<PblSettings, "view" | "showArrows"> & { colors: Record<string, string> };
type FaceProps = Pick<DiagramProps, "colors" | "showArrows"> & { state: Sq1State; layer: PblSettings["by"] };

// Index 0 is the first corner, followed by alternating edges and corners.
// Draw each arrow as one outlined shape so it stays legible on custom colors
// and doesn't need a unique SVG marker ID for every thumbnail.
function Arrows({ state, layer, point, head }: Pick<FaceProps, "state" | "layer"> & {
  point: (index: number) => number[]; head: number;
}) {
  return <g stroke="white" strokeWidth="1.3" strokeLinejoin="round">
    {pblArrows(state, layer).map(({ from, to, swap }) => {
      const [x, y] = point(from);
      const [tx, ty] = point(to);
      const angle = Math.atan2(ty - y, tx - x) * 180 / Math.PI;
      const length = Math.hypot(tx - x, ty - y);
      const base = length - head;
      const wing = head * .57;
      const shaft = head * .23;
      // Leave room for the preceding arrowhead in a cycle.
      const tail = swap ? `M0 0 L${head} ${-wing} V${-shaft}` : `M${head} ${-shaft}`;
      return <path key={from} data-pbl-arrow={swap ? "swap" : "cycle"} fill={from % 2 ? "#1255be" : "#bb163f"}
        transform={`translate(${x} ${y}) rotate(${angle})`}
        d={`${tail} H${base} V${-wing} L${length} 0 ${base} ${wing} V${shaft} H${head} ${swap ? `V${wing}` : ""} Z`} />;
    })}
  </g>;
}

// The flat renderer starts with FL on top and FR on the bottom.
const flatPoints = [[-20, 20], [-24, 0], [-20, -20], [0, -24], [20, -20], [24, 0], [20, 20], [0, 24]];

function FlatLayer({ state, layer, colors, showArrows }: FaceProps) {
  const svg = renderSq1Svg(state, colors, { singleLayer: layer, compactFaces: true });
  return <Box as="span" position="relative" display="block" w="full" aspectRatio={1}>
    <span dangerouslySetInnerHTML={{ __html: svg }} />
    {showArrows && <svg viewBox="-45 -45 90 90" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
      <Arrows state={state} layer={layer} head={7.5} point={i => flatPoints[layer === "top" ? i : (i + 4) % 8]} />
    </svg>}
  </Box>;
}

function LayerFace({ state, layer, colors, showArrows, back }: FaceProps & { back: boolean }) {
  // Before the vertical flip, FR on the bottom is the near corner in the
  // single-layer view and the far corner when looking from the back.
  const point = (i: number) => {
    const [x, y] = flatPoints[layer === "top" ? i : ((back ? 10 : 14) - i) % 8];
    return [(x - y) * 46 / 62, (x + y) * rise / 62];
  };
  return <g transform={`translate(46 ${rise})`}>
    <g fill={colors[layer === "top" ? "U" : "D"]} transform={`scale(1 ${rise / 18})`} strokeWidth={showArrows ? 1 : 1.6}>
      <path d="M-46 0 0 -18 46 0 0 18Z" />
      <path d="M-29 -6.65 29 6.65M-17 -11.35 17 11.35M17 -11.35 -17 11.35M29 -6.65 -29 6.65" fill="none" />
    </g>
    {showArrows && <Arrows state={state} layer={layer} point={point} head={6.4} />}
  </g>;
}

// Draw opposite views in one SVG. A grid of independent WebGL players would
// exhaust mobile context limits. The solution dialog has the interactive player.
function Isometric({ state, colors, layer, showArrows }: Omit<FaceProps, "layer"> & { layer?: PblSettings["by"] }) {
  const slope = rise / 100;
  const height = 2 * slope;
  const projections = [
    `matrix(.46 ${slope} 0 ${height} 0 ${rise})`, `matrix(.46 ${-slope} 0 ${height} 46 ${2 * rise})`,
    `matrix(-.46 ${-slope} 0 ${-height} 92 ${rise - 6})`, `matrix(-.46 ${slope} 0 ${-height} 46 -6)`,
  ];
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
    return <svg viewBox={`-6 ${rise - 55} 104 104`} stroke="#151b22" strokeWidth="1.6" strokeLinejoin="round" style={{ width: "100%", height: "100%" }}>
      <g transform={bottom ? `translate(0 ${2 * rise - 6}) scale(1 -1)` : undefined}>
        <LayerFace state={state} layer={layer} colors={colors} showArrows={showArrows} back={false} />
        {projections.map((transform, face) => <g key={face} transform={transform} strokeWidth="3">{row(face, bottom, 0)}</g>)}
      </g>
    </svg>;
  }
  return <svg viewBox={`-3 -3 ${pairWidth} ${pairHeight}`} stroke="#151b22" strokeWidth="1.6" strokeLinejoin="round" width="100%" height="100%">
    {[false, true].map(back => <g key={String(back)} transform={back ? `translate(106 ${cubeHeight}) scale(1 -1)` : undefined}>
      <LayerFace state={state} layer={back ? "bottom" : "top"} colors={colors} showArrows={showArrows} back={back} />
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

export const PblLayerDiagram = memo(function PblLayerDiagram({ name, by, view, ...props }: DiagramProps & {
  name: string; by: PblSettings["by"];
}) {
  const state = pblLayerState(name);
  return <Box as="span" aria-hidden="true" display="block" boxSize={{ base: "12", lg: "14" }} pointerEvents="none">
    {view === "3d" ? <Isometric state={state} layer={by} {...props} /> :
      <FlatLayer state={state} layer={by} {...props} />}
  </Box>;
});

export default memo(function PblDiagram({ scramble, view, ...props }: DiagramProps & { scramble: string }) {
  const state = applySq1Scramble(scramble);
  return <Box aria-hidden="true" w="full" aspectRatio={view === "3d" ? pairWidth / pairHeight : 2} pointerEvents="none">
    {view === "3d" ? <Isometric state={state} {...props} /> :
      <Box display="grid" gridTemplateColumns="43% 43%" gap="3%" alignItems="center" justifyContent="center" h="full">
        <FlatLayer state={state} layer="top" {...props} />
        <FlatLayer state={state} layer="bottom" {...props} />
      </Box>}
  </Box>;
});
