# AEROGUARD Engine Intelligence Studio

An interactive application for the AEROGUARD Modern Regression project. It predicts the remaining useful life (RUL) of NASA C-MAPSS FD001 turbofan engines with three linear regressions, and explains the predictions through an interactive 3D engine, recorded telemetry and the regression evidence.

The application runs entirely locally: no network, fonts, API keys or external services.

## Run it from a fresh clone

Requires Node.js 24 or later (the data tests run TypeScript directly with `node --test`) and npm.

```sh
git clone https://github.com/xBebo/AEROGUARD.git
cd AEROGUARD
git checkout feature/aeroguard-cinematic-studio
cd studio
npm ci                     # installs into studio/node_modules
npm run build              # copies ../explorer_data, type-checks, builds dist/
npm run preview            # http://127.0.0.1:5181/
```

The app reads two things from the repository root, so run it inside a full clone: the canonical exports in `../explorer_data/` and the shared parser in `../web/lib/fleet.ts`. Everything else it needs at runtime (CSV evidence, the GLB engine, the HDR environment) is committed under `studio/public/`.

To develop with hot reload, run `npm run dev` and open http://127.0.0.1:5180/.

Every route can be opened directly:
- `#/home`
- `#/studio`
- `#/telemetry`
- `#/regression`
- `#/fleet`
- `#/method`
- `#/present` (add `?slide=N` to jump to a slide)

## Checks

```powershell
npm run typecheck          # TypeScript, strict
npm run lint               # ESLint (typescript-eslint, react-hooks)
npm test                   # data-integrity tests against the real files (node --test); run `npm run data:sync` or `npm run build` first on a fresh clone
npx playwright test        # 22 end-to-end tests on the production build (starts `npm run preview`)
npm run protect:check      # repository protection against the Phase 0 baseline
```

Playwright needs a Chromium build: run `npx playwright install chromium` once, or point `PLAYWRIGHT_BROWSERS_PATH` at an existing browser folder. The tests launch Chromium with GPU flags (`--use-angle=d3d11`), so they are tuned for Windows with a GPU.

### Verification status of this commit

Results from the latest runs before publication; the suite was not re-run when the commit was made:
- Data-integrity tests: 7/7 passed.
- Type checking, lint and production build: passed.
- Playwright end-to-end: 21/22 passed in the full suite. The one failure was the performance test; it passed when re-run on its own without competing browser or GPU work.

## Data

| Folder | Contents | Produced by |
|---|---|---|
| `public/data/canonical/` | Byte-identical copies of `../explorer_data/*.csv`, plus their SHA-256 | `npm run data:sync` (runs before `dev` and `build`) |
| `public/data/derived/` | Coefficients, R², CR1 inference, Wald test, VIF, training means, CV checkpoints | Committed. Regenerate with `scripts/data/export_model_evidence.R` (see below) |

Regenerating the derived evidence is optional; the committed CSVs are what the app uses. `npm run data:evidence` calls R at the original workstation's path (`D:\Tools\R\bin\Rscript.exe`); elsewhere, run from the repository root:

```sh
Rscript --vanilla studio/scripts/data/export_model_evidence.R
```

The R script sources the project's own `fd001_final_evaluation.R`, `fd001_inference.R` and `fd001_cross_validation.R` read-only, and writes only into `studio/`. When the app loads, it rejects the evidence unless:
- the R coefficients reproduce all 39,288 canonical predictions (largest difference < 1e-9 cycles), and
- the CV checkpoints reproduce the canonical CV scores.

## 3D asset

`public/engine/aeroguard-engine.glb` is 8.19 MB: 624,224 triangles, Meshopt-compressed, with 132 semantic nodes. To rebuild it:

```powershell
npm run asset:production   # Blender 5.2.5 headless build (registered with the storage guard) + simplify/compress
```

Rebuilding is optional and Windows-only; the committed GLB is what the app uses. Set `AG_BLENDER` to your `blender.exe` (the default is the original workstation's `D:\Tools\Blender\...` path); `scripts/assets/run_blender.py` also sends Blender's TEMP to `D:\Temp`.

The pipeline has two parts:
- Generators: `assets/blender/build_production.py` and `assets/blender/ag_engine/core_modules.py`, which build LPC, HPC stages 1–2 and 4–9, HPT, LPT and the exhaust around the Phase 1A fan, HPC stage 3 and combustor.
- Optimisation: `scripts/assets/compress-production.mjs`.

## Documentation

All in `docs/app/`:
- [Architecture](docs/app/ARCHITECTURE.md)
- [Scientific methodology](docs/app/METHODOLOGY.md)
- [Professor demonstration guide](docs/app/DEMO-GUIDE.md)
- [Delivery report](docs/app/DELIVERY-REPORT.md): feature inventory, tests, performance, limitations, protection
- Screenshots: `docs/app/screenshots/`

The Phase 1A look-development bench (`npm run bench`) and its review package are kept unchanged.
