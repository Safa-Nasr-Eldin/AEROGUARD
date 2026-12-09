# AEROGUARD: cinematic frontend delivery

Branch `feature/aeroguard-cinematic-studio`, base commit `efefe7f`. All changes are confined to `studio/` and are uncommitted.

Recoverable pre-change snapshot: `D:\Projects\AEROGUARD-Snapshots\studio-pre-cinematic-20261209\` contains `studio.tar` (dependencies and build output excluded), `studio-sha256.txt` and `base-commit.txt`.

## What changed

The scientific layer is unchanged: canonical CSVs, the R pipeline, model evidence, all 39,288 predictions, 100 engines, 3 models, contributions, inference, endpoint semantics and anchor identities. The presentation layer was rebuilt around one idea, a sensor reading travelling into a prediction.

### Studio

Full-bleed engine with the controls as overlays:
- a vertical mode rail on the left
- the live equation across the top
- the recorded-telemetry to sensor-station to regression-term to RUL path along the bottom
- the RUL dial, the three models and the sensor cards on the right

Selecting a sensor (card, hotspot or equation term) runs one chain:
1. camera flight
2. module emphasis
3. hotspot shockwave
4. annotation ("illustrative position")
5. exact recorded value
6. equation term highlight
7. signal-path values
8. waterfall row
9. chart focus

### Engine modes

- Assembled
- Exploded: staggered per module, interruptible and reversible
- Isolate
- Sensor focus
- X-ray
- Blueprint
- Airflow
- Section cutaway: sweeping clip plane
- Exterior cowl
- Rotors
- Fullscreen
- Reset

### Landing

Six pinned scenes drive one persistent engine:
1. The engine
2. Inside the machine (cowl off, then section sweep, then exploded)
3. The signals
4. The mathematics (blueprint)
5. The prediction
6. Enter the studio

A loading sequence shows the real download percentage.

### The other views

- **Regression:** a term-by-term equation lab. For the selected term it shows:
  - the coefficient
  - its CR1 standard error, p (df) and VIF
  - the training mean ± sd
  - its current contribution
  - the effect of a one-sd change
  - the 95 % coefficient interval on its own zero-marked axis

  It also has the decomposition waterfall and R² bars.
- **Telemetry:** a synchronised channel bank. Hovering reads any cycle without moving the selected one.
- **Fleet:** a dumbbell field (actual against predicted, coloured by over- or under-estimate), with a focus panel and pin-to-compare for up to 3 engines.
- **Methodology:** a scroll-tracked pipeline spine.
- **Presentation:** keeps the 10 slides, the keys, progress and offline use. It adds:
  - one persistent engine layer that changes mode per slide
  - direction-aware wipes
  - word-masked titles
  - a Fullscreen button
  - live deep links

## Motion inventory

| # | Signature | Implementation | Reduced motion |
|---|---|---|---|
| 1 | Startup reveal | Loader line drawing with real download %, clip wipe out; exposure ramp 0→1 over 1.8 s | Instant |
| 2 | Camera fly-in | `intro()` from a distant three-quarter view, easeOutExpo, 2.6 s | Jump cut |
| 3 | Scroll camera | Landing `compose()` gives a shot, frame shift and modes per scene and progress; damped `followShot` | Jump cuts per scene |
| 4 | Staggered explode | Phase clock; each module has its own window (outermost first, 70 ms rank delay), easeInOutQuint plus arc lift; reversible mid-flight | Instant |
| 5 | Rotors | Spool-up and spool-down inertia | Disabled |
| 6 | Focus transitions | Arced `flyTo` (dolly-out mid-flight); other modules dim | Jump cut |
| 7 | Hotspot activation | Oxblood shockwave ring every 1.8 s on the focused station | Static ring |
| 8 | Annotations | Station, mapping caveat, recorded cycle, "illustrative position" | Static |
| 9 | Data flow | Signal path: four nodes draw in sequence with travelling dots | Static |
| 10 | RUL readout | Digit roll-in (text is always the exact value); dial arc and needle transitions | Instant |
| 11 | Synced chart cursors | Shared hover cycle across telemetry channels; cursor glides | Instant |
| 12 | Equation highlight | Selected term sweep and glow, re-keyed on each focus | Static highlight |
| 13 | Page transitions | Oxblood band wipe plus view-in on route change | Instant |
| 14 | Presentation transitions | Direction-aware wipe, word-masked title rise | Instant |
| 15 | Hover and selection | Module hover tint (raycast throttled to 90 ms), pulsing selection emissive, magnetic CTA | Static tint |
| 16 | Loading | Real `onEngineProgress` percentage; 8 s safety release | Same |

Additional transitions:
- **Section:** the cut plane sweeps through the engine with an oxblood sheet.
- **Exterior:** the cowl eases in and out.
- **Blueprint:** a fresnel line shader sweeps front to back.
- **Isolate:** the other modules fade, then are hidden.

Every mode is a continuous value eased each frame, so any interaction can interrupt and reverse another.

## Scientific integrity

- **Displayed values:**
  - Every value comes from the canonical exports.
  - Animation never displays an interpolated number: `DigitRoll` renders the exact string, and only its glyphs animate.
  - e2e reads the readout mid-roll at four cycles and gets the CSV value each time.
- **Signal path and decomposition:**
  - The signal path shows `x`, `x − x̄`, `b·(x − x̄)` and the prediction.
  - e2e recomputes these from the CSV, the coefficients and the training means.
  - The waterfall sums exactly to the prediction.
- **What was not added:**
  - No risk bands, thresholds, life percentages or failure probabilities.
  - The dial has a numeric scale and model needles only.
  - The actual-RUL marker appears only after the endpoint reveal, at the last cycle.
- **Positions and animations:**
  - Sensor positions are labelled "illustrative position" everywhere.
  - Hotspots stay children of their module nodes (e2e checks HPC, HPC and LPT through every mode).
  - Airflow and data-flow animations are captioned as illustrative, not as simulation.
- **Coefficients:**
  - The regression lab states that raw coefficients are not comparable as importance.
  - It shows the effect of a one-sd change instead.
- **Intervals:** coefficient confidence intervals are captioned "for the coefficient… not in any single prediction; the project estimated no prediction intervals".
- **Reduced motion:**
  - It is respected and never forced.
  - e2e checks that ordinary users get the full motion path (`matchMedia` reports no-preference, rotors spool up).
  - e2e also emulates `reduce` to confirm instant modes and readable content.

## Verification results (2026-12-09)

| Check | Result |
|---|---|
| `npm run build` (prebuild `data:sync` → `tsc --noEmit` → `vite build`) | Pass. JS 1,008 kB (274 kB gzip), CSS 62 kB, lazy Studio and Presentation chunks 11 kB each. Vite warns that the chunk is over 900 kB; this is the three.js core. |
| `npm run lint` | Pass, 0 problems |
| `npm test` (data integrity) | 7 / 7 pass |
| `npx playwright test` | 22 / 22 pass: 11 existing (unchanged) plus 11 new in `e2e/cinematic.spec.ts` |
| Performance (5 timed 10 s orbits) | median p50 16.7 ms, p95 16.7 ms (vsync-bound 60 fps); 626,960 triangles; 98 draw calls; Intel Iris Xe, D3D11 |
| Console errors / external requests | 0 console errors in every capture and test; 157 requests across all seven views, 0 off `127.0.0.1` |
| `npm run protect:check` | `problems: []` |
| Storage gate (`storage_guard.py --check`) | STORAGE_OK: C: 10.18 GB free (gate 10 GB), D: 91 GB |
| Files changed outside `studio/` | 0 |

New e2e coverage:
- ordinary users get the motion path
- staggered explode, interruption and exact reassembly
- section, exterior and blueprint transitions, plus reset
- the sensor-to-prediction journey with exact values and the equation-term link
- the RUL readout never shows an interpolated value
- telemetry hover does not move the cycle
- the regression lab's CR1 SE matches `expanded_inference.csv`
- fleet focus, pin and filter
- the landing scroll choreography through every scene
- one presentation canvas persisting across slides
- reduced motion

Fixes found during verification:
- **First isolate and first x-ray stalled for about 450 ms.** The fade switches materials to transparent, which is a new shader program. The engine now pre-compiles those variants at load and keeps them cached, so there is no stall.
- **Mobile studio and fleet overflowed horizontally.** Fixed.
- **Labels overlapped the HUD band.** Fixed.

## Evidence

| Item | Location |
|---|---|
| Before and after, all seven views | `docs/app/screenshots/cinematic/before/`, `.../after/` |
| Journey and landing key frames | `docs/app/screenshots/cinematic/journey/` |
| Recording: landing scroll story | `.artifacts/cinematic/story/landing-story.webm` (63 s, plus 14 frames) |
| Recording: studio journey (intro, explode, interrupt, isolate, three sensors, section, blueprint, reset) | `.artifacts/cinematic/journey/studio-journey.webm` (34 s) |
| Recording: presentation, slides 1→10 and back | `.artifacts/cinematic/journey/presentation.webm` (25 s) |
| Re-capture scripts | `scripts/review/look.mjs`, `story.mjs`, `journey.mjs` (headed Chromium, D3D11) |

## Limitations

- **Section cutaway:** a clip plane without capped faces. Cut walls show their inner surfaces rather than solid section fill.
- **Exterior cowl:** one lightweight lathe mesh. It is illustrative, not the engine's nacelle geometry.
- **Airflow and data-flow animations:** illustrative only. They are not physical simulation.
- **Mobile landing:** below 900 px the six scenes stack unpinned. The scroll-driven camera still runs, but the choreography is simpler than on desktop.
- **Performance measurement:** made on one integrated-GPU laptop. Low-end devices rely on the existing adaptive pixel ratio.
- **Final visual approval** rests with the Product Owner.

## Reference-driven film pass (GSAP), 2026-12-09

The landing (`#/home`) was rebuilt as a scroll film modelled on `.references/visual-target.mp4`: the techniques are reused, but none of that site's branding or content. The whole app palette moved from teal/oxblood to green-black with a mint accent (`#5CE08F`).

