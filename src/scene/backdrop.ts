import * as THREE from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { rng } from "../core/math";
import type { FrameState } from "../film/state";
import { ADDITIVE, NOISE } from "./glsl";
import type { Quality } from "./quality";

// ---------- deep space: baked nebula, stars, a ringed planet, an asteroid belt and drifting dust ----------

/** Direction the light falls from; the planet and the ship share it. */
export const SUN = new THREE.Vector3(30, 40, 50).normalize();

const DIR_VS = /* glsl */ `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** Gas in red, wisps in green, dust in blue; stored as square roots to keep steps fine in the dark. */
const BAKE_FS = /* glsl */ `varying vec3 vD; ${NOISE}
void main(){
  vec3 d = normalize(vD);
  vec3 q = vec3(fbm(d * 1.7, 4), fbm(d * 1.7 + 5.2, 4), fbm(d * 1.7 + 9.7, 4)) - .5;
  float gas = fbm(d * 2.1 + q * 2.6, 7);
  float fil = 1.0 - abs(2.0 * fbm(d * 3.4 + q * 3.2 + 4.0, 7) - .97);
  float wisp = fbm(d * 2.6 - q * 2.2 + 21.0, 6);
  float dust = fbm(d * 4.2 + q * 3.0 + 40.0, 7);
  float lane = exp(-pow(dot(d, normalize(vec3(.35, .88, .32))) * 2.6, 2.0));
  float g = smoothstep(.40, .82, gas) * (.35 + .85 * lane) + pow(max(fil, 0.0), 9.0) * .34 * smoothstep(.36, .62, gas);
  float w = smoothstep(.46, .82, wisp) * (.3 + .9 * lane);
  float k = smoothstep(.44, .70, dust);
  gl_FragColor = vec4(sqrt(clamp(vec3(g, w, k), 0.0, 1.0)), 1.0);
}`;

const SKY_FS = /* glsl */ `uniform samplerCube uSky; uniform float uK; varying vec3 vD;
void main(){
  vec3 t = textureCube(uSky, normalize(vD)).rgb; t *= t;
  float clear = 1.0 - .8 * t.b;
  vec3 col = vec3(.0035, .0055, .009)
    + t.r * clear * mix(vec3(.010, .050, .040), vec3(.055, .120, .060), t.r) * uK
    + t.g * clear * vec3(.052, .022, .078) * (.6 + .4 * uK)
    + t.r * t.g * vec3(.16, .10, .06);
  gl_FragColor = vec4(col, 1.0);
}`;

const STAR_VS = /* glsl */ `attribute float aSize, aSeed; uniform float uT, uPx; varying vec3 vC;
void main(){
  vC = color * (.8 + .2 * sin(uT * (1.0 + 3.0 * fract(aSeed * 7.3)) + aSeed * 40.0));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = max(1.5, aSize * uPx);
}`;
const STAR_FS = /* glsl */ `varying vec3 vC;
void main(){ vec2 p = gl_PointCoord * 2.0 - 1.0; float r = dot(p, p); if (r > 1.0) discard; float k = 1.0 - r; gl_FragColor = vec4(vC * k * k, 1.0); }`;

const PLANET_VS = /* glsl */ `varying vec3 vN, vV, vP;
void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vP = position; vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`;

/** A banded gas giant, lit as a crescent, with the light of the ship's hit washing over it. */
const PLANET_FS = /* glsl */ `uniform vec3 uSun; uniform float uT, uFlash; varying vec3 vN, vV, vP; ${NOISE}
void main(){
  vec3 n = normalize(vN), p = normalize(vP);
  float warp = fbm(p * 5.0 + vec3(uT * .004, 0.0, 0.0), 4) - .5;
  float lat = p.y * 9.0 + warp * 1.7;
  float bands = .5 + .5 * sin(lat * 2.1 + 1.6 * noise(vec3(lat * 1.3, 2.0, 7.0)));
  float fine = fbm(vec3(p.x * 6.0, p.y * 42.0 + warp * 9.0, p.z * 6.0), 4);
  vec3 col = mix(vec3(.060, .105, .115), vec3(.33, .37, .31), bands * .75 + fine * .4 - .12);
  col = mix(col, vec3(.30, .17, .10), smoothstep(.62, .85, fine) * .55);
  float ndl = dot(n, uSun), day = smoothstep(-.12, .55, ndl), rim = pow(1.0 - max(dot(n, vV), 0.0), 3.5);
  vec3 air = vec3(.22, .75, .62);
  col = col * day * .62 + air * rim * (.04 + .75 * smoothstep(-.35, .5, ndl)) + col * vec3(.4, 1.0, .3) * uFlash * .5;
  gl_FragColor = vec4(col, 1.0);
}`;

const HALO_FS = /* glsl */ `uniform vec3 uSun; varying vec3 vN, vV, vP;
void main(){
  float edge = max(dot(normalize(vN), -normalize(vV)), 0.0);
  float lit = smoothstep(-.5, .6, dot(normalize(vN), uSun));
  gl_FragColor = vec4(vec3(.16, .62, .5) * pow(edge, 3.0) * 1.6 * lit, 1.0);
}`;

const RING_VS = /* glsl */ `varying vec3 vP, vW; void main(){ vP = position; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const RING_FS = /* glsl */ `uniform vec3 uSun, uCentre; uniform float uR; varying vec3 vP, vW; ${NOISE}
void main(){
  float r = length(vP.xy) / uR;
  float d = fbm(vec3(r * 34.0, 1.0, 1.0), 5) * 1.5 - .28;
  d *= smoothstep(1.35, 1.42, r) * (1.0 - smoothstep(2.28, 2.36, r)) * (1.0 - .9 * exp(-pow((r - 1.93) * 38.0, 2.0)));
  // The planet's shadow falls across the ring.
  vec3 q = vW - uCentre; float along = dot(q, uSun), off = length(q - uSun * along);
  float lit = along > 0.0 ? 1.0 : smoothstep(uR * .96, uR * 1.06, off);
  gl_FragColor = vec4(mix(vec3(.26, .30, .27), vec3(.46, .38, .28), smoothstep(1.4, 2.2, r)) * (.04 + .5 * lit), clamp(d, 0.0, .9));
}`;

const DUST_VS = /* glsl */ `attribute float aSeed; uniform float uT, uPx; varying float vK;
void main(){
  vec3 p = position + vec3(uT * (.5 + aSeed), uT * .12, -uT * .3 * aSeed);
  p = mod(p + 70.0, 140.0) - 70.0;
  vec4 v = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * v;
  float s = uPx * (60.0 + 90.0 * aSeed) / -v.z;
  gl_PointSize = clamp(s, 1.0, 6.0);
  vK = (.05 + .16 * aSeed) * smoothstep(8.0, 30.0, -v.z) * min(1.0, s);
}`;
const DUST_FS = /* glsl */ `uniform float uK; varying float vK;
void main(){ vec2 p = gl_PointCoord * 2.0 - 1.0; float k = max(0.0, 1.0 - dot(p, p)); gl_FragColor = vec4(vec3(.6, 1.0, .75) * k * vK * uK, 1.0); }`;

/** Draws the nebula into a cube map once; the film then only colours it. */
function bakeNebula(renderer: THREE.WebGLRenderer, size: number): THREE.CubeTexture {
  const rt = new THREE.WebGLCubeRenderTarget(size, { generateMipmaps: false, depthBuffer: false });
  const scene = new THREE.Scene(), geo = new THREE.SphereGeometry(10, 32, 16);
  const mat = new THREE.ShaderMaterial({ vertexShader: DIR_VS, fragmentShader: BAKE_FS, side: THREE.BackSide, depthTest: false, depthWrite: false });
  scene.add(new THREE.Mesh(geo, mat));
  new THREE.CubeCamera(.1, 100, rt).update(renderer, scene);
  geo.dispose(); mat.dispose();
  return rt.texture;
}

function buildStars(count: number, uniforms: Record<string, THREE.IUniform>): THREE.Points {
  const R = rng(5), pos = new Float32Array(count * 3), col = new Float32Array(count * 3), size = new Float32Array(count), seed = new Float32Array(count);
  const pole = new THREE.Vector3(.35, .88, .32).normalize(), v = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const u = R() * 2 - 1, ph = R() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    v.set(s * Math.cos(ph), u, s * Math.sin(ph));
    // Half of them gather along the galactic band the nebula follows.
    if (i % 2) v.addScaledVector(pole, -v.dot(pole) * (.55 + .4 * R())).normalize();
    v.multiplyScalar(1400).toArray(pos, i * 3);
    const mag = Math.pow(R(), 7), b = .22 + 3.2 * mag, warm = R();
    col.set([b * (warm < .25 ? .7 : 1), b * (warm < .25 ? .85 : .95), b * (warm > .72 ? .62 : 1)], i * 3);
    size[i] = 1.5 + 3.4 * mag; seed[i] = R();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setAttribute("aSize", new THREE.BufferAttribute(size, 1)); g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
  return new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: STAR_VS, fragmentShader: STAR_FS, uniforms, vertexColors: true, ...ADDITIVE }));
}

