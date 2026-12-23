import { rng } from "../core/math";
import { BAR, BARS, BEAT, DURATION, GLITCHES, HIT, STEP, bt, inDrop, inEdit, sectionAt } from "../core/timeline";
import { THEME, chordAt, type Chord } from "./music";
import type { Voices } from "./synth";

type DrumMode = "full" | "light" | "hats" | "half";

/** Pad level for each section. */
const PAD_AMP = [.6, .5, .32, .62, .5, .3, .5, .32, .7];

/** Two-octave up-and-down arpeggio over a chord, eight eighth notes a bar. */
const arpNote = (c: Chord, i: number): number => [c.ch[0], c.ch[1], c.ch[2], c.ch[1]][i % 4] + 12 + (i >= 4 ? 12 : 0);

/**
 * Writes the whole piece into the given instruments, bar by bar. The calls run in a fixed order and every random
 * choice is seeded, so the score is identical on every render.
 */
export function arrange(v: Voices): void {
  const { snare, hat, bleep, reese, pluck, ping, pad, riser, impact, ride, crash, swell, tom, shaker, growl, choir, lead, clank } = v;
  // Every kick makes room for itself.
  const kick = (t: number, a = 1): void => { v.kick(t, a); v.duck(t, a); };
  v.drone(0);

  // Two-step break: kick on 1 and the "and" of 3, snare on 2 and 4, seeded ghost notes and kick pickups,
  // swung off-sixteenths. Steps under a glitch edit are left out so the edit owns that beat.
  const drums = (b: number, mode: DrumMode, energy = 1): void => {
    const r = rng(b * 7919 + 13), t0 = bt(b);
    const step = (s: number, fn: (t: number) => void): void => {
      const t = t0 + s * STEP + (s % 2 ? .008 : 0);
      if (!inEdit(t)) fn(t);
    };
    if (mode === "half") {
      step(0, t => kick(t, 1)); step(8, t => snare(t, .95));
      if (r() < .5) step(14, t => kick(t, .7));
      for (let s = 0; s < 16; s += 2) step(s, t => hat(t, s % 4 ? .35 : .6, s === 4 || s === 12 ? .2 : .04));
      return;
    }
    if (mode !== "hats") {
      const kicks = [0, 10], light = mode === "light";
      if (!light && r() < .5) kicks.push(r() < .5 ? 7 : 13);
      if (!light && b % 4 === 2) kicks.push(15);
      for (const s of kicks) step(s, t => kick(t, (s === 0 ? 1 : .88) * (light ? .55 : 1)));
      for (const s of [4, 12]) step(s, t => snare(t, light ? .42 : energy));
      if (!light) for (const s of [3, 7, 9, 11, 14, 15]) if (r() < .34 * energy) step(s, t => snare(t, .16 + r() * .12, 1.18));
    }
    for (let s = 0; s < 16; s++) {
      if ((mode === "light" || mode === "hats") && s % 2) continue;
      if (r() < .08) continue;
      const a = [1, .35, .65, .35][s % 4] * (mode === "full" ? .85 : .55);
      step(s, t => hat(t, a, (s === 2 || s === 10) && r() < .4 ? .2 : .04));
    }
  };

  // Reese riff: three syncopated notes a bar, shortened before an edit so the stutter lands in a gap.
  const bassBar = (b: number, wob = 0): void => {
    const t0 = bt(b), c = chordAt(b), r = rng(b * 104729 + 7), edit = inDrop(b) && b % 4 === 3;
    const notes: [step: number, len: number, interval: number][] = [
      [0, 6, 0],
      [7, 3, r() < .3 ? 12 : 0],
      [10, edit ? 2 : 6, r() < .25 ? 7 : r() < .2 ? -2 : 0],
    ];
    for (const [s, len, iv] of notes) reese(t0 + s * STEP, c.root + iv, len * STEP * .95, s === 0 ? 1 : .85, wob);
  };

  // Talking bass in the gaps of the riff; its vowel moves twice as fast in every other bar.
  const growlBar = (b: number, a: number): void => {
    const t0 = bt(b), { root } = chordAt(b), rate = (b % 2 ? 2 : 1) / BEAT;
    for (const [s, len, iv] of [[0, 5, 0], [6, 2, 12], [8, 2, 0], [11, 4, b % 4 === 1 ? 7 : 0]]) {
      const t = t0 + s * STEP;
      if (!inEdit(t)) growl(t, root + iv, len * STEP * .92, a, rate);
    }
  };

  // Tom run down through the second half of a bar.
  const fill = (b: number): void => {
    [[8, 50], [9, 50], [10, 47], [11, 45], [12, 45], [13, 43], [14, 40], [15, 38]].forEach(([s, m], i) => {
      const t = bt(b) + s * STEP;
      if (!inEdit(t)) tom(t, m, .55 + .06 * i);
    });
  };

  const theme = (b0: number, play: (t: number, m: number, dur: number) => void): void => {
    for (const [b, s, len, m] of THEME) play(bt(b0 + b) + s * STEP, m, len * STEP);
  };

  // Snare roll that tightens from eighths to thirty-seconds and rises in pitch.
  const roll = (t0: number, t1: number, a0: number, a1: number): void => {
    for (let t = t0; t < t1 - 1e-6;) {
      const k = (t - t0) / (t1 - t0);
      snare(t, a0 + (a1 - a0) * k, 1 + .5 * k);
      t += k < .5 ? BEAT / 2 : k < .75 ? BEAT / 4 : BEAT / 8;
    }
  };

  for (let b = 0; b < BARS; b++) {
    const t = bt(b), c = chordAt(b), sec = sectionAt(t + 1e-3);
    if (b % 2 === 0 && b < 80) pad(t, 2 * BAR, [c.root + 12, ...c.ch], PAD_AMP[sec]);
    // Awaken: bells only.
    if (b < 8 && b % 2 === 0) { ping(t, c.ch[2] + 12, .8); ping(t + BEAT * 2.5, c.ch[1] + 24, .45); }
    if (b >= 4 && b < 8 && b % 2 === 0) choir(t, 2 * BAR * .9, c.ch.map(m => m - 12), .3);
    // Signal: light drums and a long, quiet reese.
    if (b >= 8 && b < 16) {
      drums(b, "light");
      if (b % 2 === 0) reese(t, c.root, 2 * BAR * .98, .42);
      if (b >= 12) for (let s = 0; s < 16; s++) shaker(t + s * STEP, s % 4 === 2 ? 1 : .5);
    }
    // Drop.
    if (b >= 16 && b < 32) {
      drums(b, "full"); bassBar(b);
      if (b >= 24) { growlBar(b, .7); for (let i = 0; i < 8; i++) ride(t + i * BEAT / 2, i % 2 ? .45 : .8); }
    }
    // Lattice: hats, bells and the arpeggio.
    if (b >= 32 && b < 40) {
      drums(b, "hats");
      if (b % 2 === 0) ping(t, c.ch[2] + 24, .55, 2.2);
      for (let i = 0; i < 8; i++) pluck(t + i * BEAT / 2, arpNote(c, i), i % 2 ? .55 : .9);
      if (b % 2 === 0) choir(t, 2 * BAR * .92, c.ch, .55);
      // A quiet answer to the arpeggio, on the steps it leaves empty.
      if (b >= 36) for (let i = 0; i < 8; i++) pluck(t + (i + .5) * BEAT / 2, arpNote(c, (i * 3 + 1) % 8) + 12, .3);
    }
    // Build: the arpeggio swells over light drums.
    if (b >= 40 && b < 48) {
      if (b < 46) drums(b, "light");
      for (let i = 0; i < 8; i++) pluck(t + i * BEAT / 2, arpNote(c, i), (i % 2 ? .5 : .85) * (.7 + .3 * (b - 40) / 8));
      if (b % 2 === 0) { reese(t, c.root, 2 * BAR * .98, .5); choir(t, 2 * BAR * .92, [c.root + 24, ...c.ch], .45 + .5 * (b - 40) / 8); }
      for (let s = 0; s < 16; s++) shaker(t + s * STEP, (s % 4 === 2 ? 1 : .5) * (.5 + .5 * (b - 40) / 8));
    }
    // Unfold: second drop, the reese wobbles.
    if (b >= 48 && b < 64) { drums(b, "full", 1.1); bassBar(b, b % 2 ? 2 / BEAT : 1 / BEAT); growlBar(b, .85); }
    // The frame clicks round every two bars from here; each turn is heard as well as seen.
    if (b >= 48 && b < 64 && b % 2 === 0) clank(t, .9);
    if (b >= 56 && b < 64) for (let i = 0; i < 8; i++) ride(t + i * BEAT / 2, i % 2 ? .45 : .8);
    // Charge: half-time, held wobble, a rising arpeggio for the last four bars.
    if (b >= 64 && b < 72) {
      if (b < 70) drums(b, "half");
      reese(t, c.root, BAR * .96, .75, 1 / BEAT);
      if (b % 2 === 0) choir(t, 2 * BAR * .92, [c.root + 12, ...c.ch.map(m => m - 12)], .5 + .5 * (b - 64) / 8);
      if (b < 70 && b % 2) for (const [s, m] of [[10, 45], [12, 43], [14, 38]]) tom(t + s * STEP, m, .7);
      if (b >= 68) for (let i = 0; i < 8; i++) pluck(t + i * BEAT / 2, c.ch[i % 3] + 24, .6 + .4 * (b - 68 + i / 8) / 4);
    }
    // Discharge: the last drop.
    if (b >= 72 && b < 80) { drums(b, "full", 1.15); bassBar(b, 1 / BEAT); growlBar(b, .75); }
    if (b >= 72 && b < 80 && b % 2 === 0) choir(t, 2 * BAR * .94, [...c.ch, c.ch[0] + 12], 1);
    // Drift.
    if (b >= 80) {
      if (b % 2 === 0) ping(t, c.ch[2] + 12, .5, 2.6);
      if (b === 80 || b === 82) choir(t, 2 * BAR * .9, c.ch.map(m => m - 12), .5);
      if (b === 82) bleep(t + BEAT, 81, STEP * .6, .5);
    }
  }
  pad(bt(80), DURATION - bt(80) - 1.4, [38, 50, 57, 62, 65, 69], .8, 1.3);
  riser(bt(14), bt(16), .6); riser(bt(44), bt(48), .8); riser(bt(64), HIT, 1);
  roll(bt(46), bt(48), .2, .85); roll(bt(70), HIT, .2, .9);
  impact(HIT);
  v.coil(bt(64), HIT - bt(64)); v.hum(HIT, bt(80) - HIT);
  // The theme: hinted at on bells, sung out by the lead in both later drops.
  theme(32, (t, m, dur) => { if (dur > 5 * STEP) ping(t, m + 12, .4, 1.6); });
  theme(56, (t, m, dur) => lead(t, m, dur * .96, .85)); theme(72, (t, m, dur) => lead(t, m + 12, dur * .96, .8));
  for (const b of [8, 16, 24, 32, 48, 56, 72, 80]) { crash(bt(b), b === 8 || b === 32 || b === 80 ? .45 : .85); swell(bt(b) - BAR / 2, BAR / 2, b === 8 ? .4 : .7); }
  for (const b of [15, 23, 31, 47, 55, 63]) fill(b);
  ping(HIT + .02, 74, .9, 3.8);

  for (const e of GLITCHES) {
    const c = chordAt(Math.floor(e.t / BAR)), r = rng(Math.round(e.t * 1000)), notes = [...c.ch, ...c.ch.map(m => m + 12)];
    if (e.kind === "stutter") {
      for (let i = 0; i < 8; i++) snare(e.t + i * e.dur / 8, .25 + .55 * i / 8, 1 + i * .14);
      kick(e.t, .9);
    } else if (e.kind === "crush") {
      for (let i = 0; i < 8; i++) bleep(e.t + i * e.dur / 8, notes[Math.floor(r() * notes.length)] + 12, e.dur / 8 * .8, .85);
      reese(e.t, c.root, e.dur, .9, 0, true);
    } else {
      for (let i = 0; i < 3; i++) bleep(e.t + i * STEP / 2, c.ch[i] + 24, STEP / 2 * .7, .6);
    }
  }
}
