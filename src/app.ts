import { analyse } from "./audio/analysis";
import { renderScore } from "./audio/score";
import { wavBase64 } from "./audio/wav";
import { D2R, clamp } from "./core/math";
import { DURATION, FPS } from "./core/timeline";
import { state } from "./film/state";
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
  }
}

/** `?render` stops the live loop and exposes `window.seek(t)` for frame-by-frame capture at full pixel ratio. */
const RENDER = new URLSearchParams(location.search).has("render");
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
  load.hidden = true;

  const canvas = document.createElement("canvas");
  canvas.id = "gl";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Animated 3D diamond-shaped vessel pulsing, unfolding and firing in time with a drum and bass soundtrack");
  $("app").appendChild(canvas);
  const stage = createStage(canvas, { preserveDrawingBuffer: RENDER });
  const hud = createHud(A);
  const fadeEl = $("fade");

  let distK = 1;
  const layout = (): void => {
    const W = Math.max(1, innerWidth), H = Math.max(1, innerHeight);
    const pr = RENDER ? devicePixelRatio : Math.max(.5, Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(4e6 / (W * H))));
    // Narrower than 16:9: widen the lens a little, then pull back, so the whole vessel stays in frame.
    const k = Math.max(1, Math.pow(DESIGN_ASPECT / (W / H), .75)), kf = Math.min(k, 1.6);
    stage.resize(W, H, pr, 2 * Math.atan(Math.tan(16 * D2R) * kf) / D2R);
    distK = k / kf * 1.08;
  };
  layout();
  addEventListener("resize", layout);

  const render = (t: number): void => {
    const s = state(clamp(t, 0, DURATION - 1e-4), A);
    stage.frame(s, distK);
    hud(s);
    fadeEl.style.opacity = String(s.fade);
  };
  render(0);
  await Promise.race([
    stage.renderer.compileAsync(stage.scene, stage.camera).catch(() => {}),
    new Promise<void>(r => setTimeout(r, 1500)),
  ]);

  window.DURATION = DURATION; window.FPS = FPS;
  window.exportWav = () => wavBase64(audio);
  if (RENDER) { window.seek = render; return; }

  // Live: loop the film; with sound on, the audio clock drives the picture.
  const btn = $<HTMLButtonElement>("sound"), lbl = btn.querySelector<HTMLElement>(".lbl");
  if (!lbl) throw new Error("The sound button is missing its label");
  const show = (on: boolean): void => {
    btn.classList.toggle("playing", on);
    lbl.textContent = on ? "Mute" : "Play with sound";
    btn.setAttribute("aria-label", lbl.textContent);
  };
  btn.hidden = false;
  let actx: AudioContext | null = null, src: AudioBufferSourceNode | null = null, startAt = 0, clock = 0, last = performance.now();
  const now = (): number => (src && actx ? actx.currentTime - startAt : clock) % DURATION;
  btn.addEventListener("click", async () => {
    if (src) { clock = now(); src.stop(); src = null; show(false); return; }
    const ac = (actx ??= new AudioContext());
    await ac.resume();
    const t0 = clock % DURATION, node = ac.createBufferSource();
    node.buffer = audio; node.loop = true; node.connect(ac.destination);
    startAt = ac.currentTime + .05 - t0; node.start(ac.currentTime + .05, t0);
    src = node;
    show(true);
  });
  const tick = (ms: number): void => {
    clock += Math.min(.1, Math.max(0, (ms - last) / 1e3)); last = ms;
    render(now());
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(ms => { last = ms; tick(ms); });
}

/** Shows a message in place of the loader. */
export function fail(message: string): void {
  const el = document.getElementById("msg"), load = document.getElementById("load"), bar = document.getElementById("loadBar");
  if (!el || !load) return;
  el.textContent = message;
  load.hidden = false;
  if (bar?.parentElement) bar.parentElement.hidden = true;
}
