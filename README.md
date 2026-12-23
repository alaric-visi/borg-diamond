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
| 04 | **Lattice** | 32–39 | `0:45` (`44.65 s`) | Tight camera orbit on the plasma reactor and its geodesic web; hi-hats, choir, theme on FM bells, and two-octave arpeggio |
| 05 | **Build** | 40–47 | `0:56` (`55.81 s`) | Swelling arpeggio, rising snare roll (eighths to thirty-seconds), and low-angle pull-back |
| 06 | **Unfold** | 48–63 | `1:07` (`66.98 s`) | Second drop; quadrant plates slide outward (`3.6 m`) while the frame clicks `22.5°` every 2 bars (`180°` total), each turn heard as a servo clank; lead theme from bar 56 |
| 07 | **Charge** | 64–71 | `1:29` (`89.30 s`) | Half-time groove on `Bb → A`; `2200` GPU particles spiral into the `-X` emitter tip under a rising coil tone |
| 08 | **Discharge** | 72–79 | `1:40` (`100.47 s`) | `HIT` downbeat: impact boom, recoil impulse, torn shock wave, and three-shell shader beam |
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
      <sub><b>04 Lattice</b> — The plasma reactor behind its armour plates, with the ringed planet beyond</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/06-unfold.png" alt="06 Unfold" /><br/>
      <sub><b>06 Unfold</b> — Quadrant plates slid outward mid-180° stepped frame rotation</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/07-charge.png" alt="07 Charge" /><br/>
      <sub><b>07 Charge</b> — 2200 particles spiralling into the emitter tip</sub>
    </td>
  </tr>
  <tr>
    <td align="center" colspan="2">
      <img src="docs/screenshots/08-discharge.png" alt="08 Discharge" width="75%" /><br/>
      <sub><b>08 Discharge</b> — The shock wave passing the hull just after the hit at bar 72</sub>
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

## Performance and Memory

The film is built to run on an 8 GB computer. Measured on an 8 GB Apple M1 in Chrome, against version 1.0.0:

| | 1.0.0 | Now |
| --- | --- | --- |
| Live frame rate at 2160 × 1350 | 30 fps | 60 fps |
| Frame time at 1920 × 1080 | 16–18 ms | 9–11 ms |
| Memory, all browser processes, live at 2160 × 1350 | 905 MB | 795 MB |
| Time to first frame | 9 s | 6 s |

* **Quality tiers**: machines reporting under 8 GB of memory, or four cores or fewer, get a lighter tier (2× MSAA, smaller maps, half the scattered detail). Force one with `?quality=low` or `?quality=high`.
* **Live resolution**: if frames run late the picture steps down in resolution, and climbs back once it is calm. It leaves a display that is simply running at 30 Hz alone.

## Architecture

`borg-diamond` separates synthesis, analysis, choreography, and WebGL rendering into a deterministic four-stage pipeline:

```mermaid
flowchart LR
    A["1. Compose<br/>arrange() + createSynth()<br/>OfflineAudioContext (48 kHz)"] --> B["2. Listen<br/>analyse()<br/>1024-pt Radix-2 FFT @ 60 fps"]
    B --> C["3. Direct<br/>state(t, A) + camAt(t)<br/>Pure FrameState"]
    C --> D["4. Draw<br/>Stage.frame() + createHud()<br/>Three.js + HDR bloom pyramid"]
    T["core/timeline.ts<br/>Sections & Seeded Glitches"] -.-> A
    T -.-> C
```

Because `three` (`~544 kB` bundled chunk) is dynamically imported by `src/main.ts`, the lightweight HTML shell and progress bar render immediately while the 3D chunk downloads and the score synthesises.

---

## Technical Deep Dive

### 1. Procedural Audio Engine (`src/audio/`)

* **Offline Render (`score.ts`)**:
  The score renders at `SR = 48000` Hz as three stems (drums, bass, harmony), each in its own `OfflineAudioContext` and so on its own thread. `arrange()` writes the same piece to each stem, which plays only its own instruments. Notes are built a bar at a time: `ctx.suspend(b * BAR - 0.02)` wakes just ahead of each bar, creates that bar's voices, and disconnects every note that has ended. Unstarted and finished nodes both cost time in every render block, so this is what keeps loading short.
  The stems then meet in a mastering pass (`DynamicsCompressorNode` at `-12 dB`, `3:1`, into a `tanh` soft clip), stray non-finite samples are cleared, the result is normalised to `-1 dBFS` (`0.89`), and the final `0.8 s` fades to silence.

