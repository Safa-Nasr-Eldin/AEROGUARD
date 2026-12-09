import { useEffect, useRef, useState } from "react";
import { fmt, score } from "../data";
import { useApp } from "../state";

const STEPS = ["Data", "Target", "Models", "Grouped cross-validation", "Official test evaluation", "Metrics", "Inference", "Feature contributions"];

export function Methodology() {
  const { ev } = useApp();
  const total = ev.engines.reduce((s, e) => s + e.cycles.length, 0);
  const list = useRef<HTMLOListElement>(null);
  const [step, setStep] = useState(0);
  // Scroll-linked index: the step crossing the upper third of the viewport is current.
  useEffect(() => {
    const items = [...(list.current?.children ?? [])] as HTMLElement[];
    const io = new IntersectionObserver((es) => {
      for (const e of es) if (e.isIntersecting) setStep(items.indexOf(e.target as HTMLElement));
    }, { rootMargin: "-30% 0px -60% 0px" });
    items.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  useEffect(() => { [...(list.current?.children ?? [])].forEach((el, k) => el.classList.toggle("on", k <= step)); }, [step]);
  return (
    <div className="page method">
      <header className="page-head">
        <h1>Methodology</h1>
        <p>How the numbers in this application were produced, what they mean, and where they stop.</p>
      </header>
      <div className="method-flow">
      <nav className="method-index" aria-label="Method steps">
        <span className="mi-track" aria-hidden="true"><span style={{ transform: `scaleY(${(step + 1) / STEPS.length})` }} /></span>
        <ol>{STEPS.map((t, k) => <li key={t} className={k === step ? "on" : k < step ? "done" : ""}><button onClick={() => (list.current?.children[k] as HTMLElement | undefined)?.scrollIntoView({ behavior: "smooth", block: "center" })}>{t}</button></li>)}</ol>
      </nav>
      <ol className="pipeline" ref={list}>
        <li><h2>Data</h2><p>NASA C-MAPSS FD001: simulated turbofan run-to-failure trajectories under one operating condition and one fault mode (HPC degradation), from Saxena et al. (2008). The training file has {ev.fit.age.engines} engines recorded until failure ({ev.fit.age.n.toLocaleString("en-US")} rows). The test file has {ev.engines.length} engines whose records stop before failure ({total.toLocaleString("en-US")} rows), and <code>RUL_FD001.txt</code> gives each test engine's true RUL at its last recorded cycle.</p></li>
        <li><h2>Target</h2><p>For training rows, RUL = final cycle − current cycle. Test RUL exists only at the endpoint. The application therefore never shows an actual value before an engine's last cycle, and even there only after you choose to reveal it.</p></li>
        <li><h2>Models</h2><p>Three OLS regressions fitted in R on all training rows: RUL ~ cycle; RUL ~ cycle + Sensor 3; RUL ~ cycle + Sensors 3, 11, 4. The expanded model's two extra sensors came from forward selection by training RSS. Predictions are floored at zero, a bound fixed before scoring. The models are frozen: this application does not refit or alter them.</p></li>
        <li><h2>Grouped cross-validation</h2><p>Five folds of whole training engines (20 per fold, seed 42). For each held-out engine one random pre-failure checkpoint is scored (seed 43), so no engine contributes cycles to both fitting and scoring. Sensor selection is repeated inside every fold. CV predictions are scored without the zero floor, exactly as the R script makes them.</p></li>
        <li><h2>Official test evaluation</h2><p>One prediction per test engine, at its last recorded cycle, scored against the official RUL. Scoring every cycle would reuse one label many times and over-weight long records. The near-failure subset keeps the {score(ev.testScores, "actual_rul_50_or_less", "expanded").engines} engines with official RUL ≤ 50.</p></li>
        <li><h2>Metrics</h2><p>Error = prediction − actual, in cycles. MAE averages the size of the misses; RMSE penalises large misses more; bias is the mean signed error, where positive means remaining life was overestimated.</p></li>
        <li><h2>Inference</h2><p>For the expanded model the project computes cluster-robust (CR1) standard errors clustered by engine, t-intervals on {ev.wald.df2} degrees of freedom, and a joint Wald test of the three sensor coefficients. These are the only p-values and intervals shown, and they describe the coefficients, not predictions: the application shows no prediction intervals.</p></li>
        <li><h2>Feature contributions</h2><p>For a linear model with an intercept, every prediction equals the training-mean RUL ({fmt(ev.training.rul.mean, 2)} cycles) plus, for each input, its coefficient × (value − training mean). The studio draws exactly these terms; they sum to the model's prediction before the zero floor.</p></li>
      </ol>
      </div>

      <section className="provenance">
        <h2>Evidence trail</h2>
        <table className="scores">
          <thead><tr><th scope="col">Shown in the application</th><th scope="col">Source</th></tr></thead>
          <tbody>
            <tr><td>Recorded sensors, per-cycle predictions, official endpoint RUL</td><td><code>explorer_data/fd001_test_cycles.csv</code> from <code>export_explorer_data.R</code> (byte-identical copy, SHA-256 checked by the tests)</td></tr>
            <tr><td>Official and near-failure MAE, RMSE, bias</td><td><code>explorer_data/fd001_test_scores.csv</code></td></tr>
            <tr><td>Pooled grouped-CV scores</td><td><code>explorer_data/fd001_cv_scores.csv</code> from <code>export_cv_scores.R</code></td></tr>
            <tr><td>Coefficients, R², CR1 inference, Wald test, VIF, training means, CV checkpoints</td><td><code>studio/scripts/data/export_model_evidence.R</code>, which runs the project's own <code>fd001_final_evaluation.R</code>, <code>fd001_inference.R</code> and <code>fd001_cross_validation.R</code> without changing them</td></tr>
          </tbody>
        </table>
        <p className="note">On load the application checks that the R coefficients reproduce all {(total * 3).toLocaleString("en-US")} canonical predictions (largest difference {ev.reproductionError.toExponential(1)} cycles) and that the CV checkpoints reproduce the canonical CV scores. If any check fails, it shows the failing file instead of the data.</p>
      </section>

      <section className="limits">
        <h2>Limitations</h2>
        <ul>
          <li>FD001 is simulated data with a single operating condition and fault mode. These results do not transfer to other engines or fleets without new evidence.</li>
          <li>The sensor names come from a conditional mapping. The dataset readme names the columns only “sensor measurement 1–21”; if they follow Saxena et al. Table 2, Sensor 3 is T30, Sensor 11 is Ps30 and Sensor 4 is T50. Units are not stated, so none are shown.</li>
          <li>The 3D engine is an illustrative generic two-spool turbofan, not the simulated engine's geometry. Hotspot positions illustrate stations 3 and 5; they are not sensor installation coordinates.</li>
          <li>Playback replays recorded test data. Nothing in the application is live monitoring.</li>
          <li>No failure probabilities, maintenance thresholds, prediction intervals or component-level RUL were estimated, so none are shown.</li>
          <li>All three models overestimate remaining life on average, so a decision based on them would tend to be late.</li>
        </ul>
      </section>
    </div>
  );
}
