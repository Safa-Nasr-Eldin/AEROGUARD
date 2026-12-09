import { useMemo, useState } from "react";
import { MetricBars, Scatter } from "../charts";
import { Contributions, ModelSwitch } from "../components";
import {
  MODELS, MODEL_TERMS, TERM_LABEL, closestCounts, endpointOutcome, fmt, inputs, modelLabel, pValue, score, signed,
  type ModelKey, type ScoreRow, type SensorKey, type Term,
} from "../data";
import { ACTUAL_COLOR, MODEL_COLOR, SENSOR_COLOR, useApp } from "../state";

type Inspect = "intercept" | Term;
const termColor = (t: Inspect) => (t === "intercept" || t === "cycle" ? "var(--bone)" : SENSOR_COLOR[t as SensorKey]);
const minus = (s: string) => s.replace(/^-/, "−");

/** Interactive equation: every term is inspectable; the panel shows its exact evidence. */
function EquationLab() {
  const { ev, state, dispatch, engine } = useApp();
  const m = state.model;
  const c = ev.coefficients[m];
  const [pick, setPick] = useState<Inspect>("sensor_3");
  const terms = MODEL_TERMS[m];
  const t: Inspect = pick === "intercept" || terms.includes(pick) ? pick : "cycle";
  const x = inputs(engine, state.cycle);
  const inf = m === "expanded" ? ev.inference.find((r) => (t === "intercept" ? r.term === "(Intercept)" : r.term === t)) : undefined;
  const b = t === "intercept" ? c.intercept : c.slopes[t]!;
  const tr = t === "intercept" ? null : ev.training[t];
  const choose = (k: Inspect) => { setPick(k); if (k !== "intercept" && k !== "cycle") dispatch({ type: "sensor", sensor: k }); };
  // CI drawn on its own axis, with zero marked when it is in view.
  const ci = inf && (() => {
    const lo = Math.min(inf.lower, 0, inf.estimate), hi = Math.max(inf.upper, 0, inf.estimate), pad = (hi - lo || 1) * 0.12;
    const at = (v: number) => `${((v - (lo - pad)) / (hi - lo + 2 * pad)) * 100}%`;
    return { at, zeroIn: 0 >= lo && 0 <= hi };
  })();
  return (
    <section className="eq-lab" aria-label="Equation inspector" style={{ ["--model" as string]: MODEL_COLOR[m], ["--term" as string]: termColor(t) }}>
      <div className="lab-eq" role="radiogroup" aria-label={`${modelLabel(m)} terms`}>
        <span className="lab-lhs">RUL̂</span><span className="lab-op">=</span>
        <button role="radio" aria-checked={t === "intercept"} className="lab-term" style={{ ["--c" as string]: termColor("intercept") }} onClick={() => choose("intercept")}>
          <b>{fmt(c.intercept, 3)}</b><small>intercept</small></button>
        {terms.map((k) => {
          const v = c.slopes[k]!;
          return (
            <span key={k} className="lab-group">
              <span className="lab-op">{v < 0 ? "−" : "+"}</span>
              <button role="radio" aria-checked={t === k} className="lab-term" style={{ ["--c" as string]: termColor(k) }} onClick={() => choose(k)}>
                <b>{fmt(Math.abs(v), 4)}<i> · {TERM_LABEL[k]}</i></b><small>{k === "cycle" ? `now ${x.cycle}` : `now ${x[k].toFixed(2)}`}</small></button>
            </span>
          );
        })}
      </div>
      <div key={`${m}-${t}`} className="lab-inspect">
        <header>
          <h3>{t === "intercept" ? "Intercept" : TERM_LABEL[t]}</h3>
          <span>{modelLabel(m)} · engine {engine.id}, cycle {x.cycle}</span>
        </header>
        <dl className="lab-figs">
          <div><dt>Estimate</dt><dd>{minus(b.toPrecision(6))}</dd></div>
          {inf && <><div><dt>CR1 standard error</dt><dd>{inf.se.toPrecision(4)}</dd></div>
            <div><dt>p ({inf.df} df)</dt><dd>{pValue(inf.p)}</dd></div>
            {t !== "intercept" && <div><dt>VIF</dt><dd>{ev.vif[t].toFixed(2)}</dd></div>}</>}
          {tr && <><div><dt>Training mean ± sd</dt><dd>{fmt(tr.mean, 2)} <small>± {fmt(tr.sd, 2)}</small></dd></div>
            <div><dt>Current input</dt><dd>{t === "cycle" ? x.cycle : x[t as SensorKey].toFixed(2)}</dd></div>
            <div className="em"><dt>Contribution now, b × (x − x̄)</dt><dd>{signed(b * (x[t as Term] - tr.mean), 1)} <small>cycles</small></dd></div>
            <div><dt>Effect of a one-sd change</dt><dd>{signed(b * tr.sd, 1)} <small>cycles</small></dd></div></>}
        </dl>
        {ci && inf && (
          <figure className="ci" aria-label={`95% confidence interval for the coefficient: ${inf.lower.toPrecision(4)} to ${inf.upper.toPrecision(4)}`}>
            <div className="ci-axis">
              {ci.zeroIn && <span className="ci-zero" style={{ left: ci.at(0) }}><i>0</i></span>}
              <span className="ci-bar" style={{ left: ci.at(inf.lower), width: `calc(${ci.at(inf.upper)} - ${ci.at(inf.lower)})` }} />
              <span className="ci-est" style={{ left: ci.at(inf.estimate) }} />
            </div>
            <figcaption>95% confidence interval for the coefficient, engine-clustered: {minus(inf.lower.toPrecision(4))} to {minus(inf.upper.toPrecision(4))}. It describes uncertainty in b, not in any single prediction; the project estimated no prediction intervals.</figcaption>
          </figure>
        )}
        <p className="lab-note">
          {t === "intercept"
            ? "The predicted RUL when every input is zero. Zero is far outside the recorded readings, so the intercept is not interpretable alone; centred on the training means, the same model starts from the average training RUL instead."
            : m !== "expanded"
              ? "Engine-clustered inference was computed for the expanded model only, so no standard error or interval is shown for this model."
              : "The one-sd effect puts each input on the scale of its own variation. Raw coefficients are not comparable across inputs: the readings have different units and spreads, and moderate collinearity (VIF) means the terms are not independent."}
        </p>
      </div>
    </section>
  );
}

