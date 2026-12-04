# AEROGUARD web explorer

Interactive demo for the FD001 remaining-useful-life study. Pick a test engine, replay its recorded cycles, compare three R regression estimates, reveal the official RUL at the last observation, then see the fleet-wide scores.

All statistics come from R. The app reads the R exports, validates them, and displays and compares the values. It needs no network, fonts, API keys or external services at run time.

## Run (Windows PowerShell, from this `web` folder)

```powershell
npm install          # once
npm run build        # copies the R exports, then builds
npm start            # http://localhost:3000
```

For development, use `npm run dev`.

## Refresh the data after changing the R analysis

The canonical data is `../explorer_data/`. The app never edits it. `npm run data:sync` copies it into `public/data/`, and `dev` and `build` run that step automatically.

```powershell
cd ..   # project root
& "C:\Program Files\R\R-4.6.1\bin\Rscript.exe" export_explorer_data.R   # test cycles + official scores
& "C:\Program Files\R\R-4.6.1\bin\Rscript.exe" export_cv_scores.R       # training cross-validation scores
cd web
npm run data:sync    # or simply npm run build
```

## Checks

```powershell
npm test             # parser, validation and endpoint-outcome logic against the real exports
npm run typecheck
npm run lint
npm run build
```

If the CSVs are missing or malformed, the page shows an error with the failing file, line and column, plus a Retry button.
