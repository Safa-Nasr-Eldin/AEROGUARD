import { useMemo, type ReactNode } from "react";
import { Sparkline, TimeChart, type Marker } from "./charts";
import {
  MODELS, MODEL_TERMS, SENSORS, SENSOR_INFO, TERM_LABEL, contributions, describeError, fmt, inputs, modelLabel, sensorLabel, signed,
  type Engine, type ModelKey, type SensorKey, type Term,
} from "./data";
import { ACTUAL_COLOR, MODEL_COLOR, SENSOR_COLOR, useApp } from "./state";

export function ModelSwitch({ compact }: { compact?: boolean }) {
  const { state, dispatch } = useApp();
  return (
    <div className={`model-switch ${compact ? "compact" : ""}`} role="radiogroup" aria-label="Regression model">
      {MODELS.map((m) => (
        <button key={m.key} role="radio" aria-checked={state.model === m.key} onClick={() => dispatch({ type: "model", model: m.key })}
          style={{ ["--model" as string]: MODEL_COLOR[m.key] }}>
          <span className="swatch" />{m.label}{!compact && <small>{m.formula}</small>}
        </button>
      ))}
    </div>
  );
}

export function EnginePicker() {
  const { ev, state, dispatch } = useApp();
  const ids = ev.engines.map((e) => e.id);
  const i = ids.indexOf(state.engine);
  const step = (d: number) => dispatch({ type: "engine", id: ids[(i + d + ids.length) % ids.length]! });
  return (
    <div className="engine-picker">
      <label htmlFor="engine-select">Test engine</label>
      <div className="picker-row">
        <button className="btn icon" onClick={() => step(-1)} aria-label="Previous engine">‹</button>
        <select id="engine-select" value={state.engine} onChange={(e) => dispatch({ type: "engine", id: Number(e.target.value) })}>
          {ev.engines.map((e) => <option key={e.id} value={e.id}>Engine {e.id} · {e.cycles.length} cycles</option>)}
        </select>
        <button className="btn icon" onClick={() => step(1)} aria-label="Next engine">›</button>
      </div>
    </div>
  );
}

export function Transport() {
  const { state, dispatch, engine } = useApp();
  const last = engine.cycles.length - 1;
  return (
    <div className="transport" role="group" aria-label="Recorded telemetry playback">
      {state.playing
        ? <button className="btn play on" onClick={() => dispatch({ type: "pause" })} aria-label="Pause playback"><span className="glyph pause" aria-hidden="true" />Pause</button>
        : <button className="btn play primary" onClick={() => dispatch({ type: "play", last })} aria-label="Play recorded cycles"><span className="glyph play" aria-hidden="true" />Play</button>}
      <button className="btn" onClick={() => dispatch({ type: "restart" })}>Restart</button>
      <button className="btn" onClick={() => dispatch({ type: "end", last })}>Last cycle</button>
      <label className="speed">Speed
        <select value={state.speed} onChange={(e) => dispatch({ type: "speed", speed: Number(e.target.value) })}>
          {[6, 18, 40].map((s) => <option key={s} value={s}>{s} cycles/s</option>)}
        </select>
      </label>
      <span className="cycle-readout" aria-live="off">Cycle <b>{engine.cycles[state.cycle]?.cycle}</b> of {engine.cycles.length}
        <span className="cycle-track" aria-hidden="true"><span style={{ transform: `scaleX(${(state.cycle + 1) / engine.cycles.length})` }} /></span>
      </span>
    </div>
  );
}

/** Predicted RUL of all three models over the engine's recorded cycles, with scrub cursor. */
export function RulTimeline({ height = 200, compact }: { height?: number; compact?: boolean }) {
  const { state, dispatch, engine } = useApp();
  const xs = useMemo(() => engine.cycles.map((c) => c.cycle), [engine]);
  const series = useMemo(() => MODELS.map((m) => ({
    key: m.key, label: m.label, color: MODEL_COLOR[m.key], values: engine.cycles.map((c) => c.predictions[m.key]),
    width: m.key === state.model ? 2.4 : 1.2, muted: m.key !== state.model,
  })), [engine, state.model]);
  const last = engine.cycles.length - 1;
  const markers: Marker[] = state.revealed && state.cycle === last ? [{ x: xs[last]!, y: engine.actualRul, color: ACTUAL_COLOR, label: `Actual ${engine.actualRul}` }] : [];
  return (
    <TimeChart title={`Predicted remaining useful life of engine ${engine.id} by cycle. Use arrow keys to move through cycles.`}
      xs={xs} series={series} cursor={state.cycle} onScrub={(i) => dispatch({ type: "cycle", index: i })} height={height}
      yLabel="Predicted RUL (cycles)" markers={markers} compact={compact} drawKey={engine.id} />
  );
}

