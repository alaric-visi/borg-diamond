import * as THREE from "three";
import type { Vec2 } from "./dimensions";
import { PANEL_METRES } from "./textures";

/** Box-projected UVs on flat faces, so the panel texture keeps one scale on every part; `slide` shifts it, in metres. */
export function triUV(geo: THREE.BufferGeometry, slide = 0): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i += 3) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
    for (let k = 0; k < 3; k++) {
      const j = i + k;
      const [u, v] = nx >= ny && nx >= nz ? [p.getZ(j), p.getY(j)] : ny >= nz ? [p.getX(j), p.getZ(j)] : [p.getX(j), p.getY(j)];
      uv[j * 2] = (u + slide) / PANEL_METRES; uv[j * 2 + 1] = (v + slide * .7) / PANEL_METRES;
    }
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Even-odd point-in-polygon test. */
export const inPoly = (x: number, y: number, poly: readonly Vec2[]): boolean => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
};

export const centroid = (poly: readonly Vec2[]): Vec2 =>
  poly.reduce<Vec2>((s, [x, y]) => [s[0] + x / poly.length, s[1] + y / poly.length], [0, 0]);
