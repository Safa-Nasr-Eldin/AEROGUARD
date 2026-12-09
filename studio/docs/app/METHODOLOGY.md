# Scientific methodology

Every number in the application traces to the project's R analysis. The application does not refit, retrain or adjust any model.

## Data

The data is NASA C-MAPSS FD001, described by Saxena et al. (2008) and `Dataset/readme.txt`.

| File | Engines | Rows | What it contains |
|---|---:|---:|---|
| Training | 100 | 20,631 | Run-to-failure trajectories, one operating condition (sea level), one fault mode (HPC degradation) |
| Test | 100 | 13,096 | Trajectories that stop before failure |
| `RUL_FD001.txt` | 100 | — | The true RUL at each test engine's last recorded cycle |

## Variables

- **Dependent variable:** RUL in operating cycles.
  - In training, RUL = final cycle − current cycle.
  - In the test set it is known only at the endpoint.
- **Independent variables:**
  - cycle (age)
  - Sensor 3
  - Sensor 11
  - Sensor 4

The units of the sensors are not stated in the dataset, so none are shown. If the columns follow Saxena et al. Table 2, Sensor 3 = T30, Sensor 11 = Ps30 and Sensor 4 = T50. The readme does not confirm this, so the mapping is labelled conditional throughout.

## Models (OLS, R `lm`, all training rows; predictions floored at 0 before scoring)

| Model | Fitted equation | R² |
|---|---|---:|
| Age only | RUL̂ = 187.917 − 0.7362·cycle | 0.542 |
| Age + Sensor 3 | RUL̂ = 4843.046 − 0.5941·cycle − 2.9365·S3 | 0.590 |
| Expanded | RUL̂ = 5932.563 − 0.4546·cycle − 0.8172·S3 − 58.2949·S11 − 1.2095·S4 | 0.642 |

The expanded model's two sensors were added by forward selection on training RSS. In grouped cross-validation, every fold selected the same pair.

## Inference (expanded model; `fd001_inference.R`)

The standard errors are cluster-robust (CR1), clustered by engine, with t-tests on 99 df.
- All four slopes have p < 0.0001.
- Joint Wald test of the three sensor coefficients: F = 19.85 on (3, 99), p < 0.0001.
- VIFs (same code as `fd001_diagnostics.R`) range from 1.80 to 3.77.

These describe the coefficients. **No prediction intervals were estimated**, and none are shown.

## Evaluation (error = prediction − actual, cycles)

| Scope | n | Age only MAE / RMSE / bias | Age + S3 | Expanded |
|---|---:|---|---|---|
| Official test endpoints | 100 | 33.46 / 39.31 / +16.33 | 31.33 / 37.54 / +15.97 | **26.61 / 31.75** / +16.51 |
| Near failure (actual RUL ≤ 50) | 33 | 43.19 / 47.00 / +40.56 | 31.99 / 37.62 / +28.35 | **26.50 / 30.89 / +21.47** |
| Grouped 5-fold CV (training) | 100 | 33.76 / 43.33 / +11.44 | 31.07 / 38.66 / +9.95 | **29.51 / 35.87 / +8.39** |

How each scope is scored:
- **Official test endpoints:** one prediction per test engine, at its last recorded cycle.
- **Grouped CV:** five folds of whole training engines (seed 42), with one random pre-failure checkpoint per engine (seed 43). Sensor selection is repeated inside each fold, and predictions are unfloored, exactly as the R script makes them.

The expanded model has the lowest MAE and RMSE on every scope; this is verified by `npm test`. All biases are positive, so every model overestimates remaining life on average.

## Feature contributions

For OLS with an intercept, b₀ = ȳ − Σ bⱼ x̄ⱼ. Every prediction therefore equals:

> training-mean RUL (107.81) + Σ bⱼ (xⱼ − x̄ⱼ)

The studio draws exactly these terms. The tests check that they sum to the prediction (before the zero floor) to within 1e-7 cycles.

## Reveal semantics

The actual RUL exists only at a test engine's last recorded cycle. The application:
- shows it only there, and only after an explicit "Reveal" action
- withdraws it as soon as the cycle moves
- never shows an actual value at earlier cycles

Fleet and regression views show endpoint actuals, because they evaluate endpoints.

## Illustrative elements (clearly labelled in the UI)

- The 3D engine is a generic two-spool turbofan, not the simulated engine's geometry.
- The positions of the sensor hotspots illustrate stations 3 and 5. They are not installation coordinates.
- The intensity of the hotspot halo encodes the current reading within that engine's own recorded range.
- Airflow particles are an illustration, not CFD.
- Playback replays recorded test data. It is not live monitoring.
