# Borg Diamond

A deterministic, two-minute, audio-reactive 3D WebGL film written in TypeScript and Three.js. A diamond-shaped vessel wakes, pulses, unfolds its hull quadrants, charges its emitter, and fires a beam in lockstep with a procedurally synthesised 172 BPM drum-and-bass score in D minor.

Every pixel and every sample is generated client-side at runtime—no external audio files, 3D models, textures, or CDN fonts are fetched.

![Borg Diamond — Awaken](docs/screenshots/01-awaken.png)

## Visual Chapters

The film spans 86 bars (`120.0 s` at `172 BPM`) across nine choreographed sections:

| # | Section | Bars | Start Time | Visual & Musical Role |
| --- | --- | --- | --- | --- |
| 01 | **Awaken** | 0–7 | `0:00` (`0.00 s`) | Vessel powers up (`power: 0.5 → 1.0`), FM bells over a sub drone bed and dark low-passed pad |
| 02 | **Signal** | 8–15 | `0:11` (`11.16 s`) | Light two-step drums and sustained Reese bass; first riser into bar 16 |
| 03 | **Drop** | 16–31 | `0:22` (`22.33 s`) | Full drum break, syncopated Reese riff, seeded stutter/bit-crush glitches every 4 bars |
| 04 | **Lattice** | 32–39 | `0:45` (`44.65 s`) | Tight camera orbit on the geodesic icosahedron core; hi-hats, FM bells, and two-octave arpeggio |
| 05 | **Build** | 40–47 | `0:56` (`55.81 s`) | Swelling arpeggio, rising snare roll (eighths to thirty-seconds), and low-angle pull-back |
| 06 | **Unfold** | 48–63 | `1:07` (`66.98 s`) | Second drop; quadrant plates slide outward (`3.6 m`) while the frame clicks `22.5°` every 2 bars (`180°` total) |
| 07 | **Charge** | 64–71 | `1:29` (`89.30 s`) | Half-time groove on `Bb → A`; `220` sparks converge on the `-X` emitter tip as bloom and camera shake build |
| 08 | **Discharge** | 72–79 | `1:40` (`100.47 s`) | `HIT` downbeat: impact boom, recoil impulse, expanding shock ring, and twin-core additive beam |
| 09 | **Drift** | 80–85 | `1:52` (`111.63 s`) | Beams power down, camera returns to center, ambient `Dm–Bb` pad and bells fade out (`-1.6 s`) |

### Screenshots

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/03-drop.png" alt="03 Drop" /><br/>
      <sub><b>03 Drop</b> — Full 172 BPM break with kick-driven green emissive strips</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/04-lattice.png" alt="04 Lattice" /><br/>
      <sub><b>04 Lattice</b> — Close-up on the geodesic core web and greebled quadrant hulls</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/06-unfold.png" alt="06 Unfold" /><br/>
      <sub><b>06 Unfold</b> — Quadrant plates slid outward mid-180° stepped frame rotation</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/07-charge.png" alt="07 Charge" /><br/>
      <sub><b>07 Charge</b> — 220-particle vortex pulling into the emitter tip</sub>
    </td>
  </tr>
  <tr>
    <td align="center" colspan="2">
      <img src="docs/screenshots/08-discharge.png" alt="08 Discharge" width="75%" /><br/>
      <sub><b>08 Discharge</b> — Downbeat firing at bar 72 with beam bloom and hull recoil</sub>
    </td>
  </tr>
</table>

## Quick Start

Requires **Node.js 18+**.

```bash
npm install
npm run dev        # Vite dev server with HMR
npm run build      # Typecheck (tsc) and bundle production assets into dist/
npm run preview    # Serve built dist/ over HTTP
npm run typecheck  # Run TypeScript compiler checks only
```

> **Note:** `dist/` must be served over HTTP (e.g., `npm run preview` or any static host) because browsers block ES module scripts on `file://`. `vite.config.ts` sets `base: "./"`, so the bundle works from root or any subpath.

---

## Architecture

`borg-diamond` separates synthesis, analysis, choreography, and WebGL rendering into a deterministic four-stage pipeline:

