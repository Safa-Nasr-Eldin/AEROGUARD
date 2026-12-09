# AEROGUARD Phase 1A: mechanical look-development review index

| | |
|---|---|
| Branch | `feature/aeroguard-cinematic-studio` at `efefe7fe08709981ce6e843a9924453f4616711d` (no commits made) |
| Worktree | `D:\Projects\AEROGUARD-Studio`; all Phase 1A work is under `studio/` |
| Status | Deliverables complete, submitted for **independent visual approval**. The rubric scores below are a **preliminary self-assessment**, not the acceptance decision. |
| Review package | `D:\Projects\AEROGUARD-Studio\studio\.artifacts\AEROGUARD-Phase-1A-Review-Package.zip`. It holds full-resolution renders, sheets, `.blend`, GLBs, generators, reports and raw JSON. Its size and SHA-256 are in `AEROGUARD-Phase-1A-Review-Package.verification.json` |

Paths are relative to `studio/`. Files under `.artifacts/` and `assets/build/` are git-ignored, but they are included in the package. The WebP copies in `docs/look-dev/renders/` are tracked-size review images (≤ 1 MB, DR-02). They are not the finals.

## 1. Suggested viewing order

1. [sheet-silhouette-framing.webp](renders/sheet-silhouette-framing.webp): composition, negative space, complete-engine STUDY silhouette.
2. Fan heroes:
   - `.artifacts/renders/final/fan_front__nocturne.png`
   - `.artifacts/renders/final/fan_34__nocturne.png`
   - `.artifacts/renders/final/side_technical__nocturne.png`
3. `.artifacts/renders/final/hpc_stage__nocturne.png`, then `comb_detail__nocturne.png`.
4. [sheet-macros.webp](renders/sheet-macros.webp), then the four 2048² macros in `.artifacts/renders/final/*_macro__nocturne.png`.
5. [sheet-materials-lighting.webp](renders/sheet-materials-lighting.webp): six families × three rigs, plus the rig heroes.
6. [sheet-blender-browser.webp](renders/sheet-blender-browser.webp): web parity.
7. Browser evidence: `.artifacts/playwright/bench/final/*.png` (6 presets, HUD, 3 material inspections) and the video `.artifacts/playwright/bench/video/orbit-zoom-demo.webm`.
8. Reports:
   - [geometry-performance.md](geometry-performance.md)
   - [materials-lighting.md](materials-lighting.md)
   - [protection-report.md](../verification/protection-report.md)
   - [storage-gate.md](../verification/storage-gate.md)
   - [reference-register.md](../creative-direction/reference-register.md)
   - [PROVENANCE.md](../../assets/provenance/PROVENANCE.md)

## 2. Renders (Cycles CPU, 128 spp, OIDN, Khronos PBR Neutral; Intel i7-11370H)

| Render | Resolution | Time (s) | Content |
|---|---|---:|---|
| `fan_front__nocturne` | 2560×1440 | 375.6 | Fan frontal, no cutaway |
| `fan_34__nocturne` | 2560×1440 | 505.5 | Fan three-quarter hero |
| `side_technical__nocturne` | 2560×1440 | 306.3 | Fan half-section, technical profile |
| `hpc_stage__nocturne` | 2560×1440 | 485.3 | HPC rotor 3 + stator 3 with cutaway |
| `comb_detail__nocturne` | 2560×1440 | 680.3 | Annular combustor with case and liner cutaways |
| `study_34__nocturne` | 2560×1440 | 477.3 | Complete-engine STUDY silhouette, three-quarter |
| `study_side__nocturne` | 2560×1440 | 354.6 | STUDY, profile |
| `study_front__nocturne` | 2560×1440 | 440.1 | STUDY, nose-on |
| `fan_macro__nocturne` | 2048×2048 | 1146.3 | Fan blade roots and leading edge |
| `hpc_macro__nocturne` | 2048×2048 | 715.5 | HPC blades and vanes |
| `comb_macro__nocturne` | 2048×2048 | 843.6 | Dilution hole and collar |
| `flange_macro__nocturne` | 2048×2048 | 696.4 | Bolted case flange |
| 18 material tiles `mat_<family>__<rig>` | 768×768 | 61.4–164.3 | 6 families × 3 rigs on real parts |
| `rigs/fan_34__rim`, `rigs/fan_34__neutral` | 1280×720 (50%) | 122.6, 89.4 | Rig comparison heroes |

That is 32 PNGs in total, all decoded and size-checked. Highlight clipping ranges from 0.000% to 0.002% of pixels, against a hard-fail limit of 2%. Timing data comes from `render-log.json` in each render folder.

## 3. Browser bench

The bench is [bench/index.html](../../bench/index.html) with [main.js](../../bench/main.js). It is a measurement harness, not the application. It runs three 0.187.0 with Vite 8.4.1 on 127.0.0.1 and loads only local assets: the Meshopt GLBs, the baked HDR environment and the manifest.

