import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import type { FrameState } from "../film/state";

// ---------- post-processing: scene → bloom pyramid → one finishing pass ----------

const VS = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Halves the image with a 13-tap filter. The first step also drops the dark end and tames single hot pixels. */
const DOWN_FS = /* glsl */ `uniform sampler2D uSrc; uniform vec2 uTexel; uniform float uThreshold; varying vec2 vUv;
vec3 tap(float x, float y){ return min(texture2D(uSrc, vUv + uTexel * vec2(x, y)).rgb, vec3(60.0)); }
float lum(vec3 c){ return max(c.r, max(c.g, c.b)); }
vec3 box(vec3 a, vec3 b, vec3 c, vec3 d){
  if (uThreshold <= 0.0) return (a + b + c + d) * 0.25;
  vec4 w = 1.0 / (1.0 + vec4(lum(a), lum(b), lum(c), lum(d)));
  return (a * w.x + b * w.y + c * w.z + d * w.w) / (w.x + w.y + w.z + w.w);
}
void main(){
  vec3 a = tap(-2., 2.), b = tap(0., 2.), c = tap(2., 2.), d = tap(-2., 0.), e = tap(0., 0.), f = tap(2., 0.),
       g = tap(-2., -2.), h = tap(0., -2.), i = tap(2., -2.), j = tap(-1., 1.), k = tap(1., 1.), l = tap(-1., -1.), m = tap(1., -1.);
  vec3 o = box(j, k, l, m) * 0.5 + (box(a, b, d, e) + box(b, c, e, f) + box(d, e, g, h) + box(e, f, h, i)) * 0.125;
  if (uThreshold > 0.0) o *= smoothstep(uThreshold * 0.55, uThreshold * 1.4, lum(o));
  gl_FragColor = vec4(o, 1.0);
}`;

/** Doubles the image with a 9-tap tent, added on top of the next level up. */
const UP_FS = /* glsl */ `uniform sampler2D uSrc; uniform vec2 uTexel; uniform float uSpread; varying vec2 vUv;
vec3 tap(float x, float y){ return texture2D(uSrc, vUv + uTexel * vec2(x, y)).rgb; }
void main(){
  vec3 o = tap(0., 0.) * 4.0 + (tap(1., 0.) + tap(-1., 0.) + tap(0., 1.) + tap(0., -1.)) * 2.0 + tap(1., 1.) + tap(-1., 1.) + tap(1., -1.) + tap(-1., -1.);
  gl_FragColor = vec4(o / 16.0 * uSpread, 1.0);
}`;

const FINISH_FS = /* glsl */ `uniform sampler2D uScene, uBloom, uStreak; uniform float uBloomK, uStreakK, uSplit, uTear, uExposure, uTime, uGrain;
varying vec2 vUv;
float rnd(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
// ACES fitted curve (Stephen Hill), as in three.js.
vec3 aces(vec3 c){
  const mat3 I = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777);
  const mat3 O = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602);
  c = I * (c / 0.6);
  c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .4329510) + .238081);
  return clamp(O * c, 0.0, 1.0);
}
void main(){
  vec2 uv = vUv, c = uv - .5;
  // Glitch edits tear the picture into sliding bands.
  float held = floor(uTime * 24.0), band = floor(uv.y * 22.0 + rnd(vec2(held, 3.0)) * 9.0), r = rnd(vec2(band, held));
  uv.x += uTear * step(.72, r) * (rnd(vec2(band + 7.0, held)) - .5) * .09;
  vec2 split = c * dot(c, c) * uSplit;
  vec3 col = vec3(texture2D(uScene, uv + split).r, texture2D(uScene, uv).g, texture2D(uScene, uv - split).b);
  col += texture2D(uBloom, uv).rgb * uBloomK;
  // Lens streaks: hot spots smeared sideways, cool at the ends.
  vec3 streak = vec3(0.0);
  for (int i = -4; i <= 4; i++){ float o = float(i); streak += texture2D(uStreak, uv + vec2(o * .028, 0.0)).rgb * exp(-abs(o) * .55); }
  col += streak * vec3(.5, .85, 1.0) * uStreakK;
  col = aces(col * uExposure * (1.0 - .62 * smoothstep(.25, 1.0, dot(c, c) * 2.0)));
  // Cool the shadows a touch, so black space and green light separate.
  float l = dot(col, vec3(.2126, .7152, .0722));
  col += vec3(-.004, .001, .012) * (1.0 - smoothstep(0.0, .25, l));
  col = mix(col * 12.92, 1.055 * pow(max(col, vec3(.0031308)), vec3(1.0 / 2.4)) - .055, step(.0031308, col));
  // Grain also hides banding in the dark gradients.
  col += (rnd(gl_FragCoord.xy + fract(uTime) * 311.0) - .5) * uGrain;
  gl_FragColor = vec4(col, 1.0);
}`;

