/** What a tier may spend. The film is the same on both; the lower one draws less of it. */
export interface Quality {
  /** Samples per pixel in the scene target. */
  readonly msaa: number;
  readonly shadowSize: number;
  /** Side of the baked sky cube, in pixels. */
  readonly skySize: number;
  /** Side of the hull textures, in pixels. */
  readonly panelSize: number;
  /** Multiplier on scattered detail: greebles, asteroids, stars, particles. */
  readonly density: number;
  /** Most pixels to draw per frame in the live film. */
  readonly maxPixels: number;
}

const HIGH: Quality = { msaa: 4, shadowSize: 2048, skySize: 1024, panelSize: 1024, density: 1, maxPixels: 4e6 };
const LOW: Quality = { msaa: 2, shadowSize: 1024, skySize: 512, panelSize: 512, density: .5, maxPixels: 1.6e6 };

/** `?quality=low|high` wins; otherwise machines that report under 8 GB, or have four cores or fewer, get the lower tier. */
export function pickQuality(params: URLSearchParams): Quality {
  const asked = params.get("quality");
  if (asked === "low") return LOW;
  if (asked === "high") return HIGH;
  // deviceMemory is missing outside Chromium, and is capped at 8 where it exists.
  const { deviceMemory = 8 } = navigator as Navigator & { deviceMemory?: number };
  return deviceMemory < 8 || navigator.hardwareConcurrency <= 4 ? LOW : HIGH;
}

/** Frames averaged per decision; frame lengths, in ms, that count as late and as on time. */
const WINDOW = 45, LATE = 22, STEADY = 17.6;
const MIN_SCALE = .5, STEP = .84;
/** On-time windows (about nine seconds) before trying a step back up, and how many tries the film gets. */
const CALM_WINDOWS = 12, MAX_CLIMBS = 4;

/**
 * Trades resolution for smoothness while the film plays: call it with each frame's length in ms, and it returns a new
 * resolution scale when one is due. If a step down doesn't help, the display is simply slow (a 30 Hz power-saving
 * mode, say), so it steps back up and stops.
 */
export function createGovernor(): (frameMs: number) => number | null {
  let scale = 1, sum = 0, n = 0, calm = 0, climbs = 0, settled = false, beforeDrop: number | null = null;
  const to = (k: number): number => (scale = Math.min(1, Math.max(MIN_SCALE, k)));
  return frameMs => {
    // A long gap is a hidden tab, not a slow frame.
    if (settled || frameMs > 250) return null;
    sum += frameMs;
    if (++n < WINDOW) return null;
    const mean = sum / n, late = mean > LATE, helped = beforeDrop === null || mean < beforeDrop * .94;
    sum = n = 0; beforeDrop = null;
    calm = mean < STEADY ? calm + 1 : 0;
    if (late && !helped) { settled = true; return to(scale / STEP); }
    if (late && scale > MIN_SCALE) { beforeDrop = mean; return to(scale * STEP); }
    if (scale < 1 && calm >= CALM_WINDOWS && climbs < MAX_CLIMBS) { calm = 0; climbs++; return to(scale / STEP); }
    return null;
  };
}
