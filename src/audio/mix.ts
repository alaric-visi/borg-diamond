import { rng } from "../core/math";
import { BEAT, HIT, SR, bt } from "../core/timeline";

interface Sends {
  /** Reverb send. */
  v?: number;
  /** Tempo-delay send. */
  d?: number;
  /** Stereo pan. */
  p?: number;
  /** Ducks under the kick. */
  pump?: boolean;
}

/** The nodes behind one played note, and when its last source stops. */
export interface Note {
  readonly nodes: readonly AudioNode[];
  readonly end: number;
}

export type Mix = ReturnType<typeof createMix>;

/** Ratios of a struck metal plate's partials, which never line up into a pitch. */
const PLATE = [1, 1.342, 1.523, 1.877, 2.31, 2.683, 3.17, 4.06];

/**
 * Builds the mix on an audio context: comb reverb, dotted delay, buses and bit crusher, all into one unmastered
 * output. Returns the buses, and short makers for the nodes the instruments are built from.
 */
export function createMix(ctx: BaseAudioContext) {
  const R = rng(1977);
  const noise = ctx.createBuffer(1, SR * 3, SR);
  {
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1;
  }

  // Cymbal metal: hard-edged partials of a plate, roughened with noise. Computed once, then only filtered and shaped.
  const plate = ctx.createBuffer(1, SR * 2, SR);
  {
    const d = plate.getChannelData(0), from = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) {
      let v = 0;
      for (const p of PLATE) v += (i * 417 * p / SR) % 1 < .5 ? 1 : -1;
      d[i] = v / PLATE.length * .8 + from[i] * .35;
    }
  }

  const out = ctx.destination;
  let nodes: AudioNode[] = [], end = 0;
  const made = <N extends AudioNode>(n: N): N => { nodes.push(n); return n; };
  /** Starts a source at `t` and stops it at `to`. */
  const run = <N extends AudioScheduledSourceNode>(n: N, t: number, to: number): N => { n.start(t); n.stop(to); end = Math.max(end, to); return n; };
  /** Plays a note and returns what it was made of, so it can be taken apart when it has ended. */
  const collect = (play: () => void): Note => { nodes = []; end = 0; play(); return { nodes, end }; };

  const gain = (v: number): GainNode => { const g = made(ctx.createGain()); g.gain.value = v; return g; };
  const filt = (type: BiquadFilterType, f: number, q = .7): BiquadFilterNode => {
    const b = made(ctx.createBiquadFilter()); b.type = type; b.frequency.value = f; b.Q.value = q; return b;
  };
  const osc = (type: OscillatorType, f: number, det = 0): OscillatorNode => {
    const o = made(ctx.createOscillator()); o.type = type; o.frequency.value = f; o.detune.value = det; return o;
  };
  const loop = (buffer: AudioBuffer, t: number, dur: number, rate: number, from: number): AudioBufferSourceNode => {
    const s = made(ctx.createBufferSource());
    s.buffer = buffer; s.loop = true; s.playbackRate.value = rate; s.start(t, from); s.stop(t + dur); end = Math.max(end, t + dur);
    return s;
  };
  const noiseSrc = (t: number, dur: number): AudioBufferSourceNode => loop(noise, t, dur, 1, R() * 2);
  const plateSrc = (t: number, dur: number, rate = 1): AudioBufferSourceNode => loop(plate, t, dur, rate, R());
  const panned = (p: number): StereoPannerNode => { const n = made(ctx.createStereoPanner()); n.pan.value = p; return n; };

  // Reverb: damped feedback combs per channel. A long ConvolverNode renders many times slower offline.
  // The damping filter needs Q below 0 dB: any resonant peak lifts the loop gain over 1 and the comb runs away.
  const verbIn = ctx.createGain(), verbOut = gain(.07), split = ctx.createChannelSplitter(2), merge = ctx.createChannelMerger(2);
  verbIn.connect(split); merge.connect(verbOut).connect(out);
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
  dly.connect(dlyLp); dlyLp.connect(dlyFb).connect(dly); dlyLp.connect(dlyOut).connect(out);

  // The kick pushes the sustained buses down for a moment, so it lands in clear space.
  const pumped = ctx.createGain();
  pumped.connect(out);

  const bus = (level: number, { v = 0, d = 0, p = 0, pump = false }: Sends = {}): GainNode => {
    const g = gain(level), pan = panned(p);
    g.connect(pan).connect(pump ? pumped : out);
    if (v) pan.connect(gain(v)).connect(verbIn);
    if (d) pan.connect(gain(d)).connect(dly);
    return g;
  };
  const B = {
    kick: bus(.95, { v: .03 }), snare: bus(.5, { v: .22, p: .04 }), hat: bus(.16, { v: .08, p: .2 }),
    metal: bus(.13, { v: .3, p: -.12 }), tom: bus(.5, { v: .3, p: .1 }), shaker: bus(.09, { v: .1, p: -.35 }),
    reese: bus(.26, { pump: true }), growl: bus(.17, { v: .06, pump: true }), sub: bus(.6, { pump: true }),
    arp: bus(.12, { v: .3, d: .5, p: -.22, pump: true }), ping: bus(.18, { v: .75, d: .4, p: .25 }),
    lead: bus(.1, { v: .45, d: .45, pump: true }), choir: bus(.42, { v: .8, pump: true }),
    clank: bus(.34, { v: .8, d: .15, p: .15 }), coil: bus(.1, { v: .35 }), hum: bus(.12, { v: .2, pump: true }),
    pad: bus(.06, { v: .6, pump: true }), fx: bus(.3, { v: .55 }), drone: bus(.28, { v: .2 }), hit: bus(.85, { v: .9 }),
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

  return { gain, filt, osc, run, noiseSrc, plateSrc, panned, collect, pumped, bus: B };
}
