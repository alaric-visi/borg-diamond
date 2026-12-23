import * as THREE from "three";
import { clamp01, lerp, rng } from "../core/math";

/** Side of the square of hull covered by one repeat of the panel textures, in metres. */
export const PANEL_METRES = 14;

/** Hull surface maps, all drawn from one panel layout so grooves, wear and lights line up. */
export interface PanelMaps {
  readonly map: THREE.DataTexture;
  readonly normalMap: THREE.DataTexture;
  /** Occlusion, roughness and metalness in the red, green and blue channels. */
  readonly orm: THREE.DataTexture;
  readonly emissiveMap: THREE.DataTexture;
}

/** One 8-bit value per texel, drawn into with rectangles. */
class Layer {
  readonly px: Uint8Array;
  constructor(readonly size: number, fill = 0) { this.px = new Uint8Array(size * size).fill(fill); }
  rect(x: number, y: number, w: number, h: number, v: number): void {
    const S = this.size, x0 = Math.max(0, Math.round(x)), x1 = Math.min(S, Math.round(x + w));
    if (x1 <= x0) return;
    for (let j = Math.max(0, Math.round(y)); j < Math.min(S, Math.round(y + h)); j++) this.px.fill(v, j * S + x0, j * S + x1);
  }
}

/** Tileable value noise in 0..1, `cells` across the texture, summed over `octaves`. */
function tileNoise(size: number, cells: number, octaves: number, R: () => number): Float32Array {
  const out = new Float32Array(size * size);
  for (let o = 0, c = cells, a = .5; o < octaves; o++, c *= 2, a /= 2) {
    const grid = Float32Array.from({ length: c * c }, R), k = c / size;
    for (let y = 0; y < size; y++) {
      const gy = y * k, j = Math.floor(gy), fy = gy - j, r0 = j * c, r1 = ((j + 1) % c) * c, sy = fy * fy * (3 - 2 * fy);
      for (let x = 0; x < size; x++) {
        const gx = x * k, i = Math.floor(gx), fx = gx - i, i1 = (i + 1) % c, sx = fx * fx * (3 - 2 * fx);
        out[y * size + x] += a * lerp(lerp(grid[r0 + i], grid[r0 + i1], sx), lerp(grid[r1 + i], grid[r1 + i1], sx), sy);
      }
    }
  }
  return out;
}

/** The painted layers before they are packed into textures. */
interface Paint {
  height: Layer;
  tone: Layer;
  rough: Layer;
  metal: Layer;
  /** 0 dark, 1..127 amber light, 128..255 green light. */
  glow: Layer;
}

/** Fills one panel: a raised plate with one of several kinds of machinery on it. */
function paintPanel(p: Paint, R: () => number, u: number, x: number, y: number, w: number, h: number): void {
  const top = 135 + R() * 80, tone = 92 + R() * 92, gap = 1.5 * u;
  p.height.rect(x + gap, y + gap, w - 2 * gap, h - 2 * gap, top);
  p.tone.rect(x + gap, y + gap, w - 2 * gap, h - 2 * gap, tone);
  p.rough.rect(x + gap, y + gap, w - 2 * gap, h - 2 * gap, 150 + R() * 70);
  p.metal.rect(x + gap, y + gap, w - 2 * gap, h - 2 * gap, 150 + R() * 80);
  const kind = R(), m = 5 * u, iw = w - 2 * m, ih = h - 2 * m;
  if (iw < 6 * u || ih < 6 * u) return;
  if (kind < .2) {
    // Vent: a recess crossed by slats.
    p.height.rect(x + m, y + m, iw, ih, 45); p.tone.rect(x + m, y + m, iw, ih, 45);
    for (let s = 0; s < ih; s += 5 * u) { p.height.rect(x + m, y + m + s, iw, 2.5 * u, top); p.tone.rect(x + m, y + m + s, iw, 2.5 * u, tone * .85); }
  } else if (kind < .42) {
    // Stepped plate with a hatch.
    p.height.rect(x + m, y + m, iw, ih, Math.min(250, top + 38)); p.tone.rect(x + m, y + m, iw, ih, tone * 1.12);
    const hw = iw * (.2 + R() * .3), hh = ih * (.25 + R() * .4), hx = x + m + R() * (iw - hw), hy = y + m + R() * (ih - hh);
    p.height.rect(hx, hy, hw, hh, 70); p.height.rect(hx + 1.5 * u, hy + 1.5 * u, hw - 3 * u, hh - 3 * u, top); p.tone.rect(hx, hy, hw, hh, tone * .7);
  } else if (kind < .58) {
    // Conduits along the longer side.
    const across = w > h, n = 2 + Math.floor(R() * 4);
    for (let i = 0; i < n; i++) {
      const o = i * 5 * u;
      if (o + 3 * u > (across ? ih : iw)) break;
      const [cx, cy, cw, ch] = across ? [x + m, y + m + o, iw, 3 * u] : [x + m + o, y + m, 3 * u, ih];
      p.height.rect(cx, cy, cw, ch, 250); p.tone.rect(cx, cy, cw, ch, 60 + R() * 110); p.rough.rect(cx, cy, cw, ch, 135);
    }
  }
  // Bolts at the corners.
  if (R() < .5) for (const [bx, by] of [[x + 3 * u, y + 3 * u], [x + w - 5 * u, y + 3 * u], [x + 3 * u, y + h - 5 * u], [x + w - 5 * u, y + h - 5 * u]]) {
    p.height.rect(bx, by, 2 * u, 2 * u, 255); p.tone.rect(bx, by, 2 * u, 2 * u, 190);
  }
  // Windows in short rows, a few of them amber; now and then a thin light strip.
  if (R() < .36) {
    const amber = R() < .3, n = 2 + Math.floor(R() * 8), rows = 1 + Math.floor(R() * 2.4);
    const wx = x + m + R() * Math.max(0, iw - n * 5 * u), wy = y + m + R() * Math.max(0, ih - rows * 6 * u);
    for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
      const lx = wx + i * 5 * u, ly = wy + r * 6 * u;
      if (lx + 3 * u > x + w - gap || ly + 2 * u > y + h - gap || R() < .3) continue;
      p.glow.rect(lx, ly, 2.6 * u, 1.8 * u, amber ? 60 + R() * 67 : 175 + R() * 80);
    }
  } else if (R() < .1 && w > 40 * u) p.glow.rect(x + m, y + h - 5 * u, iw * (.3 + R() * .4), 1.6 * u, 255);
}

