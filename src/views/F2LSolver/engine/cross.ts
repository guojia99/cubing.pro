import {
  analyzeAlgorithm, bottomPieces, bottomView, FACES, inspectBottomStage, parseScramble,
  solvedCubieState, stateFromCurrentView, type CubeCheck, type CubieState, type Face,
} from "./cube";

// Each of the four D edges has 12 positions and two orientations. Store two
// edges per coordinate so a move needs only two table lookups during BFS.
const PAIR = 24 * 24;
function coordinate(state: CubieState) {
  return bottomPieces("D").cross.reduce((key, piece) => {
    const position = state.ep.indexOf(piece);
    return key * 24 + position * 2 + state.eo[position];
  }, 0);
}

function buildTable() {
  const turns = FACES.flatMap((face, index) => ["", "2", "'"].map((suffix) => {
    const { ep, eo } = analyzeAlgorithm(face + suffix).transform;
    const edge = new Uint8Array(24);
    ep.forEach((source, destination) => {
      edge[2 * source] = 2 * destination + eo[destination];
      edge[2 * source + 1] = 2 * destination + 1 - eo[destination];
    });
    const pair = Uint16Array.from({ length: PAIR }, (_, i) => edge[Math.floor(i / 24)] * 24 + edge[i % 24]);
    return { index, suffix, pair };
  }));
  // Reverse breadth-first search over all reachable crosses. A half turn
  // counts as one move. Only the distances and turn tables stay in the worker.
  const distance = new Int8Array(PAIR * PAIR).fill(-1);
  const queue = new Uint32Array(distance.length);
  queue[0] = coordinate(solvedCubieState());
  distance[queue[0]] = 0;
  let end = 1;
  for (let i = 0; i < end; i++) {
    const key = queue[i], first = Math.floor(key / PAIR), second = key % PAIR;
    for (const { pair } of turns) {
      const next = pair[first] * PAIR + pair[second];
      if (distance[next] !== -1) continue;
      distance[next] = distance[key] + 1;
      queue[end++] = next;
    }
  }
  return { turns, distance };
}

let table: ReturnType<typeof buildTable> | undefined;

/** Return turns in the player's original grip, including after rotations or wide moves. */
export function solveCross(cube: CubeCheck, bottom?: Face) {
  const targets = bottom ? [bottom] : FACES;
  const complete = targets.find((face) => inspectBottomStage(cube.state, face).crossSolved);
  if (complete) return { bottom: complete, algorithm: "" };

  const { turns, distance } = table ??= buildTable();
  const candidates = targets.map((face) => {
    const view = bottomView(cube.inputFacelets, face).facelets;
    const state = stateFromCurrentView(view);
    if ("error" in state) throw new Error(state.error);
    return { face, view, key: coordinate(state) };
  });
  const best = candidates.reduce((a, b) => distance[a.key] <= distance[b.key] ? a : b);
  const centers = FACES.map((_, i) => cube.inputFacelets[i * 9 + 4]);
  const moves: string[] = [];
  let key = best.key;
  while (distance[key] > 0) {
    const first = Math.floor(key / PAIR), second = key % PAIR;
    const turn = turns.find(({ pair }) => distance[pair[first] * PAIR + pair[second]] === distance[key] - 1);
    if (!turn) throw new Error("Missing cross transition");
    const face = FACES[centers.indexOf(best.view[turn.index * 9 + 4])];
    moves.push(face + turn.suffix);
    key = turn.pair[first] * PAIR + turn.pair[second];
  }
  const algorithm = moves.join(" ");
  const result = parseScramble(algorithm, cube.inputFacelets);
  if ("error" in result || !inspectBottomStage(result.state, best.face).crossSolved) throw new Error("Invalid cross");
  return { bottom: best.face, algorithm };
}