function buildPlanet(uniforms: Record<string, THREE.IUniform>): THREE.Group {
  const g = new THREE.Group(), r = 210, centre = new THREE.Vector3(640, 95, -800);
  g.position.copy(centre); g.rotation.set(.32, 0, -.38);
  g.add(new THREE.Mesh(new THREE.SphereGeometry(r, 96, 64), new THREE.ShaderMaterial({ vertexShader: PLANET_VS, fragmentShader: PLANET_FS, uniforms })));
  g.add(new THREE.Mesh(new THREE.SphereGeometry(r * 1.07, 64, 48),
    new THREE.ShaderMaterial({ vertexShader: PLANET_VS, fragmentShader: HALO_FS, uniforms, side: THREE.BackSide, ...ADDITIVE })));
  const ring = new THREE.Mesh(new THREE.RingGeometry(r * 1.34, r * 2.37, 160, 1), new THREE.ShaderMaterial({
    vertexShader: RING_VS, fragmentShader: RING_FS, side: THREE.DoubleSide, transparent: true, depthWrite: false,
    uniforms: { uSun: { value: SUN }, uCentre: { value: centre }, uR: { value: r } },
  }));
  ring.rotation.x = Math.PI / 2 - .12; ring.renderOrder = 1;
  g.add(ring);
  return g;
}

