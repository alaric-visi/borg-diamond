import * as THREE from "three";
import { GIRDER } from "../dimensions";
import { PartBuilder } from "./builder";
import { addMachineField } from "./machinery";
import type { Materials } from "./materials";

/** Bent girders sweeping past the spindle, one on each face. */
export function buildGirders(M: Materials, parent: THREE.Object3D, R: () => number, density: number): void {
  const b = new PartBuilder();
  for (const side of [1, -1]) {
    const z = GIRDER.z * side, pts = GIRDER.pts.map(([x, y]) => [x * side, y] as const);
    pts.slice(1).forEach(([x1, y1], i) => {
      const [x0, y0] = pts[i], len = Math.hypot(x1 - x0, y1 - y0);
      // X along the girder, Z out of the ship on this side.
      const beam = new THREE.Matrix4().makeRotationZ(Math.atan2(y1 - y0, x1 - x0)).setPosition((x0 + x1) / 2, (y0 + y1) / 2, z);
      if (side < 0) beam.multiply(new THREE.Matrix4().makeRotationX(Math.PI));
      b.box(M.metal, len + .6, 1.5, 1, { within: beam });
      for (const y of [-.68, .68]) b.box(M.dark, len, .2, .3, { at: [0, y, .6], within: beam });
      for (let x = -len / 2 + .8; x < len / 2; x += 1.05) b.box(M.dark, .16, 1.62, 1.14, { at: [x, 0, 0], within: beam });
      addMachineField(b, M, R, { w: len * .9, h: 1, perM2: 1.8 * density, size: .6, within: beam.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, .5)) });
      for (let x = -len / 2 + .6; x < len / 2; x += .7) b.lamp((i * 11 + x) / 10, .12, { at: [x, .68, .77], within: beam });
    });
    for (const [x, y] of pts) {
      b.add(new THREE.CylinderGeometry(.95, .95, 1.4, 8).rotateX(Math.PI / 2), M.dark, { at: [x, y, z] });
      b.add(new THREE.CylinderGeometry(.55, .65, 1.8, 8).rotateX(Math.PI / 2), M.metal, { at: [x, y, z] });
    }
  }
  b.build(parent, M.lamps);
}