/** Digits that roll in individually when they change. Text content is always the exact value. */
export function DigitRoll({ text }: { text: string }) {
  return <>{[...text].map((c, i) => <span key={`${text.length - i}-${c}`} className={/\d/.test(c) ? "dg" : "dg sep"}>{c}</span>)}</>;
}

/** Shared gauge scale: 0 .. the fleet's largest prediction, rounded up to 50 cycles. */
export function useGaugeMax() {
  const { ev } = useApp();
  return useMemo(() => {
    let m = 0;
    for (const e of ev.engines) for (const c of e.cycles) for (const k of MODELS) m = Math.max(m, c.predictions[k.key]);
    return Math.ceil(m / 50) * 50;
  }, [ev.engines]);
}

const ARC = 240; // degrees of sweep
function polar(cx: number, cy: number, r: number, deg: number) {
  const a = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const;
}

/** Instrument dial: one scale in cycles, a needle per model, the official RUL only when revealed. No zones or thresholds. */
export function RulDial({ values, model, actual, max }: { values: Record<ModelKey, number>; model: ModelKey; actual: number | null; max: number }) {
  const cx = 150, cy = 150, R = 128;
  const ang = (v: number) => -ARC / 2 + ARC * Math.max(0, Math.min(1, v / max));
  const arc = (r: number, a0: number, a1: number) => { const [x0, y0] = polar(cx, cy, r, a0), [x1, y1] = polar(cx, cy, r, a1); return `M${x0},${y0} A${r},${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1},${y1}`; };
  const ticks = [];
  for (let v = 0; v <= max; v += 10) {
    const major = v % 50 === 0, [x0, y0] = polar(cx, cy, R, ang(v)), [x1, y1] = polar(cx, cy, R - (major ? 14 : 6), ang(v));
    ticks.push(<line key={v} x1={x0} y1={y0} x2={x1} y2={y1} className={major ? "tk major" : "tk"} />);
    if (major) { const [tx, ty] = polar(cx, cy, R - 28, ang(v)); ticks.push(<text key={`t${v}`} x={tx} y={ty + 4} className="tk-label" textAnchor="middle">{v}</text>); }
  }
  return (
    <svg className="dial" viewBox="0 0 300 250" aria-hidden="true">
      <path d={arc(R, -ARC / 2, ARC / 2)} className="dial-track" />
      <path d={arc(R, -ARC / 2, ARC / 2)} pathLength={1} className="dial-fill" style={{ stroke: MODEL_COLOR[model], strokeDasharray: `${Math.max(0, Math.min(1, values[model] / max))} 1` }} />
      {ticks}
      {MODELS.filter((m) => m.key !== model).map((m) => (
        <g key={m.key} className="needle-ghost" style={{ transform: `rotate(${ang(values[m.key])}deg)`, transformOrigin: `${cx}px ${cy}px` }}>
          <path d={`M${cx - 4},${cy - R - 10} L${cx + 4},${cy - R - 10} L${cx},${cy - R + 2} Z`} fill={MODEL_COLOR[m.key]} />
        </g>
      ))}
      <g className="needle" style={{ transform: `rotate(${ang(values[model])}deg)`, transformOrigin: `${cx}px ${cy}px` }}>
        <line x1={cx} y1={cy - R + 18} x2={cx} y2={cy - R - 6} stroke={MODEL_COLOR[model]} strokeWidth={3} />
      </g>
      {actual !== null && (
        <g className="actual-mark" style={{ transform: `rotate(${ang(actual)}deg)`, transformOrigin: `${cx}px ${cy}px` }}>
          <rect x={cx - 6} y={cy - R - 22} width={12} height={12} transform={`rotate(45 ${cx} ${cy - R - 16})`} fill={ACTUAL_COLOR} />
        </g>
      )}
    </svg>
  );
}

