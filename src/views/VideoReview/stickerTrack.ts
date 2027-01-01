import { axes, type Camera, type Layer, type Projection } from "./cubeProjection";
import { physicalGrid } from "./pieceConstraints";
import type { Box, Face, Pixels, Point } from "./vision";
import { tintedWhite } from "./whiteFace";

// Rotate the two tangents as well as the centre of each moving sticker.
// Columns are in the same right/down/towards-camera basis as axes(). A
// sticker keeps its *unturned* index until the state machine takes a turn.
function rotate(m: number[], { axis, angle }: Layer) {
  const r = m.slice(), a = 3 * ((axis + 1) % 3), b = 3 * ((axis + 2) % 3);
  const c = Math.cos(angle), s = Math.sin(angle);
  for (let k = 0; k < 3; k++) {
    r[a + k] = c * m[a + k] + s * m[b + k];
    r[b + k] = c * m[b + k] - s * m[a + k];
  }
  return r;
}

// A dark orange sticker can enter the red HSV band in shadow. Use the
// green-minus-blue chroma too. This second classifier is local to the grid:
// grey pixels must never expand the saturated component used for detection.
function photometry({ width, height, data }: Pixels, box: Box, labels: Int8Array) {
  const pad = Math.ceil(0.35 * Math.max(box.w, box.h));
  const l = Math.max(0, Math.floor(box.x) - pad), t = Math.max(0, Math.floor(box.y) - pad);
  const w = Math.min(width, Math.ceil(box.x + box.w) + pad) - l;
  const h = Math.min(height, Math.ceil(box.y + box.h) + pad) - t;
  const patch = new Int8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = (y + t) * width + x + l;
    const r = data[4*k], g = data[4*k+1], b = data[4*k+2];
    let c = labels[k];
    if ((c === 0 || c < 0) && r > 90 && b < 0.12*r && g-b > 0.195*r && g < 0.6*r) c = 3;
    if (c === tintedWhite || (c < 0 && r > 115 && g > 0.88*r && b > 0.88*r && Math.max(g,b) < 1.14*r)) c = 1;
    patch[y*w+x] = c;
  }
  return (x: number, y: number) => x >= l && y >= t && x < l+w && y < t+h ? patch[((y|0)-t)*w+(x|0)-l] : -1;
}

type Trial = { camera: Camera; layer?: Layer; score: number };
const visible = (faces: Face[]) => faces.reduce((n, f) => n + f.cells.filter(c => c >= 0).length, 0);

// Follow the exposed patch, not the centroid of the segmented silhouette:
// covering the bottom rows can make the latter jump by an entire sticker.
// Seek a common translation of several differently coloured sites. A moving
// layer can be an outlier; the 3-D refinement below re-estimates it separately.
function transport(p: Projection, sample: (x: number, y: number) => number): Camera | undefined {
  const [x,y,scale,yaw,tilt,roll] = p.camera;
  const points = p.faces.flatMap(f => (f.sites ?? []).flatMap(({x,y},k) =>
    f.cells[k] < 0 || f.occluded?.includes(k) ? [] : [{ x, y, c: f.cells[k] }]));
  if (points.length < 4) return;
  let best = 0, camera: Camera | undefined;
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
    const dx = i*scale/4, dy = j*scale/4, d = scale*0.18;
    let count = 0, colours = 0, score = -0.08*(i*i+j*j);
    for (const z of points) {
      const u = z.x+dx, v = z.y+dy, c = z.c;
      if (sample(u,v) !== c) continue;
      ++count;
      colours |= 1 << c;
      score += 1 + 0.2*(+(sample(u-d,v)===c) + +(sample(u+d,v)===c) + +(sample(u,v-d)===c) + +(sample(u,v+d)===c));
    }
    if (count >= 4 && (colours & (colours-1)) && score > best) {
      best = score;
      camera = [x+dx,y+dy,scale,yaw,tilt,roll];
    }
  }
  return camera;
}

