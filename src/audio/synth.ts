import { keys, type Key } from "../core/math";
import { BEAT, DURATION, HIT, bt } from "../core/timeline";
import { createMix, type Mix } from "./mix";
import { PAD_CUT, hz } from "./music";

/** The instruments. Every call schedules one note (or one effect) starting at time `t`, in seconds. */
export interface Voices {
  kick: (t: number, a?: number) => void;
  snare: (t: number, a?: number, pitch?: number) => void;
  hat: (t: number, a?: number, dec?: number) => void;
  /** Square-wave blip, always routed through the bit crusher. */
  bleep: (t: number, m: number, dur: number, a?: number) => void;
  /** Detuned-saw bass with a sine sub; `wob` is an LFO rate in Hz, `stop` pitches it down like a tape stop. */
  reese: (t: number, m: number, dur: number, a?: number, wob?: number, stop?: boolean) => void;
  pluck: (t: number, m: number, a?: number) => void;
  /** FM bell. */
  ping: (t: number, m: number, a?: number, len?: number) => void;
  pad: (t: number, dur: number, ms: readonly number[], a?: number, rel?: number) => void;
  riser: (t0: number, t1: number, a?: number) => void;
  impact: (t: number) => void;
  /** The bed under the whole film; call it once. */
  drone: (t: number) => void;
  /** Dips the sustained sounds under a kick of strength `a`. */
  duck: (t: number, a?: number) => void;
  ride: (t: number, a?: number) => void;
  crash: (t: number, a?: number) => void;
  /** A cymbal swell of `dur` seconds that stops dead at `t + dur`. */
  swell: (t: number, dur: number, a?: number) => void;
  tom: (t: number, m: number, a?: number) => void;
  shaker: (t: number, a?: number) => void;
  /** Talking mid layer over the reese; its vowel moves `rate` times a second. */
  growl: (t: number, m: number, dur: number, a?: number, rate?: number) => void;
  /** Voices singing an open "ah". */
  choir: (t: number, dur: number, ms: readonly number[], a?: number) => void;
  /** Carries the theme. */
  lead: (t: number, m: number, dur: number, a?: number) => void;
  /** The hull turning: a heavy servo and its latch. */
  clank: (t: number, a?: number) => void;
  /** The emitter's coil winding up from `t` for `dur` seconds. */
  coil: (t: number, dur: number) => void;
  /** Mains-like roar under the beam. */
  hum: (t: number, dur: number) => void;
}

/** Formants of an open "ah": [Hz, Q, level]. */
const FORMANTS = [[700, 7, 1], [1150, 9, .55], [2750, 11, .22]] as const;