export function RulReadout({ large }: { large?: boolean }) {
  const { state, dispatch, engine } = useApp();
  const max = useGaugeMax();
  const rec = engine.cycles[state.cycle]!;
  const prev = engine.cycles[Math.max(0, state.cycle - 1)]!;
  const last = engine.cycles.length - 1;
  const atEnd = state.cycle === last;
  const value = rec.predictions[state.model];
  const delta = value - prev.predictions[state.model];
  return (
    <section className={`rul ${large ? "large" : ""}`} aria-label="Remaining useful life prediction" style={{ ["--model" as string]: MODEL_COLOR[state.model] }}>
      <div className="rul-head">
        <span>Predicted remaining useful life</span>
        <span className="rul-ctx">Engine {engine.id} · cycle {rec.cycle}</span>
      </div>
      <div className="rul-instrument">
        <RulDial values={rec.predictions} model={state.model} actual={state.revealed && atEnd ? engine.actualRul : null} max={max} />
        <div className="rul-value" aria-live="polite">
          <output><DigitRoll text={fmt(value, 1)} /></output>
          <span className="unit">cycles · <span className="rul-model">{modelLabel(state.model)}</span></span>
          {state.cycle > 0 && <span className={`delta ${delta < 0 ? "down" : "up"}`} title="Change since the previous cycle">{signed(delta, 1)} since previous cycle</span>}
        </div>
      </div>
      <dl className="rul-others">
        {MODELS.map((m) => (
          <div key={m.key} className={m.key === state.model ? "on" : ""} style={{ ["--m" as string]: MODEL_COLOR[m.key] }}>
            <dt>{m.label}</dt><dd>{fmt(rec.predictions[m.key], 1)}</dd>
          </div>
        ))}
      </dl>
      <div className="reveal">
        {!atEnd && <p>The official actual RUL exists only at cycle {last + 1}, this engine's last recorded cycle.</p>}
        {atEnd && !state.revealed && <button className="btn reveal-btn" onClick={() => dispatch({ type: "reveal", last })}>Reveal the official RUL</button>}
        {atEnd && state.revealed && (
          <div className="revealed" role="status">
            <span>Official actual RUL</span><strong style={{ color: ACTUAL_COLOR }}>{engine.actualRul} cycles</strong>
            <span>{modelLabel(state.model)} {describeError(value - engine.actualRul)}.</span>
          </div>
        )}
      </div>
    </section>
  );
}

export function sensorRange(engine: Engine, key: SensorKey): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (const c of engine.cycles) { lo = Math.min(lo, c.sensors[key]); hi = Math.max(hi, c.sensors[key]); }
  return [lo, hi];
}

