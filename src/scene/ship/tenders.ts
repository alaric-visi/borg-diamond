import * as THREE from "three";
import { PartBuilder, type Part } from "./builder";
import { green, setGreen } from "./green";
import type { Materials } from "./materials";

interface Orbit {
  r: number;
  speed: number;
  offset: number;
  plane: THREE.Quaternion;
  size: number;
}

/** Tender craft: small ships circling the vessel, which give it scale. */
export function buildTenders(M: Materials, parent: THREE.Object3D, R: () => number, count: number): Part {
  const b = new PartBuilder();
  b.box(M.metal, .5, .34, 1.5); for (const x of [-.45, .45]) b.box(M.metal, .18, .24, 1.2, { at: [x, -.04, -.3] }); b.box(M.metal, .8, .1, .4, { at: [0, 0, -.3] }); b.box(M.metal, .24, .26, .5, { at: [0, .28, -.2] });
  const body = b.build(new THREE.Group()).children[0] as THREE.Mesh;
  const craft = new THREE.InstancedMesh(body.geometry, M.metal, count);
  const glowMat = new THREE.MeshBasicMaterial({ color: green() }), glow = new THREE.InstancedMesh(new THREE.BoxGeometry(.4, .16, .1).translate(0, 0, -.8), glowMat, count);
  craft.frustumCulled = glow.frustumCulled = false;
  const group = new THREE.Group(); group.add(craft, glow); parent.add(group);
  const orbits = Array.from({ length: count }, (): Orbit => ({
    r: 30 + R() * 12, speed: (R() < .5 ? -1 : 1) * (.09 + R() * .13), offset: R() * Math.PI * 2, size: .4 + R() * .45,
    plane: new THREE.Quaternion().setFromEuler(new THREE.Euler((R() - .5) * 1.5, 0, (R() - .5) * 1.5)),
  }));
  const pose = new THREE.Object3D(), ahead = new THREE.Vector3();
  return {
    group,
    update(s) {
      orbits.forEach((o, i) => {
        const at = (v: THREE.Vector3, a: number): THREE.Vector3 => v.set(Math.cos(a) * o.r, Math.sin(a * 3 + o.offset) * 1.6, Math.sin(a) * o.r).applyQuaternion(o.plane);
        const a = o.offset + s.t * o.speed;
        at(pose.position, a); pose.lookAt(at(ahead, a + .02 * Math.sign(o.speed))); pose.scale.setScalar(o.size); pose.updateMatrix();
        craft.setMatrixAt(i, pose.matrix); glow.setMatrixAt(i, pose.matrix);
      });
      craft.instanceMatrix.needsUpdate = glow.instanceMatrix.needsUpdate = true;
      setGreen(glowMat, 1.5 + 1.5 * s.f.high);
    },
  };
}
