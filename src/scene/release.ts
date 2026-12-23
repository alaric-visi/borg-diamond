import type * as THREE from "three";

/**
 * Lets go of the CPU copies of static geometry and textures once they are on the GPU, where the film's only use of
 * them is. Call it after the first frame has been drawn.
 */
export function releaseUploads(root: THREE.Object3D, textures: readonly THREE.DataTexture[]): void {
  const empty = new Float32Array(0);
  root.traverse(o => {
    const { geometry } = o as THREE.Mesh;
    if (!geometry) return;
    // Culling still needs the bounds; drawing goes by `count`, which stays.
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    for (const a of Object.values(geometry.attributes)) (a as THREE.BufferAttribute).array = empty;
  });
  for (const t of textures) t.image = { ...t.image, data: new Uint8Array(0) };
}
