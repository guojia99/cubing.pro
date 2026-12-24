import { DirectionalLight, HemisphereLight, PerspectiveCamera, PointLight, Scene, WebGLRenderer } from "three";
import type { Context } from "./draw";
import { puzzleModel, type Puzzle } from "./puzzleModel";
import { drawShadow } from "./puzzle3d";

// The same transparent WebGL surface is composited into the cover, PNG and
// video. Render synchronously so a seek or encode always gets its own frame.
export function createPuzzleRenderer() {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("webgl2", { alpha: true, antialias: true });
  if (!context) return;
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.setSize(864, 864, false);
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
  function draw(c: Context, puzzle: Puzzle, x: number, y: number, scale: number, progress: number, seconds: number) {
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
    model.group.rotation.set(0.255 + 0.046 * orbit, -0.628 + 0.135 * orbit, -0.265 + 0.057 * orbit, "ZXY");
    renderer.render(scene, camera);
    c.save(); c.translate(x, y - 6); c.scale(scale, scale);
    drawShadow(c);
    c.drawImage(canvas, -152, -152, 304, 304);
    c.restore();
    return true;
  }
  function dispose() {
    model?.dispose(); renderer.dispose(); renderer.forceContextLoss();
  }
  return { draw, dispose };
}
