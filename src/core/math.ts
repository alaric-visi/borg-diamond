/** Small numeric helpers shared by the score, the analysis and the picture. */

export const D2R = Math.PI / 180;

export const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
export const clamp01 = (v: number): number => clamp(v, 0, 1);

/** Perlin's smootherstep on [0, 1]. */
export const smoother = (v: number): number => {
  const t = clamp01(v);
  return t * t * t * (t * (t * 6 - 15) + 10);
};

/** 0 before `a`, 1 after `b`, a smootherstep in between. */
export const phase = (a: number, b: number, x: number): number => smoother((x - a) / (b - a));

export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

/** A keyframe: [time, value]. */
export type Key = readonly [time: number, value: number];

/** Piecewise-linear interpolation through time-sorted keyframes, held flat past either end. */
export const keys = (ks: readonly Key[], t: number): number => {
  if (t <= ks[0][0]) return ks[0][1];
  for (let i = 0; i < ks.length - 1; i++) {
    if (t <= ks[i + 1][0]) return lerp(ks[i][1], ks[i + 1][1], (t - ks[i][0]) / (ks[i + 1][0] - ks[i][0]));
  }
  return ks[ks.length - 1][1];
};

/** Seeded mulberry32 generator: the same seed always gives the same film. */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A stable pseudo-random value in [-1, 1) for a number, used to pick glitch offsets per held frame. */
export const hash = (n: number): number => {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
};
