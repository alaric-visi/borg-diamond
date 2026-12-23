import { BAR, DURATION, SR } from "../core/timeline";
import { arrange } from "./arrangement";
import type { Note } from "./mix";
import { createSynth, type Voices } from "./synth";

type Voice = keyof Voices;
type Play = (t: number, ...rest: unknown[]) => void;

/**
 * The instruments in three groups that render side by side, each on its own thread. `duck` plays in every group that
 * has a sound to push down.
 */
const STEMS: readonly (readonly Voice[])[] = [
  ["kick", "snare", "hat", "ride", "crash", "swell", "tom", "shaker", "clank", "impact", "riser"],
  ["duck", "reese", "growl", "bleep", "drone", "hum", "coil"],
  ["duck", "pluck", "ping", "pad", "choir", "lead"],
];

/** Suspend a little ahead of each bar: suspend times snap to 128-frame blocks, and bar lines at 172 BPM don't. */
const LEAD = .02;

const newContext = (): OfflineAudioContext => new OfflineAudioContext(2, Math.round(SR * DURATION), SR);

/** Renders one group of instruments, reporting how far through the film it is. */
function renderStem(voices: readonly Voice[], progress: (k: number) => void): Promise<AudioBuffer> {
  const ctx = newContext(), { voices: synth, collect } = createSynth(ctx);

  // Each bar's voices are built only when the renderer reaches that bar: a scheduled node that hasn't started
  // yet still costs processing in every render block, which made the full score take tens of seconds.
  const bars: (() => void)[][] = Array.from({ length: Math.ceil(DURATION / BAR) }, () => []);
  const deferred = Object.fromEntries(Object.entries(synth).map(([name, play]): [string, Play] => {
    if (!voices.includes(name as Voice)) return [name, () => {}];
    return [name, (t, ...rest) => { bars[Math.max(0, Math.floor(t / BAR + 1e-9))].push(() => (play as Play)(t, ...rest)); }];
  })) as unknown as Voices;
  arrange(deferred);

  // For the same reason, notes that have ended are taken apart: their filters and gains would run on in silence.
  let sounding: Note[] = [];
  const build = (b: number): void => {
    const now = b * BAR - LEAD;
    for (const n of sounding) if (n.end < now) for (const node of n.nodes) node.disconnect();
    sounding = [...sounding.filter(n => n.end >= now), ...bars[b].map(collect)];
  };
  build(0);
  for (let b = 1; b * BAR < DURATION; b++) {
    void ctx.suspend(b * BAR - LEAD).then(() => {
      progress(b * BAR / DURATION);
      build(b);
      void ctx.resume();
    });
  }
  return ctx.startRendering();
}

/** Mixes the stems and glues them together: a compressor, then a soft clip that rounds off the peaks. */
function master(stems: readonly AudioBuffer[]): Promise<AudioBuffer> {
  const ctx = newContext(), comp = ctx.createDynamicsCompressor(), into = ctx.createGain(), clip = ctx.createWaveShaper();
  comp.threshold.value = -12; comp.knee.value = 10; comp.ratio.value = 3; comp.attack.value = .004; comp.release.value = .14;
  // A shaper cuts off flat beyond ±1, so the curve covers ±3 and the signal is scaled to fit it.
  into.gain.value = 1 / 3;
  clip.curve = Float32Array.from({ length: 4097 }, (_, i) => Math.tanh((i / 2048 - 1) * 3 * .8));
  comp.connect(into).connect(clip).connect(ctx.destination);
  for (const buffer of stems) {
    const src = ctx.createBufferSource();
    src.buffer = buffer; src.connect(comp); src.start(0);
  }
  return ctx.startRendering();
}

/** Clears stray samples, normalises to -1 dBFS and fades the last 0.8 s. */
function finish(buf: AudioBuffer): AudioBuffer {
  const channels = [buf.getChannelData(0), buf.getChannelData(1)];
  // A single non-finite sample would turn the normalised score, and every visual driven by it, into NaN.
  let peak = 0;
  for (const d of channels) for (let i = 0; i < d.length; i++) {
    if (!Number.isFinite(d[i])) d[i] = 0;
    peak = Math.max(peak, Math.abs(d[i]));
  }
  const k = .89 / Math.max(peak, 1e-6), fadeN = Math.round(SR * .8);
  for (const d of channels) for (let i = 0; i < d.length; i++) d[i] *= k * Math.min(1, (d.length - i) / fadeN);
  return buf;
}

/**
 * Renders the 120 s score ahead of time, so picture and sound share one buffer. `progress` is called with 0..1 as the
 * render moves through the bars.
 */
export async function renderScore(progress: (k: number) => void = () => {}): Promise<AudioBuffer> {
  const done = STEMS.map(() => 0);
  const stems = await Promise.all(STEMS.map((voices, i) => renderStem(voices, k => {
    done[i] = k;
    progress(Math.min(...done));
  })));
  return finish(await master(stems));
}
