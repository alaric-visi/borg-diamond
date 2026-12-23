import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { FrameState } from "../../film/state";
import { triUV } from "../geometry";

/** One moving section of the vessel. */
export interface Part {
  readonly group: THREE.Group;
  /** Poses the part and drives its lights from one frame of state. */
  update(s: FrameState): void;
}

type Triple = readonly [x: number, y: number, z: number];

export interface Placement {
  at?: Triple;
  /** Euler angles in radians, XYZ order. */
  rot?: Triple;
  /** Applied after `at` and `rot`, for parts placed on a facet or repeated around an axis. */
  within?: THREE.Matrix4;
  /** Shifts the panel texture, in metres, so repeated pieces don't all show the same patch. */
  slide?: number;
}

const ORIGIN = [0, 0, 0] as const;

const matrixOf = ({ at = ORIGIN, rot = ORIGIN, within }: Placement): THREE.Matrix4 => {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)).setPosition(...at);
  return within ? m.premultiply(within) : m;
};

/**
 * Collects static geometry and merges it into one mesh per material, so a section made of thousands of pieces still
 * costs only a few draw calls. Running lights are gathered the same way into one instanced mesh.
 */
export class PartBuilder {
  readonly group = new THREE.Group();
  private readonly buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private readonly lamps: { m: THREE.Matrix4; phase: number }[] = [];

  add(geo: THREE.BufferGeometry, mat: THREE.Material, place: Placement = {}): void {
    const g = triUV(geo, place.slide).applyMatrix4(matrixOf(place)), bucket = this.buckets.get(mat);
    if (bucket) bucket.push(g); else this.buckets.set(mat, [g]);
  }

  box(mat: THREE.Material, w: number, h: number, d: number, place?: Placement): void {
    this.add(new THREE.BoxGeometry(w, h, d), mat, place);
  }

  /** A pipe between two points. */
  pipe(mat: THREE.Material, a: Triple, b: Triple, r: number, within?: THREE.Matrix4): void {
    const p = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(p), len = d.length();
    const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(THREE.Object3D.DEFAULT_UP, d.divideScalar(len)));
    m.setPosition(p.addScaledVector(d, len / 2));
    this.add(new THREE.CylinderGeometry(r, r, len, 6, 1, true), mat, { within: within ? m.premultiply(within) : m });
  }

  /** A running light; lights with neighbouring `phase` values (in turns) flash one after another. */
  lamp(phase: number, size: number, place: Placement): void {
    this.lamps.push({ m: matrixOf(place).scale(new THREE.Vector3(size, size, size * .4)), phase });
  }

  /** Merges everything added so far and returns the finished group. */
  build(parent: THREE.Object3D, lampMaterial?: THREE.Material): THREE.Group {
    for (const [mat, geos] of this.buckets) {
      const mesh = new THREE.Mesh(mergeGeometries(geos), mat);
      // Only the solid, lit surfaces take part in shadows; the glowing ones are light.
      mesh.castShadow = mesh.receiveShadow = mat instanceof THREE.MeshStandardMaterial;
      this.group.add(mesh);
      geos.forEach(g => g.dispose());
    }
    this.buckets.clear();
    if (lampMaterial && this.lamps.length) {
      const geo = new THREE.BoxGeometry(1, 1, 1), lights = new THREE.InstancedMesh(geo, lampMaterial, this.lamps.length);
      geo.setAttribute("aPhase", new THREE.InstancedBufferAttribute(Float32Array.from(this.lamps, l => l.phase), 1));
      this.lamps.forEach((l, i) => lights.setMatrixAt(i, l.m));
      this.group.add(lights);
    }
    parent.add(this.group);
    return this.group;
  }
}
