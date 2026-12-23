import * as THREE from "three";
import { ADDITIVE, NOISE } from "../glsl";
import { GREEN_GLSL } from "./green";

// ---------- shaders for the ship's own light: running lights, reactor, beam, shock and charge ----------

type Uniforms = Record<string, THREE.IUniform<number>>;

/** Position, normal and view direction for a lit-from-within surface. */
const SURFACE_VS = /* glsl */ `varying vec3 vP, vN, vV;
void main(){
  vec4 v = modelViewMatrix * vec4(position, 1.0);
  vP = position; vN = normalize(normalMatrix * normal); vV = normalize(-v.xyz);
  gl_Position = projectionMatrix * v;
}`;

const shader = (vertexShader: string, fragmentShader: string, uniforms: Uniforms, o: THREE.ShaderMaterialParameters = {}) =>
  Object.assign(new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, ...o }), { uniforms });

/** Running lights: pulses of brightness travel along each string. */
export const lampMaterial = () => shader(/* glsl */ `attribute float aPhase; uniform float uT, uK; varying float vK;
void main(){
  float wave = pow(.5 + .5 * sin(6.2832 * (aPhase - uT * .75)), 10.0);
  vK = uK * (.34 + 2.4 * wave);
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`, /* glsl */ `varying float vK; void main(){ gl_FragColor = vec4(${GREEN_GLSL} * vK, 1.0); }`, { uT: { value: 0 }, uK: { value: 1 } });

/** The reactor inside the core: veined plasma, white-hot along the veins. */
export const reactorMaterial = () => shader(SURFACE_VS, /* glsl */ `uniform float uT, uK; varying vec3 vP, vN, vV; ${NOISE}
void main(){
  vec3 p = vP * .55;
  float q = fbm(p + vec3(0.0, uT * .35, 0.0), 3);
  float vein = 1.0 - abs(2.0 * fbm(p * 1.8 + q * 2.4 - vec3(uT * .22), 4) - .95);
  vec3 col = ${GREEN_GLSL} * (.5 + 1.6 * q * q) + mix(${GREEN_GLSL}, vec3(.85, 1.0, .75), .4) * pow(max(vein, 0.0), 6.0) * 3.2;
  gl_FragColor = vec4(col * uK * (.55 + .45 * max(dot(vN, vV), 0.0)), 1.0);
}`, { uT: { value: 0 }, uK: { value: 1 } });

/** One shell of the beam, soft at its silhouette, with energy streaming away from the ship. `uHot` whitens it. */
export const beamMaterial = (hot: number, filaments: number) => shader(SURFACE_VS, /* glsl */ `uniform float uT, uK, uHot, uFil, uLen; varying vec3 vP, vN, vV; ${NOISE}
void main(){
  float face = abs(dot(normalize(vN), normalize(vV))), x = -vP.x * uLen, a = atan(vP.z, vP.y);
  vec3 ring = vec3(cos(a), sin(a), 0.0);
  float flow = fbm(ring * 1.6 + vec3(0.0, 0.0, x * .11 - uT * 9.0), 3);
  float pulse = .8 + .35 * sin(x * .32 - uT * 38.0);
  float twist = pow(.5 + .5 * sin(a * 2.0 + x * .42 - uT * 17.0), 26.0) + pow(.5 + .5 * sin(-a * 3.0 + x * .27 - uT * 12.0), 34.0);
  float k = pow(face, mix(3.2, 1.3, uHot)) * (.35 + 1.3 * flow) * pulse + twist * uFil * smoothstep(0.0, .4, face);
  gl_FragColor = vec4(mix(${GREEN_GLSL}, vec3(.93, 1.0, .88), uHot) * k * uK, 1.0);
}`, { uT: { value: 0 }, uK: { value: 0 }, uHot: { value: hot }, uFil: { value: filaments }, uLen: { value: 1 } }, { ...ADDITIVE, side: hot > .5 ? THREE.FrontSide : THREE.DoubleSide });

/** Shock wave: a bright, broken leading edge with a fading wake. Drawn on a unit disc. */
export const shockMaterial = () => shader(SURFACE_VS, /* glsl */ `uniform float uT, uK; varying vec3 vP; ${NOISE}
void main(){
  float r = length(vP.xy); vec2 d = vP.xy / max(r, 1e-3);
  float torn = fbm(vec3(d * 5.0, r * 3.0 - uT * 1.2), 4);
  float edge = smoothstep(.93, .985, r) * smoothstep(1.0, .992, r) * 2.6;
  float wake = pow(smoothstep(.35, .97, r), 5.0) * smoothstep(1.0, .97, r) * torn * torn * 2.4;
  gl_FragColor = vec4(mix(${GREEN_GLSL}, vec3(.8, 1.0, .85), .35) * (edge * (.35 + torn) + wake) * uK, 1.0);
}`, { uT: { value: 0 }, uK: { value: 0 } }, { ...ADDITIVE, side: THREE.DoubleSide });

/** Charge particles: spiral in on the emitter, brightening as they arrive. All motion happens on the GPU. */
export const chargeMaterial = () => shader(/* glsl */ `attribute vec4 aSpark; uniform float uT, uK, uPx; varying float vK;
void main(){
  float f = fract(uT * aSpark.w * (.6 + 1.2 * uK) + aSpark.y), r = aSpark.x * (1.0 - f) * (1.0 - f);
  float a = f * f * (3.0 + 4.0 * aSpark.z), c = cos(a), s = sin(a);
  vec3 p = position * r; p.yz = mat2(c, s, -s, c) * p.yz;
  vec4 v = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * v;
  gl_PointSize = clamp(uPx * (110.0 + 190.0 * aSpark.z) / -v.z, 1.5, 14.0);
  vK = uK * (.25 + 1.9 * f) * smoothstep(0.0, .12, f);
}`, /* glsl */ `varying float vK;
void main(){ vec2 p = gl_PointCoord * 2.0 - 1.0; float k = max(0.0, 1.0 - dot(p, p)); gl_FragColor = vec4(mix(${GREEN_GLSL}, vec3(1.0), k * .45) * k * k * vK, 1.0); }`,
{ uT: { value: 0 }, uK: { value: 0 }, uPx: { value: 1 } }, ADDITIVE);
