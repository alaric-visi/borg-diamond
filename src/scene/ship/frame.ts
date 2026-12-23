import * as THREE from "three";
import { QUAD, type Vec2 } from "../dimensions";
import { centroid, inPoly } from "../geometry";
import { PartBuilder, type Part } from "./builder";
import { addMachine, addMachineField } from "./machinery";
import type { Materials } from "./materials";

/** Diamond frame: four quadrant plates with open windows and a heavy rim, sliding outward on the unfold. */
export function buildFrame(M: Materials, parent: THREE.Object3D, R: () => number, density: number): Part {
  const group = new THREE.Group(); parent.add(group);
  const quads = ([[1, 1], [-1, 1], [-1, -1], [1, -1]] as const).map(([sx, sy]) => ({ sx, sy, g: buildQuadrant(M, group, R, density, sx, sy) }));
  return {
    group,
    update(s) {
      group.rotation.z = s.frameRot;
      for (const q of quads) q.g.position.set(q.sx * s.unfold, q.sy * s.unfold, q.sx * q.sy * s.unfold * .35);
    },
  };
}

/** Scales a polygon about its centroid. */
const grow = (poly: readonly Vec2[], k: number): Vec2[] => {
  const [cx, cy] = centroid(poly);
  return poly.map(([x, y]): Vec2 => [cx + (x - cx) * k, cy + (y - cy) * k]);
};

/** Points every `gap` metres round a polygon, with the distance travelled. */
function* walk(poly: readonly Vec2[], gap: number): Generator<readonly [x: number, y: number, dist: number]> {
  let total = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i], [x1, y1] = poly[(i + 1) % poly.length], len = Math.hypot(x1 - x0, y1 - y0);
    for (let d = gap / 2; d < len; d += gap) yield [x0 + (x1 - x0) * d / len, y0 + (y1 - y0) * d / len, total + d];
    total += len;
  }
}

const FACES = [1, -1] as const;

