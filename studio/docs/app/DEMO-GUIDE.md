# Demonstration guide (about 10 minutes)

## Before you start

1. In PowerShell, from `D:\Projects\AEROGUARD-Studio\studio`, run `npm run build`, then `npm run preview`.
2. Open http://127.0.0.1:5181/#/present in Chrome or Edge.
3. Press **F** for fullscreen.

No network connection is needed.

## Keys

| Key | Action |
|---|---|
| → / PageDown / Space | Next slide |
| ← / PageUp | Previous slide |
| Home / End | First or last slide |
| F | Toggle fullscreen |
| Esc | Leave the presentation |

You can also click any segment of the progress bar to jump to that slide.

## The ten slides and what to do on each

| # | Slide | Say | Do |
|---|---|---|---|
| 1 | The engineering problem | We predict how many cycles of useful life remain, from age and sensors, with OLS regression. | — |
| 2 | NASA C-MAPSS FD001 | 100 training engines run to failure; 100 test engines stop early; the official RUL is known only at the test endpoint. | Point at the spread of record lengths. |
| 3 | Interactive engine anatomy | The engine has seven modules. This geometry is illustrative. | Drag to orbit. Select a module, then use **Isolate**, **X-ray** and **Assembled/Exploded**. |
| 4 | Sensor selection | Sensors 3 and 11 sit at the HPC outlet and Sensor 4 at the LPT outlet. The mapping is conditional. | Click each sensor card; the camera flies to that station. |
| 5 | Recorded telemetry | This is a replay of the test file, not live data. | Press **Play**. Drag across any chart to scrub. |
| 6 | Regression inputs | These are the three fitted equations. Each prediction is the training mean plus a coefficient × deviation for each input. | Switch models and watch the terms change. |
| 7 | RUL prediction | The prediction updates every cycle. | Click **Last cycle**, then **Reveal the official RUL**. |
| 8 | Comparing the three models | Age alone gives every engine of the same age the same answer; the sensors separate them. | Switch models. Change the engine with ‹ ›. |
| 9 | Evaluation results | The expanded model has the lowest MAE and RMSE on official endpoints, near-failure engines and grouped CV. | Point at the table rows. |
| 10 | Conclusions and limitations | The sensors help, and their coefficients are jointly significant. Every model is biased toward overestimating. The data is simulated and the mapping is conditional. | — |

## Good engines to show

- **Engine 82:** the overview's featured near-failure engine, chosen from the data as the engine where the sensors help most.
- **Engine 24:** the default engine.
- **Fleet explorer:** sort by "Official RUL, lowest first" to pick near-failure engines.

## If asked

| Question | Where to show it |
|---|---|
| "Where are the coefficients?" | **Regression** → Fitted models and Inference |
| "Is the CV leak-free?" | **Methodology** → Grouped cross-validation: whole engines are held out per fold |
| "Are the numbers real?" | **Methodology** → Evidence trail. The app refuses to load if the R coefficients don't reproduce every canonical prediction. |
| "What if 3D fails?" | All scientific views work without WebGL. This is tested. |