const SCOPES: { scope: ScoreRow["scope"]; label: string; detail: string }[] = [
  { scope: "all_test_endpoints", label: "Official test endpoints", detail: "100 test engines, one prediction each at its last recorded cycle, scored against RUL_FD001.txt." },
  { scope: "actual_rul_50_or_less", label: "Near failure (actual RUL ≤ 50)", detail: "The 33 test engines whose official RUL is 50 cycles or less: the subset where a maintenance decision matters most." },
  { scope: "training_cv_pooled", label: "Grouped 5-fold cross-validation", detail: "Training engines only. Whole engines held out per fold (20 per fold), one random pre-failure checkpoint per engine, unfloored predictions." },
];

export function Equation({ model }: { model: ModelKey }) {
  const { ev } = useApp();
  const c = ev.coefficients[model];
  return (
    <p className="equation" aria-label={`${modelLabel(model)} fitted equation`}>
      <span className="lhs">RUL̂</span> = <span>{fmt(c.intercept, 3)}</span>
      {MODEL_TERMS[model].map((t) => {
        const b = c.slopes[t]!;
        return <span key={t}> {b < 0 ? "−" : "+"} {fmt(Math.abs(b), 4)}·<i>{TERM_LABEL[t]}</i></span>;
      })}
    </p>
  );
}