/** Subdivides the square into panels and paints each one. */
function paint(S: number, R: () => number): Paint {
  const p: Paint = { height: new Layer(S, 30), tone: new Layer(S, 32), rough: new Layer(S, 215), metal: new Layer(S, 120), glow: new Layer(S) };
  const u = S / 1024;
  const split = (x: number, y: number, w: number, h: number, depth: number): void => {
    if (depth > 8 || Math.max(w, h) < 58 * u || (depth > 3 && R() < .14)) { paintPanel(p, R, u, x, y, w, h); return; }
    const k = .3 + R() * .4;
    if (w > h ? R() < .85 : R() < .15) { split(x, y, w * k, h, depth + 1); split(x + w * k, y, w * (1 - k), h, depth + 1); }
    else { split(x, y, w, h * k, depth + 1); split(x, y + h * k, w, h * (1 - k), depth + 1); }
  };
  split(0, 0, S, S, 0);
  return p;
}

function texture(data: Uint8Array<ArrayBuffer>, size: number, colorSpace: THREE.ColorSpace): THREE.DataTexture {
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = 8; t.colorSpace = colorSpace; t.needsUpdate = true;
  return t;
}

/** Paints the hull's surface maps, `size` pixels square. */
export function panelMaps(seed: number, size: number): PanelMaps {
  const R = rng(seed), p = paint(size, R), n = size * size, H = p.height.px;
  const grime = tileNoise(size, 6, 5, R), scratch = tileNoise(size, 64, 2, R);
  const map = new Uint8Array(n * 4), nor = new Uint8Array(n * 4), orm = new Uint8Array(n * 4), emi = new Uint8Array(n * 4);
  const mask = size - 1, relief = 3.2 * size / 1024 / 255;
  for (let y = 0; y < size; y++) {
    const up = ((y + 1) & mask) * size, dn = ((y - 1) & mask) * size, row = y * size;
    for (let x = 0; x < size; x++) {
      const i = row + x, o = i * 4, e = (x + 1) & mask, w = (x - 1) & mask;
      const dx = H[row + e] - H[row + w], dy = H[up + x] - H[dn + x], edge = Math.min(1, (Math.abs(dx) + Math.abs(dy)) / 160);
      const nx = -dx * relief, ny = -dy * relief, k = 127.5 / Math.hypot(nx, ny, 1);
      nor[o] = nx * k + 127.5; nor[o + 1] = ny * k + 127.5; nor[o + 2] = k + 127.5; nor[o + 3] = 255;
      // Dirt gathers in broad stains; raised edges wear back to bright metal.
      const dirt = clamp01((grime[i] - .42) * 3.2), wear = H[i] > 120 && scratch[i] > .4 ? edge : 0;
      const v = p.tone.px[i] * (1 - .45 * dirt) * (.86 + .28 * scratch[i]) + 70 * wear;
      map[o] = Math.min(255, v * (.97 + .07 * dirt)); map[o + 1] = Math.min(255, v); map[o + 2] = Math.min(255, v * (1.02 - .12 * dirt)); map[o + 3] = 255;
      orm[o] = 255 * clamp01(.3 + H[i] / 190);
      orm[o + 1] = Math.min(255, p.rough.px[i] * (.85 + .3 * scratch[i]) + 45 * dirt - 30 * wear);
      orm[o + 2] = p.metal.px[i] * (1 - .4 * dirt); orm[o + 3] = 255;
      const g = p.glow.px[i];
      if (g >= 128) { emi[o] = g * .68; emi[o + 1] = g; emi[o + 2] = g * .44; } else if (g) { emi[o] = g * 2; emi[o + 1] = g * 1.25; emi[o + 2] = g * .5; }
      emi[o + 3] = 255;
    }
  }
  return {
    map: texture(map, size, THREE.SRGBColorSpace), normalMap: texture(nor, size, THREE.NoColorSpace),
    orm: texture(orm, size, THREE.NoColorSpace), emissiveMap: texture(emi, size, THREE.SRGBColorSpace),
  };
}
