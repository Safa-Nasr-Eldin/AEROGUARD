# Phase 1A: geometry and performance report

Sources:
- Geometry: [build_report.json](../../assets/build/build_report.json) (ignored build output, included in the review package).
- Compression: [compress-report.json](../../bench/public/lookdev/compress-report.json).
- Browser measurements: `studio/.artifacts/performance/bench-final.json` (session S3). Every number below comes from those files.

In Phase 1A, triangle, draw-call and frame-time figures are **objective indicators, not pass/fail** (plan §6). The Phase 0 budgets are listed only so the gap to Phase 1C is visible.

## 1. Geometry (Blender build, 12.7 s full regeneration)

| Module | Triangles | Heaviest parts |
|---|---:|---|
| `AG_MOD_FAN` (22 blades, OGV row, spinner, case) | 408,828 | Blades 109,648 · OGV 61,776 · case bolts 57,344 · case 32,768 · annulus fillers 28,160 |
| `AG_MOD_HPC` (rotor 3 + stator 3, drum, case) | 388,672 | S3 vanes 112,384 · R3 blades 101,184 · VSV linkage 45,312 · case bolts 43,008 · R3 disk 36,864 |
| `AG_MOD_COMB` (annular liners, 20 nozzles) | 370,392 | Dilution collars 72,960 · case bolts 53,760 · outer liner 51,916 · inner liner 44,556 · swirlers 36,000 |
| **Engine subset (FAN + HPC + COMB)** | **1,167,892** | |
| `STUDY_ROOT` (render-only proxy nacelle) | 122,368 | Nacelle 48,768 · core cowl 45,440 · plug 24,064 |

Further details:
- **Materials:** 11 exported glTF materials. There are also 3 render-only `LOOKDEV_*` materials, which the export strips; it fails if one leaks.
- **Cutaways:** 5 Cycles-only cutaways (`fan_half`, `fan`, `hpc`, `comb`, `comb_liner`), applied as boolean modifiers and never exported.
- **Semantic nodes:** 11 mesh-less empties (`AG_ENGINE`, 3 × `AG_MOD_*`, `AG_ROT_FAN_1`, `AG_ROT_HPC_3`, `AG_STA_FAN_1`, `AG_STA_HPC_3`, `AG_STA_COMB_1`, `AG_HOT_SENSOR_3`, `AG_HOT_SENSOR_11`). Rotors and stators are siblings under their module, never under one parent.
- **Fasteners:** about 181k triangles across all modules (case and drum bolts). This is the largest single reduction target for Phase 1C.

## 2. Assets

| File | Bytes | SHA-256 (first 16) | Notes |
|---|---:|---|---|
| `aeroguard-lookdev.glb` (raw) | 47,640,372 | `b50eb821c237c659` | 49 nodes, MikkTSpace tangents, 19 lossless WebP textures |
| `aeroguard-lookdev.meshopt.glb` | 22,594,560 | `f01a89a75647b622` | gltf-transform 4.5.1: prune (keepLeaves/Extras/Attributes), dedup, meshopt. **0 structural differences** from raw (names, chains, extras, materials, attributes, index counts, world bounds ≤ 1 mm) |
| `aeroguard-study.glb` (raw) | 5,411,304 | `984a168d44bd3ac8` | 5 nodes |
| `aeroguard-study.meshopt.glb` | 2,539,180 | `ebb18e5a2523ea54` | 0 structural differences |
| `env_nocturne.hdr` | 130,775 | `be52fead5eeac966` | Baked from the Hangar Nocturne rig without `N_Key` (1024×512, 64 spp) |
| `env_neutral.hdr` | 67,877 | `0a4e6f0cb4c9045b` | Neutral rig |

The browser loads only these local files (0 non-local requests, enforced by the harness).

## 3. Browser measurement method

These were the conditions:
- **Browser:** headed Chromium 145.0.7632.6 (Playwright), flags `--use-angle=d3d11 --enable-gpu --ignore-gpu-blocklist`, plus anti-backgrounding and `--disable-features=CalculateNativeWinOcclusion`.
- **Renderer:** asserted per session as `ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)`. A SwiftShader or non-Iris renderer is rejected.
- **Window:** 1920×1080 viewport, DPR 1.
- **Display and power:** the display was held awake for the process (`SetThreadExecutionState`). Windows "High performance" plan, on AC power. Laptop panel at 2520×1680 and **90 Hz**.
- **Bench scene:** Meshopt GLB, baked rig environment at parity intensity 0.1, calibrated shadowing key (2048² PCF shadow map), floor stand-in.

Each configuration was run **5 times**. A run is one **10 s scripted orbit** (one full turn, time-based) from the `fan_34` camera. The per-run p50 and p95 come from every rAF interval in the run, and the reported value is the **median of the 5 runs**.

A run is excluded only by this pre-declared environmental-throttle rule:
- an overall rate of ≤ 1.5 frames/s, or
- any single rAF gap of ≥ 500 ms.

Genuine frames in this bench never exceed about 160 ms. Up to 15 attempts are made to collect 5 valid runs, and every attempt is stored. Per-run `callsMin`/`callsMax` confirm what was drawn on every frame.