Features:
- Orbit and zoom controls.
- Manifest camera presets, with Blender-matched horizontal sensor fit and lens shift.
- Hangar Nocturne and neutral environments.
- A calibrated shadowing key.
- A click-to-inspect material panel showing:
  - material name and base colour
  - factors × ORM
  - maps and tangents
  - semantic parent chain
- A HUD showing scene and rendered triangles, draw calls, programs, textures, frame p50/p95 and the renderer string.

Official performance session S3 (headed Chromium 145, Iris Xe via ANGLE D3D11, 1920×1080, DPR 1, 90 Hz display, 5 × 10 s orbits per configuration, medians):

| Configuration | Triangles | Calls | Median p50 | Median p95 |
|---|---:|---:|---:|---:|
| Fan module orbit | 408,830 | 16 | 11.3 ms | 15.2 ms |
| All modules orbit (FAN + HPC + COMB) | 1,167,894 | 39 | 11.2 ms | 15.0 ms |

These results are display-bound at 90 Hz. Every earlier and invalid session is listed with its numbers in [geometry-performance.md §5](geometry-performance.md). That includes session S1, where 2 of 5 all-modules runs ran at about 10 fps, giving a median p95 of 97.8 ms.

After S3, two edits were made to `main.js`. Both change only the click inspector and the preset selector label, never the render loop:
- the inspector labels were clarified
- the HUD preset selector is now kept in step with harness-driven presets

The inspection screenshots were taken after these edits.

## 4. Deliverable completion matrix

| # | Required evidence | Location | Status |
|---|---|---|---|
| 1 | Fan frontal render | `.artifacts/renders/final/fan_front__nocturne.png` | Complete |
| 2 | Fan three-quarter render | `.artifacts/renders/final/fan_34__nocturne.png` | Complete |
| 3 | Fan blade macro | `.artifacts/renders/final/fan_macro__nocturne.png` | Complete |
| 4 | Compressor-stage render | `.artifacts/renders/final/hpc_stage__nocturne.png` (+ `hpc_macro`) | Complete |
| 5 | Combustor detail render | `.artifacts/renders/final/comb_detail__nocturne.png` (+ `comb_macro`, `flange_macro`) | Complete |
| 6 | Material and lighting sheet | `.artifacts/review/sheets/sheet-materials-lighting.png`, [WebP](renders/sheet-materials-lighting.webp) | Complete |
| 7 | Silhouette and framing sheet | `.artifacts/review/sheets/sheet-silhouette-framing.png`, [WebP](renders/sheet-silhouette-framing.webp) | Complete |
| 8 | Blender and browser comparison sheet | `.artifacts/review/sheets/sheet-blender-browser.png`, [WebP](renders/sheet-blender-browser.webp) | Complete |
| 9 | Browser GLB screenshots (every preset) | `.artifacts/playwright/bench/final/`: 6 presets, `hud.png`, 3 `inspect-*.png` | Complete |
| 10 | Interactive orbit recording | `.artifacts/playwright/bench/video/orbit-zoom-demo.webm` (86 s, 1920×1080). Contents: load, preset tour, 12 s orbit, wheel zoom in and out, HUD | Complete |
| 11 | Editable `.blend` | `assets/build/aeroguard_lookdev.blend` | Complete |
| 12 | Generator scripts | `assets/blender/` (`build_lookdev.py`, `render_lookdev.py`, `export_lookdev_glb.py`, `bake_env.py`, `calibrate_key.py`, `ag_engine/*.py`), `scripts/assets/compress-lookdev.mjs` | Complete |
| 13 | Reference and provenance documents | [reference-register.md](../creative-direction/reference-register.md): 23 sources attempted, 20 inspected plus 1 partial, 2 recorded as not inspected. [PROVENANCE.md](../../assets/provenance/PROVENANCE.md) | Complete |
| 14 | Geometry and performance report | [geometry-performance.md](geometry-performance.md) | Complete |
| 15 | Repository protection report | [protection-report.md](../verification/protection-report.md) | Complete (clean) |

Other scope items from the Phase 1A specification:

| Item | Where | Status |
|---|---|---|
| Full fan module | 22 blades, OGV row, spinner and fasteners, disk, annulus fillers, case | Complete |
| Representative HPC stage | Rotor 3, stator 3, VSV linkage, drum, bolted case | Complete |
| Representative annular combustor | Liners with dilution holes and collars, 20 nozzles, swirlers, dome, heat shields, diffuser, bolted cases | Complete |
| Six material families on real geometry | [materials-lighting.md](materials-lighting.md) | Complete |
| Three lighting rigs | Hangar Nocturne, rim dominant, neutral technical | Complete |
| Framing with negative space, plus a STUDY silhouette | Sheet 7, with 12-column type fields | Complete |
| Bench requirements (orbit, zoom, presets, inspection, statistics, renderer, comparison, local only) | §3 | Complete |
| 5 runs per configuration, with medians | `.artifacts/performance/bench-final.json` | Complete |
| Continuous C: storage gate | [storage-gate.md](../verification/storage-gate.md), `.artifacts/verification/storage-monitor.jsonl` | Enforced throughout, no breach |

## 5. Visual acceptance rubric (preliminary self-assessment)

