import type { Key } from "../core/math";
import { DURATION, HIT, bt } from "../core/timeline";

/** MIDI note number to frequency in Hz. */
export const hz = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

export interface Chord {
  /** Bass note (MIDI). */
  readonly root: number;
  /** Triad voicing (MIDI). */
  readonly ch: readonly [number, number, number];
}

export const PROG: readonly Chord[] = [
  { root: 38, ch: [62, 65, 69] }, // Dm
  { root: 34, ch: [58, 62, 65] }, // Bb
  { root: 31, ch: [55, 58, 62] }, // Gm
  { root: 33, ch: [57, 61, 64] }, // A
];

/** Two bars per chord; the charge sits on Bb then the dominant A, the outro rocks Dm–Bb. */
export const chordAt = (b: number): Chord =>
  b >= 80 ? PROG[(b >> 1) % 2]
  : b >= 72 ? PROG[(b >> 1) % 4]
  : b >= 68 ? PROG[3]
  : b >= 64 ? PROG[1]
  : PROG[(b >> 1) % 4];

/** Pad lowpass cutoff (Hz) over the film: dark at the start, open on the drops, wide open on the hit. */
export const PAD_CUT: readonly Key[] = [
  [0, 260], [bt(8), 600], [bt(16), 1300], [bt(32), 900], [bt(40), 700], [bt(48), 1900], [bt(64), 1100],
  [HIT, 5000], [HIT + .5, 1600], [bt(80), 900], [DURATION, 500],
];
