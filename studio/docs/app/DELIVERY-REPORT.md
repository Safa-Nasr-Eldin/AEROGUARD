# AEROGUARD Studio: final delivery report (2026-12-09)

**Verdict: FUNCTIONALLY COMPLETE — KNOWN LIMITATIONS REMAIN.**

The full end-to-end demonstration works and is covered by automated tests. All scientific checks pass. The limitations in §6 are polish and verification-coverage items; none of them blocks submission.

| | |
|---|---|
| Worktree | `D:\Projects\AEROGUARD-Studio` |
| Branch | `feature/aeroguard-cinematic-studio` |
| HEAD | `efefe7fe08709981ce6e843a9924453f4616711d`. No commit, push, merge or branch switch. |
| Changes | All under `studio/` |
| Launch | `cd studio; npm run build; npm run preview` → http://127.0.0.1:5181/ (see [README](../../README.md)) |

## 1. Preflight (2026-12-09, 13:09 UTC)

| Item | Result |
|---|---|
| Repository | Correct repository, branch and HEAD. Sibling worktree unchanged. |
| Protection | `protect.mjs check`: clean |
| Tools | Node 24.20.0 and npm 11.18.0. Blender 5.2.5 at `D:\Tools\Blender`. R 4.6.1 at `D:\Tools\R`. Playwright Chromium in `D:\Tools\ms-playwright`. |
| Storage at start | C: 10.51 GB, D: 92.33 GB. `STORAGE_HALT` was already absent. |
| Paths | TEMP and TMP point to `D:\Temp`. npm cache is `D:\Caches\npm`. |
| AG-1A-04 | `storage_guard.py` no longer runs `taskkill /IM blender.exe`. On a breach it stops only the PIDs registered in `owned-pids.json`, and only after re-checking each one's image name. Self-tested: it stopped one registered process and skipped one stale entry. Blender builds run through `scripts/assets/run_blender.py`, which checks the gate and registers its PID. |
| Storage monitor | 40 samples, 13:09–13:47 UTC, all OK. C: lowest 10.296 GB, highest 10.508 GB. No breach. |

The margin above the 10 GB gate is thin and drifted down by about 0.2 GB over the session. No AEROGUARD output is written to C:.

## 2. Completed feature inventory

**Scientific core**

- Canonical data layer:
  - It reuses the original explorer's validated parser (`web/lib/fleet.ts`, imported unchanged).
  - The canonical CSVs are byte-identical copies, checked by SHA-256.
  - The R model evidence is exported by `export_model_evidence.R`, which runs the project scripts read-only.
- Load-time integrity gates:
  - The coefficients must reproduce all 39,288 canonical predictions; the largest difference is < 1e-9.
  - The CV checkpoints must reproduce the canonical CV MAE.
  - The inference estimates must equal the frozen model.
- Exact feature-contribution decomposition around the training means.

**Engine studio**

- Engine selection across all 100 test engines, with previous and next.
- Cycle timeline you can scrub by dragging or with the keyboard.
- Playback: play, pause, restart, jump to the last cycle, three speeds.
- Large RUL readout with the change since the previous cycle, the other two models alongside, and a model switch.
- Explicit endpoint reveal, which is withdrawn as soon as the cycle moves.
- Three sensor cards with sparklines.
- Sensor detail panel:
  - station and conditional mapping
  - recorded value
  - training mean ± sd
  - "units not stated"
  - per-model coefficient and current effect
  - its own telemetry chart
- Contribution breakdown for the selected model.

**Interactive engine**

- 7 semantic modules:
  - Fan
  - LPC
  - HPC (9 stages)
  - Combustor
  - HPT
  - LPT
  - Exhaust
- Rotor and stator groups per module; LP and HP spools spin at different rates.
- Smooth transition between assembled and exploded.
- Orbit and zoom, four camera presets, module selection with highlight, isolation, single-pass x-ray, illustrative airflow, reset and fullscreen.
- Hotspots for Sensors 3 and 11 (HPC outlet) and Sensor 4 (LPT outlet):
  - parented to their modules, so they stay attached when assembled, exploded or isolated
  - HTML labels showing live readings; the halo encodes each reading within the engine's recorded range
  - selecting a sensor anywhere flies the camera to its station
