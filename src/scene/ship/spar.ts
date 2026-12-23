import * as THREE from "three";
import { HEX, SPAR, SPAR_BLOCKS } from "../dimensions";
import { PartBuilder, type Part } from "./builder";
import { setGreen } from "./green";
import { addMachineField } from "./machinery";
import type { Materials } from "./materials";

const QUARTER = Math.PI / 2;

/** Spar: the long horizontal gun, emitter at the left (−X) tip. */
export function buildSpar(M: Materials, parent: THREE.Object3D, R: () => number, density: number): Part {
  const b = new PartBuilder();
  const rod = (mat: THREE.Material, x: number, r: number, len: number, sides = 8): void =>
    b.add(new THREE.CylinderGeometry(r, r, len, sides).rotateZ(QUARTER), mat, { at: [x, 0, 0] });
  rod(M.metal, 0, SPAR.r, SPAR.half * 2);
  for (const [x, len, h, d, mat] of SPAR_BLOCKS) {
    b.box(M[mat], len, h, d, { at: [x, 0, 0] });
    if (len < 1) continue;
    // Machinery on the four long sides of each block.
    for (let k = 0; k < 4; k++) {
      const flat = k % 2 === 0, side = new THREE.Matrix4().makeRotationX(k * QUARTER).setPosition(x, 0, 0);
      side.multiply(new THREE.Matrix4().makeTranslation(0, 0, (flat ? d : h) / 2));
      addMachineField(b, M, R, { w: len * .94, h: (flat ? h : d) * .9, perM2: 2.6 * density, size: .55, within: side });
    }
  }
  // Collars and four conduits along the whole barrel.
  for (let x = -SPAR.half + 1; x < SPAR.half; x += 1.45) if (Math.abs(x) > 4.6) rod(M.dark, x, SPAR.r + .16, .34, 12);
  for (let k = 0; k < 4; k++) {
    const a = (k + .5) * QUARTER, y = Math.sin(a) * 1.22, z = Math.cos(a) * 1.22;
    for (const s of [1, -1]) b.pipe(M.metal, [s * 4.6, y, z], [s * SPAR.half, y, z], .11);
  }
  // Focusing coils behind the emitter.
  for (let i = 0; i < 4; i++) { rod(M.dark, -21.45 - i * .55, 1.5 - i * .17, .22, 16); rod(M.coil, -21.72 - i * .55, 1.36 - i * .17, .12, 16); }

  const hexagon = (r: number, depth: number): THREE.BufferGeometry => new THREE.CylinderGeometry(r, r, depth, 6).rotateX(QUARTER);
  b.add(hexagon(HEX.r, HEX.depth), M.hull, { at: [HEX.x, 0, 0] });
  for (const z of [1, -1]) {
    const face = HEX.depth / 2;
    b.add(hexagon(HEX.face + .35, .2), M.dark, { at: [HEX.x, 0, z * (face + .08)] });
    b.add(hexagon(HEX.face, .2), M.hex, { at: [HEX.x, 0, z * (face + .16)] });
    // An iris of bars over the lit hexagon.
    for (let i = 0; i < 3; i++) b.box(M.dark, HEX.face * 2, .12, .12, { at: [HEX.x, 0, z * (face + .31)], rot: [0, 0, i * Math.PI / 3 + Math.PI / 6] });
    b.add(new THREE.TorusGeometry(HEX.face * .52, .07, 6, 6), M.dark, { at: [HEX.x, 0, z * (face + .32)] });
    b.box(M.dark, 3.7, 1.3, .16, { at: [7.4, 0, z * 1.32] }); b.box(M.green, 3.2, .62, .1, { at: [7.4, 0, z * 1.42] });
    for (let i = 0; i < 5; i++) b.box(M.dark, .1, .7, .1, { at: [6.2 + i * .6, 0, z * 1.48] });
    b.box(M.green, .9, .5, .1, { at: [-14.8, .4, z * 1.36] });
  }
  for (const side of [1, -1]) {
    b.add(new THREE.ConeGeometry(1.25, 2.6, 8).rotateZ(side * QUARTER), M.metal, { at: [-side * (SPAR.half + 1.2), 0, 0] });
    for (let i = 0; i < 22; i++) b.lamp(i / 11, .14, { at: [side * (5 + i * .78), 1.36, 0], rot: [QUARTER, 0, 0] });
  }
  // Cooling fins.
  for (let i = 0; i < 6; i++) {
    const h = 2 + R() * 1.4;
    b.add(new THREE.ConeGeometry(.22, h, 6), M.orange, { at: [8.2 + i * .55, 1.2 + h / 2 - .3, (R() - .5) * 1.6], rot: [0, 0, -.35 - R() * .4] });
  }
  return {
    group: b.build(parent, M.lamps),
    update(s) { setGreen(M.hex, s.green * .55 + s.charge * 3 + s.beam * 2); },
  };
}