export function stickerTracker() {
  let previous: Projection | undefined, when = -Infinity;
  return (frame: Pixels, time: number, box: Box, labels: Int8Array, seeds: Camera[], side?: number) => {
    const span = Math.max(box.w, box.h), x = box.x + box.w/2, y = box.y + box.h/2;
    if (Math.min(box.w, box.h) < 22) return;
    const p = previous?.camera;
    const prior = p && time > when && time - when < 0.14 && Math.hypot(p[0]-x,p[1]-y) < 2*p[2] &&
      span > 2.25*p[2] && span < 6*p[2] ? previous : undefined;
    const unit = side ? side/3 : prior?.camera[2] ?? span/4.15;
    const sample = photometry(frame, box, labels);
    const shifted = prior && transport(prior, sample);
    function measure(camera: Camera, layer?: Layer, output?: Face[]) {
      const [cx, cy, scale] = camera;
      if (scale < unit*0.76 || scale > unit*1.34 || Math.hypot(cx-x,cy-y) > unit*(shifted ? 2.2 : prior ? 1.65 : 1.25)) return -Infinity;
      const m = axes(camera), rotated = layer ? rotate(m, layer) : m;
      let value = 0, centres = 0, moving = 0, fixed = 0, mass = 0, consistent = 0;
      let coverage = 0;
      for (let normal = 2; normal >= 0; normal--) {
        const n = 3*normal, u = normal === 0 ? 3 : 0, v = normal === 2 ? 3 : 6;
        const sign = m[n+2] > 0 ? 1 : -1, du = normal === 2 ? 1 : normal === 1 ? sign : -sign, dv = normal === 2 ? 1 : -1;
        if (Math.abs(m[n+2]) < 0.12 && Math.abs(rotated[n+2]) < 0.2) continue;
        const edge = normal === 2 ? undefined : normal === 1 ? sign === 1 ? 2 : 0 : sign === 1 ? 1 : 3;
        const last = prior?.faces.find(f => f.edge === edge);
        const cells = output && Array<number>(9).fill(-1);
        const sites: Point[] | undefined = output && [];
        let count = 0;
        for (let k = 0; k < 9; k++) {
          const i = (k%3-1)*du, j = (Math.floor(k/3)-1)*dv;
          const coord = layer && (3*layer.axis === n ? sign*1.5 : 3*layer.axis === u ? i : j);
          const moves = layer && (layer.sign === 0 ? Math.abs(coord!) < 0.5 : coord! * layer.sign > 0.5);
          const a = moves ? rotated : m;
          const px = cx+sign*1.5*a[n]+i*a[u]+j*a[v], py = cy+sign*1.5*a[n+1]+i*a[u+1]+j*a[v+1];
          sites?.push({ x: px, y: py });
          const facing = sign*a[n+2];
          if (facing < 0.16) continue;
          mass += facing;
          const c = sample(px,py);
          if (c < 0) continue;
          const ux = a[u]*0.32, uy = a[u+1]*0.32, vx = a[v]*0.32, vy = a[v+1]*0.32;
          const votes = +(sample(px+ux,py+uy) === c) + +(sample(px-ux,py-uy) === c) +
            +(sample(px+vx,py+vy) === c) + +(sample(px-vx,py-vy) === c);
          if (votes < 3) { value -= facing*0.22; continue; }
          if (k === 4) {
            if (centres & (1 << (c%3))) value -= 3;
            centres |= 1 << (c%3);
          }
          // Reward actual colour boundaries, rather than subdividing one
          // uniform patch indefinitely. Sticky history can only reward a
          // fresh measurement; it cannot fill in even one unknown pixel.
          const edges = +(sample(px+2*ux,py+2*uy) !== c) + +(sample(px-2*ux,py-2*uy) !== c) +
            +(sample(px+2*vx,py+2*vy) !== c) + +(sample(px-2*vx,py-2*vy) !== c);
          value += facing*((votes === 4 ? 0.82 : 0.42) + edges*0.1 + (last?.cells[k] === c ? 0.13 : 0));
          if (last?.cells[k] === c) consistent++;
          if (cells) cells[k] = c;
          if (moves) moving++; else fixed++;
          count++;
        }
        // Two well populated planes constrain tilt much better than a single
        // face straddling their seam. Ignore slivers and mostly empty planes.
        if (Math.abs(m[n+2]) > 0.32) coverage += Math.max(0, count-3);
        if (output && cells && sites) {
          const corner = (i: number, j: number) => ({
            x: cx+1.5*(sign*m[n]+du*i*m[u]+dv*j*m[v]), y: cy+1.5*(sign*m[n+1]+du*i*m[u+1]+dv*j*m[v+1]),
          });
          const corners = [corner(-1,-1),corner(1,-1),corner(1,1),corner(-1,1)];
          output.push({ cells, sites, corners, edge, quality: count/9, gridQuality: Math.abs(m[n+2]) });
        }
      }
      if (layer && (moving < 2 || fixed < 3)) return -Infinity;
      const w = 3*(Math.abs(m[0])+Math.abs(m[3])+Math.abs(m[6]));
      const h = 3*(Math.abs(m[1])+Math.abs(m[4])+Math.abs(m[7]));
      const clipped = Math.max(0,box.w-w)+Math.max(0,box.h-h);
      // The segmented box shrinks toward the exposed half as a hand enters.
      // Trust an earlier camera only while the new image supports it; do not
      // penalize an actual regrip, a cut, or a newly visible face.
      const recent = shifted ?? prior?.camera;
      const stable = recent && consistent >= 4 ? Math.max(0,1 - 0.48*Math.hypot(cx-recent[0],cy-recent[1])/unit -
        Math.hypot(camera[3]-recent[3],camera[4]-recent[4],camera[5]-recent[5])) : 0;
      return 0.15*coverage + (shifted ? 1.55 : 0.86)*stable + value/(0.5+mass/14) - (layer ? 0.48 : 0) - 3*Math.abs(scale/unit-1) -
        (0.64-0.45*stable)*Math.hypot(cx-x,cy-y)/unit - 1.2*clipped/unit;
    }
    const trials: Trial[] = [];
    function seed(camera: Camera, layer?: Layer) {
      const score = measure(camera, layer);
      if (score > 0) trials.push({ camera: [...camera], layer, score });
    }
    if (prior) {
      seed(prior.camera, prior.layer);
      const [, , , yaw, elevation, roll] = prior.camera;
      for (const offset of [-1,-0.5,0,0.5,1]) seed([x,y+unit*offset,unit,yaw,elevation,roll]);
    }
    if (shifted) {
      const [cx,cy,scale,yaw,tilt,roll] = shifted;
      seed(shifted);
      for (const d of [-0.14,0.14]) {
        seed([cx,cy,scale,yaw,tilt+d,roll]);
        seed([cx,cy,scale,yaw+d,tilt,roll]);
        seed([cx,cy,scale,yaw,tilt,roll+d]);
      }
    }
    for (const camera of seeds) seed(camera);
    // Include both ways of assigning the shared edge. A high-scoring fit
    // shifted by one row must not crowd all other scales out of the search.
    for (const roll of [-0.6,-0.3,0,0.3,0.6]) for (const elevation of [-0.72,0,0.72])
      for (const yaw of [-0.62,0,0.62]) seed([x,y,unit,yaw,elevation,roll]);
    // The visible envelope can be biased by as much as one row. Refit the
    // seam from either side, independent of the last chosen hypothesis.
    for (const camera of seeds.slice(0,3)) {
      const [cx,cy,scale,yaw,tilt,roll] = camera;
      for (const sign of [-1,1]) {
        seed([cx,cy,scale,yaw,sign*0.76,roll]);
        seed([cx,cy+sign*scale*0.55,scale,yaw,tilt,roll]);
      }
    }
    const ranked = (a: Trial, b: Trial) => b.score-a.score;
    const rigid = trials.filter(t => !t.layer).sort(ranked).slice(0,4);
    for (const { camera } of rigid) for (let axis = 0; axis < 3; axis++)
      for (const sign of [-1,0,1]) for (const angle of [-0.59,0.59]) seed(camera,{ axis, sign, angle });
    const best = new Set([...rigid, ...trials.sort(ranked).filter(t => t.layer).slice(0,3)]);
    for (const trial of best) {
      const a = trial.camera;
      for (const d of [0.16,0.073,0.032]) for (let k = 0; k < (trial.layer ? 7 : 6); k++) {
        const origin = k < 6 ? a[k] : trial.layer!.angle;
        let chosen = origin;
        for (const direction of [-1,1]) {
          const next = origin + direction*d*(k < 2 ? unit : k === 2 ? unit*0.53 : 1);
          if (k === 6 && Math.abs(next) > Math.PI / 4) continue;
          if (k < 6) a[k] = next; else trial.layer = { ...trial.layer!, angle: next };
          const score = measure(a, trial.layer);
          if (score > trial.score) { trial.score = score; chosen = next; }
        }
        if (k < 6) a[k] = chosen; else trial.layer = { ...trial.layer!, angle: chosen };
      }
    }
    const result: Projection[] = [], used = new Set<string>();
    for (const trial of [...best].sort(ranked)) {
      if (trial.score < 1.6) continue;
      const raw: Face[] = [];
      measure(trial.camera, trial.layer, raw);
      if (!raw.length || raw[0].edge != null) continue;
      const faces = physicalGrid(raw), read = visible(faces);
      const centres = faces.filter(f => f.cells[4] >= 0).map(f => f.cells[4]%3);
      if (read < 4 || centres.length !== new Set(centres).size) continue;
      const key = faces.map(f => `${f.edge}:${f.cells}`).join();
      if (used.has(key)) continue;
      used.add(key);
      const score = trial.score - 0.75*(visible(raw)-read);
      if (score > 1.5) result.push({ ...trial, faces, score });
    }
    result.sort(ranked);
    if (result[0]?.score >= 3.6) { previous = result[0]; when = time; }
    if (result.length) return result.slice(0,3);
  };
}