- WebGL failure fallback: the scientific UI stays fully usable.

**Telemetry**

- Three full sensor charts with a synchronised cursor.
- The RUL timeline and readout.
- The sensor detail panel.

**Regression analysis**

- Dependent and independent variables explained.
- Fitted equations with R² and adjusted R².
- CR1 inference table with 95% CIs, p-values and VIFs, plus the joint Wald test. All come from the project's `fd001_inference.R` and `fd001_diagnostics.R` code.
- MAE, RMSE and bias for each scope: official endpoints, near failure (≤ 50) and grouped CV.
- Full score table.
- Plots:
  - actual against predicted at the endpoints (the near-failure subset highlighted)
  - endpoint error plot
  - CV held-out checkpoint plot
- Evidence-based "why the expanded model performs better" section, including where it does not win.

**Other views**

- **Fleet explorer:** 100 endpoint tiles showing actual, predicted, signed error bar and closest model(s). Sort and near-failure filter. Closest-model counts. Each tile opens the studio at that engine's last cycle.
- **Methodology:** data, target, models, CV design, test evaluation, metrics, inference scope, contribution method, evidence trail and limitations.
- **Presentation mode:**
  - 10 slides in the required narrative order, with live interactive components (3D engine, sensors, telemetry, equations, prediction, comparison, evaluation)
  - progress bar, slide counter, deep links (`?slide=N`), keyboard controls
  - fully local
- **Overview:** the question being answered, the trajectory of a featured engine (chosen from the data), key results and entry points.

**Platform and accessibility**

- Responsive down to 390 px wide.
- Visible keyboard focus. Charts are ARIA sliders, and model and sensor switches are radio groups.
- Reduced motion is respected: rotors, hotspot pulsing and camera flights are disabled and CSS transitions are removed.

**Integrated Phase 1A findings**

| Finding | What was done |
|---|---|
| AG-1A-01 | Nickel mottle amplitude halved and spatial frequency raised about 3×. Production build only; Phase 1A outputs not regenerated. |
| AG-1A-02 | Nickel case roughness raised about 12% in the browser to soften the near-white HPC case band. |
| AG-1A-03 | Baked Nocturne HDR environment, three-light rig, Neutral tone mapping and per-module materials. |
| AG-1A-04 | Project-owned process termination (§1). |
| Anchor ownership | Sensor anchors now belong to the modules that own their stations. |

## 3. Tests (final run, production build)

| Check | Result |
|---|---|
| `npm run typecheck` | Pass, 0 errors |
| `npm run lint` | Pass, 0 problems |
| `npm test` (data integrity, real files) | **7 / 7 pass** (listed below) |
| `npx playwright test` | **11 / 11 pass** in 1.3 min (listed below) |
| `npm run build` | Pass. Main JS 281 kB (87 kB gzip); 3D chunk 688 kB (175 kB gzip), loaded only with the studio or presentation. |

The 7 data-integrity tests check:
1. the SHA-256 of each canonical copy
2. 100 engines and 13,096 cycles
3. coefficient reproduction
4. the exact contribution decomposition
5. that endpoint scores reproduce the canonical MAE, RMSE and bias
6. that actual RUL is defined only at the endpoints
7. that the expanded model is best on every scope

The 11 end-to-end tests cover:
1. All 7 routes, with no console errors and no non-local requests.
2. Engine, scrub and model switch against canonical CSV values.
3. Playback against the canonical value.
4. Reveal: only at the endpoint, only on request, hidden again after leaving it.
5. Sensor synchronisation across card, detail, 3D label and camera.
6. 3D budgets, explode, isolate, x-ray and anchor parent.
7. The WebGL-disabled fallback.
8. Regression coefficients and scores.
9. Presentation keyboard navigation.
10. No horizontal overflow at 390 px.
11. Performance.

