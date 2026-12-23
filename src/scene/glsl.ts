import * as THREE from "three";

/** Material settings for things made of light: they add to what is behind them. */
export const ADDITIVE = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } as const;

/** Value noise and fractal noise, shared by the sky, the planet and the energy effects. */
export const NOISE = /* glsl */ `
float hash31(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float noise(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash31(i), hash31(i + vec3(1,0,0)), f.x), mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x), mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p, int octaves){
  float s = 0.0, a = 0.5;
  for (int i = 0; i < octaves; i++){ s += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return s;
}`;
