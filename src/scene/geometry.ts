import * as THREE from "three";
import { rng } from "../core/math";
import type { Vec2 } from "./dimensions";

/** Box-projected UVs on flat faces, so the panel texture keeps one scale on every part. */
export function triUV(geo: THREE.BufferGeometry, scale = 1 / 9): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i += 3) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
    for (let k = 0; k < 3; k++) {
      const j = i + k;
      const [u, v] = nx >= ny && nx >= nz ? [p.getZ(j), p.getY(j)] : ny >= nz ? [p.getX(j), p.getZ(j)] : [p.getX(j), p.getY(j)];
      uv[j * 2] = u * scale; uv[j * 2 + 1] = v * scale;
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

export interface PanelTextures {
  /** Greyscale hull panels, recursively subdivided. */
  map: THREE.CanvasTexture;
  /** Running lights and light strips, white on black, for the emissive map. */
  emi: THREE.CanvasTexture;
}

/** Procedural hull-panel colour and emissive textures. */
export function panelTextures(seed: number): PanelTextures {
  const S = 1024, R = rng(seed);
  const mk = (): [HTMLCanvasElement, CanvasRenderingContext2D] => {
    const c = document.createElement("canvas");
    c.width = c.height = S;
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("2D canvas is not available");
    return [c, ctx];
  };
  const [c, g] = mk(), [e, ge] = mk();
  g.fillStyle = "#777b79"; g.fillRect(0, 0, S, S);
  ge.fillStyle = "#000"; ge.fillRect(0, 0, S, S);
  const split = (x: number, y: number, w: number, h: number, depth: number): void => {
    if (depth > 5 || (w < 80 && h < 80) || (depth > 1 && R() < .22)) {
      const v = (95 + R() * 75) | 0;
      g.fillStyle = `rgb(${v},${v + 4},${v + 2})`; g.fillRect(x + 1, y + 1, w - 2, h - 2);
      g.strokeStyle = "rgba(0,0,0,.6)"; g.lineWidth = 2.5; g.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
      if (R() < .4) { g.strokeStyle = "rgba(255,255,255,.08)"; g.lineWidth = 1.5; g.strokeRect(x + 6, y + 6, w - 12, h - 12); }
      ge.fillStyle = "#fff";
      if (R() < .3) {
        const k = (1 + R() * 4) | 0, sx = x + 8 + R() * Math.max(1, w - 50), sy = y + 8 + R() * Math.max(1, h - 20);
        for (let i = 0; i < k; i++) ge.fillRect(sx + i * 9, sy, 4, 4);
      }
      if (R() < .08 && w > 60) ge.fillRect(x + 8, y + h - 10, w * (.3 + R() * .3), 3);
      return;
    }
    if (w > h ? R() < .8 : R() < .2) {
      const s = w * (.3 + R() * .4);
      split(x, y, s, h, depth + 1); split(x + s, y, w - s, h, depth + 1);
    } else {
      const s = h * (.3 + R() * .4);
      split(x, y, w, s, depth + 1); split(x, y + s, w, h - s, depth + 1);
    }
  };
  split(0, 0, S, S, 0);
  const tex = (cv: HTMLCanvasElement): THREE.CanvasTexture => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: tex(c), emi: tex(e) };
}
