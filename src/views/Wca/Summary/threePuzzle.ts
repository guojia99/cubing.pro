import { DirectionalLight, HemisphereLight, PerspectiveCamera, PointLight, type Quaternion, Scene, WebGLRenderer } from "three";
import type { Context } from "./draw";
import { puzzleModel, type Puzzle } from "./puzzleModel";
import { drawShadow } from "./puzzle3d";

// The same transparent WebGL surface is composited into the cover, PNG and
// video. Render synchronously so a seek or encode always gets its own frame.
export function createPuzzleRenderer(onAvailability?: (available: boolean) => void,
  { resolution = 864, cubeRotation }: { resolution?: number; cubeRotation?: [number, number, number] } = {}) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("webgl2", { alpha: true, antialias: true });
  if (!context) return;
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  const lost = () => onAvailability?.(false), restored = () => onAvailability?.(true);
  canvas.addEventListener("webglcontextlost", lost);
  canvas.addEventListener("webglcontextrestored", restored);
  renderer.setSize(resolution, resolution, false);
  const scene = new Scene();
  const camera = new PerspectiveCamera(10.6, 1, 16, 24);
  camera.position.z = 20;
  const key = new PointLight(0xfffdfb, 90);
  key.position.set(-4, 3.4, 4.8);
  const rim = new DirectionalLight(0xfff7ed, 0.95);
  rim.position.set(4, 2.4, -1.65);
  const fill = new DirectionalLight(0xf5f8ff, 0.57);
  fill.position.set(4, -1, 3);
  const strip = new DirectionalLight(0xfffaff, 0.48);
  strip.position.set(1, -2.55, 4.25);
  scene.add(new HemisphereLight(0xfffcfa, 0xf5f2f0, 1.09), key, fill, rim, strip);
  let active: Puzzle | undefined, model: ReturnType<typeof puzzleModel> | undefined;
  function draw(c: Context, puzzle: Puzzle, x: number, y: number, scale: number, progress: number, seconds: number, cubeView?: Quaternion) {
    if (renderer.getContext().isContextLost()) return false;
    if (!model || puzzle !== active) {
      if (model) { scene.remove(model.group); model.dispose(); }
      model = puzzleModel(puzzle);
      scene.add(model.group);
      active = puzzle;
    }
    model.sample(progress);
    // Low three-quarter view. The gentle orbit follows playback time, never
    // the wall clock, so reflected highlights move with the exported puzzle.
    const orbit = Math.sin(seconds * Math.PI / 3);
    const view = model.group;
    if (puzzle.kind === "cube" && cubeView) view.quaternion.copy(cubeView);
    else if (puzzle.kind === "cube" && cubeRotation) view.rotation.set(...cubeRotation, "ZXY");
    else if (puzzle.kind === "clock") view.rotation.set(0.17 + 0.04 * orbit, -0.27 + 0.15 * orbit, -0.115 + 0.04 * orbit, "ZXY");
    else if (puzzle.kind === "pyram") {
      view.rotation.set(0.22 + 0.04 * orbit, -0.90 + 0.135 * orbit, -0.075 + 0.025 * orbit, "ZXY");
      view.position.y = -0.35;
    } else if (puzzle.kind === "minx") view.rotation.set(0.46 + 0.07 * orbit, -0.26 + 0.17 * orbit, -0.24 + 0.045 * orbit, "ZXY");
    else if (puzzle.kind === "sq1") view.rotation.set(0.48 + 0.05 * orbit, -0.57 + 0.14 * orbit, -0.16 + 0.04 * orbit, "ZXY");
    else view.rotation.set(0.255 + 0.046 * orbit, -0.628 + 0.135 * orbit, -0.265 + 0.057 * orbit, "ZXY");
    renderer.render(scene, camera);
    c.save(); c.translate(x, y - 6); c.scale(scale, scale);
    drawShadow(c);
    c.drawImage(canvas, -152, -152, 304, 304);
    c.restore();
    return true;
  }
  function dispose() {
    canvas.removeEventListener("webglcontextlost", lost);
    canvas.removeEventListener("webglcontextrestored", restored);
    model?.dispose(); renderer.dispose(); renderer.forceContextLoss();
  }
  return { draw, dispose };
}
