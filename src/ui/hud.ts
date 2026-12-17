import { BANDS, type Analysis } from "../audio/analysis";
import { clamp, clamp01, lerp, phase } from "../core/math";
import { DURATION, FPS, SECTIONS } from "../core/timeline";
import type { FrameState } from "../film/state";
import { $, context2d } from "./dom";

// ---------- overlay: chapter title, equaliser, timeline and level rings ----------

export const fmtTime = (t: number): string => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

/** Number of capsules in the equaliser. */
const BARS = 72;

/** Builds the overlay and returns a function that draws it for one frame. */
export function createHud(A: Analysis): (s: FrameState) => void {
  const hud = $("hud"), sec = $("sec"), num = $("secNum"), tNow = $("tNow"), fill = $("fill");
  const spec = $<HTMLCanvasElement>("spec"), g = context2d(spec);
  const rings = [$<SVGCircleElement>("rLow"), $<SVGCircleElement>("rMid"), $<SVGCircleElement>("rHigh")];
  $("tDur").textContent = fmtTime(DURATION);
  const ticks = SECTIONS.map(s => {
    const d = document.createElement("div"), label = document.createElement("span");
    d.className = "tick"; d.style.left = `${s.t / DURATION * 100}%`;
    label.textContent = s.name;
    d.appendChild(label);
    $("ticks").appendChild(d);
    return d;
  });
  hud.hidden = false;

  // The equaliser: 72 mirrored capsules, each interpolated across the 40 measured bands with its neighbours.
  const fit = (): CanvasGradient => {
    const r = spec.getBoundingClientRect(), d = devicePixelRatio || 1;
    spec.width = Math.max(1, Math.round(r.width * d)); spec.height = Math.max(1, Math.round(r.height * d));
    const grad = g.createLinearGradient(0, 0, spec.width, 0);
    grad.addColorStop(0, "#b4ff52"); grad.addColorStop(.55, "#7dfc8e"); grad.addColorStop(1, "#4ff0c8");
    return grad;
  };
  let grad = fit();
  addEventListener("resize", () => { grad = fit(); });
  const band = (f: number, x: number): number => {
    const i = Math.floor(x), j = Math.min(BANDS - 1, i + 1);
    return lerp(A.spec[f * BANDS + i], A.spec[f * BANDS + j], x - i);
  };
  const roundRect = typeof g.roundRect === "function";

  let shown = -1;
  return s => {
    const i = s.section;
    if (i !== shown) {
      sec.textContent = SECTIONS[i].name; num.textContent = String(i + 1).padStart(2, "0");
      ticks.forEach((d, k) => d.classList.toggle("on", k === i));
      shown = i;
    }
    const p = i === 0 ? 1 : phase(SECTIONS[i].t, SECTIONS[i].t + .7, s.t);
    sec.style.opacity = String(p);
    sec.style.transform = `translate3d(${(s.glitch * s.jit * 7).toFixed(1)}px, ${((1 - p) * 14).toFixed(1)}px, 0)`;
    sec.style.textShadow = s.glitch > .02
      ? `${(-5 * s.glitch).toFixed(1)}px 0 rgba(255,70,130,.6), ${(5 * s.glitch).toFixed(1)}px 0 rgba(79,240,200,.6)`
      : "none";
    tNow.textContent = fmtTime(s.t);
    fill.style.transform = `scaleX(${(s.t / DURATION).toFixed(4)})`;

    const f = clamp(Math.round(s.t * FPS), 0, A.F - 1), W = spec.width, H = spec.height, pitch = W / BARS, bw = Math.max(1, pitch * .55);
    g.clearRect(0, 0, W, H);
    g.fillStyle = grad;
    for (let k = 0; k < BARS; k++) {
      const x = k / (BARS - 1) * (BANDS - 1);
      const v = .25 * band(f, Math.max(0, x - .6)) + .5 * band(f, x) + .25 * band(f, Math.min(BANDS - 1, x + .6));
      const h = Math.max(bw, Math.pow(v, 1.35) * H * .96);
      g.globalAlpha = .28 + .72 * v;
      const x0 = k * pitch + (pitch - bw) / 2, y0 = (H - h) / 2;
      if (roundRect) { g.beginPath(); g.roundRect(x0, y0, bw, h, bw / 2); g.fill(); } else g.fillRect(x0, y0, bw, h);
    }
    g.globalAlpha = 1;
    [s.f.low, s.f.mid, s.f.high].forEach((v, k) => { rings[k].style.strokeDasharray = `${(clamp01(v) * 100).toFixed(1)} 100`; });
    hud.style.opacity = String(1 - s.fade);
  };
}