/** A lumpy, cratered rock about 1 m in radius. */
function rockGeometry(seed: number): THREE.BufferGeometry {
  const geo = mergeVertices(new THREE.IcosahedronGeometry(1, 4).deleteAttribute("uv").deleteAttribute("normal")), p = geo.attributes.position, v = new THREE.Vector3();
  const R = rng(seed), craters = Array.from({ length: 7 }, () => ({ at: new THREE.Vector3(R() - .5, R() - .5, R() - .5).normalize(), size: .25 + R() * .35 }));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    let d = 1 + .26 * Math.sin(v.x * 2.3 + seed) * Math.cos(v.y * 2.1 - seed) + .1 * Math.sin(v.z * 5.3 + v.x * 4.1 + seed) + .05 * Math.sin(v.y * 11.7 + v.z * 9.3);
    for (const c of craters) d -= .16 * Math.max(0, 1 - v.distanceToSquared(c.at) / (c.size * c.size));
    p.setXYZ(i, v.x * d, v.y * d * .76, v.z * d);
  }
  geo.computeVertexNormals();
  return geo;
}

/** A belt of tumbled rocks well outside the camera's path: three shapes, instanced. */
function buildBelt(count: number): THREE.Group {
  const g = new THREE.Group(), R = rng(77), each = Math.ceil(count / 3), o = new THREE.Object3D(), col = new THREE.Color();
  const mat = new THREE.MeshStandardMaterial({ color: "#4a4844", roughness: .95, metalness: 0, envMapIntensity: .35 });
  for (let k = 0; k < 3; k++) {
    const rocks = new THREE.InstancedMesh(rockGeometry(k + 1), mat, each);
    for (let i = 0; i < each; i++) {
      const a = R() * Math.PI * 2, r = 360 + Math.pow(R(), 1.3) * 420, s = .8 + Math.pow(R(), 6) * 9;
      o.position.set(Math.cos(a) * r, (R() - .5) * (20 + r * .13), Math.sin(a) * r);
      o.rotation.set(R() * 6.3, R() * 6.3, R() * 6.3); o.scale.setScalar(s); o.updateMatrix();
      rocks.setMatrixAt(i, o.matrix); rocks.setColorAt(i, col.setScalar(.5 + R() * .7));
    }
    // The belt surrounds the camera, so testing it against the view would never discard it.
    rocks.frustumCulled = false;
    g.add(rocks);
  }
  g.rotation.set(.2, 0, -.13);
  return g;
}

function buildDust(count: number, uniforms: Record<string, THREE.IUniform>): THREE.Points {
  const R = rng(31), g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(Float32Array.from({ length: count * 3 }, () => (R() - .5) * 140), 3));
  g.setAttribute("aSeed", new THREE.BufferAttribute(Float32Array.from({ length: count }, R), 1));
  const dust = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: DUST_VS, fragmentShader: DUST_FS, uniforms, ...ADDITIVE }));
  dust.frustumCulled = false;
  return dust;
}

export interface Backdrop {
  readonly group: THREE.Group;
  /** `pointScale` is device pixels per design pixel (1080 lines), so stars keep their size at any resolution. */
  update(s: FrameState, pointScale: number): void;
}

export function createBackdrop(renderer: THREE.WebGLRenderer, q: Quality): Backdrop {
  const uT = { value: 0 }, uPx = { value: 1 }, uFlash = { value: 0 }, uK = { value: 1 }, uDust = { value: 1 }, uSun = { value: SUN };
  const group = new THREE.Group();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), new THREE.ShaderMaterial({
    vertexShader: DIR_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, uniforms: { uSky: { value: bakeNebula(renderer, q.skySize) }, uK },
  }));
  // Drawn after the other opaque things, so only the sky that shows is shaded.
  sky.renderOrder = 10;
  const belt = buildBelt(Math.round(480 * q.density));
  group.add(sky, buildStars(Math.round(9000 * q.density), { uT, uPx }), buildPlanet({ uSun, uT, uFlash }), belt, buildDust(Math.round(700 * q.density), { uT, uPx, uK: uDust }));
  return {
    group,
    update(s, pointScale) {
      uT.value = s.t; uPx.value = pointScale; uFlash.value = s.flash;
      uK.value = .75 + .7 * s.f.mid + 2 * s.flash; uDust.value = 1 + 1.5 * s.f.high + 3 * s.charge;
      belt.rotation.y = s.t * .006;
    },
  };
}
