import { clamp, clamp01, lerp } from "../core/math";
import { DURATION, FPS, SR } from "../core/timeline";

// ---------- listening: the picture reads features measured from the rendered score ----------

/** Number of log-spaced bands, 40 Hz to 16 kHz, in the equaliser spectrum. */
export const BANDS = 40;

/** Per-frame features of the score, sampled at FPS. */
export interface Analysis {
  /** Frame count. */
  F: number;
  /** F × BANDS spectrum, each band scaled 0..1 against its own loud end. */
  spec: Float32Array;
  /** Band envelopes, normalised so the 98th percentile is 1. */
  low: Float32Array;
  mid: Float32Array;
  high: Float32Array;
  /** Kick onsets: 1 on a hit, decaying with a 0.16 s time constant. */
  kick: Float32Array;
  /** Running integrals of the mid and high envelopes, used to turn parts at a music-driven speed. */
  cumMid: Float32Array;
  cumHigh: Float32Array;
}

/** In-place iterative radix-2 FFT. */
function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang), h = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < h; k++) {
        const a = i + k, b = a + h, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

export function analyse(buf: AudioBuffer): Analysis {
  const N = 1024, F = Math.round(DURATION * FPS) + 1;
  const a = buf.getChannelData(0), b = buf.getChannelData(1);
  const win = Float32Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / (N - 1)));
  const edges = Array.from({ length: BANDS + 1 }, (_, i) => 40 * Math.pow(16000 / 40, i / BANDS));
  const binOf = (f: number): number => clamp(Math.round(f / SR * N), 1, N / 2 - 1);
  const re = new Float32Array(N), im = new Float32Array(N), pw = new Float32Array(N / 2);
  const mean = (f0: number, f1: number): number => {
    const b0 = binOf(f0), b1 = Math.max(b0 + 1, binOf(f1));
    let s = 0;
    for (let k = b0; k < b1; k++) s += pw[k];
    return s / (b1 - b0);
  };
  const spec = new Float32Array(F * BANDS);
  const raw = { low: new Float32Array(F), mid: new Float32Array(F), high: new Float32Array(F) };
  for (let f = 0; f < F; f++) {
    // Window centred a little behind the frame time, so a hit shows on the frame it lands.
    const c = Math.round(f / FPS * SR) - Math.round(N * .6);
    for (let i = 0; i < N; i++) {
      const j = c + i;
      re[i] = j >= 0 && j < a.length ? (a[j] + b[j]) * .5 * win[i] : 0;
      im[i] = 0;
    }
    fft(re, im);
    for (let k = 0; k < N / 2; k++) pw[k] = re[k] * re[k] + im[k] * im[k];
    for (let k = 0; k < BANDS; k++) spec[f * BANDS + k] = 10 * Math.log10(mean(edges[k], edges[k + 1]) + 1e-12);
    raw.low[f] = Math.sqrt(mean(40, 150)); raw.mid[f] = Math.sqrt(mean(200, 2000)); raw.high[f] = Math.sqrt(mean(4000, 14000));
  }
  // Each band is scaled against its own loud end, so the equaliser shows movement in the highs as well as the bass.
  for (let k = 0; k < BANDS; k++) {
    const col = Float32Array.from({ length: F }, (_, f) => spec[f * BANDS + k]).sort(), top = col[Math.floor(F * .985)];
    for (let f = 0; f < F; f++) spec[f * BANDS + k] = clamp01((spec[f * BANDS + k] - (top - 42)) / 42);
  }

  const norm = (arr: Float32Array): Float32Array => {
    const s = Float32Array.from(arr).sort(), p = s[Math.floor(s.length * .98)] || 1;
    return arr.map(v => Math.min(1.25, v / p));
  };
  // Instant attack, exponential release with time constant `tau` seconds.
  const follow = (arr: Float32Array, tau: number): Float32Array => {
    const r = Math.exp(-1 / (FPS * tau)), out = new Float32Array(F);
    for (let f = 0; f < F; f++) out[f] = Math.max(arr[f], (f ? out[f - 1] : 0) * r);
    return out;
  };
  const low = norm(raw.low), mid = norm(raw.mid), high = norm(raw.high);

  // Kick onsets: a sharp rise in the low band, with a short refractory period.
  const kick = new Float32Array(F);
  {
    const r = Math.exp(-1 / (FPS * .16));
    let cool = 0;
    for (let f = 0; f < F; f++) {
      const rise = f > 1 ? low[f] - Math.min(low[f - 1], low[f - 2]) : 0;
      kick[f] = f ? kick[f - 1] * r : 0; cool--;
      if (rise > .28 && cool <= 0) { kick[f] = 1; cool = 8; }
    }
  }

  const lowF = follow(low, .1), midF = follow(mid, .25), highF = follow(high, .07);
  const cumMid = new Float32Array(F), cumHigh = new Float32Array(F);
  for (let f = 1; f < F; f++) {
    cumMid[f] = cumMid[f - 1] + (.15 + midF[f]) / FPS;
    cumHigh[f] = cumHigh[f - 1] + highF[f] / FPS;
  }
  return { F, spec, low: lowF, mid: midF, high: highF, kick, cumMid, cumHigh };
}

/** Linearly interpolated value of a per-frame feature at time `t`. */
export const at = (arr: ArrayLike<number>, t: number): number => {
  const x = clamp(t * FPS, 0, arr.length - 1), i = Math.floor(x), j = Math.min(i + 1, arr.length - 1);
  return lerp(arr[i], arr[j], x - i);
};
