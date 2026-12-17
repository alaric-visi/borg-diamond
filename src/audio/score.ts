import { BAR, DURATION, SR } from "../core/timeline";
import { arrange } from "./arrangement";
import { createSynth, type Voices } from "./synth";

type Job = readonly [time: number, build: () => void];

/**
 * Renders the 120 s score with an OfflineAudioContext, so picture and sound share one buffer.
 * `progress` is called with 0..1 as the render moves through the bars.
 */
export async function renderScore(progress: (k: number) => void = () => {}): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.round(SR * DURATION), SR);
  const synth = createSynth(ctx);

  // Each bar's voices are built only when the renderer reaches that bar: a scheduled node that hasn't started
  // yet still costs processing in every render block, which made the full score take tens of seconds.
  const queue: Job[] = [];
  const later = <A extends unknown[]>(play: (t: number, ...a: A) => void) =>
    (t: number, ...a: A): void => { queue.push([t, () => play(t, ...a)]); };
  const deferred: Voices = {
    kick: later(synth.kick), snare: later(synth.snare), hat: later(synth.hat), bleep: later(synth.bleep),
    reese: later(synth.reese), pluck: later(synth.pluck), ping: later(synth.ping), pad: later(synth.pad),
    riser: later(synth.riser), impact: later(synth.impact),
  };
  arrange(deferred);

  queue.sort((x, y) => x[0] - y[0]);
  const build = (t0: number, t1: number): void => { for (const [t, f] of queue) if (t >= t0 && t < t1) f(); };
  // Suspend a little ahead of each bar: suspend times snap to 128-frame blocks, and bar lines at 172 BPM don't.
  const lead = .02;
  build(-1, BAR);
  for (let b = 1; b * BAR < DURATION; b++) {
    void ctx.suspend(b * BAR - lead).then(() => {
      progress(b * BAR / DURATION);
      build(b * BAR, (b + 1) * BAR);
      void ctx.resume();
    });
  }

  const buf = await ctx.startRendering();

  // A single non-finite sample would turn the normalised score, and every visual driven by it, into NaN.
  let peak = 0;
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) {
      if (!Number.isFinite(d[i])) d[i] = 0;
      peak = Math.max(peak, Math.abs(d[i]));
    }
  }
  // Normalise to -1 dBFS and fade the last 0.8 s.
  const k = .89 / Math.max(peak, 1e-6), fadeN = Math.round(SR * .8);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] *= k * Math.min(1, (d.length - i) / fadeN);
  }
  return buf;
}
