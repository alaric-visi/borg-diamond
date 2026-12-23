import { at, type Analysis } from "../audio/analysis";
import { D2R, hash, keys, phase, type Key } from "../core/math";
import { BAR, DURATION, HIT, bt, glitchAt, sectionAt } from "../core/timeline";
import { UNFOLD } from "../scene/dimensions";
import { camAt, type CamPose } from "./camera";

// ---------- state(t): every pose and light is a pure function of time and the measured score ----------

/** Score features sampled at one moment. */
export interface Features {
  low: number;
  mid: number;
  high: number;
  kick: number;
  cumMid: number;
  cumHigh: number;
}

/** Everything the stage and the overlay need to draw one frame. */
export interface FrameState {
  t: number;
  f: Features;
  /** Overall light level, 0.5 → 1 as the vessel wakes. */
  power: number;
  /** Emitter charge, 0..1 through the Charge section. */
  charge: number;
  /** Beam on, 0..1. */
  beam: number;
  /** White flash on the hit, decaying over 0.7 s. */
  flash: number;
  /** How far the quadrant plates sit out from the centre. */
  unfold: number;
  frameRot: number;
  /** Glitch strength and this held frame's jitter in [-1, 1). */
  glitch: number;
  jit: number;
  cam: CamPose;
  spin: number;
  coreRot: number;
  /** How far the core's armour plates part, 0..1, on the beat and under charge. */
  breathe: number;
  /** Brightness multipliers for the green strips, the coils, the running lights and the lattice. */
  green: number;
  coil: number;
  dots: number;
  lattice: number;
  beamW: number;
  recoil: number;
  /** Seconds since the hit, or -1 before it. */
  shock: number;
  shake: readonly [number, number];
  exposure: number;
  bloom: number;
  /** Lens finish: sideways streaks on hot spots, and red/blue split towards the edges. */
  streak: number;
  split: number;
  section: number;
  /** Fade to black over the last 1.6 s. */
  fade: number;
}

/** How hard the picture moves with the beat: none in the intro, full on the drops. */
const GROOVE: readonly Key[] = [
  [0, 0], [bt(8) - .5, 0], [bt(8) + .5, .35], [bt(16) - .3, .35], [bt(16), 1], [bt(32), 1], [bt(32) + .6, .2], [bt(40), .2],
  [bt(40) + .5, .4], [bt(48) - .2, .4], [bt(48), 1], [bt(64), 1], [bt(64) + .5, .5], [HIT, .5], [HIT + .3, 1], [bt(80), 1], [bt(80) + 1, 0],
];

export function state(t: number, A: Analysis): FrameState {
  const f: Features = {
    low: at(A.low, t), mid: at(A.mid, t), high: at(A.high, t), kick: at(A.kick, t), cumMid: at(A.cumMid, t), cumHigh: at(A.cumHigh, t),
  };
  const wake = phase(.5, 9, t);
  const power = .5 + .5 * wake;
  const charge = phase(bt(64), HIT, t) * (1 - phase(HIT, HIT + .3, t));
  const beam = phase(HIT - .02, HIT + .06, t) * (1 - phase(bt(79), bt(80), t));
  const flash = t >= HIT ? Math.max(0, 1 - (t - HIT) / .7) : 0;
  const groove = keys(GROOVE, t);
  // Glitch edits jump the picture in held steps, 24 per second, like dropped frames.
  const glitch = glitchAt(t), jit = hash(Math.floor(t * 24)), jit2 = hash(Math.floor(t * 24) + 77);
  // Through the unfold the frame clicks 22.5° every two bars, 180° in all, landing back on its own shape.
  let frameRot = 0;
  if (t >= bt(48)) {
    const u = Math.min((t - bt(48)) / (2 * BAR), 8), k = Math.floor(u);
    frameRot = (k + (u >= 8 ? 0 : phase(0, .35, (u - k) * 2 * BAR))) * 22.5 * D2R;
  }
  const unfold = UNFOLD * (phase(bt(48), bt(48) + 1.2, t) - phase(bt(64) - 1.2, bt(64), t)) + .55 * f.low * groove + .9 * charge;
  const shakeM = .35 * f.kick * groove + .25 * charge * (.5 + f.high) + 1.4 * flash;
  const cam = camAt(t);
  cam.az += 2.4 * glitch * jit; cam.el += 1.2 * glitch * jit2;
  const flicker = 1 + glitch * (jit > 0 ? 1.4 : -.55);
  return {
    t, f, power, charge, beam, flash, unfold, frameRot, glitch, jit, cam,
    spin: f.cumMid * .35,
    coreRot: t * .08 + f.cumHigh * .25,
    breathe: Math.min(1, .8 * f.kick * groove + .25 * f.mid * (1 - groove) + .7 * charge),
    green: ((.35 + .65 * wake) * (.7 + 1.5 * f.kick * groove + .35 * f.low + .35 * f.mid * (1 - groove)) + 3 * flash) * flicker,
    coil: power * (.25 + 1 * f.low + 1.6 * charge + 1.5 * beam) * flicker,
    dots: ((.6 + .4 * wake) * (.8 + 1.3 * f.high) + 2 * flash) * flicker,
    lattice: power * (.45 + 1.8 * f.high + .7 * f.mid) + 3 * flash,
    beamW: beam * (1 + .3 * f.low + .45 * f.kick),
    recoil: 1.6 * phase(HIT, HIT + .12, t) * (1 - phase(HIT + .3, HIT + 2.5, t)),
    shock: t >= HIT ? t - HIT : -1,
    shake: [Math.sin(t * 61.3) * shakeM, Math.sin(t * 47.9 + 1.3) * shakeM],
    exposure: (.85 + .25 * power) * (1 + .25 * flash),
    bloom: .2 + .07 * f.low + .03 * charge + .06 * flash + .05 * glitch,
    streak: .012 + .012 * f.kick * groove + .03 * charge + .05 * flash + .02 * beam,
    split: .003 + .05 * glitch + .08 * flash,
    section: sectionAt(t),
    fade: phase(DURATION - 1.6, DURATION, t),
  };
}
