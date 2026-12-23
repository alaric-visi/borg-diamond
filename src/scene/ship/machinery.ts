import * as THREE from "three";
import type { PartBuilder } from "./builder";
import type { Materials } from "./materials";

/** Adds one random piece of surface machinery standing on the local XY plane, facing +Z, about `size` metres across. */
export function addMachine(b: PartBuilder, M: Materials, R: () => number, size: number, within: THREE.Matrix4): void {
  const kind = R(), w = size * (.5 + R() * .9), h = size * (.4 + R() * .8), d = size * (.14 + R() * .3), slide = R() * 14;
  const skin = R() < .45 ? M.dark : R() < .6 ? M.metal : M.hull;
  if (kind < .4) {
    // A housing with a smaller one on top.
    b.box(skin, w, h, d, { at: [0, 0, d / 2], within, slide });
    b.box(M.dark, w * .55, h * .5, d * .6, { at: [w * .12, -h * .1, d * 1.3], within, slide });
  } else if (kind < .62) {
    // Radiator: a base and upright fins.
    b.box(M.dark, w, h, d * .4, { at: [0, 0, d * .2], within, slide });
    const n = 3 + Math.floor(R() * 3);
    for (let i = 0; i < n; i++) b.box(M.metal, w * .07, h * .86, d * .8, { at: [w * ((i + .5) / n - .5) * .9, 0, d * .8], within, slide });
  } else if (kind < .8) {
    // Paired pipes with a clamp.
    const r = size * .055, along = R() < .5;
    for (const o of [-1.6, 1.6]) {
      if (along) b.pipe(M.metal, [-w * .7, o * r, r * 1.4], [w * .7, o * r, r * 1.4], r, within);
      else b.pipe(M.metal, [o * r, -h * .7, r * 1.4], [o * r, h * .7, r * 1.4], r, within);
    }
    b.box(M.dark, size * .24, size * .24, r * 3.4, { at: [0, 0, r * 1.7], within, slide });
  } else if (kind < .92) {
    // Tank or turret.
    b.add(new THREE.CylinderGeometry(w * .3, w * .36, d * 1.3, 8).rotateX(Math.PI / 2), skin, { at: [0, 0, d * .65], within, slide });
    b.add(new THREE.CylinderGeometry(w * .16, w * .16, d * .5, 8).rotateX(Math.PI / 2), M.metal, { at: [0, 0, d * 1.5], within, slide });
  } else {
    // Whip aerial.
    b.box(M.dark, size * .16, size * .16, d * .6, { at: [0, 0, d * .3], within, slide });
    b.pipe(M.metal, [0, 0, 0], [size * .15 * (R() - .5), size * .15 * (R() - .5), size * (.9 + R() * .8)], size * .022, within);
  }
}

/** Covers a `w` × `h` rectangle, centred on the local origin and facing +Z, with `perM2` machines a square metre. */
export function addMachineField(
  b: PartBuilder, M: Materials, R: () => number, { w, h, perM2, size = .8, within }: { w: number; h: number; perM2: number; size?: number; within: THREE.Matrix4 },
): void {
  const n = Math.round(w * h * perM2);
  for (let i = 0; i < n; i++) {
    const s = Math.min(size * (.45 + R() * .8), w, h), at = new THREE.Matrix4().makeTranslation((R() - .5) * (w - s), (R() - .5) * (h - s), 0);
    addMachine(b, M, R, s, at.premultiply(within));
  }
}