const LEVELS = 6;

/**
 * A packed 32-bit HDR target: half the memory of a half-float one. The film never reads alpha back, and grain covers
 * the format's coarser steps. GPUs that can't draw into it get a half-float target.
 */
function hdrTarget(renderer: THREE.WebGLRenderer, samples: number, depthBuffer: boolean): THREE.WebGLRenderTarget {
  const packed = renderer.extensions.has("EXT_color_buffer_float");
  const rt = new THREE.WebGLRenderTarget(1, 1, { format: packed ? THREE.RGBFormat : THREE.RGBAFormat, type: THREE.HalfFloatType, samples, depthBuffer });
  if (packed) rt.texture.internalFormat = "R11F_G11F_B10F";
  return rt;
}

export interface Post {
  /** Sizes every target, in device pixels. */
  resize(w: number, h: number): void;
  render(scene: THREE.Scene, camera: THREE.Camera, s: FrameState): void;
}

export function createPost(renderer: THREE.WebGLRenderer, msaa: number): Post {
  const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, add = false): THREE.ShaderMaterial =>
    new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false,
      blending: add ? THREE.CustomBlending : THREE.NoBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    });
  const sceneRT = hdrTarget(renderer, msaa, true), levels = Array.from({ length: LEVELS }, () => hdrTarget(renderer, 0, false));
  const down = pass(DOWN_FS, { uSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 0 } });
  const up = pass(UP_FS, { uSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uSpread: { value: .85 } }, true);
  const finish = pass(FINISH_FS, {
    uScene: { value: sceneRT.texture }, uBloom: { value: levels[0].texture }, uStreak: { value: levels[2].texture },
    uBloomK: { value: 0 }, uStreakK: { value: 0 }, uSplit: { value: 0 }, uTear: { value: 0 }, uExposure: { value: 1 }, uTime: { value: 0 }, uGrain: { value: .022 },
  });
  const quad = new FullScreenQuad();

  const draw = (mat: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null, from?: THREE.WebGLRenderTarget): void => {
    if (from) { mat.uniforms.uSrc.value = from.texture; mat.uniforms.uTexel.value.set(1 / from.width, 1 / from.height); }
    quad.material = mat;
    renderer.setRenderTarget(to);
    quad.render(renderer);
  };

  return {
    resize(w, h) {
      sceneRT.setSize(w, h);
      levels.forEach((l, i) => l.setSize(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1))));
    },
    render(scene, camera, s) {
      renderer.setRenderTarget(sceneRT);
      renderer.render(scene, camera);
      // The upsampling passes add onto what is already there, so nothing may clear between them.
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      levels.forEach((l, i) => { down.uniforms.uThreshold.value = i ? 0 : 1; draw(down, l, i ? levels[i - 1] : sceneRT); });
      for (let i = LEVELS - 1; i > 0; i--) draw(up, levels[i - 1], levels[i]);
      const u = finish.uniforms;
      u.uBloomK.value = s.bloom; u.uStreakK.value = s.streak; u.uSplit.value = s.split; u.uTear.value = s.glitch;
      u.uExposure.value = s.exposure; u.uTime.value = s.t;
      draw(finish, null);
      renderer.autoClear = autoClear;
    },
  };
}
