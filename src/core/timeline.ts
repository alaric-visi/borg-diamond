import { rng } from "./math";

// ---------- the film: 120 s of 172 BPM drum and bass, 86 bars ----------

export const DURATION = 120;
export const FPS = 60;
export const SR = 48000;
export const BPM = 172;
export const BEAT = 60 / BPM;
export const BAR = 4 * BEAT;
export const STEP = BAR / 16;
export const BARS = 86;

/** Time in seconds at the start of bar `b`. */
export const bt = (b: number): number => b * BAR;

export interface Section {
  readonly b: number;
  readonly name: string;
  readonly t: number;
}

export const SECTIONS: readonly Section[] = [
  { b: 0, name: "Awaken" }, { b: 8, name: "Signal" }, { b: 16, name: "Drop" }, { b: 32, name: "Lattice" },
  { b: 40, name: "Build" }, { b: 48, name: "Unfold" }, { b: 64, name: "Charge" }, { b: 72, name: "Discharge" }, { b: 80, name: "Drift" },
].map(s => ({ ...s, t: bt(s.b) }));

/** The moment the emitter fires: the downbeat of the last drop. */
export const HIT = bt(72);

/** Index into SECTIONS of the section playing at time `t`. */
export const sectionAt = (t: number): number => {
  let i = 0;
  while (i < SECTIONS.length - 1 && SECTIONS[i + 1].t <= t) i++;
  return i;
};

const DROPS: readonly (readonly [from: number, to: number])[] = [[16, 32], [48, 64], [72, 80]];
export const inDrop = (b: number): boolean => DROPS.some(([a, z]) => b >= a && b < z);

export type GlitchKind = "stutter" | "crush" | "blip";

export interface Glitch {
  readonly t: number;
  readonly dur: number;
  readonly kind: GlitchKind;
}

/**
 * Glitch edits: a stutter or a bit-crushed break on the last beat of every fourth bar of a drop, plus seeded
 * stray blips. The score plays them and the picture jumps on them, both from this one list.
 */
export const GLITCHES: readonly Glitch[] = (() => {
  const R = rng(303), out: Glitch[] = [];
  for (let b = 16; b < 80; b++) {
    if (!inDrop(b)) continue;
    if (b % 4 === 3) out.push({ t: bt(b) + 3 * BEAT, dur: BEAT, kind: R() < .5 ? "stutter" : "crush" });
    else if (R() < .3) out.push({ t: bt(b) + (1 + Math.floor(R() * 2)) * BEAT + (R() < .5 ? BEAT / 2 : 0), dur: BEAT / 2, kind: "blip" });
  }
  return out;
})();

/** True while a stutter or crush edit owns the beat, so the drums leave it alone. */
export const inEdit = (t: number): boolean => GLITCHES.some(e => e.kind !== "blip" && t >= e.t - 1e-4 && t < e.t + e.dur);

/** Glitch strength at `t`: 1 during an edit (0.55 for a blip), falling to 0 over the 0.12 s after it. */
export const glitchAt = (t: number): number => {
  let g = 0;
  for (const e of GLITCHES) {
    if (t >= e.t && t < e.t + e.dur + .12) g = Math.max(g, (e.kind === "blip" ? .55 : 1) * (1 - Math.max(0, t - e.t - e.dur) / .12));
  }
  return g;
};
