import * as THREE from "three";
import { D2R } from "../core/math";
import type { FrameState } from "../film/state";
import { SUN, createBackdrop } from "./backdrop";
import { createPost } from "./post";
import type { Quality } from "./quality";
import { releaseUploads } from "./release";
import { buildShip } from "./ship";
import { panelMaps } from "./textures";

// ---------- the stage: the vessel, its lights and the camera ----------

export interface StageOptions {
  quality: Quality;
  /** Keep the drawing buffer after compositing, so frames can be read back for capture. */
  preserveDrawingBuffer?: boolean;
}

export interface Stage {
  /** Draws `s` once with everything showing, so no shader or upload stalls the film later, then frees the CPU copies. */
  warmUp(s: FrameState): void;
  /** What the last frame drew. */
  stats(): { calls: number; triangles: number; geometries: number; textures: number };
  resize(w: number, h: number, pixelRatio: number, fov: number): void;
  /** Poses the vessel and camera for one frame of state and renders it; `distK` scales the camera distance. */
  frame(s: FrameState, distK?: number): void;
}

/** A dark surround with soft boxes and thin strips, so the metal has something to reflect. */
function environment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const env = new THREE.Scene();
  env.background = new THREE.Color("#0a0e11");
  const panel = (w: number, h: number, at: readonly [number, number, number], col: THREE.ColorRepresentation, k: number): void => {
    const p = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide }),
    );
    p.position.set(...at); p.lookAt(0, 0, 0); env.add(p);
  };
  panel(12, 12, [4, 14, 8], "#dfe8ff", 3);
  panel(3, 14, [-12, 2, -6], "#7dff3a", 1.1);
  panel(3, 14, [12, 4, -4], "#9fb8ff", 1.8);
  panel(18, 2, [0, -6, 12], "#ffffff", .8);
  panel(1.2, 16, [-9, 6, 11], "#cfe4ff", 3);
  panel(8, 3, [-6, -12, -6], "#ffb27a", .5);
  const pmrem = new THREE.PMREMGenerator(renderer), { texture } = pmrem.fromScene(env, .02);
  pmrem.dispose();
  return texture;
}

/** The key light, casting the ship's shadow on itself. */
function keyLight(shadowSize: number): THREE.DirectionalLight {
  const key = new THREE.DirectionalLight("#e8efff", 1), reach = 36, cam = key.shadow.camera;
  key.position.copy(SUN).multiplyScalar(90);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(shadowSize); key.shadow.normalBias = .07; key.shadow.bias = -.0004;
  cam.left = cam.bottom = -reach; cam.right = cam.top = reach; cam.near = 40; cam.far = 140;
  return key;
}

export function createStage(canvas: HTMLCanvasElement, { quality, preserveDrawingBuffer = false }: StageOptions): Stage {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, depth: false, powerPreference: "high-performance", preserveDrawingBuffer });
  // The finishing pass does tone mapping and output encoding.
  renderer.toneMapping = THREE.NoToneMapping;
  // One frame is several render calls; count them together.
  renderer.info.autoReset = false;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 16 / 9, .5, 4000);
  scene.environment = environment(renderer);
  const key = keyLight(quality.shadowSize);
  const rim = new THREE.DirectionalLight("#7dff6a", 1); rim.position.set(-40, 12, -30);
  const rim2 = new THREE.DirectionalLight("#6f9cff", 1); rim2.position.set(40, -20, -40);
  scene.add(key, rim, rim2, new THREE.HemisphereLight("#5a6f7c", "#0a120d", .7));

  const maps = panelMaps(11, quality.panelSize), ship = buildShip(maps, quality), backdrop = createBackdrop(renderer, quality);
  scene.add(ship.group, backdrop.group);
  const post = createPost(renderer, quality.msaa);
  let pointScale = 1;

  function resize(w: number, h: number, pr: number, fov: number): void {
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
    post.resize(canvas.width, canvas.height);
    pointScale = canvas.height / 1080;
    ship.setPointScale(pointScale);
    camera.aspect = w / h; camera.fov = fov;
    // Lift the picture so the vessel centres in the space above the player dock.
    camera.setViewOffset(w, h, 0, h * .065, w, h);
    camera.updateProjectionMatrix();
  }

  function frame(s: FrameState, distK = 1): void {
    renderer.info.reset();
    ship.update(s); backdrop.update(s, pointScale);
    const c = s.cam, d = c.d * distK, el = c.el * D2R, az = c.az * D2R;
    camera.position.set(
      c.tx + d * Math.cos(el) * Math.sin(az) + s.shake[0] * d / 100,
      c.ty + d * Math.sin(el) + s.shake[1] * d / 100,
      c.tz + d * Math.cos(el) * Math.cos(az));
    camera.lookAt(c.tx, c.ty, c.tz);
    key.intensity = 4.4 * s.power; rim.intensity = .9 * s.power * (1 + .5 * s.f.low); rim2.intensity = 2.8 * s.power;
    scene.environmentIntensity = .4 + .6 * s.power;
    post.render(scene, camera, s);
  }

  function warmUp(s: FrameState): void {
    const culled: THREE.Object3D[] = [];
    scene.traverse(o => { if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; } });
    frame({ ...s, charge: 1, beam: 1, shock: .5, beamW: 1 });
    for (const o of culled) o.frustumCulled = true;
    releaseUploads(scene, Object.values(maps));
  }

  return {
    resize, frame, warmUp,
    stats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, ...renderer.info.memory }),
  };
}
