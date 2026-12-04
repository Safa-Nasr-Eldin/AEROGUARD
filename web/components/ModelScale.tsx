import { useMemo } from "react";
import {
  MODELS, cycles1, describeClosest, describeError, endpointOutcome, sensorVerdict, type Engine,
} from "@/lib/fleet";

interface Props {
  engine: Engine;
  cycleIndex: number;
  revealed: boolean;
  onReveal: () => void;
  onFleet: () => void;
}

export function ModelScale({ engine, cycleIndex, revealed, onReveal, onFleet }: Props) {
  const record = engine.cycles[cycleIndex]!;
  const last = engine.cycles.length - 1;
  const atEnd = cycleIndex === last;
  // Truth exists only at the official endpoint; never derived for earlier cycles.
  const outcome = atEnd && revealed ? endpointOutcome(engine) : null;

  // One scale per engine so the dots move during replay instead of the axis.
  const { max, ticks } = useMemo(() => {
    const top = Math.max(engine.actualRul, ...engine.cycles.flatMap((c) => MODELS.map((m) => c.predictions[m.key])));
    const step = top <= 100 ? 25 : 50;
    const max = Math.max(step * 2, Math.ceil(top / step) * step);
    return { max, ticks: Array.from({ length: max / step + 1 }, (_, i) => i * step) };
  }, [engine]);
  const pct = (v: number) => `${(v / max) * 100}%`;

  return (
    <section className="estimates" aria-labelledby="estimates-title">
      <div className="panel-head">
        <h2 id="estimates-title">Estimated remaining life</h2>
        <p>At cycle {record.cycle}, in remaining operating cycles. Point estimates, not failure probabilities.</p>
      </div>

      <div className="scale" role="group" aria-label={`Model estimates at cycle ${record.cycle}`}>
        <div className="scale-row scale-axis" aria-hidden="true">
          <span />
          <div className="scale-track">
            {ticks.map((t) => (
              <span key={t} className="scale-tick" style={{ left: pct(t) }}>{t}</span>
            ))}
            {outcome && (
              <span className="truth-label" style={{ left: pct(outcome.actual) }}>Actual {outcome.actual}</span>
            )}
          </div>
          <span />
        </div>
        {MODELS.map((m) => {
          const value = record.predictions[m.key];
          const error = outcome?.errors[m.key];
          const closest = outcome?.closest.includes(m.key);
          return (
            <div key={m.key} className={`scale-row model-${m.key}${closest ? " is-closest" : ""}`}>
              <div className="scale-label">
                <span className={`mark mark-${m.key}`} aria-hidden="true" />
                <span>
                  <strong>{m.label}</strong>
                  <small>{m.formula}</small>
                </span>
              </div>
              <div className="scale-track" aria-hidden="true">
                <span className="scale-rail" />
                {outcome && error !== undefined && (
                  <>
                    <span className="scale-error" style={{ left: pct(Math.min(value, outcome.actual)), width: pct(Math.abs(error)) }} />
                    <span className="scale-truth" style={{ left: pct(outcome.actual) }} />
                  </>
                )}
                <span className={`dot dot-${m.key}`} style={{ left: pct(value) }} />
              </div>
              <div className="scale-value">
                <span className="num">{cycles1(value)}</span> <span className="unit">cycles</span>
                {error !== undefined && (
                  <small className="scale-verdict">
                    {closest && <span className="closest-tag">Closest</span>} {describeError(error)}
                  </small>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="reveal" aria-live="polite">
        {!outcome ? (
          <>
            <button type="button" className="btn btn-reveal" disabled={!atEnd} onClick={onReveal} aria-describedby="reveal-hint">
              Reveal actual RUL
            </button>
            <p id="reveal-hint" className="hint">
              {atEnd
                ? `Cycle ${record.cycle} is the last recorded cycle. The official remaining life is known here.`
                : `Available at the final observed cycle (${last + 1}). The official RUL is published only for that cycle.`}
            </p>
          </>
        ) : (
          <div className="outcome">
            <p className="outcome-truth">
              Engine {engine.id} actually had <strong className="num">{outcome.actual}</strong> cycles left after cycle {record.cycle}.
            </p>
            <p className="outcome-closest">{describeClosest(outcome)}.</p>
            <p className="outcome-question">
              Did adding sensors help this engine? <strong>{sensorVerdict(outcome).answer}.</strong> {sensorVerdict(outcome).detail}
            </p>
            <button type="button" className="btn btn-fleet" onClick={onFleet}>
              How did the models perform across all engines? <span aria-hidden="true">↓</span>
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
