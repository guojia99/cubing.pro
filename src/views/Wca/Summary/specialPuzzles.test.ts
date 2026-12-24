import assert from "node:assert/strict";
import { test } from "node:test";
import { Raycaster, Vector3 } from "three";
import { puzzleModel } from "./puzzleModel";
import { prepareClock, preparePolyhedron, prepareSquare1, type CutPuzzle } from "./specialPuzzles";

function centroid(coords: number[]) {
  const center = new Vector3();
  for (let i = 0; i < coords.length; i += 3) center.add(new Vector3().fromArray(coords, i));
  return center.multiplyScalar(3 / coords.length);
}

// Probe the rendered solids. The local face normal distinguishes different
// stickers on the same piece even when that piece rotates in place.
function readPieces(puzzle: CutPuzzle, probes: { point: Vector3; normal: Vector3 }[]) {
  const model = puzzleModel(puzzle), body = model.group.children[0], ray = new Raycaster();
  function at(step: number) {
    model.sample(1 - step / puzzle.turns.length);
    body.updateMatrixWorld(true);
    return probes.map(({ point, normal }) => {
      ray.set(point.clone().multiplyScalar(body.scale.x).add(normal), normal.clone().negate());
      const hit = ray.intersectObjects(body.children, false)[0];
      assert.ok(hit?.face, `missing piece at step ${step}`);
      return [hit.object.id, ...hit.face.normal.toArray().map((v) => Math.round(v * 100))].join("/");
    });
  }
  return { at, dispose: model.dispose };
}

for (const [kind, name, moves] of [
  ["pyram", "pyraminx", "R L U L B U' R' B L' R' B' l r' b' u"],
  ["minx", "megaminx", "R++ D-- R-- D-- R++ D++ R-- D++ R-- D++ U R-- D++ U'"],
] as const) {
  test(`${name} piece positions and orientations agree with cubing.js after each turn`, async (t) => {
    const { puzzles } = await import("cubing/puzzles");
    const loader = puzzles[name];
    const data = (await loader.pg!()).get3d();
    const stickers = data.stickers.filter((s) => !s.isDup);
    const model = readPieces(preparePolyhedron(kind, moves), stickers.map((s) => {
      const normal = centroid(data.faces[s.face].coords);
      const point = centroid(s.coords).multiplyScalar((kind === "minx" ? 1 : 1 / 3) / normal.length());
      return { point, normal: normal.normalize() };
    }));
    t.after(model.dispose);
    const solved = model.at(0), home = new Map(solved.map((key, i) => [key, stickers[i]]));
    assert.equal(home.size, stickers.length);
    let pattern = (await loader.kpuzzle()).defaultPattern();
    for (const [i, move] of moves.split(" ").entries()) {
      pattern = pattern.applyAlg(move);
      const actual = model.at(i + 1).map((key) => {
        const { orbit, ord, ori } = home.get(key)!;
        return [orbit, ord, ori];
      });
      const expected = stickers.map(({ orbit, ord, ori }) => {
        const { pieces, orientation } = pattern.patternData[orbit];
        const size = orbit === "CENTERS" ? 1 : orbit === "EDGES" ? 2 : 3;
        return [orbit, pieces[ord], ((ori - orientation[ord]) % size + size) % size];
      });
      assert.deepEqual(actual, expected, `turn ${i + 1} ${move}`);
    }
    assert.deepEqual(model.at(0), solved);
  });
}

test("Square-1 wedges stay together through shape changes, slices and reverse seeks", async (t) => {
  const { puzzles } = await import("cubing/puzzles");
  const moves = "(-2,0) / (2,-4) / (3,0) / (-3,0) / (-5,-5) / (-3,-3) / (2,0) / (-3,0) / (0,-1) / (0,-2) /";
  const model = readPieces(prepareSquare1(moves), Array.from({ length: 24 }, (_, i) => {
    const y = i < 12 ? 1 : -1, angle = (i < 12 ? -1 - i : i - 12) * Math.PI / 6;
    const point = new Vector3(0.72 * Math.sin(angle), y, 0.72 * Math.cos(angle));
    return { point, normal: new Vector3(0, y, 0) };
  }));
  t.after(model.dispose);
  let pattern = (await puzzles.square1.kpuzzle()).defaultPattern();
  const solved = model.at(0), expected = [solved];
  for (const move of moves.split(" ")) {
    pattern = pattern.applyAlg(move.replace(",", ", "));
    expected.push(pattern.patternData.WEDGES.pieces.map((i) => solved[i]));
  }
  for (let i = expected.length - 1; i >= 0; i--) assert.deepEqual(model.at(i), expected[i]);
});

test("Clock links all 18 hands across y2, with and without final pin positions", async (t) => {
  const { puzzles } = await import("cubing/puzzles");
  const moves = "UR4+ DR2+ DL1+ UL5+ U3- R2+ D5+ L2- ALL5+ y2 U0+ R2- D4- L2+ ALL3-";
  const clock = prepareClock(moves), pinned = prepareClock(`${moves} UR DL`);
  let pattern = (await puzzles.clock.kpuzzle()).defaultPattern();
  for (const [i, move] of moves.split(" ").entries()) {
    pattern = pattern.applyAlg(move);
    const { pieces, orientation } = pattern.patternData.DIALS;
    assert.deepEqual(pieces.map((k) => (clock.states[i + 1].hours[k] % 12 + 12) % 12), orientation);
  }
  assert.deepEqual(clock.states.at(-1)!.hours, pinned.states.at(-1)!.hours);
  assert.equal(clock.states.at(-1)!.pins, 15);
  assert.equal(pinned.states.at(-1)!.pins, 6);
  const model = puzzleModel(pinned), body = model.group.children[0];
  t.after(model.dispose);
  for (const [step, angle] of [[0, 0], [9.5, Math.PI / 2], [16, Math.PI], [9, 0], [10, Math.PI]]) {
    model.sample(1 - step / pinned.turns.length);
    assert.ok(Math.abs(body.rotation.y - angle) < 1e-8);
  }
});

test("legacy spacing and primes are safe to normalize, broken turns and blocked slices are rejected", () => {
  assert.deepEqual(preparePolyhedron("minx", "R--D-- U′"), preparePolyhedron("minx", "R-- D-- U'"));
  assert.deepEqual(preparePolyhedron("pyram", "R U’ r’"), preparePolyhedron("pyram", "R U' r'"));
  assert.throws(() => preparePolyhedron("minx", "R++ D- U'"));
  assert.throws(() => prepareSquare1("(-1, 0) /"));
  assert.throws(() => prepareSquare1("(1,0) / ?"));
  assert.throws(() => prepareClock("UR4+ y2 UL R3-"));
});
