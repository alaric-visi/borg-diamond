import * as THREE from "three";
import { CORE } from "../dimensions";
import { PartBuilder, type Part } from "./builder";
import type { Materials } from "./materials";

/** Vertices of a geodesic sphere, without repeats. */
function geodesicPoints(r: number): THREE.Vector3[] {
  const p = new THREE.IcosahedronGeometry(r, 1).attributes.position, seen = new Map<string, THREE.Vector3>();
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i);
    seen.set(v.toArray().map(x => x.toFixed(2)).join(), v);
  }
  return [...seen.values()];
}

/** Adds a triangular armour plate for every face of the geodesic sphere, shrunk so light escapes between them. */
function addArmour(b: PartBuilder, M: Materials): void {
  const p = new THREE.IcosahedronGeometry(1, 1).attributes.position;
  for (let i = 0; i < p.count; i += 3) {
    const tri = [0, 1, 2].map(k => new THREE.Vector3().fromBufferAttribute(p, i + k));
    const mid = tri.reduce((s, v) => s.add(v), new THREE.Vector3()).divideScalar(3);
    // Each layer is a frustum pointing outward: [shrink, inner radius, outer radius, material].
    for (const [k, r0, r1, mat] of [[.8, .9, 1, M.hull], [.46, 1, 1.03, M.metal], [.2, 1.03, 1.05, M.dark]] as const) {
      const ring = (r: number, s: number): THREE.Vector3[] => tri.map(v => v.clone().lerp(mid, 1 - s).multiplyScalar(r * CORE.r));
      const lo = ring(r0, k), hi = ring(r1, k * .94), out: THREE.Vector3[] = [...hi];
      for (let j = 0; j < 3; j++) { const n = (j + 1) % 3; out.push(lo[j], lo[n], hi[n], lo[j], hi[n], hi[j]); }
      b.add(new THREE.BufferGeometry().setFromPoints(out), mat, { slide: i * .37 });
    }
  }
}

/** Core: a plasma reactor behind armour plates that part on the beat, caged in a pale geodesic web. */
export function buildCore(M: Materials, parent: THREE.Object3D): Part {
  const b = new PartBuilder();
  addArmour(b, M);
  for (const [y, z] of [[1.6, 1], [-1.9, 1], [1.6, -1], [-1.9, -1]]) {
    b.add(new THREE.TorusGeometry(.62, .2, 8, 16), M.dark, { at: [0, y, z * Math.sqrt(CORE.r * CORE.r - y * y) * 1.04] });
  }
  const plates = b.build(new THREE.Group()), group = new THREE.Group();
  parent.add(group);
  group.add(plates, new THREE.Mesh(new THREE.IcosahedronGeometry(CORE.r * .87, 4), M.reactor));

  const webR = CORE.r * 1.13, pts = geodesicPoints(webR);
  group.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(webR, 1)), M.lattice));
  const nodes = new THREE.InstancedMesh(new THREE.OctahedronGeometry(.1), M.node, pts.length), m = new THREE.Matrix4();
  pts.forEach((v, i) => nodes.setMatrixAt(i, m.makeTranslation(v)));
  group.add(nodes);

  return {
    group,
    update(s) {
      group.rotation.set(s.t * .05, s.coreRot, 0);
      plates.scale.setScalar(1 + .06 * s.breathe);
      M.reactor.uniforms.uT.value = s.t; M.reactor.uniforms.uK.value = .9 * s.power + 1.6 * s.breathe + 1.6 * s.charge + 1.5 * s.beam;
      M.lattice.color.setRGB(.2 * s.lattice, .3 * s.lattice, .42 * s.lattice);
      M.node.color.copy(M.lattice.color).multiplyScalar(5);
    },
  };
}