export function ScoreTable({ highlight }: { highlight?: ModelKey }) {
  const { ev } = useApp();
  return (
    <table className="scores grouped">
      <caption>Prediction error in cycles (error = prediction − actual)</caption>
      <thead><tr><th scope="col">Scope</th><th scope="col">Model</th><th scope="col">n</th><th scope="col">MAE</th><th scope="col">RMSE</th><th scope="col">Bias</th></tr></thead>
      <tbody>
        {SCOPES.map(({ scope, label }) => MODELS.map((m, i) => {
          const r = score(scope === "training_cv_pooled" ? ev.cvScores : ev.testScores, scope, m.key);
          return (
            <tr key={scope + m.key} className={`${i === 0 ? "group-start" : ""} ${m.key === highlight ? "hl" : ""}`}>
              {i === 0 && <th scope="rowgroup" rowSpan={3}>{label}</th>}
              <td><span className="swatch" style={{ background: MODEL_COLOR[m.key] }} />{m.label}</td>
              <td>{r.engines}</td><td>{r.MAE.toFixed(2)}</td><td>{r.RMSE.toFixed(2)}</td><td>{signed(r.bias, 2)}</td>
            </tr>
          );
        }))}
      </tbody>
    </table>
  );
}

export function Regression() {
  const { ev, state, dispatch, go } = useApp();
  const [scope, setScope] = useState<ScoreRow["scope"]>("all_test_endpoints");
  const [plot, setPlot] = useState<"endpoint" | "residual" | "cv">("endpoint");
  const rows = scope === "training_cv_pooled" ? ev.cvScores : ev.testScores;
  const maxMetric = Math.max(...rows.filter((r) => r.scope === scope).map((r) => r.RMSE));
  const counts = useMemo(() => closestCounts(ev.engines), [ev.engines]);
  const m = state.model;
  const points = useMemo(() => {
    if (plot === "cv") return ev.cv.map((r) => ({ id: r.engine, x: r.actual, y: r.actual + r.errors[m], color: MODEL_COLOR[m], title: `Training engine ${r.engine} (fold ${r.fold}), checkpoint cycle ${r.cycle}: actual ${r.actual}, predicted ${fmt(r.actual + r.errors[m], 1)}` }));
    return ev.engines.map((e) => {
      const o = endpointOutcome(e);
      const pred = e.cycles[e.cycles.length - 1]!.predictions[m];
      return { id: e.id, x: o.actual, y: plot === "endpoint" ? pred : o.errors[m], color: o.actual <= 50 ? ACTUAL_COLOR : MODEL_COLOR[m],
        title: `Test engine ${e.id}: actual ${o.actual}, predicted ${fmt(pred, 1)}, error ${signed(o.errors[m], 1)}` };
    });
  }, [ev, m, plot]);
  const sameFolds = !(ev.cvScores[0]?.expandedTerms ?? "|").includes("|");
  const allNegative = Object.values(ev.coefficients.expanded.slopes).every((b) => b < 0);
  const t = (k: ScoreRow["scope"], key: ModelKey) => score(k === "training_cv_pooled" ? ev.cvScores : ev.testScores, k, key);

  return (
    <div className="page regression">
      <header className="page-head">
        <h1>Regression analysis</h1>
        <p>Three ordinary least squares models predict remaining useful life (RUL) in operating cycles. Each adds sensor information to the one before, and each is scored on data it never saw.</p>
      </header>

      <div className="lab-wrap">
        <div className="lab-head"><h2>The equation, term by term</h2><ModelSwitch compact /></div>
        <EquationLab />
        <div className="lab-decomp">
          <h3>Training-mean decomposition of the current prediction</h3>
          <Contributions />
        </div>
      </div>

      <section className="variables">
        <div>
          <h2>Dependent variable</h2>
          <p><b>RUL</b>: cycles remaining until failure. In training it is the engine's final cycle minus the current cycle, so it reaches 0 at failure. In the test set the official RUL is known only at each engine's last recorded cycle.</p>
        </div>
        <div>
          <h2>Independent variables</h2>
          <ul>
            <li><b>Cycle</b>: the engine's age in operating cycles since its record began.</li>
            <li><b>Sensor 3, Sensor 11, Sensor 4</b>: recorded sensor values at that cycle, units not stated in the dataset. The age + Sensor 3 model is the starting point; the expanded model adds two sensors by forward selection on training RSS{sameFolds ? ", and every cross-validation fold selected the same pair, Sensors 11 and 4" : ""}.</li>
          </ul>
        </div>
      </section>

      <section className="models">
        <h2>Fitted models</h2>
        <p className="lede">Fitted with R <code>lm()</code> on all {ev.fit.age.n.toLocaleString("en-US")} training rows from {ev.fit.age.engines} engines. Predictions are floored at zero before scoring, a physical bound fixed before evaluation.</p>
        <div className="model-grid">
          {MODELS.map((mm) => (
            <article key={mm.key} className={`model-card ${mm.key === m ? "active" : ""}`} style={{ ["--model" as string]: MODEL_COLOR[mm.key], ["--r2" as string]: ev.fit[mm.key].r2 }}>
              <span className="r2-col" aria-hidden="true"><span /></span>
              <header><h3>{mm.label}</h3><button className="btn small" onClick={() => dispatch({ type: "model", model: mm.key })} aria-pressed={mm.key === m}>{mm.key === m ? "Selected" : "Select"}</button></header>
              <Equation model={mm.key} />
              <dl>
                <div><dt>R²</dt><dd>{ev.fit[mm.key].r2.toFixed(3)}</dd></div>
                <div><dt>Adjusted R²</dt><dd>{ev.fit[mm.key].adjR2.toFixed(3)}</dd></div>
                <div><dt>Test RMSE</dt><dd>{t("all_test_endpoints", mm.key).RMSE.toFixed(2)}</dd></div>
              </dl>
            </article>
          ))}
        </div>
      </section>

      <section className="inference">
        <h2>Inference for the expanded model</h2>
        <p className="lede">Cycles from one engine are correlated, so ordinary standard errors would be too small. The project's <code>fd001_inference.R</code> uses cluster-robust (CR1) standard errors clustered by engine, with t-tests on {ev.inference[0]?.df} degrees of freedom.</p>
        <div className="inference-grid">
          <table className="scores">
            <thead><tr><th scope="col">Term</th><th scope="col">Estimate</th><th scope="col">CR1 SE</th><th scope="col">95% CI</th><th scope="col">p</th><th scope="col">VIF</th></tr></thead>
            <tbody>
              {ev.inference.map((r) => (
                <tr key={r.term}>
                  <th scope="row">{r.term === "(Intercept)" ? "Intercept" : TERM_LABEL[r.term as keyof typeof TERM_LABEL]}</th>
                  <td>{r.estimate.toPrecision(5)}</td><td>{r.se.toPrecision(4)}</td>
                  <td>{r.lower.toPrecision(4)} to {r.upper.toPrecision(4)}</td><td>{pValue(r.p)}</td>
                  <td>{r.term in ev.vif ? ev.vif[r.term as keyof typeof ev.vif].toFixed(2) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="callout">
            <b>Joint Wald test: all three sensor coefficients are zero, given cycle</b>
            <p>F = {ev.wald.F.toFixed(2)} on {ev.wald.df1} and {ev.wald.df2} df, p {pValue(ev.wald.p)}.</p>
            <p className="note">{allNegative && "Every slope is negative: holding the other inputs fixed, a higher value goes with less predicted remaining life. "}VIFs below 4 indicate moderate collinearity, so the individual coefficients are interpretable but not independent of each other.</p>
          </div>
        </div>
      </section>

      <section className="evaluation">
        <h2>Evaluation</h2>
        <div className="seg" role="radiogroup" aria-label="Evaluation scope">
          {SCOPES.map((s) => <button key={s.scope} role="radio" aria-checked={scope === s.scope} onClick={() => setScope(s.scope)}>{s.label}</button>)}
        </div>
        <p className="lede">{SCOPES.find((s) => s.scope === scope)?.detail}</p>
        <div className="eval-grid">
          {(["MAE", "RMSE"] as const).map((k) => (
            <div key={k}><h3>{k === "MAE" ? "Mean absolute error" : "Root mean squared error"}</h3>
              <MetricBars max={maxMetric} rows={MODELS.map((mm) => ({ label: mm.label, value: t(scope, mm.key)[k], color: MODEL_COLOR[mm.key] }))} /></div>
          ))}
          <div><h3>Bias (mean signed error)</h3>
            <MetricBars max={maxMetric} rows={MODELS.map((mm) => ({ label: mm.label, value: t(scope, mm.key).bias, color: MODEL_COLOR[mm.key] }))} />
            <p className="note">All biases are positive: every model overestimates remaining life on average, the less safe direction.</p></div>
        </div>
        <details className="full-table"><summary>All scores in one table</summary><ScoreTable highlight={m} /></details>
      </section>

      <section className="plots">
        <h2>Predicted against actual</h2>
        <div className="plot-controls">
          <div className="seg" role="radiogroup" aria-label="Plot">
            <button role="radio" aria-checked={plot === "endpoint"} onClick={() => setPlot("endpoint")}>Test endpoints</button>
            <button role="radio" aria-checked={plot === "residual"} onClick={() => setPlot("residual")}>Endpoint errors</button>
            <button role="radio" aria-checked={plot === "cv"} onClick={() => setPlot("cv")}>Cross-validation checkpoints</button>
          </div>
          <ModelSwitch compact />
        </div>
        <Scatter key={plot} points={points} reference={plot === "residual" ? "zero" : "identity"} height={360}
          xLabel={plot === "cv" ? "Actual RUL at held-out checkpoint (cycles)" : "Official actual RUL (cycles)"}
          yLabel={plot === "residual" ? "Error: predicted − actual (cycles)" : "Predicted RUL (cycles)"}
          title={`${modelLabel(m)}: ${plot === "residual" ? "errors against actual RUL" : "predicted against actual RUL"}`}
          onSelect={plot === "cv" ? undefined : (id) => { dispatch({ type: "engine", id: Number(id) }); go("studio"); }} />
        <p className="note">{plot === "cv" ? "Each point is one training engine's held-out checkpoint; the fitted model never saw that engine." : <>Each point is one test engine at its last recorded cycle. Red points are the near-failure subset (actual RUL ≤ 50). Points above the line overestimate remaining life. Select a point to open that engine in the studio.</>}</p>
      </section>

      <section className="why">
        <h2>Why the expanded model performs better</h2>
        <ul className="evidence-list">
          <li><b>Lower error on every scope.</b> Official endpoint RMSE falls from {t("all_test_endpoints", "age").RMSE.toFixed(2)} (age only) to {t("all_test_endpoints", "expanded").RMSE.toFixed(2)} cycles; cross-validated RMSE from {t("training_cv_pooled", "age").RMSE.toFixed(2)} to {t("training_cv_pooled", "expanded").RMSE.toFixed(2)}.</li>
          <li><b>The largest gain is near failure.</b> For engines with actual RUL ≤ 50, MAE drops from {t("actual_rul_50_or_less", "age").MAE.toFixed(2)} to {t("actual_rul_50_or_less", "expanded").MAE.toFixed(2)} cycles and bias from {signed(t("actual_rul_50_or_less", "age").bias, 2)} to {signed(t("actual_rul_50_or_less", "expanded").bias, 2)}. Age alone cannot tell a worn engine from a healthy one of the same age; the sensors can.</li>
          <li><b>More variance explained.</b> Training R² rises from {ev.fit.age.r2.toFixed(3)} to {ev.fit.age_sensor_3.r2.toFixed(3)} to {ev.fit.expanded.r2.toFixed(3)}.</li>
          <li><b>The sensor terms are jointly significant</b> under engine-clustered inference (F = {ev.wald.F.toFixed(2)}, p {pValue(ev.wald.p)}).</li>
          <li><b>Not every engine improves.</b> At the official endpoints the expanded model was the single closest of the three for {counts.sole.expanded} engines, age + Sensor 3 for {counts.sole.age_sensor_3}, age only for {counts.sole.age}{counts.ties ? `, with ${counts.ties} ${counts.ties === 1 ? "tie" : "ties"}` : ""}.</li>
          <li><b>A shared limitation remains.</b> All three models still overestimate on average (endpoint bias about {signed(t("all_test_endpoints", "expanded").bias, 1)} cycles). One linear equation is fitted across the whole life of every engine, so it cannot represent curvature in how remaining life relates to age and the sensors.</li>
        </ul>
      </section>
    </div>
  );
}