* **Mix Topology & DSP (`mix.ts`, `synth.ts`)**:
  All voices play into stereo-panned buses with shared sends. The sustained buses pass through one gain that dips by up to half under each kick:
  * **Comb Reverb**: 6 parallel feedback delay taps per stereo channel (`29.7–57.1 ms` L, `30.7–58.7 ms` R) with `3200 Hz` lowpass damping (`Q = -3 dB` to keep loop gain strictly `< 1`), avoiding the CPU overhead of a long `ConvolverNode` in offline rendering.
  * **Dotted-Eighth Delay**: Feedback loop at `BEAT * 0.75` (`0.38` feedback, `2800 Hz` lowpass damping).
  * **9-Step Bit Crusher**: `4096`-sample `WaveShaperNode` staircase quantizer (`[-1, 1]` rounded in `0.25` increments). Glitch bleeps always pass through it; the Reese bass routes an automated send into it during `Unfold` (`0.55`) and `Discharge` (`0.35`).
  * **Synthesised Voices + Continuous Drone**:
    * `kick`: Pitch-swept sine (`190 → 48 Hz` over `70 ms`) layered with a `3 kHz` high-passed `20 ms` noise transient.
    * `snare`: Pitch-swept triangle body (`240 → 170 Hz`) + `2.2 kHz` bandpass noise burst.
    * `hat`: `7.8 kHz` high-passed white noise with seeded open/closed decay (`40 ms` / `200 ms`).
    * `reese`: 3 detuned sawtooth oscillators (`-22`, `+22`, `-7` cents) through a `1.2 Q` lowpass envelope with optional tempo-synced LFO modulation and exponential pitch-drop (`* 0.3`) tape-stop mode, backed by a clean sine sub an octave below.
    * `pluck` / `ping` / `pad` / `riser` / `impact` / `bleep`: Square+saw filter-plucked arpeggio, 2-operator FM bell (`3.51×` modulator ratio), keyframed `PAD_CUT` multi-saw chords (`Dm`, `Bb`, `Gm`, `A`), bandpass noise + saw sweep risers, sub-drop + dual noise impact at `HIT`, and a 3-oscillator continuous drone bed (`MIDI 26` sine + detuned `MIDI 38` saws).

    * `ride` / `crash` / `swell`: One precomputed buffer of eight inharmonic plate partials and noise, filtered and shaped per hit.
    * `tom` / `shaker`: Swept-sine fills into section changes, and band-passed sixteenths.
    * `growl`: Saws an octave above the bass through two LFO-swept band-passes, answering the Reese riff.
    * `choir` / `lead`: Detuned saws through three "ah" formants with vibrato, and a four-oscillator lead that carries the eight-bar `THEME`.
    * `clank` / `coil` / `hum`: Sounds tied to the picture: the frame's turn and latch, the emitter winding up, and the beam.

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

* **Parts and merging (`ship.ts`, `ship/`)**: Built around a `1 unit ≈ 1 m` coordinate frame (`Y` spindle axis, `X` spar/gun axis, `Z` facing camera). Each moving section is a `Part`: a group and an `update(state)`. A `PartBuilder` collects a section's geometry and merges it into one mesh per material, so the whole film draws in about `100` calls (shadows and post-processing included) for `540k` triangles.
  * **Core**: A shader plasma reactor behind `80` stepped armour plates that part on the kick, caged in a geodesic web with lit nodes.
  * **Spindles**: Octagonal hourglass halves counter-rotating via `cumMid`, with neck coils, ribs, conduits and machinery on every facet.
  * **Spar & Emitter**: Octagonal barrel (`half = 22 m`, `tip = -24.2 m`) with collars, conduits, focusing coils and a hexagonal iris; charge particles, beam and shock wave are GPU shaders (`energy.ts`).
  * **Diamond Frame**: Four mirrored quadrant plates (`QUAD`) with layered armour tiles, window trusses, a clamped and piped rim, and strings of running lights whose pulses travel along them.
  * **Machinery (`machinery.ts`)**: One generator of small housings, radiators, pipes, tanks and aerials covers every surface.
  * **Tenders**: `32` instanced craft circle the vessel and give it scale.
