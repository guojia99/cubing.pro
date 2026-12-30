import { drawCube, prepareCube } from "../Wca/Summary/cube";
import { createPuzzleRenderer } from "../Wca/Summary/threePuzzle";

// Last-layer algorithms keep the first two layers intact between demonstrations.
export const homeAlgorithms = [
  "F R U R' U' F'",
  "F U R U' R' F'",
  "R U R' U R U2 R'",
  "R U2 R' U' R U' R'",
  "L' U' L U' L' U2 L",
  "R U R' U' R' F R F'",
  "R2 D R' U2 R D' R' U2 R'",
  "R U' R U R U R U' R' U' R2",
  "R U R' U' R' F R2 U' R' U' R U R' F'",
];

export function createCubePlayback(random = Math.random) {
  // The poster is the first frame of this same yellow-up, blue-right position.
  let previous = homeAlgorithms[0];
  let cube = prepareCube(3, `x2 y' ${previous}`);
  let step = cube.turns.length, elapsed = -0.45;
  return (delta: number) => {
    if (step === cube.turns.length) {
      const choices = homeAlgorithms.filter(alg => alg !== previous);
      previous = choices[Math.floor(random() * choices.length)];
      cube = prepareCube(3, previous, cube.states.at(-1));
      step = 0;
    }
    elapsed += Math.min(delta, 0.1);
    const duration = Math.abs(cube.turns[step].quarter) === 2 ? 0.64 : 0.44;
    const fraction = Math.max(0, Math.min(1, elapsed / duration));
    // The shared renderer counts backwards through a scramble while solving it.
    const progress = 1 - (step + fraction) / cube.turns.length;
    if (fraction === 1) {
      step++;
      elapsed -= duration + (step === cube.turns.length ? 0.95 : 0.08);
    }
    return { cube, progress };
  };
}

export function createHomeCube(canvas: HTMLCanvasElement) {
  const c = canvas.getContext("2d");
  if (!c) return;
  c.setTransform(2, 0, 0, 2, 0, 0);
  const advance = createCubePlayback();
  const renderer = createPuzzleRenderer(undefined, { resolution: 480, cubeRotation: [0.535, -0.76, 0.105] });
  let lastProgress = -1;
  return {
    draw(delta: number) {
      const { cube, progress } = advance(delta);
      if (lastProgress === progress) return;
      c.clearRect(0, 0, 360, 228);
      if (!renderer?.draw(c, cube, 180, 112, 0.674, progress, 0)) {
        drawCube(c, cube, 180, 112, 0.674, progress, 0, "right");
      }
      if (lastProgress < 0) canvas.dataset.ready = "";
      lastProgress = progress;
    },
    dispose: () => renderer?.dispose(),
  };
}
