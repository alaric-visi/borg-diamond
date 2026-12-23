import * as THREE from "three";
import { phase } from "../../core/math";
import { SPAR } from "../dimensions";
import type { Part } from "./builder";
import { beamMaterial, chargeMaterial, shockMaterial } from "./energy";
import { green, setGreen } from "./green";

/** Beam length, in metres: far enough to leave the frame. */
const REACH = 420;

export interface Emitter extends Part {
  /** Device pixels per design pixel, so particles keep their size at any resolution. */
  setPointScale(k: number): void;
}

/** Emitter, charge particles, beam and shock wave at the left tip. */
export function buildEmitter(parent: THREE.Object3D, R: () => number, density: number): Emitter {
  const group = new THREE.Group(); group.position.x = SPAR.tip; parent.add(group);
  const add = <T extends THREE.Object3D>(o: T): T => { group.add(o); return o; };

  const tipMat = new THREE.MeshBasicMaterial({ color: green() });
  const tip = add(new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), tipMat));

  // Three nested shells: a white-hot thread, a twisting green sheath and a wide haze. [radius, heat, filaments, gain]
  const tube = new THREE.CylinderGeometry(1, 1, 1, 40, 1, true).rotateZ(Math.PI / 2).translate(-.5, 0, 0);
  const shells = ([[.55, 1, 0, 5], [1.25, .25, 1.6, 1.3], [2.9, 0, 0, .34]] as const).map(([r, hot, fil, gain]) => {
    const mat = beamMaterial(hot, fil);
    mat.uniforms.uLen.value = REACH;
    return { r, gain, mat, mesh: add(new THREE.Mesh(tube, mat)) };
  });

  const shockMat = shockMaterial(), shock = add(new THREE.Mesh(new THREE.CircleGeometry(1, 128), shockMat));
  shock.rotation.y = Math.PI / 2;
  const light = add(new THREE.PointLight(green(), 0, 90, 1)); light.position.x = 2;

  const count = Math.round(2200 * density), dir = new Float32Array(count * 3), spark = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const u = R() * 2 - 1, ph = R() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    dir.set([u * .6 - .6, s * Math.cos(ph), s * Math.sin(ph)], i * 3);
    spark.set([6 + R() * 15, R(), R() * R(), .5 + R() * .7], i * 4); // start radius, offset, size, speed
  }
  const chargeMat = chargeMaterial(), geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(dir, 3)); geo.setAttribute("aSpark", new THREE.BufferAttribute(spark, 4));
  const sparks = add(new THREE.Points(geo, chargeMat)); sparks.frustumCulled = false;

  return {
    group,
    setPointScale(k) { chargeMat.uniforms.uPx.value = k; },
    update(s) {
      tip.scale.setScalar(.3 + .6 * s.charge + .8 * s.beam);
      setGreen(tipMat, .4 + 3 * s.charge + 4 * s.beam);
      for (const { r, gain, mat, mesh } of shells) {
        mesh.visible = s.beam > .001;
        mesh.scale.set(REACH, r * s.beamW, r * s.beamW);
        mat.uniforms.uT.value = s.t; mat.uniforms.uK.value = gain * s.beam;
      }
      shock.visible = s.shock >= 0 && s.shock < 2.6;
      if (shock.visible) {
        shock.scale.setScalar(3 + 52 * Math.pow(s.shock, .6));
        shockMat.uniforms.uT.value = s.t; shockMat.uniforms.uK.value = 1.3 * (1 - phase(0, 2.6, s.shock));
      }
      light.intensity = 14 * s.charge + 46 * s.beam;
      sparks.visible = s.charge > .01;
      chargeMat.uniforms.uT.value = s.t; chargeMat.uniforms.uK.value = s.charge;
    },
  };
}
