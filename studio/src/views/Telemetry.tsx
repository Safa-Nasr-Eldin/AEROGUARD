import { useMemo, useState } from "react";
import { TimeChart } from "../charts";
import { EnginePicker, ModelSwitch, RulReadout, SignalPath, Transport } from "../components";
import { MODELS, SENSORS, SENSOR_INFO, fmt, modelLabel } from "../data";
import { ACTUAL_COLOR, MODEL_COLOR, SENSOR_COLOR, useApp } from "../state";

/** A bank of channel strips on one shared cycle axis: scrub sets the cycle, hover reads any cycle without moving it. */
export function Telemetry() {
  const { ev, state, dispatch, engine } = useApp();
  const xs = useMemo(() => engine.cycles.map((c) => c.cycle), [engine]);
  const [hover, setHover] = useState<number | null>(null);
  const at = hover ?? state.cycle;
  const rec = engine.cycles[at]!;
  const last = engine.cycles.length - 1;
  const scrub = (i: number) => dispatch({ type: "cycle", index: i });
  return (
    <div className="page telemetry">
      <header className="page-head">
        <h1>Recorded telemetry</h1>
        <p>Engine {engine.id} was recorded for {engine.cycles.length} operating cycles before its record ends. Drag any channel to move the cycle; hover to read another cycle without moving it. The 3D studio and the prediction follow the same cycle.</p>
      </header>
      <div className="instrument-bar">
        <EnginePicker />
        <Transport />
      </div>
      <div className="telemetry-grid">
        <div className="channel-bank" onPointerLeave={() => setHover(null)}>
          {SENSORS.map((s) => {
            const t = ev.training[s.key];
            const on = state.sensor === s.key;
            return (
              <section key={s.key} className={`channel ${on ? "active" : ""}`} style={{ ["--sensor" as string]: SENSOR_COLOR[s.key] }}>
                <header className="ch-gutter">
                  <button className="ch-name" onClick={() => dispatch({ type: "sensor", sensor: s.key })} aria-pressed={on}><h2>{s.label}</h2></button>
                  <span className="ch-station">{SENSOR_INFO[s.key].station}</span>
                  <b className="ch-value">{rec.sensors[s.key].toFixed(2)}</b>
                  <span className="ch-at">{hover === null ? `cycle ${rec.cycle}` : `hover, cycle ${rec.cycle}`}</span>
                  <span className="ch-range">training {fmt(t.min, 2)} to {fmt(t.max, 2)}</span>
                </header>
                <TimeChart title={`${s.label} recorded values`} xs={xs} cursor={state.cycle} height={128} compact yLabel={s.label} drawKey={`${engine.id}`}
                  series={[{ key: s.key, label: s.label, color: SENSOR_COLOR[s.key], values: engine.cycles.map((c) => c.sensors[s.key]) }]}
                  onScrub={scrub} hover={hover} onHover={setHover} />
              </section>
            );
          })}
          <section className="channel rul-channel" style={{ ["--sensor" as string]: MODEL_COLOR[state.model] }}>
            <header className="ch-gutter">
              <h2>Predicted remaining useful life</h2>
              <span className="ch-station">All three models; {modelLabel(state.model)} drawn solid</span>
              <b className="ch-value">{fmt(rec.predictions[state.model], 1)}</b>
              <span className="ch-at">{hover === null ? `cycle ${rec.cycle}` : `hover, cycle ${rec.cycle}`}</span>
            </header>
            <TimeChart title={`Predicted remaining useful life of engine ${engine.id} by cycle`} xs={xs} cursor={state.cycle} height={170} yLabel="Predicted RUL (cycles)" drawKey={`${engine.id}`} digits={1}
              series={MODELS.map((m) => ({ key: m.key, label: m.label, color: MODEL_COLOR[m.key], values: engine.cycles.map((c) => c.predictions[m.key]), width: m.key === state.model ? 2.4 : 1.2, muted: m.key !== state.model }))}
              markers={state.revealed && state.cycle === last ? [{ x: xs[last]!, y: engine.actualRul, color: ACTUAL_COLOR, label: `Actual ${engine.actualRul}` }] : []}
              onScrub={scrub} hover={hover} onHover={setHover} />
          </section>
        </div>
        <aside className="telemetry-side">
          <RulReadout />
          <ModelSwitch compact />
          <div className="side-path">
            <h3>From reading to prediction</h3>
            <SignalPath compact />
          </div>
        </aside>
      </div>
      <p className="note">Readings are the dataset's values as recorded, with no smoothing or unit conversion. The FD001 files do not state units, so none are shown. Hover readouts show recorded values at the hovered cycle; they do not change the selected cycle.</p>
    </div>
  );
}
