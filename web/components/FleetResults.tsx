import { useMemo, useState, type RefObject } from "react";
import { MODELS, closestCounts, modelLabel, type Engine, type ScoreRow } from "@/lib/fleet";

type Cohort = "all_test_endpoints" | "actual_rul_50_or_less" | "training_cv_pooled";
const METRICS = [
  { key: "MAE", name: "MAE", definition: "Mean absolute error: the typical miss in cycles, ignoring direction. Lower is better." },
  { key: "RMSE", name: "RMSE", definition: "Root mean squared error: like MAE, but large misses count more. Lower is better." },
  { key: "bias", name: "Signed bias", definition: "Mean of prediction minus actual. Positive means the model said more life remained than really did." },
] as const;
const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(2)}`;

interface Props {
  engines: Engine[];
  test: ScoreRow[];
  cv: ScoreRow[];
  headingRef: RefObject<HTMLHeadingElement | null>;
}

export function FleetResults({ engines, test, cv, headingRef }: Props) {
  const [cohort, setCohort] = useState<Cohort>("all_test_endpoints");
  const rows = [...test, ...cv];
  const pick = (scope: Cohort, model: string) => rows.find((r) => r.scope === scope && r.model === model)!;
  const engineCount = (scope: Cohort) => pick(scope, "expanded").engines;
  const official = cohort !== "training_cv_pooled";
  const scores = MODELS.map((m) => pick(cohort, m.key));
  const errorMax = Math.max(...scores.map((s) => s.RMSE));
  const biasMax = Math.max(...scores.map((s) => Math.abs(s.bias)));
  const nearFailure = cohort === "actual_rul_50_or_less";

  const counts = useMemo(
    () => ({
      all_test_endpoints: closestCounts(engines),
      actual_rul_50_or_less: closestCounts(engines, (e) => e.actualRul <= 50),
    }),
    [engines],
  );
  const closest = official ? counts[cohort] : null;

  const age = pick(cohort, "age");
  const expanded = pick(cohort, "expanded");
  const cvTerms = cv[0]?.expandedTerms ?? null;
  const options: { key: Cohort; label: string; badge: string }[] = [
    { key: "all_test_endpoints", label: `All ${engineCount("all_test_endpoints")} test engines`, badge: "Official test" },
    { key: "actual_rul_50_or_less", label: `Actual RUL ≤ 50 cycles (${engineCount("actual_rul_50_or_less")} engines)`, badge: "Official test" },
    { key: "training_cv_pooled", label: `${engineCount("training_cv_pooled")} training engines`, badge: "Training CV" },
  ];

  return (
    <section id="fleet" className="fleet" aria-labelledby="fleet-title">
      <div className="fleet-head">
        <p className="eyebrow">Fleet evidence</p>
        <h2 id="fleet-title" ref={headingRef} tabIndex={-1}>How did the models perform across all engines?</h2>
      </div>

      <fieldset className="segmented cohort-pick">
        <legend>Cohort</legend>
        {options.map((o) => (
          <label key={o.key}>
            <input type="radio" name="cohort" value={o.key} checked={cohort === o.key} onChange={() => setCohort(o.key)} />
            <span>
              <small>{o.badge}</small>
              {o.label}
            </span>
          </label>
        ))}
      </fieldset>

      <div className={`source-badge ${official ? "is-official" : "is-cv"}`}>
        <strong>{official ? "Official test set" : "Training cross-validation"}</strong>
        <span>
          {official
            ? "One scored observation per engine: its last recorded cycle, compared with the official RUL. Predictions bounded at zero, as in R."
            : "Grouped 5-fold CV on run-to-failure training engines, one held-out checkpoint each. This is not the official test, and the R script applies no zero bound here."}
        </span>
      </div>

      <div className="metrics">
        {METRICS.map((metric) => (
          <div key={metric.key} className="metric">
            <h3>{metric.name}<span className="unit"> cycles</span></h3>
            <p className="metric-def">{metric.definition}</p>
            <dl className="bars">
              {scores.map((s) => {
                const value = s[metric.key];
                const width = metric.key === "bias" ? Math.abs(value) / biasMax : value / errorMax;
                return (
                  <div key={s.model} className={`bar-row model-${s.model}`}>
                    <dt>
                      <span className={`mark mark-${s.model}`} aria-hidden="true" />
                      {modelLabel(s.model)}
                    </dt>
                    <dd>
                      <span className="bar-track" aria-hidden="true">
                        <span className="bar" style={{ width: `${width * 100}%` }} />
                      </span>
                      <span className="num">{metric.key === "bias" ? signed(value) : value.toFixed(2)}</span>
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>
        ))}
      </div>

      <div className="findings">
        <p>
          <strong>Overall.</strong> In this cohort the expanded model’s MAE is <span className="num">{expanded.MAE.toFixed(2)}</span> cycles, against{" "}
          <span className="num">{age.MAE.toFixed(2)}</span> for age alone. That is {(age.MAE - expanded.MAE).toFixed(2)} cycles lower on average.
        </p>
        {nearFailure ? (
          <p>
            <strong>Limitation.</strong> Close to failure, the expanded model’s signed bias is <span className="num">{signed(expanded.bias)}</span> cycles across{" "}
            {expanded.engines} engines. On average it said about {Math.round(expanded.bias)} more cycles remained than actually did. That is
            the optimistic direction, and it shows up where remaining life is shortest.
          </p>
        ) : (
          <p>
            <strong>Limitation.</strong>{" "}
            {scores.every((s) => s.bias > 0)
              ? "All three models have positive bias, so on average they overestimate remaining life."
              : "Signed bias shows whether a model tends to over- or underestimate."}{" "}
            {official ? "Switch to" : "On the official test, see"}{" "}
            <em>Actual RUL ≤ 50</em> to see how large that gets for engines near the end of their life.
          </p>
        )}
        {!official && cvTerms && (
          <p>
            <strong>Model selection.</strong> In CV, the expanded model’s two extra sensors were re-chosen inside each fold.{" "}
            {cvTerms.includes("|") ? `Folds chose: ${cvTerms}.` : `Every fold chose ${cvTerms.replace(/sensor_/g, "Sensor ")}.`}
          </p>
        )}
      </div>

      {closest && (
        <div className="closest-counts">
          <h3>Closest model at each engine’s endpoint</h3>
          <p className="metric-def">Count of engines where each model had the smallest absolute error, compared at full precision.</p>
          <ul>
            {MODELS.map((m) => (
              <li key={m.key} className={`model-${m.key}`}>
                <span className={`mark mark-${m.key}`} aria-hidden="true" />
                {m.label} <span className="num">{closest.sole[m.key]}</span>
              </li>
            ))}
            <li>
              Ties <span className="num">{closest.ties}</span>
            </li>
          </ul>
          <p className="hint">Total {closest.engines} engines. Even the best model is not closest for every engine.</p>
        </div>
      )}
    </section>
  );
}
