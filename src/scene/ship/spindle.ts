import * as THREE from "three";
import { SPINDLE, type Vec2 } from "../dimensions";
import { PartBuilder, type Part } from "./builder";
import { addMachineField } from "./machinery";
import type { Materials } from "./materials";

const FACETS = 8;
/** Distance from the axis to a facet's middle, for a unit corner radius. */
const APOTHEM = Math.cos(Math.PI / FACETS);
const HALF_WIDTH = Math.sin(Math.PI / FACETS);

/** Frame of a facet between two profile points: X across it, Y along its slope, Z out of the hull. */
function facetFrame(sign: 1 | -1, turn: number, [r0, y0]: Vec2, [r1, y1]: Vec2): THREE.Matrix4 {
  const x = new THREE.Vector3(sign, 0, 0), y = new THREE.Vector3(0, sign * (y1 - y0), (r1 - r0) * APOTHEM).normalize();
  const m = new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y));
  m.setPosition(0, sign * (y0 + y1) / 2, (r0 + r1) / 2 * APOTHEM);
  return m.premultiply(new THREE.Matrix4().makeRotationY(turn));
}

/** Spindle half: an octagonal hourglass above (`sign` 1) or below (-1) the core, turning at `speed` times the spin. */
export function buildSpindle(M: Materials, parent: THREE.Object3D, R: () => number, density: number, sign: 1 | -1, speed: number): Part {
  const b = new PartBuilder(), up = (r: number, y: number): THREE.Vector2 => new THREE.Vector2(r, y * sign);
  const prof = (sign > 0 ? SPINDLE : [...SPINDLE].reverse()).map(([r, y]) => up(r, y));
  b.add(new THREE.LatheGeometry(prof, FACETS, Math.PI / FACETS), M.hull);
  const collar = (r: number, y: number, h: number, mat: THREE.Material, sides = FACETS): void =>
    b.add(new THREE.CylinderGeometry(r, r, h, sides).rotateY(Math.PI / FACETS), mat, { at: [0, sign * y, 0] });

  // Collars where the profile turns, coils round the neck, and a mast on the end.
  for (const [r, y, h] of [[3.62, 8.35, .5], [6.98, 14.7, .36], [7.16, 16.2, .3], [6.12, 17.5, .3], [5.34, 19.5, .34], [4.96, 22.4, .3]]) collar(r, y, h, M.dark);
  for (let i = 0; i < 5; i++) { collar(2.66, 4.55 + i * .62, .3, M.metal, 16); collar(2.6, 4.86 + i * .62, .12, M.coil, 16); }
  for (const [r, y, h] of [[2.4, 23.9, .6], [1.5, 24.4, .5], [.5, 25, .9]]) collar(r, y, h, M.dark);
  b.pipe(M.metal, [0, sign * 25, 0], [0, sign * 27.6, 0], .1);
  b.lamp(.25, .34, { at: [0, sign * 27.7, 0] });

  const r0 = 3.0, y0 = 9.3, r1 = 6.8, y1 = 15.0, len = Math.hypot(r1 - r0, y1 - y0), slope = sign * Math.atan2(r1 - r0, y1 - y0);
  for (let k = 0; k < FACETS; k++) {
    const turn = k * Math.PI / 4, facet = new THREE.Matrix4().makeRotationY(turn), corner = new THREE.Matrix4().makeRotationY(turn + Math.PI / FACETS);
    if (k % 2 === 0) {
      b.box(M.dark, 3.4, .95, .3, { at: [0, sign * 15.6, 6.9 * APOTHEM - .04], within: facet });
      b.box(M.green, 2.9, .34, .12, { at: [0, sign * 15.6, 6.9 * APOTHEM + .1], within: facet });
    }
    b.box(M.dark, 2.5, .62, .26, { at: [0, sign * 21.4, 4.9 * APOTHEM + .04], within: facet });
    b.box(M.green, 2.1, .2, .1, { at: [0, sign * 21.4, 4.9 * APOTHEM + .17], within: facet });
    b.box(M.dark, 2.6, .5, .3, { at: [0, sign * 18.4, 5.6 * APOTHEM + .1], within: facet });
    // A rib down each corner, with a conduit beside it and lights running along it.
    b.box(M.metal, .38, len, .38, { at: [0, sign * (y0 + y1) / 2, (r0 + r1) / 2 + .12], rot: [slope, 0, 0], within: corner });
    for (const o of [-.34, .34]) b.pipe(M.dark, [o, sign * y0, r0 + .06], [o, sign * y1, r1 + .06], .08, corner);
    for (let i = 0; i < 9; i++) {
      const f = (i + .5) / 9;
      b.lamp(i * .07 + k / FACETS, .13, { at: [0, sign * (y0 + (y1 - y0) * f), r0 + (r1 - r0) * f + .36], rot: [slope, 0, 0], within: corner });
    }
    // Machinery on every stretch of facet long enough to hold some.
    SPINDLE.slice(1).forEach((p1, i) => {
      const p0 = SPINDLE[i], h = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      if (h < 1.3 || p1[0] < 1 || p0[1] < 8) return;
      addMachineField(b, M, R, { w: (p0[0] + p1[0]) * HALF_WIDTH * .82, h: h * .84, perM2: 1.5 * density, size: .85, within: facetFrame(sign, turn, p0, p1) });
    });
  }
  const group = b.build(parent, M.lamps);
  return { group, update(s) { group.rotation.y = s.spin * speed; } };
}