Pass requires every category ≥ 4 and no hard fail. **The independent reviewer's scores govern.**

| | Category | Score | Notes |
|---|---|---:|---|
| A | Silhouette and proportion | 4 (borderline) | The fan module proportions and hub/tip ratio are coherent. The STUDY profile reads as a high-bypass turbofan: large nacelle, short core cowl, plug. However, the STUDY is specified as a revolved silhouette proxy (plan 1A.2), with no pylon, cowl split lines or reverser seams, and its white satin nacelle reads plain. An interim assessment before this pass rated it ≤ 3 on that plainness. **This is the most likely point of reviewer disagreement.** |
| B | Aerodynamic credibility | 4 | Fan blades have root-to-tip twist, sweep, thickness taper, rounded leading edge and thin trailing edge. Plausible counts: 22 fan blades, 44 OGVs, HPC stage 3 with 48 rotor blades and 64 variable stator vanes (with VSV linkage), and 20 fuel nozzles. |
| C | Detail hierarchy | 4 | Macro (modules), meso (flanges, case ribs, liners, stages) and micro (bolts, washers, collars, perforation, brushing) levels are all present. No empty surfaces at hero distance, except the deliberately plain STUDY. |
| D | Edge treatment | 4 | Edges are bevelled and catch highlights. Curved surfaces show no faceting after the spline and boolean-shading fixes. |
| E | Material plausibility | 4 | Metallic F0 and roughness variation read as alloys and composite. One known limitation: nickel mottling in `comb_detail` and `comb_macro` (see §6). |
| F | Material differentiation | 4 | The six families separate in value and roughness under all three rigs (sheet 6). |
| G | Lighting and mood | 4 | The raking key reveals form, with Ocean/Teal falloff. One known limitation: the HPC upper-case highlight (see §6). |
| H | Composition | 4 | Type fields hold negative space in every frame. The STUDY profile type field is narrow (columns 1–2). |
| I | Macro fidelity | 4 | No stretched textures or low-poly silhouettes at 2048². The combustor macro carries the mottling limitation, and the flange macro carries the upper-surface highlight. |
| J | Brand coherence | 4 | Palette arrives through environment and light. Red appears only on cutaway section faces (museum sectioning convention) and the illustrative heat ramp. There is no text or logo on parts; the "STUDY" tag is a sheet overlay. |
| K | Web parity | 4 | Framing matches the Blender cameras, families read the same, and there are no missing normals or textures (MikkTSpace tangents verified in the inspector). Deviations: listed in §6, item 4. |

**Hard-fail check:**
- **Primitive-only parts:** none. Every part is a profile revolve, loft or boolean, including the spline-resampled STUDY.
- **Faceting or seams at hero distance:** none observed.
- **Clipping:** ≤ 0.002%.
- **Stretching, z-fighting or banding:** none observed.
- **Third-party assets:** none.
- **Text or logos on parts:** none.

## 6. Known limitations (disclosed, retained as directed)

1. **Nickel-superalloy mottling.** It shows in `comb_detail` and especially `comb_macro`: the noise scale is too coarse and reads as blotches at macro distance. Retained, and not re-rendered.
2. **HPC upper-case highlight.** It shows in `hpc_stage` and `flange_macro`: the band runs near-white and loses form, although 0.000% of pixels clip. Retained.
3. **Backdrop colour.** Cycles shows #182B30 through the PBR Neutral curve (about rgb(1, 33, 39)), while the browser shows the exact hex.
4. **Web parity deviations.** These remain:
   - Image-based light reflections cannot be occluded, so `fan_front` blades look brighter and patchier in the browser.
   - The floor key pool is missing, so the browser floor is uniformly dark.
   - Cycles-only cutaways are stripped by design, so the HPC and combustor browser views show closed cases.
   - The STUDY inlet shows the fan in the browser but is black in Cycles.
5. **Performance.** Intermittent host stalls and roughly 10 fps episodes were observed and not isolated. The uncapped GPU cost was not measured. Production budgets (≤ 650k triangles, ≤ 8–9 MB) are far exceeded by design at look-dev density: 1.17M triangles and a 22.6 MB GLB. The plan for each is in [geometry-performance.md §6](geometry-performance.md).
6. **Scope.** Only FAN, one HPC stage and COMB exist as production-language geometry. LPC, HPT, LPT, the exhaust, cowls, hinges and shafts are Phase 1B.

## 7. Storage gate (C: ≥ 10 GB throughout)

The monitor ([storage_guard.py](../../scripts/verification/storage_guard.py)) polled every 30 s from 2026-12-08T12:13:12Z. Each benchmark, preset, run, sheet and packaging step also ran its own gate check.

| Measure | Value |
|---|---|
| C: free, min to max over 133 monitor samples (12:13–13:15 UTC) | 11.858 to 11.979 GB |
| D: free, minimum | 97.891 GB |
| Breaches | none. The single `ok:false` entry at 12:13:12Z is the documented self-test. |

Final measurements are taken before and after packaging, recorded in the package verification JSON and reported with the delivery.
