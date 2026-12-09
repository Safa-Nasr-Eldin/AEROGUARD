# Architecture

```
explorer_data/*.csv ──(sync, byte copy + SHA-256)──► public/data/canonical/
project R scripts ──(export_model_evidence.R, read-only)──► public/data/derived/
                                       │
                         src/data.ts  parse · validate · cross-check
                                       │   (reuses ../web/lib/fleet.ts, the original explorer's parser)
                                       ▼
            src/App.tsx  hash router · global state (engine, cycle, model, sensor, playback, reveal)
          ┌────────┬─────────┬───────────┬────────────┬───────┬─────────────┬──────────────┐
        Home     Studio*   Telemetry  Regression    Fleet  Methodology  Presentation*
                   │                                                          │
                   └──────── EngineView.tsx ──► engine3d.ts (three.js) ◄───────┘
                                                public/engine/aeroguard-engine.glb
* code-split: three.js loads only with these views
```

## Stack

- React 19, TypeScript (strict, `erasableSyntaxOnly`) and Vite 8.
- three.js 0.187 (already used by the Phase 1A bench). GLTFLoader with the Meshopt decoder, HDRLoader and OrbitControls.
- No chart, router, state or animation library. Charts are hand-built SVG (`src/charts.tsx`); camera and module motion use a small easing tween inside `engine3d.ts`.
- New dependencies:
  - React, react-dom and `@vitejs/plugin-react` for the UI.
  - TypeScript, ESLint, `typescript-eslint` and `eslint-plugin-react-hooks` for the required type and lint checks.
  - `@playwright/test` 1.58, matching the installed Chromium build, for E2E.
  - `@types/*` packages.

## Modules

| File | Responsibility |
|---|---|
| `src/data.ts` | Loads the 10 evidence files and validates them. Parsing of the canonical CSVs is the original `web/lib/fleet.ts`, imported unchanged. Its own work: <ul><li>check that the coefficients reproduce every prediction and that the CV checkpoints reproduce the CV scores</li><li>the exact contribution decomposition</li><li>formatting</li></ul> |
| `src/state.tsx` | Reducer for engine, cycle, model, sensor, playback, speed and reveal. Reveal is possible only at the last cycle, and any cycle change withdraws it. `focusSeq` makes every sensor selection fly the 3D camera. |
| `src/components.tsx` | Shared scientific widgets: <ul><li>model switch</li><li>engine picker</li><li>transport</li><li>RUL timeline and readout</li><li>sensor cards and detail</li><li>contribution breakdown</li></ul> |
| `src/engine3d.ts` | Imperative scene (detailed below). |
| `src/EngineView.tsx` | React wrapper: toolbar, HTML sensor labels positioned imperatively every frame, module card, WebGL failure fallback. |
| `src/views/*.tsx` | The seven experiences. |

`src/engine3d.ts` covers:
- GLB and environment cache.
- Per-module material clones (so highlighting never leaks).
- Assembled and exploded tween.
- Rotor spin per spool.
- Picking, selection, isolation and x-ray (single-pass ghosts).
- Illustrative airflow particles (one draw call).
- Sensor focus camera flights.
- Hotspot markers parented to their semantic nodes.
- Controlled rendering and adaptive pixel ratio.
- Frame statistics, exposed as `window.__AEROGUARD.scene.stats()` for tests.

## 3D asset semantics

The assembly is `AG_ENGINE` → seven `AG_MOD_*` module roots, which are the units for exploding, isolating and selecting:
- `AG_MOD_FAN`
- `AG_MOD_LPC`
- `AG_MOD_HPC`
- `AG_MOD_COMB`
- `AG_MOD_HPT`
- `AG_MOD_LPT`
- `AG_MOD_EXH`

Each module holds sibling `AG_ROT_*` (rotor) and `AG_STA_*` (stator) groups. Rotors carry `ag_spool` (LP or HP) and spin about +X.

Sensor anchors:

| Anchor | Parent module | Station |
|---|---|---|
| `AG_HOT_SENSOR_3`, `AG_HOT_SENSOR_11` | `AG_MOD_HPC` | HPC outlet, station 3 |
| `AG_HOT_SENSOR_4` | `AG_MOD_LPT` | LPT outlet, station 5 |

The anchors are children of their modules, so they stay attached in the assembled, exploded and isolated configurations. Phase 1A had parked the S3/S11 anchors on the combustor; they were re-parented once the full HPC existed.

## Rendering budget

| Item | Target | Delivered |
|---|---|---|
| Scene triangles | ≤ ~650,000 | 626,960 rendered (624,224 engine + markers + particles) |
| Draw calls | ≤ 200 | 98 (x-ray stays ≤ 200, verified by test) |
| Principal GLB | ~8 MB | 8.19 MB |
| Initial 3D payload | ~9 MB | 8.32 MB (GLB + 0.13 MB HDR), loaded lazily on the 3D views only |
| JavaScript | — | 281 kB main + 688 kB 3D chunk (minified, 87 kB + 175 kB gzip) |