/** The instruments, playing into a new mix on `ctx`; `collect` plays a note and returns the nodes it used. */
export function createSynth(ctx: BaseAudioContext): { voices: Voices; collect: Mix["collect"] } {
  const { gain, filt, osc, run, noiseSrc, plateSrc, panned, collect, pumped, bus: B } = createMix(ctx);

  /** A gain that jumps to `a` at `t` and dies away over `dec` seconds. */
  const hit = (t: number, a: number, dec: number): GainNode => {
    const g = gain(0);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + .001); g.gain.exponentialRampToValueAtTime(Math.max(1e-4, a * .001), t + dec);
    return g;
  };
  /** A gain that rises over `att`, holds, and has fallen by `t + dur + rel`. */
  const held = (t: number, a: number, att: number, dur: number, rel: number): GainNode => {
    const g = gain(0);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + att);
    g.gain.setValueAtTime(a, Math.max(t + att, t + dur)); g.gain.linearRampToValueAtTime(0, Math.max(t + att, t + dur) + rel);
    return g;
  };

  const kick = (t: number, a = 1): void => {
    const o = osc("sine", 190), g = gain(0);
    o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(48, t + .07);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + .002); g.gain.exponentialRampToValueAtTime(.0005, t + .32);
    o.connect(g).connect(B.kick); run(o, t, t + .34);
    const ng = gain(0);
    ng.gain.setValueAtTime(.3 * a, t); ng.gain.exponentialRampToValueAtTime(.001, t + .02);
    noiseSrc(t, .025).connect(filt("highpass", 3000)).connect(ng).connect(B.kick);
    // A short knock an octave up, so the kick reads on small speakers.
    const k = osc("triangle", 260);
    k.frequency.setValueAtTime(260, t); k.frequency.exponentialRampToValueAtTime(98, t + .05);
    run(k, t, t + .12).connect(hit(t, .28 * a, .1)).connect(B.kick);
  };

  const snare = (t: number, a = 1, pitch = 1): void => {
    const o = osc("triangle", 240 * pitch), og = gain(0);
    o.frequency.setValueAtTime(240 * pitch, t); o.frequency.exponentialRampToValueAtTime(170 * pitch, t + .05);
    og.gain.setValueAtTime(.7 * a, t); og.gain.exponentialRampToValueAtTime(.001, t + .09);
    o.connect(og).connect(B.snare); run(o, t, t + .1);
    const ng = gain(0), dec = a > .6 ? .2 : .1;
    ng.gain.setValueAtTime(a, t); ng.gain.exponentialRampToValueAtTime(.001, t + dec);
    noiseSrc(t, dec + .02).connect(filt("bandpass", Math.min(7000, 2200 * pitch), .6)).connect(ng).connect(B.snare);
    // Full hits get a clap's scatter and a bright, thin tail.
    if (a > .6 && pitch === 1) {
      for (const o of [.004, .013, .021]) noiseSrc(t + o, .04).connect(filt("bandpass", 1500, 1.4)).connect(hit(t + o, .38 * a, .03)).connect(B.snare);
      noiseSrc(t, .3).connect(filt("highpass", 5200)).connect(hit(t, .22 * a, .26)).connect(B.snare);
    }
  };

  const hat = (t: number, a = 1, dec = .04): void => {
    const g = gain(0);
    g.gain.setValueAtTime(a, t); g.gain.exponentialRampToValueAtTime(.001, t + dec);
    noiseSrc(t, dec + .02).connect(filt("highpass", 7800)).connect(g).connect(B.hat);
  };

  const bleep = (t: number, m: number, dur: number, a = 1): void => {
    const o = osc("square", hz(m)), g = gain(0);
    g.gain.setValueAtTime(a, t); g.gain.setValueAtTime(a, t + dur * .8); g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g).connect(B.crush); run(o, t, t + dur + .01);
  };

  // Reese: detuned saws through a gentle lowpass, optionally wobbled by an LFO, with a clean sine sub an octave down.
  // `stop` pitches it down like a tape stop. Filter Q stays low: a resonant filter under automation goes unstable.
  const reese = (t: number, m: number, dur: number, a = 1, wob = 0, stop = false): void => {
    const f = filt("lowpass", 600, 1.2), g = gain(0), sg = gain(0);
    f.frequency.setValueAtTime(420 + 700 * a, t); f.frequency.linearRampToValueAtTime(320 + 300 * a, t + dur);
    if (wob) {
      const l = osc("sine", wob), lg = gain(260);
      l.connect(lg).connect(f.frequency); run(l, t, t + dur + .02);
    }
    for (const env of [g, sg]) {
      const k = env === g ? a : .9 * a;
      env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(k, t + .008);
      env.gain.setValueAtTime(k, Math.max(t + .01, t + dur - .03)); env.gain.linearRampToValueAtTime(0, t + dur);
    }
    const pitch = (o: OscillatorNode, f0: number): void => {
      o.frequency.setValueAtTime(f0, t);
      if (stop) o.frequency.exponentialRampToValueAtTime(f0 * .3, t + dur);
    };
    for (const det of [-22, 22, -7]) {
      const o = osc("sawtooth", hz(m), det); pitch(o, hz(m)); o.connect(f); run(o, t, t + dur + .02);
    }
    const s = osc("sine", hz(m - 12)); pitch(s, hz(m - 12)); s.connect(sg).connect(B.sub); run(s, t, t + dur + .02);
    f.connect(g).connect(B.reese);
  };

  const pluck = (t: number, m: number, a = 1): void => {
    const f = filt("lowpass", 4200, 2.5), g = gain(0);
    f.frequency.setValueAtTime(4200, t); f.frequency.exponentialRampToValueAtTime(500, t + .25);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + .003); g.gain.exponentialRampToValueAtTime(.001, t + .3);
    for (const [type, det] of [["square", -5], ["sawtooth", 5]] as const) {
      const o = osc(type, hz(m), det); o.connect(f); run(o, t, t + .32);
    }
    f.connect(g).connect(B.arp);
  };

  const ping = (t: number, m: number, a = 1, len = 2.6): void => {
    const c = osc("sine", hz(m)), mo = osc("sine", hz(m) * 3.51), mg = gain(0), g = gain(0);
    mg.gain.setValueAtTime(hz(m) * 2.2, t); mg.gain.exponentialRampToValueAtTime(1, t + len * .7);
    mo.connect(mg).connect(c.frequency);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + .004); g.gain.exponentialRampToValueAtTime(.0005, t + len);
    c.connect(g).connect(B.ping);
    for (const o of [c, mo]) { run(o, t, t + len + .05); }
  };

  const pad = (t: number, dur: number, ms: readonly number[], a = 1, rel = .9): void => {
    const f = filt("lowpass", 400, .7), g = gain(0);
    f.frequency.setValueAtTime(keys(PAD_CUT, t), t); f.frequency.linearRampToValueAtTime(keys(PAD_CUT, t + dur), t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + Math.min(.6, dur * .4));
    g.gain.setValueAtTime(a, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + rel);
    for (const m of ms) {
      for (const det of [-11, 11]) {
        run(osc("sawtooth", hz(m), det), t, t + dur + rel + .05).connect(panned(det / 16)).connect(f);
      }
    }
    f.connect(g).connect(B.pad);
  };

  const riser = (t0: number, t1: number, a = 1): void => {
    const bp = filt("bandpass", 250, 3), g = gain(0);
    bp.frequency.setValueAtTime(250, t0); bp.frequency.exponentialRampToValueAtTime(6500, t1);
    g.gain.setValueAtTime(.001, t0); g.gain.exponentialRampToValueAtTime(a, t1 - .02); g.gain.linearRampToValueAtTime(0, t1 + .02);
    noiseSrc(t0, t1 - t0 + .05).connect(bp).connect(g).connect(B.fx);
    const o = osc("sawtooth", 110), lp = filt("lowpass", 1800), og = gain(0);
    o.frequency.setValueAtTime(110, t0); o.frequency.exponentialRampToValueAtTime(880, t1);
    og.gain.setValueAtTime(0, t0); og.gain.linearRampToValueAtTime(.22 * a, t1 - .02); og.gain.linearRampToValueAtTime(0, t1 + .02);
    o.connect(lp).connect(og).connect(B.fx); run(o, t0, t1 + .05);
  };

  const impact = (t: number): void => {
    const s = osc("sine", 95), sg = gain(0);
    s.frequency.setValueAtTime(95, t); s.frequency.exponentialRampToValueAtTime(26, t + 2.2);
    sg.gain.setValueAtTime(1, t); sg.gain.exponentialRampToValueAtTime(.001, t + 3);
    s.connect(sg).connect(B.hit); run(s, t, t + 3.05);
    const lp = filt("lowpass", 9000), ng = gain(0);
    lp.frequency.setValueAtTime(9000, t); lp.frequency.exponentialRampToValueAtTime(140, t + 2.4);
    ng.gain.setValueAtTime(.8, t); ng.gain.exponentialRampToValueAtTime(.001, t + 2.8);
    noiseSrc(t, 2.9).connect(lp).connect(ng).connect(B.hit);
    const cg = gain(0);
    cg.gain.setValueAtTime(.35, t); cg.gain.exponentialRampToValueAtTime(.001, t + 3.6);
    noiseSrc(t, 3.7).connect(filt("highpass", 4500)).connect(cg).connect(B.hit);
    kick(t, 1.2);
  };

  // Under everything: swells in, sits back under the drops, tightens for the charge, falls away at the end.
  const drone = (): void => {
    const g = gain(0);
    const level: readonly Key[] = [
      [0, 0], [6, 1], [bt(16) - .1, 1], [bt(16), .45], [bt(32), .45], [bt(33), .9], [bt(48) - .1, .9], [bt(48), .45],
      [bt(64), .5], [HIT, 1.2], [HIT + .5, .5], [bt(80), .7], [DURATION, 0],
    ];
    for (const [t, v] of level) g.gain.linearRampToValueAtTime(v, t);
    const lp = filt("lowpass", 240);
    for (const [type, m, lvl] of [["sine", 26, .9], ["sawtooth", 38, .35], ["sawtooth", 38.08, .35]] as const) {
      const o = osc(type, hz(m)); o.connect(gain(lvl)).connect(lp); run(o, 0, DURATION);
    }
    lp.connect(g).connect(B.drone);
  };

  const duck = (t: number, a = 1): void => {
    pumped.gain.setTargetAtTime(1 - .5 * a, t, .003); pumped.gain.setTargetAtTime(1, t + .045, .06);
  };

  const ride = (t: number, a = 1): void => {
    plateSrc(t, .5, 1.5).connect(filt("bandpass", 6200, .8)).connect(hit(t, a, .42)).connect(B.metal);
    plateSrc(t, .06, 2.2).connect(filt("highpass", 9000)).connect(hit(t, .8 * a, .04)).connect(B.metal);
  };

  const crash = (t: number, a = 1): void => {
    for (const [p, rate, f] of [[-.6, 1.13, 4200], [.6, 1.31, 5000]]) {
      plateSrc(t, 2.6, rate).connect(filt("highpass", f)).connect(hit(t, 1.5 * a, 2.4)).connect(panned(p)).connect(B.metal);
    }
    noiseSrc(t, 1.1).connect(filt("highpass", 6500)).connect(hit(t, 1.1 * a, 1)).connect(B.metal);
  };

  const swell = (t: number, dur: number, a = 1): void => {
    const g = gain(0), end = t + dur;
    g.gain.setValueAtTime(.002, t); g.gain.exponentialRampToValueAtTime(1.6 * a, end - .01); g.gain.linearRampToValueAtTime(0, end);
    plateSrc(t, dur + .01, 1.2).connect(filt("highpass", 3800)).connect(g).connect(B.metal);
    noiseSrc(t, dur + .01).connect(filt("bandpass", 5200, .7)).connect(g);
  };

  const tom = (t: number, m: number, a = 1): void => {
    const o = osc("sine", hz(m) * 1.9);
    o.frequency.setValueAtTime(hz(m) * 1.9, t); o.frequency.exponentialRampToValueAtTime(hz(m), t + .08);
    run(o, t, t + .36).connect(hit(t, a, .34)).connect(B.tom);
    noiseSrc(t, .05).connect(filt("bandpass", 900, .8)).connect(hit(t, .4 * a, .04)).connect(B.tom);
  };

  const shaker = (t: number, a = 1): void => {
    noiseSrc(t, .08).connect(filt("bandpass", 6800, 1.1)).connect(held(t, a, .022, .024, .035)).connect(B.shaker);
  };

  // Growl: saws an octave over the bass through two moving band-passes, which slide like a mouth opening.
  const growl = (t: number, m: number, dur: number, a = 1, rate = 1 / BEAT): void => {
    const g = held(t, a, .012, dur - .04, .035), end = t + dur + .02, src = gain(.5);
    for (const [det, p] of [[-14, -.5], [14, .5]]) run(osc("sawtooth", hz(m + 12), det), t, end).connect(panned(p)).connect(src);
    for (const [f, sweep, lvl] of [[620, 330, 1.2], [1750, 780, .8]]) {
      const bp = filt("bandpass", f, 3.5), lfo = osc("triangle", rate), depth = gain(sweep);
      run(lfo, t, end).connect(depth).connect(bp.frequency);
      src.connect(bp).connect(gain(lvl)).connect(g);
    }
    g.connect(B.growl);
  };

  const choir = (t: number, dur: number, ms: readonly number[], a = 1): void => {
    const end = t + dur + 1.3, g = held(t, a / ms.length, Math.min(1.2, dur * .4), dur, 1.2), src = gain(.6), sway = osc("sine", 4.8), depth = gain(9);
    run(sway, t, end).connect(depth);
    ms.forEach((m, i) => {
      for (const side of [-1, 1]) {
        const o = osc("sawtooth", hz(m), side * (6 + 2 * i));
        depth.connect(o.detune); run(o, t, end).connect(panned(side * (.35 + .25 * i))).connect(src);
      }
    });
    for (const [f, q, lvl] of FORMANTS) src.connect(filt("bandpass", f, q)).connect(gain(lvl)).connect(g);
    g.connect(B.choir);
  };

  const lead = (t: number, m: number, dur: number, a = 1): void => {
    const g = held(t, a, .025, dur - .05, .16), end = t + dur + .2, lp = filt("lowpass", 1400, 1.1);
    lp.frequency.setValueAtTime(1300, t); lp.frequency.linearRampToValueAtTime(4200, t + .09); lp.frequency.linearRampToValueAtTime(2200, t + dur);
    const sway = osc("sine", 5.4), depth = gain(0);
    depth.gain.setValueAtTime(0, t); depth.gain.linearRampToValueAtTime(11, t + Math.min(dur, .5));
    run(sway, t, end).connect(depth);
    for (const [det, p, oct] of [[-11, -.7, 0], [0, 0, 0], [11, .7, 0], [4, 0, -12]]) {
      const o = osc(oct ? "square" : "sawtooth", hz(m + oct), det), lvl = gain(oct ? .3 : .55);
      depth.connect(o.detune); run(o, t, end).connect(lvl).connect(panned(p)).connect(lp);
    }
    lp.connect(g).connect(B.lead);
  };

  const clank = (t: number, a = 1): void => {
    // Servo whine through the turn, then the latch: an inharmonic FM strike over a low thud.
    const whine = osc("sawtooth", 90), end = t + .36;
    whine.frequency.setValueAtTime(90, t); whine.frequency.linearRampToValueAtTime(210, t + .16); whine.frequency.linearRampToValueAtTime(70, end);
    run(whine, t, end).connect(filt("bandpass", 900, 2)).connect(held(t, .5 * a, .04, .26, .06)).connect(B.clank);
    for (const [at, k] of [[t, .55], [end - .02, 1]]) {
      const car = osc("sine", 311), mod = osc("sine", 311 * 1.71), dep = hit(at, 900, .3);
      run(mod, at, at + .7).connect(dep).connect(car.frequency);
      run(car, at, at + .7).connect(hit(at, .8 * a * k, .6)).connect(B.clank);
      const thud = osc("sine", 95);
      thud.frequency.setValueAtTime(95, at); thud.frequency.exponentialRampToValueAtTime(42, at + .12);
      run(thud, at, at + .3).connect(hit(at, a * k, .26)).connect(B.clank);
    }
  };

  const coil = (t: number, dur: number): void => {
    const end = t + dur, g = gain(0), trem = gain(.6), lfo = osc("sine", 3), depth = gain(.4), lp = filt("lowpass", 900, 2);
    g.gain.setValueAtTime(.001, t); g.gain.exponentialRampToValueAtTime(1, end - .03); g.gain.linearRampToValueAtTime(0, end);
    lfo.frequency.setValueAtTime(3, t); lfo.frequency.exponentialRampToValueAtTime(32, end);
    lp.frequency.setValueAtTime(700, t); lp.frequency.exponentialRampToValueAtTime(7500, end);
    run(lfo, t, end).connect(depth).connect(trem.gain);
    for (const [ratio, p] of [[1, -.4], [1.503, .4], [2.01, 0]]) {
      const o = osc("sawtooth", hz(50) * ratio);
      o.frequency.setValueAtTime(hz(50) * ratio, t); o.frequency.exponentialRampToValueAtTime(hz(74) * ratio, end);
      run(o, t, end).connect(gain(.4)).connect(panned(p)).connect(lp);
    }
    lp.connect(trem).connect(g).connect(B.coil);
  };

  const hum = (t: number, dur: number): void => {
    const g = held(t, 1, .05, dur - 1.4, 1.4), end = t + dur + .05, buzz = gain(.6), lfo = osc("square", 43), depth = gain(.35);
    run(lfo, t, end).connect(depth).connect(buzz.gain);
    for (const [m, det, p] of [[38, -9, -.6], [38, 9, .6], [45, 0, 0]]) run(osc("sawtooth", hz(m), det), t, end).connect(panned(p)).connect(buzz);
    buzz.connect(filt("bandpass", 480, .7)).connect(g);
    noiseSrc(t, dur + .05).connect(filt("bandpass", 2600, .9)).connect(gain(.5)).connect(g);
    g.connect(B.hum);
  };

  const voices: Voices = {
    kick, snare, hat, bleep, reese, pluck, ping, pad, riser, impact, drone, duck, ride, crash, swell, tom, shaker, growl, choir, lead, clank, coil, hum,
  };
  return { voices, collect };
}
