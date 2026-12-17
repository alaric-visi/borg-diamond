import { lerp, phase } from "../core/math";
import { SECTIONS, sectionAt } from "../core/timeline";

// ---------- camera: one framing per section, eased between them ----------

/** An orbit camera: look-at target, azimuth and elevation in degrees, distance in units. */
export interface CamPose {
  tx: number;
  ty: number;
  tz: number;
  az: number;
  el: number;
  d: number;
}

const KEYS = ["tx", "ty", "tz", "az", "el", "d"] as const;

/** Framing for each section, as a function of seconds since the section began. */
const VIEWS: readonly ((t: number) => CamPose)[] = [
  t => ({ tx: 0, ty: 0, tz: 0, az: -8 + .8 * t, el: 4, d: 112 - 1.6 * t }),                         // Awaken
  t => ({ tx: 0, ty: 0, tz: 0, az: 20 + 2 * t, el: 10, d: 96 }),                                    // Signal
  t => ({ tx: 0, ty: 0, tz: 0, az: 40 + 7 * t, el: 14 - .6 * t, d: 92 + 6 * Math.sin(t * .4) }),   // Drop
  t => ({ tx: 0, ty: 0, tz: 0, az: -36 + 2.5 * t, el: 6, d: 66 - 1 * t }),                         // Lattice
  t => ({ tx: 0, ty: 0, tz: 0, az: 150 + 2 * t, el: -14, d: 72 + 3 * t }),                         // Build
  t => ({ tx: 0, ty: 0, tz: 0, az: 170 + 6 * t, el: -10 + 1.1 * t, d: 104 }),                      // Unfold
  t => ({ tx: -12, ty: 0, tz: 0, az: -30 - 2 * t, el: 8, d: 72 - 2 * t }),                         // Charge
  t => ({ tx: -26, ty: 0, tz: 0, az: -22 + .8 * t, el: 7, d: 150 + 3 * t }),                       // Discharge
  t => ({ tx: -26 * (1 - phase(0, 6, t)), ty: 0, tz: 0, az: -10 + 2 * t, el: 9, d: 150 - 2 * t }), // Drift
];

/** Eases between two poses the short way round in azimuth, pulling back mid-move on a wide swing. */
function blendCam(a: CamPose, b: CamPose, k: number): CamPose {
  const out = { ...b };
  const dAz = ((b.az - a.az) % 360 + 540) % 360 - 180;
  for (const key of KEYS) out[key] = key === "az" ? a.az + dAz * k : lerp(a[key], b[key], k);
  const swing = Math.min(1, Math.abs(dAz) / 90);
  out.d += Math.max(0, Math.max(a.d, b.d) * (1 + .15 * swing) - out.d) * Math.sin(Math.PI * k) * swing;
  return out;
}

export function camAt(t: number): CamPose {
  const i = sectionAt(t), t0 = SECTIONS[i].t;
  let cam = VIEWS[i](t - t0);
  // The cut into Discharge is quicker, to land on the hit.
  const blend = i === 7 ? .9 : 1.6;
  if (i > 0) {
    const k = phase(t0, t0 + blend, t);
    if (k < 1) cam = blendCam(VIEWS[i - 1](t - SECTIONS[i - 1].t), cam, k);
  }
  return cam;
}
