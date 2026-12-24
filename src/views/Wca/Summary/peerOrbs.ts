import { Color, Mesh, OrthographicCamera, Scene, ShaderMaterial, SphereGeometry, WebGLRenderer } from "three";
import { clamp, ease, type Context } from "./draw";
import type { peerLayout } from "./peers";

// The interactive chart and the two export formats share one projection.
// Only the surfaces use WebGL. Names remain sharp, upright Canvas text.
type Layout = ReturnType<typeof peerLayout>;
type Orb = { x: number; y: number; z: number; size: number; color: string; opacity: number };
const vertexShader = `
  varying vec3 facing;
  void main() {
    facing = normalMatrix * normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }`;
const fragmentShader = `
  varying vec3 facing;
  uniform vec3 tint;
  uniform float alpha, depth;
  void main() {
    vec3 n = normalize(facing);
    float rim = 1. - clamp(n.z, 0., 1.);
    float key = dot(n, normalize(vec3(-.46,.8,.36)));
    // A broad diffuse fill keeps the face light enough for text. Reserve
    // the specular highlights for the upper edge, outside the name.
    float light = smoothstep(-.82, 1., key);
    vec3 base = tint * (.91 + .085 * light) + vec3(.02,.027,.031);
    vec3 rgb = mix(base, vec3(1.,.998,.984), .41 * light * light);
    rgb *= 1. - rim * (.28 - .16*light);
    rgb += (.14 + .04 * depth) * smoothstep(.53, .96, rim);
    float shine = dot(n, normalize(vec3(-.41,.72,.54)));
    rgb = mix(rgb, vec3(1.), .72 * pow(max(0.,shine), 64.));
    float bounce = dot(n,normalize(vec3(.42,-.85,.28)));
    rgb += vec3(.105,.094,.072) * pow(max(0.,bounce), 18.);
    gl_FragColor = vec4(rgb,alpha);
  }`;

function makeScene() {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("webgl2", { alpha: true, antialias: true });
  if (!context) return;
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.setSize(960, 536, false);
  const camera = new OrthographicCamera(0, 480, 268, 0, 1, 720);
  camera.position.z = 360;
  const scene = new Scene(), geometry = new SphereGeometry(1, 48, 32);
  const spheres: Mesh<SphereGeometry, ShaderMaterial>[] = [];
  function draw(c: Context, orbs: Orb[]) {
    if (renderer.getContext().isContextLost()) return false;
    while (spheres.length < orbs.length) {
      const surface = new ShaderMaterial({ vertexShader, fragmentShader, transparent: true,
        uniforms: { tint: { value: new Color() }, alpha: { value: 1 }, depth: { value: 0 } } });
      const mesh = new Mesh(geometry, surface);
      scene.add(mesh); spheres.push(mesh);
    }
    spheres.forEach((sphere, i) => {
      const orb = orbs[i];
      sphere.visible = !!orb?.size;
      if (!sphere.visible) return;
      sphere.position.set(orb.x, 268 - orb.y, orb.z * 145);
      sphere.scale.setScalar(orb.size);
      const { tint, alpha, depth } = sphere.material.uniforms;
      tint.value.set(orb.color).convertLinearToSRGB();
      alpha.value = orb.opacity; depth.value = orb.z;
    });
    renderer.render(scene, camera);
    c.drawImage(canvas, 0, 0, 480, 268);
    return true;
  }
  return { draw, dispose() {
    spheres.forEach(({ material }) => material.dispose());
    geometry.dispose(); renderer.dispose(); renderer.forceContextLoss();
  } };
}

function drawFallback(c: Context, { x, y, size: r, color, opacity }: Orb) {
  if (!r) return;
  c.save(); c.translate(x, y); c.globalAlpha *= opacity;
  c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.clip();
  c.fillStyle = color; c.fillRect(-r, -r, r * 2, r * 2);
  const light = c.createRadialGradient(-r * .42, -r * .72, 0, -r * .14, -r * .24, r * 1.23);
  light.addColorStop(0, "#ffffffcd"); light.addColorStop(.16, "#ffffff55"); light.addColorStop(.51, "#ffffff00");
  light.addColorStop(.88, "#172b4329"); light.addColorStop(1, "#ffffef50");
  c.fillStyle = light; c.fillRect(-r, -r, r * 2, r * 2); c.restore();
}

function shadow(c: Context, { x, y, size, opacity, z }: Orb) {
  if (!size) return;
  c.save(); c.translate(x + size * .035, y + size * .18);
  c.globalAlpha *= opacity * (0.82 + .18 * z);
  const r = size * 1.24, shade = c.createRadialGradient(0, 0, size * .6, 0, 0, r);
  shade.addColorStop(0, "#2e443e38"); shade.addColorStop(1, "#2e443e00");
  c.fillStyle = shade; c.fillRect(-r, -r, 2 * r, 2 * r); c.restore();
}

// Lazily allocate a single context for this recap, and let the same animation
// keep working on devices with WebGL disabled or after a context loss.
export function createPeerOrbs() {
  let scene: ReturnType<typeof makeScene>;
  try { scene = makeScene(); } catch { /* Canvas shading remains available. */ }
  function draw(c: Context, layout: Layout, progress: number, time: number, selected: number, pulse: number) {
    const enter = ease(progress * 3);
    const host = { x: 240, y: 134, z: 0, size: 43 * enter, color: "#d4e5dd", opacity: enter };
    const orbs = layout.map(({ x, y, z, size, color, opacity }, i) => {
      const active = selected === i;
      const scale = .94 + .045 * z + (active ? .035 * Math.sin(Math.PI * clamp(pulse)) : 0);
      return { x, y, z, size: size * scale, color: active ? "#f5cc87" : color, opacity };
    });
    const all = [host, ...orbs];
    all.forEach((orb) => shadow(c, orb));
    if (!scene?.draw(c, all)) all.forEach((orb) => drawFallback(c, orb));
    const focus = orbs[selected];
    if (!focus?.size) return;
    c.save(); c.globalAlpha *= focus.opacity;
    const r = focus.size + 2.5, phase = time * .45 - 1.4, tau = Math.PI * 2;
    c.translate(focus.x, focus.y);
    c.beginPath(); c.arc(0, 0, r, 0, tau); c.lineWidth = 1; c.strokeStyle = "#d7a85e"; c.stroke();
    c.beginPath(); c.arc(0, 0, r, phase - .9, phase); c.lineWidth = 1.8;
    c.lineCap = "round"; c.strokeStyle = "#ae752e"; c.stroke();
    c.translate(r * Math.cos(phase), r * Math.sin(phase));
    c.fillStyle = "#ad7028"; c.strokeStyle = "#fff"; c.lineWidth = 1.3;
    c.beginPath(); c.moveTo(0, -5);
    for (let j = 0; j < 4; j++) { c.quadraticCurveTo(.9, -.9, 5, 0); c.rotate(Math.PI / 2); }
    c.stroke(); c.fill(); c.restore();
  }
  return { draw, dispose() { scene?.dispose(); scene = undefined; } };
}
