import * as THREE from "three";
import { rng } from "../core/math";
import type { Quality } from "./quality";
import type { Part } from "./ship/builder";
import { buildCore } from "./ship/core";
import { buildEmitter, type Emitter } from "./ship/emitter";
import { buildFrame } from "./ship/frame";
import { buildGirders } from "./ship/girders";
import { setGreen } from "./ship/green";
import { createMaterials } from "./ship/materials";
import { buildSpar } from "./ship/spar";
import { buildSpindle } from "./ship/spindle";
import { buildTenders } from "./ship/tenders";
import type { PanelMaps } from "./textures";

export type Ship = Part & Pick<Emitter, "setPointScale">;

/** Assembles the vessel from its moving parts. */
export function buildShip(maps: PanelMaps, { density }: Quality): Ship {
  const M = createMaterials(maps), group = new THREE.Group(), emitter = buildEmitter(group, rng(42), density);
  buildGirders(M, group, rng(43), density);
  // Each part has its own seed, so changing one leaves the others as they were.
  const parts: Part[] = [
    emitter, buildCore(M, group), buildSpindle(M, group, rng(44), density, 1, 1), buildSpindle(M, group, rng(45), density, -1, -.8),
    buildSpar(M, group, rng(46), density), buildFrame(M, group, rng(47), density), buildTenders(M, group, rng(48), Math.round(32 * density)),
  ];
  return {
    group,
    setPointScale: emitter.setPointScale,
    update(s) {
      group.position.x = s.recoil;
      setGreen(M.green, s.green); setGreen(M.coil, s.coil);
      M.lamps.uniforms.uT.value = s.t; M.lamps.uniforms.uK.value = s.dots;
      M.hull.emissiveIntensity = .9 * s.dots; M.metal.emissiveIntensity = .5 * s.dots;
      for (const p of parts) p.update(s);
    },
  };
}