export function SensorCards({ onFocus }: { onFocus?: (k: SensorKey) => void }) {
  const { state, dispatch, engine } = useApp();
  const rec = engine.cycles[state.cycle]!;
  return (
    <div className="sensor-cards" role="radiogroup" aria-label="Sensor">
      {SENSORS.map((s) => {
        const values = engine.cycles.map((c) => c.sensors[s.key]);
        const info = SENSOR_INFO[s.key];
        const used = info.models.includes(state.model);
        return (
          <button key={s.key} role="radio" aria-checked={state.sensor === s.key} className="sensor-card"
            style={{ ["--sensor" as string]: SENSOR_COLOR[s.key] }}
            onClick={() => { dispatch({ type: "sensor", sensor: s.key }); onFocus?.(s.key); }}>
            <span className="sc-top"><span className="sc-name">{s.label}</span><span className="sc-station">{info.station}</span></span>
            <span className="sc-value">{rec.sensors[s.key].toFixed(2)}</span>
            <Sparkline values={values} cursor={state.cycle} color={SENSOR_COLOR[s.key]} />
            <span className={`sc-use ${used ? "on" : ""}`}>{used ? `Input to ${modelLabel(state.model)}` : `Not used by ${modelLabel(state.model)}`}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * The signature path: recorded reading -> sensor station -> regression term -> prediction.
 * Re-keyed on every sensor selection so the stages light up in sequence; values update live.
 */
export function SignalPath({ compact }: { compact?: boolean }) {
  const { ev, state, engine } = useApp();
  const key = state.sensor;
  const rec = engine.cycles[state.cycle]!;
  const x = rec.sensors[key];
  const mean = ev.training[key].mean;
  const b = ev.coefficients[state.model].slopes[key];
  const pred = rec.predictions[state.model];
  const info = SENSOR_INFO[key];
  return (
    <ol key={`${key}-${state.focusSeq}`} className={`signal-path ${compact ? "compact" : ""} ${b === undefined ? "unused" : ""}`} aria-label={`How ${sensorLabel(key)} enters the ${modelLabel(state.model)} prediction`}
      style={{ ["--sensor" as string]: SENSOR_COLOR[key], ["--model" as string]: MODEL_COLOR[state.model] }}>
      <li className="sp-node">
        <span className="sp-step">Recorded telemetry</span>
        <b className="sp-val">{x.toFixed(2)}</b>
        <span className="sp-sub">{sensorLabel(key)}, cycle {rec.cycle}</span>
      </li>
      <li className="sp-node">
        <span className="sp-step">Sensor station</span>
        <b className="sp-val">{signed(x - mean, 2)}</b>
        <span className="sp-sub">{info.station.replace("Station", "St.")}; vs training mean {fmt(mean, 2)}</span>
      </li>
      <li className="sp-node">
        <span className="sp-step">Regression term</span>
        {b === undefined
          ? <><b className="sp-val muted">not an input</b><span className="sp-sub">{modelLabel(state.model)} ignores {sensorLabel(key)}</span></>
          : <><b className="sp-val">{signed(b * (x - mean), 1)}</b><span className="sp-sub">{b.toPrecision(4).replace("-", "−")} × ({x.toFixed(2)} − {fmt(mean, 2)}) cycles</span></>}
      </li>
      <li className="sp-node sp-out">
        <span className="sp-step">RUL prediction</span>
        <b className="sp-val">{fmt(pred, 1)}</b>
        <span className="sp-sub">{modelLabel(state.model)}, cycles</span>
      </li>
    </ol>
  );
}

/** The selected model's fitted equation, with the selected sensor's term lit and today's inputs under each term. */
export function EquationLive({ model: forced, onTerm, showInputs = true }: { model?: ModelKey; onTerm?: (t: Term) => void; showInputs?: boolean }) {
  const { ev, state, dispatch, engine } = useApp();
  const model = forced ?? state.model;
  const c = ev.coefficients[model];
  const x = inputs(engine, state.cycle);
  const select = (t: Term) => { if (t !== "cycle") dispatch({ type: "sensor", sensor: t }); onTerm?.(t); };
  return (
    <div className="eq-live" role="group" aria-label={`${modelLabel(model)} equation with the current inputs`} style={{ ["--model" as string]: MODEL_COLOR[model] }}>
      <span className="eq-term eq-lhs"><span className="eq-sym">RUL̂</span>{showInputs && <small>cycles</small>}</span>
      <span className="eq-op">=</span>
      <span className="eq-term"><span className="eq-sym">{fmt(c.intercept, 2)}</span>{showInputs && <small>intercept</small>}</span>
      {MODEL_TERMS[model].map((t) => {
        const b = c.slopes[t]!;
        const on = t === state.sensor;
        return (
          <span key={t} className="eq-group">
            <span className="eq-op">{b < 0 ? "−" : "+"}</span>
            <button key={on ? `${t}-${state.focusSeq}` : t} className={`eq-term ${on ? "hl" : ""}`} disabled={t === "cycle"} aria-pressed={t === "cycle" ? undefined : on}
              onClick={() => select(t)} style={{ ["--sensor" as string]: t === "cycle" ? "var(--bone)" : SENSOR_COLOR[t] }}>
              <span className="eq-sym">{fmt(Math.abs(b), 4)}·<i>{TERM_LABEL[t]}</i></span>
              {showInputs && <small>{t === "cycle" ? `cycle ${x.cycle}` : x[t].toFixed(2)}</small>}
            </button>
          </span>
        );
      })}
    </div>
  );
}

/** Exact OLS decomposition as a waterfall: training mean RUL + Σ b·(x − x̄). */
export function Contributions({ model }: { model?: ModelKey }) {
  const { ev, state, engine } = useApp();
  const key = model ?? state.model;
  const c = contributions(ev.coefficients[key], inputs(engine, state.cycle), ev.training);

  const steps = c.items.map((it, k) => { const from = c.baseline + c.items.slice(0, k).reduce((a, b) => a + b.effect, 0); return { ...it, from, to: from + it.effect }; });
  const lo = Math.min(0, ...steps.map((s) => Math.min(s.from, s.to)));
  const hi = Math.max(c.baseline, ...steps.map((s) => Math.max(s.from, s.to)), 50) * 1.05;
  const pct = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  const span = (a: number, b: number) => ({ left: pct(Math.min(a, b)), width: `${(Math.abs(b - a) / (hi - lo)) * 100}%` });
  return (
    <section className="contrib" aria-label={`How ${modelLabel(key)} builds this prediction`}>
      <div className="contrib-row base"><span>Training mean RUL</span><span className="contrib-bar"><span className="base" style={span(0, c.baseline)} /></span><b>{fmt(c.baseline, 1)}</b></div>
      {steps.map((it) => (
        <div className={`contrib-row ${it.term === state.sensor ? "hl" : ""}`} key={it.term} style={{ ["--sensor" as string]: it.term === "cycle" ? "var(--bone)" : SENSOR_COLOR[it.term as SensorKey] }}>
          <span>{TERM_LABEL[it.term]} <small>{fmt(it.value, 2)} vs mean {fmt(it.mean, 2)}</small></span>
          <span className="contrib-bar"><span className={it.effect < 0 ? "neg" : "pos"} style={span(it.from, it.to)} /></span>
          <b>{signed(it.effect, 1)}</b>
        </div>
      ))}
      <div className="contrib-row total"><span>Linear predictor{c.raw < 0 ? ", floored at 0" : ""}</span><span className="contrib-bar"><span className="total" style={span(0, c.bounded)} /></span><b>{fmt(c.bounded, 1)}</b></div>
      <p className="note">Each term is its coefficient × (reading − training mean). The terms add exactly to the model's prediction. A term's size depends on how far today's reading sits from its mean, not on the coefficient alone.</p>
    </section>
  );
}

export function Illustrative({ children }: { children: ReactNode }) {
  return <p className="illustrative"><span aria-hidden="true">◇</span> {children}</p>;
}

export function SensorDetail({ sensor }: { sensor?: SensorKey }) {
  const { ev, state, dispatch, engine } = useApp();
  const key = sensor ?? state.sensor;
  const info = SENSOR_INFO[key];
  const xs = useMemo(() => engine.cycles.map((c) => c.cycle), [engine]);
  const values = useMemo(() => engine.cycles.map((c) => c.sensors[key]), [engine, key]);
  const rec = engine.cycles[state.cycle]!;
  const t = ev.training[key];
  return (
    <section className="sensor-detail" aria-label={`${sensorLabel(key)} detail`} style={{ ["--sensor" as string]: SENSOR_COLOR[key] }}>
      <header>
        <h3>{sensorLabel(key)}</h3>
        <p>{info.station}. If the FD001 columns follow Saxena et al. (2008) Table 2, this is {info.assumed}, the {info.meaning}.</p>
      </header>
      <div className="sd-figures">
        <div><span>Recorded at cycle {rec.cycle}</span><b>{rec.sensors[key].toFixed(2)}</b></div>
        <div><span>Training mean ± sd</span><b>{fmt(t.mean, 2)} <small>± {fmt(t.sd, 2)}</small></b></div>
        <div><span>Units</span><b className="muted">Not stated in the dataset</b></div>
      </div>
      <TimeChart key={key} title={`${sensorLabel(key)} recorded values for engine ${engine.id}`} xs={xs} cursor={state.cycle} height={130} compact
        series={[{ key, label: sensorLabel(key), color: SENSOR_COLOR[key], values }]} yLabel={sensorLabel(key)} drawKey={`${engine.id}-${key}`}
        onScrub={(i) => dispatch({ type: "cycle", index: i })} />
      <h4>Models that use it</h4>
      <ul className="used-by">
        {MODELS.map((m) => {
          const b = ev.coefficients[m.key].slopes[key];
          return (
            <li key={m.key} className={b === undefined ? "off" : ""}>
              <span className="swatch" style={{ background: MODEL_COLOR[m.key] }} />{m.label}
              {b === undefined ? <span className="muted">not an input</span>
                : <span>b = {b.toPrecision(4)} · effect now {signed(b * (rec.sensors[key] - t.mean), 1)} cycles</span>}
            </li>
          );
        })}
      </ul>
      <p className="note">The effect is the coefficient times the reading's distance from its training mean: how far this reading moves the {modelLabel("expanded")} or {modelLabel("age_sensor_3")} prediction away from an average training row. A negative coefficient means a higher reading predicts less remaining life, holding the other inputs fixed.</p>
    </section>
  );
}