```mermaid
flowchart LR
    A["1. Compose<br/>arrange() + createSynth()<br/>OfflineAudioContext (48 kHz)"] --> B["2. Listen<br/>analyse()<br/>1024-pt Radix-2 FFT @ 60 fps"]
    B --> C["3. Direct<br/>state(t, A) + camAt(t)<br/>Pure FrameState"]
    C --> D["4. Draw<br/>Stage.frame() + createHud()<br/>Three.js + UnrealBloomPass"]
    T["core/timeline.ts<br/>Sections & Seeded Glitches"] -.-> A
    T -.-> C
```

Because `three` (`~544 kB` bundled chunk) is dynamically imported by `src/main.ts`, the lightweight HTML shell and progress bar render immediately while the 3D chunk downloads and the score synthesises.

---

## Technical Deep Dive

### 1. Procedural Audio Engine (`src/audio/`)

* **Offline Render & Deferred Voice Scheduling (`score.ts`)**:
  `renderScore()` renders the full `120 s` stereo buffer at `SR = 48000` Hz using `OfflineAudioContext`. Scheduling thousands of Web Audio nodes upfront degrades offline throughput because unstarted nodes still execute per-quantum bookkeeping. Instead, `arrange()` pushes `[time, buildFn]` jobs into a time-sorted queue, and `ctx.suspend(b * BAR - 0.02)` wakes just ahead of each bar (`0.02 s` lead to avoid 128-frame quantum boundary quantization at `172 BPM`) to instantiate only the upcoming bar's voices while updating the loader progress bar.
  Post-render, non-finite samples are clamped to `0`, the stereo buffer is peak-normalized to `-1 dBFS` (`0.89`), and the final `0.8 s` fades linearly to silence.

* **Mix Topology & DSP (`synth.ts`)**:
  All voices feed a master `DynamicsCompressorNode` (`threshold: -16 dB`, `knee: 8`, `ratio: 4`, `attack: 3 ms`, `release: 120 ms`) through stereo-panned buses with shared sends:
  * **Comb Reverb**: 6 parallel feedback delay taps per stereo channel (`29.7–57.1 ms` L, `30.7–58.7 ms` R) with `3200 Hz` lowpass damping (`Q = -3 dB` to keep loop gain strictly `< 1`), avoiding the CPU overhead of a long `ConvolverNode` in offline rendering.
  * **Dotted-Eighth Delay**: Feedback loop at `BEAT * 0.75` (`0.38` feedback, `2800 Hz` lowpass damping).
  * **9-Step Bit Crusher**: `4096`-sample `WaveShaperNode` staircase quantizer (`[-1, 1]` rounded in `0.25` increments). Glitch bleeps always pass through it; the Reese bass routes an automated send into it during `Unfold` (`0.55`) and `Discharge` (`0.35`).
  * **10 Synthesised Voices + Continuous Drone**:
    * `kick`: Pitch-swept sine (`190 → 48 Hz` over `70 ms`) layered with a `3 kHz` high-passed `20 ms` noise transient.
    * `snare`: Pitch-swept triangle body (`240 → 170 Hz`) + `2.2 kHz` bandpass noise burst.
    * `hat`: `7.8 kHz` high-passed white noise with seeded open/closed decay (`40 ms` / `200 ms`).
    * `reese`: 3 detuned sawtooth oscillators (`-22`, `+22`, `-7` cents) through a `1.2 Q` lowpass envelope with optional tempo-synced LFO modulation and exponential pitch-drop (`* 0.3`) tape-stop mode, backed by a clean sine sub an octave below.
    * `pluck` / `ping` / `pad` / `riser` / `impact` / `bleep`: Square+saw filter-plucked arpeggio, 2-operator FM bell (`3.51×` modulator ratio), keyframed `PAD_CUT` multi-saw chords (`Dm`, `Bb`, `Gm`, `A`), bandpass noise + saw sweep risers, sub-drop + dual noise impact at `HIT`, and a 3-oscillator continuous drone bed (`MIDI 26` sine + detuned `MIDI 38` saws).

* **Shared Glitch Timeline (`core/timeline.ts`)**:
  `GLITCHES` is computed once using `rng(303)` (`mulberry32`). Every fourth drop bar (`b % 4 === 3`) places a 1-beat `stutter` (8-step snare ramp + kick) or `crush` (8 bit-crushed chord bleeps + tape-stopped Reese), alongside `0.3` probability half-beat `blip`s. `inEdit(t)` suppresses overlapping drums in `arrangement.ts`, while `glitchAt(t)` drives stepped visual jitter (`24 Hz` quantized) and RGB text-shadow splits in the HUD.

