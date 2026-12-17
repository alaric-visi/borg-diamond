import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { D2R, rng } from "../core/math";
import type { FrameState } from "../film/state";
import { buildShip } from "./ship";

// ---------- the stage: deep space, cool key light, green rim ----------

const NEB_VS = /* glsl */ `varying vec3 vD;
void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const NEB_FS = /* glsl */ `uniform float uK; varying vec3 vD;
float h(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float n(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ s += a * n(p); p *= 2.03; a *= 0.5; } return s; }
void main(){
  vec3 d = normalize(vD);
  float m = fbm(d * 2.2 + 3.0), m2 = fbm(d * 5.0 + vec3(7.0));
  float neb = pow(clamp(m * 1.3 - 0.38, 0.0, 1.0), 2.0);
  float wisp = pow(clamp(m2 - 0.45, 0.0, 1.0), 2.0);
  vec3 col = vec3(0.006, 0.01, 0.012) + neb * vec3(0.012, 0.04, 0.022) * uK + wisp * vec3(0.02, 0.025, 0.05);
  gl_FragColor = vec4(col, 1.0);
}`;

export interface StageOptions {
  /** Keep the drawing buffer after compositing, so frames can be read back for capture. */
  preserveDrawingBuffer?: boolean;
}

export interface Stage {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  resize(w: number, h: number, pixelRatio: number, fov: number): void;
  /** Poses the vessel and camera for one frame of state and renders it; `distK` scales the camera distance. */
  frame(s: FrameState, distK?: number): void;
}

export function createStage(canvas: HTMLCanvasElement, { preserveDrawingBuffer = false }: StageOptions = {}): Stage {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#020403");
  const camera = new THREE.PerspectiveCamera(32, 16 / 9, .5, 4000);

  // Dark environment with a few soft boxes, so the metal has something to reflect.
  {
    const env = new THREE.Scene();
    env.background = new THREE.Color("#07090a");
    const panel = (w: number, h: number, at: THREE.Vector3, col: THREE.ColorRepresentation, k: number): void => {
      const p = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide }),
      );
      p.position.copy(at); p.lookAt(0, 0, 0); env.add(p);
    };
    panel(12, 12, new THREE.Vector3(4, 14, 8), "#dfe8ff", 2.2);
    panel(3, 14, new THREE.Vector3(-12, 2, -6), "#7dff3a", 1.4);
    panel(3, 14, new THREE.Vector3(12, 4, -4), "#9fb8ff", 1.2);
    panel(18, 2, new THREE.Vector3(0, -6, 12), "#ffffff", .6);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(env, .02).texture;
    pmrem.dispose();
  }
  const key = new THREE.DirectionalLight("#e4ecff", 2.4); key.position.set(30, 40, 50);
  const rim = new THREE.DirectionalLight("#7dff6a", 1.8); rim.position.set(-40, 12, -30);
  const rim2 = new THREE.DirectionalLight("#6f9cff", .9); rim2.position.set(40, -20, -40);
  const hemi = new THREE.HemisphereLight("#41505a", "#050806", .5);
  scene.add(key, rim, rim2, hemi);

  const nebUniforms = { uK: { value: 1 } };
  const neb = new THREE.Mesh(
    new THREE.SphereGeometry(1500, 48, 24),
    new THREE.ShaderMaterial({ vertexShader: NEB_VS, fragmentShader: NEB_FS, side: THREE.BackSide, depthWrite: false, uniforms: nebUniforms }),
  );
  scene.add(neb);

  // Star field: 2600 points on a far sphere, a few warm or cool.
  {
    const R = rng(5), N = 2600, pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const u = R() * 2 - 1, ph = R() * Math.PI * 2, s = Math.sqrt(1 - u * u), r = 1100;
      pos.set([s * Math.cos(ph) * r, u * r, s * Math.sin(ph) * r], i * 3);
      const b = .25 + Math.pow(R(), 3) * 1.4, tint = R();
      col.set([b * (tint < .2 ? .8 : 1), b, b * (tint > .8 ? .8 : 1)], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, depthWrite: false })));
  }

  const ship = buildShip();
  scene.add(ship.root);

  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .7, .55, .8);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  function resize(w: number, h: number, pr: number, fov: number): void {
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
    composer.setPixelRatio(pr); composer.setSize(w, h);
    camera.aspect = w / h; camera.fov = fov;
    // Lift the picture so the vessel centres in the space above the player dock.
    camera.setViewOffset(w, h, 0, h * .065, w, h);
    camera.updateProjectionMatrix();
  }

  function frame(s: FrameState, distK = 1): void {
    ship.update(s);
    const c = s.cam, d = c.d * distK, el = c.el * D2R, az = c.az * D2R;
    camera.position.set(
      c.tx + d * Math.cos(el) * Math.sin(az) + s.shake[0] * d / 100,
      c.ty + d * Math.sin(el) + s.shake[1] * d / 100,
      c.tz + d * Math.cos(el) * Math.cos(az));
    camera.lookAt(c.tx, c.ty, c.tz);
    renderer.toneMappingExposure = s.exposure;
    key.intensity = 2.4 * s.power; rim.intensity = 1.8 * s.power * (1 + .5 * s.f.low); rim2.intensity = .9 * s.power;
    scene.environmentIntensity = .4 + .6 * s.power;
    nebUniforms.uK.value = .7 + .8 * s.f.mid + 2 * s.flash;
    bloom.strength = s.bloom;
    composer.render();
  }

  return { renderer, scene, camera, resize, frame };
}
