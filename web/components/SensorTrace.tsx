import { useMemo, useState } from "react";
import { MODELS, SENSORS, cycles1, type Engine, type SensorKey } from "@/lib/fleet";

const VW = 1000;
const VH = 300;

interface Props {
  engine: Engine;
  cycleIndex: number;
  sensor: SensorKey;
}

export function SensorTrace({ engine, cycleIndex, sensor }: Props) {
  const [tableOpen, setTableOpen] = useState(false);
  const label = SENSORS.find((s) => s.key === sensor)!.label;
  const n = engine.cycles.length;

  // Fixed per engine and sensor: the axes never rescale while the replay advances.
  const scale = useMemo(() => {
    const values = engine.cycles.map((c) => c.sensors[sensor]);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const pad = (max - min || 1) * 0.08;
    return { values, lo: min - pad, hi: max + pad };
  }, [engine, sensor]);

  const x = (i: number) => (n === 1 ? VW / 2 : (i / (n - 1)) * VW);
  const y = (v: number) => VH - ((v - scale.lo) / (scale.hi - scale.lo)) * VH;
  const observed = scale.values.slice(0, cycleIndex + 1);
  const path = observed.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  const current = observed[observed.length - 1]!;
  const seenMin = Math.min(...observed);
  const seenMax = Math.max(...observed);
  const record = engine.cycles[cycleIndex]!;

  return (
    <div className="trace">
      <p className="trace-readout" aria-live="off">
        <span className="trace-readout-label">{label} at cycle {record.cycle}</span>
        <span className="trace-readout-value">{current.toFixed(2)}</span>
      </p>
      <p className="trace-range">
        Observed so far ({observed.length} of {n} cycles): {seenMin.toFixed(2)} to {seenMax.toFixed(2)}. Raw sensor value; units not stated in the dataset readme.
      </p>
      <div className="trace-plot">
        <span className="trace-y trace-y-top">{scale.hi.toFixed(2)}</span>
        <span className="trace-y trace-y-bottom">{scale.lo.toFixed(2)}</span>
        <svg viewBox={`0 0 ${VW} ${VH}`} preserveAspectRatio="none" aria-hidden="true">
          {[0.25, 0.5, 0.75].map((t) => (
            <line key={t} className="trace-grid" x1={0} x2={VW} y1={VH * t} y2={VH * t} vectorEffect="non-scaling-stroke" />
          ))}
          <line className="trace-cursor" x1={x(cycleIndex)} x2={x(cycleIndex)} y1={0} y2={VH} vectorEffect="non-scaling-stroke" />
          <path className="trace-line" d={path} vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="trace-dot" style={{ left: `${(x(cycleIndex) / VW) * 100}%`, top: `${(y(current) / VH) * 100}%` }} />
      </div>
      <div className="trace-x" aria-hidden="true">
        <span>Cycle 1</span>
        <span>Recorded cycle</span>
        <span>{n}</span>
      </div>
      <details className="values" onToggle={(e) => setTableOpen(e.currentTarget.open)}>
        <summary>Show observed values as a table ({observed.length} cycles)</summary>
        {tableOpen && (
          <div className="values-scroll">
            <table>
              <caption className="sr-only">{label} and model estimates for Engine {engine.id}, cycles 1 to {record.cycle}</caption>
              <thead>
                <tr>
                  <th scope="col">Cycle</th>
                  <th scope="col">{label}</th>
                  {MODELS.map((m) => <th key={m.key} scope="col">{m.label}, cycles</th>)}
                </tr>
              </thead>
              <tbody>
                {engine.cycles.slice(0, cycleIndex + 1).map((c) => (
                  <tr key={c.cycle}>
                    <th scope="row">{c.cycle}</th>
                    <td>{c.sensors[sensor].toFixed(2)}</td>
                    {MODELS.map((m) => <td key={m.key}>{cycles1(c.predictions[m.key])}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </details>
    </div>
  );
}