## 4. Results: session S3 (2026-12-08 13:07 UTC, official)

There were 10 attempts and 10 were valid; 0 were excluded. The maximum rAF gap in any run was 26.4 ms.

| Configuration | Scene triangles | Draw calls (every frame) | Median p50 | Median p95 | p50 min–max | p95 min–max | Median frames / 10 s |
|---|---:|---:|---:|---:|---:|---:|---:|
| Orbit, fan module (`fan_34`) | 408,830 | 16 | **11.3 ms** | **15.2 ms** | 11.2–11.5 | 14.9–15.7 | 855 |
| Orbit, all modules (FAN + HPC + COMB) | 1,167,894 | 39 | **11.2 ms** | **15.0 ms** | 11.1–11.3 | 14.7–15.4 | 863 |

The other renderer counters were 11 programs, 44 geometries and 28 textures.

The p50 of about 11.1 ms equals the 90 Hz refresh interval, so the bench is **display-bound** under clean conditions. True GPU cost per frame is below 11.1 ms but was not isolated (see §6).

Static preset readings (3 s each, informational, same session):

| Preset | Triangles | Calls | p50 | p95 |
|---|---:|---:|---:|---:|
| fan_front | 408,828 | 15 | 11.1 | 14.4 |
| fan_34 | 408,830 | 16 | 11.4 | 14.2 |
| hpc_stage | 388,672 | 9 | 11.1 | 11.3 |
| comb_detail | 370,392 | 14 | 12.8 | 15.7 |
| side_technical | 408,828 | 15 | 11.1 | 14.2 |
| study_34 | 530,942 | 20 | 11.1 | 11.4 |

## 5. Every session, including the ones not used (full disclosure)

| Session | File | Status | Finding |
|---|---|---|---|
| T1 | `bench-final-THROTTLED-INVALID.json` | Invalid | rAF fell to about 1 Hz from orbit run 4 (display asleep) |
| T2 | `bench-final-THROTTLED-INVALID-2.json` | Invalid | All presets and runs at about 1 Hz while the user was away. The Windows session was not locked (LogonUI absent, LockApp suspended) |
| S1 (12:52 UTC) | `bench-final-S1-20261208T1252Z.json` | Valid by the rule then in force (rAF gaps not recorded) | Fan: median p50 11.3 / p95 16.0 ms. **All modules: bimodal.** 3 runs at about 11.4 ms and 2 runs at about 10 fps (p50 96.9 / 91.4 ms, p95 159.5 / 144.4 ms), giving median p50 11.5 / **p95 97.8 ms** |
| S1-uncapped | `bench-uncapped-S1-20261208T1255Z.json` | **Not a valid measurement** | `--disable-gpu-vsync --disable-frame-rate-limit` produced a fixed cadence and draw counts inconsistent with the scene (16 calls with all modules visible) |
| S2 (13:00 UTC) | `bench-final-S2-20261208T1300Z.json` | Mixed | All modules: 5 clean runs (p50 about 11.2, p95 15.3–16.3 ms). Fan: 4 of 5 runs contained about 1 s stalls (p95 ≈ 1000 ms). This led to the gap rule |
| S2-uncapped | `bench-uncapped-S2-20261208T1303Z.json` | **Not a valid measurement** | Constant 17.5 ms cadence in every run. 9 calls on every frame regardless of visible modules |
| S3 (13:07 UTC) | `bench-final.json` | **Official** | See §4 |

`bench-smoke`, `bench-parity1`, `bench-rot*`, `bench-k3/k4`, `bench-e05k16`, `bench-envI_*` and `bench-video` are development sweeps (environment rotation, key and intensity parity, video capture). They are not performance evidence.

## 6. Interpretation and limits

- **Phase 0 frame budget (p95 ≤ 25 ms at 1920×1080):** met in S3 for both configurations. It was **not met** by the S1 all-modules median (97.8 ms), because 2 of 5 runs ran at about 10 fps. The host shows intermittent slow periods and stalls whose cause was not isolated. Possible causes are:
  - a Windows or GPU power-state change (the battery was at 16% while charging)
  - an attached Epson projector indirect-display device (`Epson Projector Idd Device`)
  - a window-composition state change

  A fan-only run hit the same stall signature (S2), so the episodes are not specific to the heavy scene. They are still reported rather than discarded.
- **Uncapped GPU cost:** not measured. On this host the uncapped flags give inconsistent renderer data, so no uncapped number is reported.
- **Budget gap toward Phase 1C** (Phase 0 D04.8, for the whole engine):
  - Triangles: the three 1A modules alone total 1.17M, against ≤ 650k acceptance and ≤ 450k aspirational.
  - Production GLB: 22.6 MB, against ≤ 8–9 MB including KTX2.
  - Draw calls: 39 is well inside ≤ 200.
- **Reduction plan for 1C:**
  - KTX2 (UASTC for normal/ORM, ETC1S for colour) in place of lossless WebP.
  - Fastener and collar LODs or normal-mapped bolt rings (about 254k triangles).
  - Fewer radial segments on cases.
  - Mesh quantisation.
  - LOD0 stays unsimplified (no `simplify`).