* **Hull surface (`textures.ts`)**: One procedural panel layout produces aligned albedo, normal, occlusion/roughness/metalness and emissive maps at `1024×1024`. `triUV()` projects them at a constant `14 m` per repeat, about twice the detail the closest shot can show at 1080p.
* **Backdrop (`backdrop.ts`)**: The domain-warped nebula is baked into a cube map once and only coloured live. Around it are `9000` stars, a ringed gas giant with an atmosphere, `480` instanced asteroids and drifting dust.
* **Light (`stage.ts`)**: PMREM reflections from a synthetic soft-box scene, and a key light with a `2048×2048` shadow map.
* **Post-processing (`post.ts`)**: One MSAA scene target in the packed `R11F_G11F_B10F` format, a six-level bloom pyramid, and a single finishing pass for bloom, lens streaks, glitch tearing, colour split, ACES tone mapping, vignette and grain.
* **Memory (`release.ts`)**: CPU copies of geometry and textures are dropped once they are on the GPU. If the graphics context is lost, the page asks for a reload.
* `camera.setViewOffset()` shifts the framing upward by `6.5%` of viewport height so the vessel sits cleanly above the bottom player dock.

### 5. HUD & Offline Frame Capture (`src/ui/`, `src/app.ts`, `src/audio/wav.ts`)

* **Live Mode**: The visual loop runs on `requestAnimationFrame`; toggling **Play with sound** switches the master clock to `AudioContext.currentTime` so picture and sound stay sample-locked across loops.
* **HUD (`ui/hud.ts`)**: Draws a 72-capsule mirrored spectrum canvas interpolated from the 40 FFT bands, section chapter titles with glitch chromatic aberration, timeline progress markers, and SVG `Low` / `Mid` / `High` radial meters.
* **Capture Mode (`?render`)**: Append `?render` to the URL to halt the live loop, enable `preserveDrawingBuffer: true`, render at full `devicePixelRatio`, and expose deterministic capture hooks on `window`:
  * `window.seek(t)` — Renders the exact frame at time `t` seconds.
  * `window.stats()` — Draw calls, triangles and GPU resources behind the last frame.
  * `window.exportWav()` — Encodes the normalized 48 kHz 16-bit PCM stereo buffer as a base64 WAV string.
  * `window.DURATION` (`120`) and `window.FPS` (`60`).

---

## Project Structure

```text
src/
├── main.ts              # Font/CSS boot, dynamic import of 3D stage chunk, error fallback
├── app.ts               # Loader, compose/analyse/build steps, layout, ?render hooks
├── player.ts            # Live loop, sound button, audio clock
├── styles.css           # Glassmorphic HUD, chapter typography, responsive player dock
├── core/                # math.ts (easing, keyframes, seeded RNG), timeline.ts (tempo, sections, glitches)
├── audio/
│   ├── music.ts         # Chord progression, theme and pad cutoff curve
│   ├── mix.ts           # Buses, comb reverb, delay, bit crusher, kick ducking, note bookkeeping
│   ├── synth.ts         # The instruments
│   ├── arrangement.ts   # 86-bar deterministic arrangement
│   ├── score.ts         # Parallel stem rendering and mastering
│   ├── analysis.ts      # 1024-pt radix-2 FFT, 40-band spectrum, envelopes, kick onset
│   └── wav.ts           # Base64 16-bit PCM stereo WAV encoder
├── film/                # camera.ts (per-section orbits), state.ts (pure state(t, analysis))
├── scene/
│   ├── stage.ts         # Renderer, lights, reflections, camera
│   ├── backdrop.ts      # Baked nebula, stars, planet, asteroids, dust
│   ├── post.ts          # HDR target, bloom pyramid, finishing pass
│   ├── quality.ts       # Quality tiers and live resolution governor
│   ├── textures.ts      # Hull surface maps
│   ├── geometry.ts      # Box-projected UVs, polygon helpers
│   ├── glsl.ts          # Shared noise functions and additive blending
│   ├── release.ts       # Drops CPU copies after upload
│   ├── dimensions.ts    # Vessel proportions and quadrant profiles
│   ├── ship.ts          # Assembles the parts
│   └── ship/            # builder, machinery, materials, energy, green; core, spindle, spar, frame, girders, emitter, tenders
└── ui/                  # dom.ts, hud.ts
```

## Tech Stack

- **TypeScript 5.7** (`strict: true`, ES2022 target)
- **Three.js 0.170** (`PMREMGenerator`, shadow maps, instancing, custom GLSL shaders)
- **Web Audio API** (`OfflineAudioContext`, `WaveShaperNode`, `DynamicsCompressorNode`, multi-tap comb reverb)
- **Vite 6** + **@fontsource/inter** (zero external runtime requests)