- **Snapshot before changes:** `D:\Projects\AEROGUARD-Snapshots\studio-pre-gsap-20261209\` (`studio.tar`, `studio-sha256.txt`, `base-commit.txt`).
- **Dependency:** `gsap` 3.15.1 (ScrollTrigger and SplitText), installed project-locally in `studio/node_modules` with the npm cache on `D:\Caches\npm`.
- **Code:** `src/views/Home.tsx` (choreography via `gsap.matchMedia`), `src/film.css`, `public/film/studio.webp`. The old landing CSS was removed from `styles.css`.
- **The 15 sections:**
  1. Hero with a light cone, floating regression notation and a per-glyph gradient headline
  2. Crosshair stat grid that follows the cursor
  3. Pinned horizontal mega-line
  4. Inside the machine: cowl, then section, then exploded
  5. Stacked "Read the signal" type around the engine
  6. Pinned three-step sensor panel, with the engine flying to each station
  7. Recorded Sensor 11 ribbons
  8. Equation lit term by term
  9. Recorded / Predicted split around the prediction card
  10. Model table with a glowing column and three scopes
  11. Rising-pin timeline of one engine
  12. Horizon readout
  13. Questions
  14. Studio rising under a light cone
  15. Footer mega-type
- **Integrity:**
  - Every figure comes from the canonical exports, and numbers animate only as exact glyphs.
  - The ribbon shapes use a labelled 9-cycle moving average. Their labels are raw readings.
  - The official RUL is still shown only on request.
- **Reduced motion and mobile (≤900 px):** no pins and no scrubbing. All content is static and readable, and the engine takes jump cuts.
- **Verification:**
  - Build, lint and unit tests (7/7) pass.
  - Playwright: 21 of 22 passed in the full run. The orbit performance test failed there with p95 200 ms because a capture browser was competing for the GPU. Run alone it passes: p50 16.7 ms, p95 16.8 ms.
  - The landing e2e test was rewritten for the film. It checks the engine modes per section and the canonical value on the prediction card.
  - `protect:check` is clean.
  - Storage gate: OK, with C: at 10.04 GB.
- **Frame rate (headed, Iris Xe):** 80–91 fps in most sections and 45–54 fps in the signals panel. There are brief drops while the engine re-activates.
- **Frames:** `docs/app/screenshots/film/`. Re-capture with `node scripts/review/film.mjs <outDir> [baseURL] [--fps]`.
- **Not done:** a video recording. It was skipped because C: was 38 MB above the 10 GB gate.