Raw results: `.artifacts/playwright/app/results.json`. Screenshots: `docs/app/screenshots/` (13 images, including a 390 px mobile view).

## 4. Performance (assembled engine, 5 × 10 s orbits, median of runs)

| Condition | Triangles | Draw calls | p50 | p95 |
|---|---:|---:|---:|---:|
| Headed Chromium, 1920×1080, DPR 1, Iris Xe (ANGLE D3D11), 90 Hz panel | 626,960 | 98 | 11.1 ms | **11.4 ms** |
| Headless Chromium, 1920×1080, same GPU | 626,960 | 98 | 16.7 ms | 16.8 ms |

The headless figures are capped by the 60 Hz headless frame clock.

| Target | Result |
|---|---|
| ≤ 650k triangles | Met |
| ≤ 200 draw calls | Met, including x-ray |
| GLB ~8 MB | 8.19 MB, met |
| Initial 3D payload ~9 MB | 8.32 MB, met |
| p95 ≤ 25 ms | Met under both conditions |

Both results are display-bound, so the true GPU cost per frame was not isolated. The first headed attempt was invalidated when the visible test window received desktop input (the page navigated away) and is not counted. Results: `.artifacts/performance/app-perf-headed.json` and `app-perf-headless.json`.

## 5. Not done or deferred

1. **Fullscreen** works by hand but has no automated test. Browsers restrict fullscreen in headless runs.
2. **Reduced-motion** has no automated test.
3. **AG-1A-02 and AG-1A-03 were not visually re-reviewed** against the Phase 1A Cycles renders. No new offline renders were made, per the directive.
4. **Mesh simplification** is error-bounded, but the simplified Phase 1A fan, HPC stage 3 and combustor were not inspected at macro distance. Bolt rings are the most reduced: about 8% of their original triangles.
5. **The browser has no cutaway geometry.** X-ray transparency stands in for section cuts. The Phase 1A Cycles cutaways remain render-only.
6. **The hotspot halos render every frame** so they can pulse. On-demand rendering applies only with reduced motion.
7. **No cowling or nacelle** in the production asset. It is a bare-engine anatomy model.

## 6. Known limitations

**Scientific scope.** These carry over from the project and are stated in the app:
- The data is simulated, single-condition FD001.
- The sensor mapping is conditional, and units are not available.
- The models are linear.
- All three models are positively biased, so they would lead to late maintenance.
- No prediction intervals, failure probabilities, thresholds or component-level RUL exist, so none are shown.

**Illustrative 3D content.** The engine geometry, hotspot positions and airflow are illustrative, and are labelled so in the UI and docs.

**Phase 1A generator changes.** Two shared generators changed, with Phase 1A defaults kept:
- `ag_engine/textures.py`: the mottle is now parameterised.
- `ag_engine/conventions.py`: an optional `AG_BUILD_DIR`.

The SHA-256s of these files in the Phase 1A manifest therefore no longer match. The Phase 1A outputs themselves were not regenerated and are unchanged.

## 7. Repository protection

- `protect.mjs check` at 13:45:34 UTC: **clean, 0 problems**, snapshot digest `cec2bad8…dd71`. Saved as `.artifacts/verification/protect-check-delivery.json`.
- `git status --short`: only `?? studio/`. The sibling worktree also shows only `?? studio/`, its baseline state.
- `git diff efefe7f -- . ':(exclude)studio'`: empty.
- No file outside `studio/` was written: not the original frontend, the R pipeline, the datasets or `explorer_data`. The R evidence export runs the project scripts read-only and writes only to `studio/public/data/derived/`.
- The Phase 1A review package is unchanged (SHA-256 `47f98fef…6febf`, matching its verification JSON). So is `bench/public/lookdev/aeroguard-lookdev.meshopt.glb` (`f01a89a7…`).
- New packages are installed project-locally in `studio/node_modules`. Nothing was installed globally.
