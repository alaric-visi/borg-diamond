# Upgrade plan: far more detail, same 8 GB machine

**Goal:** vastly more detail in the picture and the score, still smooth on an 8 GB computer.

**Rule:** every new cost is paid for by removing an old one. Detail goes where the pixels are. In the closest shot the
film draws about 28 px per metre at 1080p, so geometry and texture finer than that is memory nobody can see.

## 1. Where the budget goes today

| Cost | Why | Fix |
| --- | --- | --- |
| ~112 bytes per pixel of render targets | `EffectComposer` clones its 4x MSAA half-float target, so there are two of them | One MSAA target in a packed 32-bit HDR format, about 36 bytes per pixel |
| 10 octaves of noise per sky pixel, every frame | The nebula is computed live although it never moves | Bake it once into a cube map; colour it live |
| One draw call for every box on the ship | Each part is its own mesh | Merge static parts by material within each moving group |
| Spark positions rewritten on the CPU | 220 points re-uploaded each frame | Compute them in the vertex shader |

## 2. Refactor first, with no visible change

- Split `buildShip()` (one 200-line function) into parts with one interface: `{ group, update(state) }`.
- Collect geometry in a `PartBuilder` that merges by material.
- Split `stage.ts` into environment, backdrop and post-processing; split playback out of `app.ts`.
- Split the synth into the mix graph and the instruments.
- Check: frames match the old build, and the score matches it to better than 90 dB.

## 3. Graphics

- **Surface:** normal, roughness, metalness and occlusion maps, all from one procedural panel layout.
- **Structure:** layered armour, conduits, ribs, trusses and vents, all merged geometry.
- **Light:** one shadow-casting key light, chasing running lights, amber windows against the green.
- **Core:** a plasma reactor behind armour plates that part on the kick.
- **Space:** richer nebula, round stars with varied size, a ringed planet, an asteroid belt, drifting dust, tender craft.
- **Energy:** shader-driven beam, shock wave and charge particles.
- **Finish:** wide soft bloom that keeps detail readable, lens streaks, grain and vignette in one final pass.

## 4. Music

- **Drums:** layered snare, ride and shaker, crashes, tom fills.
- **Bass:** a moving mid layer over the sub, ducked by the kick.
- **Harmony:** a lead theme, a choir and stereo width.
- **Sound tied to picture:** clanks when the frame turns, a rising coil through the charge, a hum under the beam.

## 5. Staying inside 8 GB

- Lower-cost tier for machines with little memory or few cores; `?quality=low|high` overrides it.
- Live resolution steps down when frames run late and recovers when they don't.
- CPU copies of textures are released once they are on the GPU.

## Result

Done. Measured on an 8 GB Apple M1 in Chrome, old and new builds run one after the other:

| | Before | After |
| --- | --- | --- |
| Live at 2160 × 1350 | 30 fps | 60 fps |
| Frame time at 1920 × 1080 | 16–18 ms | 9–11 ms |
| GPU process at 1920 × 1080 | 407 MB | 293 MB |
| All browser processes, live at 2160 × 1350 | 905 MB | 795 MB |
| Time to first frame | 9 s | 6 s |

- The refactor steps changed nothing visible or audible: frames matched at 66 dB PSNR or better, the score at 107 dB SNR.
- The arrangement is fuller at the same loudness (-14.7 LUFS), with more contrast between sections (loudness range 4.8 LU, was 2.9).
- Finished notes used to go on costing render time. Taking them apart at each bar cut loading from 9.3 s to 5.0 s in that test.

Not tested: Safari, Firefox, Windows, and Intel graphics.