### 2. Per-Frame Audio Analysis (`src/audio/analysis.ts`)

Once the `AudioBuffer` finishes rendering, `analyse(buf)` runs an in-place iterative **1024-point radix-2 FFT** across `F = 7201` frames (`60 fps` over `120 s`):
* Each frame centres a Hann window `0.6 * N` samples behind the timestamp so transients register on the exact frame they hit.
* **40-Band Equaliser (`spec`)**: Log-spaced edges from `40 Hz` to `16 kHz`, converted to dB and normalized per-band against its `98.5`th percentile over a `42 dB` window so high-frequency hi-hats remain visually active alongside sub-bass.
* **Band Envelopes & Integrals**: `low` (`40–150 Hz`), `mid` (`200–2000 Hz`), and `high` (`4–14 kHz`) RMS magnitudes normalized to their `98`th percentile (capped at `1.25`), smoothed with instant-attack, exponential-release followers (`τ = 0.10 s`, `0.25 s`, `0.07 s`).
* **Kick Onset Detector (`kick`)**: Fires `1.0` when `low[f] - min(low[f-1], low[f-2]) > 0.28` outside an `8`-frame refractory cooldown, decaying with `τ = 0.16 s`.
* **Running Integrals (`cumMid`, `cumHigh`)**: Cumulative sums of mid and high activity so spindle and core rotation speeds accelerate smoothly with musical density without ever jumping backward.

### 3. Pure-Function Direction & Camera (`src/film/`)

* **`state(t, A)` (`film/state.ts`)**: Computes every animation parameter deterministically from time `t` and interpolated analysis features `A`:
  * Section groove weight (`GROOVE` keyframes: `0` in intro/outro, `0.35–0.4` in builds, `1.0` in drops).
  * `22.5°` stepped frame clicks every 2 bars from bar 48 (`8` clicks = `180°` symmetry landing back on its original silhouette).
  * Quadrant `unfold`, `charge` buildup, `HIT` recoil (`1.6 m` impulse), expanding shockwave timer, `24 Hz` quantized glitch flicker, ACES exposure, and bloom intensity.
* **`camAt(t)` (`film/camera.ts`)**: Defines per-section orbit poses (`tx, ty, tz, az, el, d`) blended with `smootherstep` over `1.6 s` (`0.9 s` into `Discharge` to snap onto `HIT`). `blendCam()` wraps azimuth deltas across `±180°` the short way round and adds a `sin(πk)` radial pullback during wide camera swings.

### 4. Procedural 3D Vessel & Stage (`src/scene/`)

* **Vessel Geometry (`dimensions.ts`, `ship.ts`)**: Built around a `1 unit ≈ 1 m` coordinate frame (`Y` spindle axis, `X` spar/gun axis, `Z` facing camera):
  * **Core**: `IcosahedronGeometry(4.3, 1)` enclosed in an `EdgesGeometry` geodesic wireframe cage and four torus ports.
  * **Spindles**: Upper and lower octagonal `LatheGeometry` hourglass halves counter-rotating via `cumMid`, fitted with radial arms, light bars, and angled ribs.
  * **Spar & Emitter**: Octagonal barrel (`half = 22 m`, `tip = -24.2 m`) with armored `SPAR_BLOCKS`, a hexagonal emitter hub, `6` orange cooling fins, a `220`-spark converging `THREE.Points` vortex during `Charge`, a twin-cylinder additive beam (`core1` + `core2`), and an expanding `RingGeometry` shockwave (`2 + 34 * shock^0.6`).
  * **Diamond Frame**: Four mirrored `ExtrudeGeometry` quadrant plates (`QUAD`) with polygonal window cutouts, outer rims, `26` seeded greeble boxes per quadrant, and `70` `InstancedMesh` green running-light dots per quadrant (`280` instanced lights total).
