import { analyse } from "./audio/analysis";
import { renderScore } from "./audio/score";
import { wavBase64 } from "./audio/wav";
import { D2R, clamp } from "./core/math";
import { DURATION, FPS } from "./core/timeline";
import { state, type FrameState } from "./film/state";
import { play } from "./player";
import { pickQuality } from "./scene/quality";
import type { createStage as CreateStage } from "./scene/stage";
import { $ } from "./ui/dom";
import { createHud } from "./ui/hud";

declare global {
  interface Window {
    DURATION: number;
    FPS: number;
    /** The rendered score as a base64 16-bit WAV. */
    exportWav: () => string;
    /** Render mode only: draws the frame at time `t` seconds. */
    seek?: (t: number) => void;
    /** Render mode only: draw calls, triangles and resources behind the last frame. */
    stats?: () => object;
  }
}

/** `?render` stops the live loop and exposes `window.seek(t)` for frame-by-frame capture at full pixel ratio. */
const PARAMS = new URLSearchParams(location.search), RENDER = PARAMS.has("render");
const DESIGN_ASPECT = 16 / 9;

export async function run(createStage: typeof CreateStage): Promise<void> {
  const load = $("load"), msg = $("msg"), bar = $("loadBar");
  msg.textContent = "Composing the score"; load.hidden = false;
  const audio = await renderScore(k => {
    msg.textContent = `Composing the score · ${Math.round(k * 100)}%`;
    bar.style.width = `${k * 88}%`;
  });
  msg.textContent = "Listening to it"; bar.style.width = "94%";
  // Let the loader paint before the analysis blocks the main thread.
  await new Promise<void>(r => setTimeout(r, 30));
  const A = analyse(audio);
  msg.textContent = "Building the vessel"; bar.style.width = "98%";
  await new Promise<void>(r => setTimeout(r, 30));

  const canvas = document.createElement("canvas");
  canvas.id = "gl";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Animated 3D diamond-shaped vessel pulsing, unfolding and firing in time with a drum and bass soundtrack");
  $("app").appendChild(canvas);
  const quality = pickQuality(PARAMS), stage = createStage(canvas, { quality, preserveDrawingBuffer: RENDER });
  const hud = createHud(A);
  const fadeEl = $("fade");

  // Textures and geometry live only on the GPU, so a lost context can't be rebuilt in place.
  canvas.addEventListener("webglcontextlost", () => fail("The graphics card was reset. Reload the page to start again."));

  let distK = 1, resolution = 1;
  const layout = (): void => {
    const W = Math.max(1, innerWidth), H = Math.max(1, innerHeight);
    const pr = RENDER ? devicePixelRatio : resolution * Math.max(.5, Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(quality.maxPixels / (W * H))));
    // Narrower than 16:9: widen the lens a little, then pull back, so the whole vessel stays in frame.
    const k = Math.max(1, Math.pow(DESIGN_ASPECT / (W / H), .75)), kf = Math.min(k, 1.6);
    stage.resize(W, H, pr, 2 * Math.atan(Math.tan(16 * D2R) * kf) / D2R);
    distK = k / kf * 1.08;
  };
  layout();
  addEventListener("resize", layout);

  const stateAt = (t: number): FrameState => state(clamp(t, 0, DURATION - 1e-4), A);
  const render = (t: number): void => {
    const s = stateAt(t);
    stage.frame(s, distK);
    hud(s);
    fadeEl.style.opacity = String(s.fade);
  };
  stage.warmUp(stateAt(0));
  render(0);
  load.hidden = true;

  window.DURATION = DURATION; window.FPS = FPS;
  window.exportWav = () => wavBase64(audio);
  if (RENDER) { window.stats = stage.stats; window.seek = render; } else play({ audio, render, setResolution(k) { resolution = k; layout(); } });
}

/** Shows a message in place of the loader. */
export function fail(message: string): void {
  const el = document.getElementById("msg"), load = document.getElementById("load"), bar = document.getElementById("loadBar");
  if (!el || !load) return;
  el.textContent = message;
  load.hidden = false;
  if (bar?.parentElement) bar.parentElement.hidden = true;
}
