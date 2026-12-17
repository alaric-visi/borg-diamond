import { keys, rng, type Key } from "../core/math";
import { BEAT, DURATION, HIT, SR, bt } from "../core/timeline";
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
}

interface Sends {
  /** Reverb send. */
  v?: number;
  /** Tempo-delay send. */
  d?: number;
  /** Stereo pan. */
  p?: number;
}

/**
 * Builds the mix on an audio context (compressor, comb reverb, dotted delay, buses, bit crusher), lays the drone bed
 * under the whole film, and returns the instruments that play into it.
 */
export function createSynth(ctx: BaseAudioContext): Voices {
  const R = rng(1977);
  const noise = ctx.createBuffer(1, SR * 3, SR);
  {
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1;
  }

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.knee.value = 8; comp.ratio.value = 4; comp.attack.value = .003; comp.release.value = .12;
  comp.connect(ctx.destination);

  const gain = (v: number): GainNode => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const filt = (type: BiquadFilterType, f: number, q = .7): BiquadFilterNode => {
    const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b;
  };
  const osc = (type: OscillatorType, f: number, det = 0): OscillatorNode => {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; return o;
  };
  const noiseSrc = (t: number, dur: number): AudioBufferSourceNode => {
    const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.start(t, R() * 2); s.stop(t + dur); return s;
  };

  // Reverb: damped feedback combs per channel. A long ConvolverNode renders many times slower offline.
  // The damping filter needs Q below 0 dB: any resonant peak lifts the loop gain over 1 and the comb runs away.
  const verbIn = ctx.createGain(), verbOut = gain(.07), split = ctx.createChannelSplitter(2), merge = ctx.createChannelMerger(2);
  verbIn.connect(split); merge.connect(verbOut).connect(comp);
  const COMBS = [[.0297, .0371, .0411, .0437, .0503, .0571], [.0307, .0383, .0421, .0449, .0517, .0587]];
  COMBS.forEach((ds, ch) => {
    for (const dt of ds) {
      const d = ctx.createDelay(.1), lp = filt("lowpass", 3200, -3), fb = gain(Math.pow(.001, dt / 2.2));
      d.delayTime.value = dt;
      split.connect(d, ch); d.connect(lp).connect(fb).connect(d); lp.connect(merge, 0, ch);
    }
  });

  // Dotted-eighth feedback delay.
  const dly = ctx.createDelay(2), dlyFb = gain(.38), dlyLp = filt("lowpass", 2800, -3), dlyOut = gain(.5);
  dly.delayTime.value = BEAT * .75;
  dly.connect(dlyLp); dlyLp.connect(dlyFb).connect(dly); dlyLp.connect(dlyOut).connect(comp);

  const bus = (level: number, { v = 0, d = 0, p = 0 }: Sends = {}): GainNode => {
    const g = gain(level), pan = ctx.createStereoPanner();
    pan.pan.value = p;
    g.connect(pan).connect(comp);
    if (v) pan.connect(gain(v)).connect(verbIn);
    if (d) pan.connect(gain(d)).connect(dly);
    return g;
  };
  const B = {
    kick: bus(.95, { v: .03 }), snare: bus(.5, { v: .22, p: .04 }), hat: bus(.16, { v: .08, p: .2 }),
    reese: bus(.26), sub: bus(.6), arp: bus(.12, { v: .3, d: .5, p: -.22 }), ping: bus(.18, { v: .75, d: .4, p: .25 }),
    pad: bus(.06, { v: .6 }), fx: bus(.3, { v: .55 }), drone: bus(.28, { v: .2 }), hit: bus(.85, { v: .9 }),
    crush: gain(1),
  };
  // Bit crusher: a 9-step staircase shaper. The glitch bleeps always pass through it; the reese joins it in the second drop.
  {
    const ws = ctx.createWaveShaper(), n = 4096, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) curve[i] = Math.round((i / (n - 1) * 2 - 1) * 4) / 4;
    ws.curve = curve;
    B.crush.connect(ws).connect(bus(.13, { v: .2, d: .35, p: -.15 }));
    const send = gain(0);
    send.gain.setValueAtTime(0, 0); send.gain.setValueAtTime(.55, bt(48)); send.gain.setValueAtTime(0, bt(64));
    send.gain.setValueAtTime(.35, HIT); send.gain.setValueAtTime(0, bt(80));
    B.reese.connect(send).connect(B.crush);
  }

  const kick = (t: number, a = 1): void => {
    const o = osc("sine", 190), g = gain(0);
    o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(48, t + .07);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + .002); g.gain.exponentialRampToValueAtTime(.0005, t + .32);
    o.connect(g).connect(B.kick); o.start(t); o.stop(t + .34);
    const ng = gain(0);
    ng.gain.setValueAtTime(.3 * a, t); ng.gain.exponentialRampToValueAtTime(.001, t + .02);
    noiseSrc(t, .025).connect(filt("highpass", 3000)).connect(ng).connect(B.kick);
  };

  const snare = (t: number, a = 1, pitch = 1): void => {
    const o = osc("triangle", 240 * pitch), og = gain(0);
    o.frequency.setValueAtTime(240 * pitch, t); o.frequency.exponentialRampToValueAtTime(170 * pitch, t + .05);
    og.gain.setValueAtTime(.7 * a, t); og.gain.exponentialRampToValueAtTime(.001, t + .09);
    o.connect(og).connect(B.snare); o.start(t); o.stop(t + .1);
    const ng = gain(0), dec = a > .6 ? .2 : .1;
    ng.gain.setValueAtTime(a, t); ng.gain.exponentialRampToValueAtTime(.001, t + dec);
    noiseSrc(t, dec + .02).connect(filt("bandpass", Math.min(7000, 2200 * pitch), .6)).connect(ng).connect(B.snare);
  };

  const hat = (t: number, a = 1, dec = .04): void => {
    const g = gain(0);
    g.gain.setValueAtTime(a, t); g.gain.exponentialRampToValueAtTime(.001, t + dec);
    noiseSrc(t, dec + .02).connect(filt("highpass", 7800)).connect(g).connect(B.hat);
  };

  const bleep = (t: number, m: number, dur: number, a = 1): void => {
    const o = osc("square", hz(m)), g = gain(0);
    g.gain.setValueAtTime(a, t); g.gain.setValueAtTime(a, t + dur * .8); g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g).connect(B.crush); o.start(t); o.stop(t + dur + .01);
  };

  // Reese: detuned saws through a gentle lowpass, optionally wobbled by an LFO, with a clean sine sub an octave down.
  // `stop` pitches it down like a tape stop. Filter Q stays low: a resonant filter under automation goes unstable.
  const reese = (t: number, m: number, dur: number, a = 1, wob = 0, stop = false): void => {
    const f = filt("lowpass", 600, 1.2), g = gain(0), sg = gain(0);
    f.frequency.setValueAtTime(420 + 700 * a, t); f.frequency.linearRampToValueAtTime(320 + 300 * a, t + dur);
    if (wob) {
      const l = osc("sine", wob), lg = gain(260);
      l.connect(lg).connect(f.frequency); l.start(t); l.stop(t + dur + .02);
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
      const o = osc("sawtooth", hz(m), det); pitch(o, hz(m)); o.connect(f); o.start(t); o.stop(t + dur + .02);
    }
    const s = osc("sine", hz(m - 12)); pitch(s, hz(m - 12)); s.connect(sg).connect(B.sub); s.start(t); s.stop(t + dur + .02);
    f.connect(g).connect(B.reese);
  };

  const pluck = (t: number, m: number, a = 1): void => {
    const f = filt("lowpass", 4200, 2.5), g = gain(0);
    f.frequency.setValueAtTime(4200, t); f.frequency.exponentialRampToValueAtTime(500, t + .25);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + .003); g.gain.exponentialRampToValueAtTime(.001, t + .3);
    for (const [type, det] of [["square", -5], ["sawtooth", 5]] as const) {
      const o = osc(type, hz(m), det); o.connect(f); o.start(t); o.stop(t + .32);
    }
    f.connect(g).connect(B.arp);
  };

  const ping = (t: number, m: number, a = 1, len = 2.6): void => {
    const c = osc("sine", hz(m)), mo = osc("sine", hz(m) * 3.51), mg = gain(0), g = gain(0);
    mg.gain.setValueAtTime(hz(m) * 2.2, t); mg.gain.exponentialRampToValueAtTime(1, t + len * .7);
    mo.connect(mg).connect(c.frequency);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + .004); g.gain.exponentialRampToValueAtTime(.0005, t + len);
    c.connect(g).connect(B.ping);
    for (const o of [c, mo]) { o.start(t); o.stop(t + len + .05); }
  };

  const pad = (t: number, dur: number, ms: readonly number[], a = 1, rel = .9): void => {
    const f = filt("lowpass", 400, .7), g = gain(0);
    f.frequency.setValueAtTime(keys(PAD_CUT, t), t); f.frequency.linearRampToValueAtTime(keys(PAD_CUT, t + dur), t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + Math.min(.6, dur * .4));
    g.gain.setValueAtTime(a, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + rel);
    for (const m of ms) {
      for (const det of [-11, 11]) {
        const o = osc("sawtooth", hz(m), det); o.connect(f); o.start(t); o.stop(t + dur + rel + .05);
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
    o.connect(lp).connect(og).connect(B.fx); o.start(t0); o.stop(t1 + .05);
  };

  const impact = (t: number): void => {
    const s = osc("sine", 95), sg = gain(0);
    s.frequency.setValueAtTime(95, t); s.frequency.exponentialRampToValueAtTime(26, t + 2.2);
    sg.gain.setValueAtTime(1, t); sg.gain.exponentialRampToValueAtTime(.001, t + 3);
    s.connect(sg).connect(B.hit); s.start(t); s.stop(t + 3.05);
    const lp = filt("lowpass", 9000), ng = gain(0);
    lp.frequency.setValueAtTime(9000, t); lp.frequency.exponentialRampToValueAtTime(140, t + 2.4);
    ng.gain.setValueAtTime(.8, t); ng.gain.exponentialRampToValueAtTime(.001, t + 2.8);
    noiseSrc(t, 2.9).connect(lp).connect(ng).connect(B.hit);
    const cg = gain(0);
    cg.gain.setValueAtTime(.35, t); cg.gain.exponentialRampToValueAtTime(.001, t + 3.6);
    noiseSrc(t, 3.7).connect(filt("highpass", 4500)).connect(cg).connect(B.hit);
    kick(t, 1.2);
  };

  // Drone under everything: swells in, sits back under the drops, tightens for the charge, falls away at the end.
  {
    const g = gain(0);
    const level: readonly Key[] = [
      [0, 0], [6, 1], [bt(16) - .1, 1], [bt(16), .45], [bt(32), .45], [bt(33), .9], [bt(48) - .1, .9], [bt(48), .45],
      [bt(64), .5], [HIT, 1.2], [HIT + .5, .5], [bt(80), .7], [DURATION, 0],
    ];
    for (const [t, v] of level) g.gain.linearRampToValueAtTime(v, t);
    const lp = filt("lowpass", 240);
    for (const [type, m, lvl] of [["sine", 26, .9], ["sawtooth", 38, .35], ["sawtooth", 38.08, .35]] as const) {
      const o = osc(type, hz(m)); o.connect(gain(lvl)).connect(lp); o.start(0); o.stop(DURATION);
    }
    lp.connect(g).connect(B.drone);
  }

  return { kick, snare, hat, bleep, reese, pluck, ping, pad, riser, impact };
}