function buildQuadrant(M: Materials, parent: THREE.Object3D, R: () => number, density: number, sx: 1 | -1, sy: 1 | -1): THREE.Group {
  const b = new PartBuilder(), skin = QUAD.t / 2;
  const wound = (pts: readonly Vec2[], clockwise: boolean): THREE.Vector2[] => {
    const v = pts.map(([x, y]) => new THREE.Vector2(x * sx, y * sy));
    return THREE.ShapeUtils.isClockWise(v) === clockwise ? v : v.reverse();
  };
  const slab = (mat: THREE.Material, depth: number, z: number, pts: readonly Vec2[], hole?: readonly Vec2[]): void => {
    const s = new THREE.Shape(wound(pts, false));
    if (hole) s.holes.push(new THREE.Path(wound(hole, true)));
    b.add(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }).translate(0, 0, z - depth / 2), mat);
  };
  /** Frame at a point of the plate, `h` above it, facing out of face `z`. */
  const onFace = (x: number, y: number, z: 1 | -1, h = skin): THREE.Matrix4 =>
    new THREE.Matrix4().makeRotationY(z > 0 ? 0 : Math.PI).setPosition(x * sx, y * sy, z * h);

  slab(M.hull, QUAD.t, 0, QUAD.outer, QUAD.hole);
  const lip = grow(QUAD.hole, 1.16);
  for (const z of FACES) slab(M.dark, .5, z * (skin + .25), lip, QUAD.hole);
  slab(M.dark, .4, -.5, QUAD.back);

  // Trusses across the window, and lights round its lip.
  const [cx, cy] = centroid(QUAD.hole);
  QUAD.hole.forEach(([x, y], i) => {
    const [nx, ny] = QUAD.hole[(i + 2) % QUAD.hole.length];
    for (const z of [-.75, .75]) b.pipe(M.metal, [x * sx, y * sy, z], [nx * sx, ny * sy, z], .1);
    b.pipe(M.dark, [x * sx, y * sy, -.75], [cx * sx, cy * sy, .75], .08);
  });
  const lipMid = grow(QUAD.hole, 1.08);
  for (const z of FACES) for (const [x, y, d] of walk(lipMid, .8)) b.lamp(d / 9, .15, { at: [x * sx, y * sy, z * (skin + .52)] });

  // Layered armour: a jittered grid of raised tiles, wherever all four corners land on the plate.
  const keepOut = grow(QUAD.hole, 1.25), onPlate = (x: number, y: number): boolean => inPoly(x, y, QUAD.outer) && !inPoly(x, y, keepOut);
  for (const z of FACES) for (let x = 4.7; x < 21; x += 1.15) for (let y = 1.6; y < 19; y += .95) {
    const w = 1.15 * (R() < .3 ? 1.9 : .9), h = .95 * (R() < .3 ? 1.9 : .88), t = .1 + R() * R() * .55, mx = x + w / 2, my = y + h / 2;
    if (R() < .24 || ![[x, y], [x + w, y], [x, y + h], [x + w, y + h]].every(([px, py]) => onPlate(px, py))) continue;
    b.box(R() < .62 ? M.hull : R() < .5 ? M.metal : M.dark, w, h, t, { at: [0, 0, t / 2], within: onFace(mx, my, z), slide: R() * 14 });
  }

  // Rim: a heavy bar along the diamond's outer edge, clamped, piped and lit from end to end.
  const { a, b: e, w, t } = QUAD.rim, L = Math.hypot(e[0] - a[0], e[1] - a[1]);
  const dir: Vec2 = [(e[0] - a[0]) / L, (e[1] - a[1]) / L], n: Vec2 = [-dir[1], dir[0]];
  const along = (d: number, k: number): Vec2 => [a[0] + dir[0] * d + n[0] * k, a[1] + dir[1] * d + n[1] * k];
  slab(M.hull, t, 0, [along(0, 0), along(L, 0), along(L, w), along(0, w)]);
  const tilt = Math.atan2(dir[1] * sy, dir[0] * sx);
  /** Frame on the rim: X along it, Z out of face `z`. */
  const onRim = (d: number, k: number, z: 1 | -1, h: number): THREE.Matrix4 => onFace(...along(d, k), z, h).multiply(new THREE.Matrix4().makeRotationZ(z * tilt));
  for (const z of FACES) {
    slab(M.metal, .3, z * (t / 2 + .15), [along(0, .55), along(L, .55), along(L, 1.45), along(0, 1.45)]);
    addMachineField(b, M, R, { w: L * .96, h: .9, perM2: 2.4 * density, size: .7, within: onRim(L / 2, 1, z, t / 2 + .3) });
    for (const k of [.2, .38, 1.68]) {
      const [x0, y0] = along(.4, k), [x1, y1] = along(L - .4, k), pz = z * (t / 2 + .1);
      b.pipe(M.metal, [x0 * sx, y0 * sy, pz], [x1 * sx, y1 * sy, pz], .08);
    }
    for (let d = .7; d < L; d += .62) b.lamp(d / 12, .13, { within: onRim(d, 1.86, z, t / 2 + .05) });
  }
  for (let d = 1.4; d < L - 1; d += 2.35) b.box(M.dark, .5, w + .34, t + .7, { within: onRim(d, w / 2, 1, 0), slide: d });
  // Lights along the outermost edge, which draw the diamond's outline from any angle.
  for (let d = .5; d < L; d += .5) for (const z of [-.8, .8]) {
    const [x, y] = along(d, -.04);
    b.lamp(d / 12 + .5, .12, { at: [x * sx, y * sy, z], rot: [Math.PI / 2, 0, tilt] });
  }

  // Machinery and stray lights scattered over the plate.
  const pick = (): Vec2 => {
    for (;;) {
      const x = 5 + R() * 17, y = 1.5 + R() * 18;
      if (onPlate(x, y)) return [x, y];
    }
  };
  for (let i = 0; i < 230 * density; i++) addMachine(b, M, R, .45 + R() * .95, onFace(...pick(), R() < .5 ? 1 : -1, skin + .1));
  for (let i = 0; i < 110; i++) b.lamp(R(), .13 + R() * .06, { within: onFace(...pick(), i % 2 ? 1 : -1, skin + .5) });
  return b.build(parent, M.lamps);
}