* **Procedural Panel Textures & Triplanar UVs (`geometry.ts`)**: `panelTextures(11)` generates `1024×1024` greyscale hull albedo and emissive dot/strip maps using recursive binary space partitioning on 2D `<canvas>` elements. `triUV()` projects world-space coordinates per triangle face by dominant normal axis so texel density stays uniform across extrusions, lathes, and boxes.
* **Stage, Nebula & Post-Processing (`stage.ts`)**:
  * Environment reflections generated from a synthetic emissive panel box scene via `PMREMGenerator`.
  * Custom GLSL sky dome (`NEB_VS` / `NEB_FS`) rendering a 5-octave 3D FBM green/indigo nebula modulated by mid-band energy and `HIT` flash, plus `2600` seeded stars.
  * `EffectComposer` backed by a `4×` MSAA `HalfFloatType` render target, `RenderPass`, `UnrealBloomPass`, and `OutputPass` with `ACESFilmicToneMapping`.
  * `camera.setViewOffset()` shifts the framing upward by `6.5%` of viewport height so the vessel sits cleanly above the bottom player dock.

### 5. HUD & Offline Frame Capture (`src/ui/`, `src/app.ts`, `src/audio/wav.ts`)

* **Live Mode**: The visual loop runs on `requestAnimationFrame`; toggling **Play with sound** switches the master clock to `AudioContext.currentTime` so picture and sound stay sample-locked across loops.
* **HUD (`ui/hud.ts`)**: Draws a 72-capsule mirrored spectrum canvas interpolated from the 40 FFT bands, section chapter titles with glitch chromatic aberration, timeline progress markers, and SVG `Low` / `Mid` / `High` radial meters.
* **Capture Mode (`?render`)**: Append `?render` to the URL to halt the live loop, enable `preserveDrawingBuffer: true`, render at full `devicePixelRatio`, and expose deterministic capture hooks on `window`:
  * `window.seek(t)` — Renders the exact frame at time `t` seconds.
  * `window.exportWav()` — Encodes the normalized 48 kHz 16-bit PCM stereo buffer as a base64 WAV string.
  * `window.DURATION` (`120`) and `window.FPS` (`60`).

---

## Project Structure

```text
src/
├── main.ts              # Font/CSS boot, dynamic import of 3D stage chunk, error fallback
├── app.ts               # Loader, score compose/analyse orchestration, live & ?render loops
├── styles.css           # Glassmorphic HUD, chapter typography, responsive player dock
├── core/
│   ├── math.ts          # clamp, smootherstep, phase, piecewise keyframes, mulberry32 RNG
│   └── timeline.ts      # Tempo grid (172 BPM), 9 sections, drops, seeded glitch edits
├── audio/
│   ├── music.ts         # D minor chord progression (Dm–Bb–Gm–A) and pad cutoff curve
│   ├── synth.ts         # Web Audio mix graph, comb reverb, delay, bit crusher, 10 voices
│   ├── arrangement.ts   # 86-bar deterministic drum, bass, arp, FX, and glitch arrangement
│   ├── score.ts         # OfflineAudioContext deferred bar scheduler and -1 dBFS normaliser
│   ├── analysis.ts      # 1024-pt radix-2 FFT, 40-band spectrum, envelopes, kick onset
│   └── wav.ts           # Base64 16-bit PCM stereo WAV encoder
├── film/
│   ├── camera.ts        # Per-section orbit views and shortest-arc azimuth blending
│   └── state.ts         # Pure state(t, analysis) mapping audio + timeline to FrameState
├── scene/
│   ├── dimensions.ts    # Vessel proportions (1 unit ≈ 1 m) and quadrant polygon profiles
│   ├── geometry.ts      # Triplanar box UVs, point-in-polygon, recursive BSP canvas textures
│   ├── ship.ts          # Procedural diamond vessel mesh hierarchy and per-frame animation
│   └── stage.ts         # PMREM lighting, FBM nebula shader, starfield, MSAA bloom pipeline
└── ui/
    ├── dom.ts           # Typed DOM lookup helpers
    └── hud.ts           # 72-bar equaliser, timeline ticks, glitch title, level rings
```

## Tech Stack

- **TypeScript 5.7** (`strict: true`, ES2022 target)
- **Three.js 0.170** (`EffectComposer`, `UnrealBloomPass`, `PMREMGenerator`, custom GLSL shaders)
- **Web Audio API** (`OfflineAudioContext`, `WaveShaperNode`, `DynamicsCompressorNode`, multi-tap comb reverb)
- **Vite 6** + **@fontsource/inter** (zero external runtime requests)
