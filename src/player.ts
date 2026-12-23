import { DURATION } from "./core/timeline";
import { createGovernor } from "./scene/quality";
import { $ } from "./ui/dom";

export interface Film {
  audio: AudioBuffer;
  render(t: number): void;
  /** Redraws at `k` times the normal resolution. */
  setResolution(k: number): void;
}

/** Sound switched by a button. While it plays, the audio clock is the film's clock. */
function createSound(audio: AudioBuffer) {
  let ctx: AudioContext | null = null, src: AudioBufferSourceNode | null = null, startAt = 0;
  return {
    /** Position in the film, or null while silent. */
    time: (): number | null => (src && ctx ? ctx.currentTime - startAt : null),
    async start(from: number): Promise<void> {
      ctx ??= new AudioContext();
      await ctx.resume();
      const node = ctx.createBufferSource(), at = ctx.currentTime + .05;
      node.buffer = audio; node.loop = true; node.connect(ctx.destination);
      node.start(at, from);
      startAt = at - from; src = node;
    },
    stop(): void { src?.stop(); src = null; },
  };
}

/** Loops the film live. */
export function play({ audio, render, setResolution }: Film): void {
  const btn = $<HTMLButtonElement>("sound"), label = btn.querySelector<HTMLElement>(".lbl");
  if (!label) throw new Error("The sound button is missing its label");
  const sound = createSound(audio), govern = createGovernor();
  let clock = 0, last = performance.now(), starting = false;
  const now = (): number => (sound.time() ?? clock) % DURATION;

  btn.hidden = false;
  btn.addEventListener("click", async () => {
    if (starting) return;
    const on = sound.time() === null;
    if (on) {
      starting = true;
      try { await sound.start(now()); } finally { starting = false; }
    } else { clock = now(); sound.stop(); }
    btn.classList.toggle("playing", on);
    label.textContent = on ? "Mute" : "Play with sound";
    btn.setAttribute("aria-label", label.textContent);
  });

  const tick = (ms: number): void => {
    const step = Math.max(0, ms - last), scale = govern(step);
    last = ms; clock += Math.min(.1, step / 1e3);
    if (scale !== null) setResolution(scale);
    render(Math.max(0, now()));
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(ms => { last = ms; tick(ms); });
}
