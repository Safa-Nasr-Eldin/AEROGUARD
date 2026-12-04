import { useEffect, useReducer, useRef, type CSSProperties } from "react";
import { SENSORS, type Engine, type ScoreRow, type SensorKey } from "@/lib/fleet";
import { EngineIllustration } from "./EngineIllustration";
import { FleetResults } from "./FleetResults";
import { ModelScale } from "./ModelScale";
import { SensorTrace } from "./SensorTrace";

interface State {
  engine: number; // index into engines
  cycle: number; // index into that engine's cycles
  sensor: SensorKey;
  playing: boolean;
  revealed: boolean;
}

type Action =
  | { type: "engine"; index: number }
  | { type: "cycle"; index: number }
  | { type: "toggle" }
  | { type: "explore" }
  | { type: "tick" }
  | { type: "sensor"; key: SensorKey }
  | { type: "reveal" };

const initial: State = { engine: 0, cycle: 0, sensor: "sensor_3", playing: false, revealed: false };
const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

interface Props {
  engines: Engine[];
  test: ScoreRow[];
  cv: ScoreRow[];
}

export function Explorer({ engines, test, cv }: Props) {
  // Every displayed value derives from this single state; the reducer enforces the rules.
  const [state, dispatch] = useReducer((s: State, a: Action): State => {
    const last = engines[s.engine]!.cycles.length - 1;
    switch (a.type) {
      case "engine": {
        const index = Math.min(Math.max(a.index, 0), engines.length - 1);
        return { ...s, engine: index, cycle: 0, playing: false, revealed: false };
      }
      case "cycle": {
        const cycle = Math.min(Math.max(a.index, 0), last);
        // Manual scrubbing pauses playback; leaving the endpoint hides the truth again.
        return { ...s, cycle, playing: false, revealed: s.revealed && cycle === last };
      }
      case "toggle":
        if (s.playing) return { ...s, playing: false };
        return { ...s, playing: true, cycle: s.cycle >= last ? 0 : s.cycle, revealed: false };
      case "explore":
        return { ...s, cycle: 0, playing: true, revealed: false };
      case "tick": {
        if (!s.playing) return s;
        const cycle = Math.min(s.cycle + 1, last);
        return { ...s, cycle, playing: cycle < last };
      }
      case "sensor":
        return { ...s, sensor: a.key };
      case "reveal":
        return s.cycle === last ? { ...s, revealed: true, playing: false } : s;
    }
  }, initial);

  const engine = engines[state.engine]!;
  const record = engine.cycles[state.cycle]!;
  const last = engine.cycles.length - 1;
  const atEnd = state.cycle === last;
  const playRef = useRef<HTMLButtonElement>(null);
  const figureRef = useRef<HTMLDivElement>(null);
  const fleetRef = useRef<HTMLHeadingElement>(null);

  // One interval at most: it is torn down whenever playback stops or the engine changes.
  const pace = Math.min(150, Math.max(20, Math.round(6000 / engine.cycles.length)));
  useEffect(() => {
    if (!state.playing) return;
    const id = window.setInterval(() => dispatch({ type: "tick" }), pace);
    return () => window.clearInterval(id);
  }, [state.playing, state.engine, pace]);

  const explore = () => {
    dispatch({ type: "explore" });
    playRef.current?.focus({ preventScroll: true });
    figureRef.current?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "nearest" });
  };
  const toFleet = () => {
    fleetRef.current?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
    fleetRef.current?.focus({ preventScroll: true });
  };

  return (
    <>
      <div className="explorer">
        <div className="col col-console">
        <section className="intro" aria-labelledby="intro-title">
          <p className="eyebrow">FD001 official test engines · recorded simulations</p>
          <h1 id="intro-title">How much life did this engine have left?</h1>
          <p className="lede">
            Replay a simulated turbofan’s recorded cycles, compare three regression estimates of its remaining useful life, then reveal the
            official answer. Life is counted in <strong>operating cycles</strong>.
          </p>
          <div className="picker">
            <label htmlFor="engine-select">Test engine</label>
            <div className="picker-row">
              <button type="button" className="btn btn-icon" onClick={() => dispatch({ type: "engine", index: state.engine - 1 })} disabled={state.engine === 0} aria-label="Previous engine">
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5" /></svg>
              </button>
              <select id="engine-select" value={state.engine} onChange={(e) => dispatch({ type: "engine", index: Number(e.target.value) })}>
                {engines.map((e, i) => (
                  <option key={e.id} value={i}>
                    Engine {e.id} · {e.cycles.length} cycles
                  </option>
                ))}
              </select>
              <button type="button" className="btn btn-icon" onClick={() => dispatch({ type: "engine", index: state.engine + 1 })} disabled={state.engine === engines.length - 1} aria-label="Next engine">
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5" /></svg>
              </button>
              <button type="button" className="btn btn-primary" onClick={explore}>
                Explore engine {engine.id}
              </button>
            </div>
            <p className="facts">
              <span><span className="num">{engine.cycles.length}</span> recorded cycles</span>
              <span>Record ends before failure</span>
              <span>Actual RUL hidden until the last cycle</span>
            </p>
          </div>
        </section>

        <section className="transport" aria-label="Replay controls">
          <div className="transport-status">
            <span className="transport-engine">Engine {engine.id}</span>
            <output htmlFor="cycle-range" className="transport-cycle" aria-live="off">
              Cycle <span className="num">{record.cycle}</span> <span className="of">of {engine.cycles.length}</span>
            </output>
            <span className={atEnd ? "transport-flag is-end" : "transport-flag"}>{atEnd ? "Last recorded cycle" : state.playing ? "Replaying" : "Paused"}</span>
          </div>
          <input
            id="cycle-range"
            type="range"
            min={1}
            max={engine.cycles.length}
            value={record.cycle}
            onChange={(e) => dispatch({ type: "cycle", index: Number(e.target.value) - 1 })}
            aria-label={`Recorded cycle, 1 to ${engine.cycles.length}`}
            aria-valuetext={`Cycle ${record.cycle} of ${engine.cycles.length}`}
            style={{ "--fill": `${engine.cycles.length > 1 ? (state.cycle / last) * 100 : 100}%` } as CSSProperties}
          />
          <div className="transport-buttons">
            <button type="button" className="btn btn-icon" onClick={() => dispatch({ type: "cycle", index: 0 })} disabled={state.cycle === 0} aria-label="First cycle">
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3v10M12 3 6 8l6 5" /></svg>
            </button>
            <button type="button" className="btn btn-icon" onClick={() => dispatch({ type: "cycle", index: state.cycle - 1 })} disabled={state.cycle === 0} aria-label="Previous cycle">
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5" /></svg>
            </button>
            <button type="button" ref={playRef} className="btn btn-play" onClick={() => dispatch({ type: "toggle" })} aria-label={state.playing ? "Pause replay" : atEnd ? "Replay from cycle 1" : "Play replay"}>
              <svg viewBox="0 0 16 16" aria-hidden="true">{state.playing ? <path d="M5 3v10M11 3v10" /> : <path d="M5 3l8 5-8 5z" className="fill" />}</svg>
              <span>{state.playing ? "Pause" : atEnd ? "Replay" : "Play"}</span>
            </button>
            <button type="button" className="btn btn-icon" onClick={() => dispatch({ type: "cycle", index: state.cycle + 1 })} disabled={atEnd} aria-label="Next cycle">
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5" /></svg>
            </button>
            <button type="button" className="btn btn-end" onClick={() => dispatch({ type: "cycle", index: last })} disabled={atEnd} aria-label="Jump to last recorded cycle">
              <span>End</span>
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13 3v10M4 3l6 5-6 5" /></svg>
            </button>
          </div>
        </section>

        <ModelScale
          engine={engine}
          cycleIndex={state.cycle}
          revealed={state.revealed}
          onReveal={() => dispatch({ type: "reveal" })}
          onFleet={toFleet}
        />
        </div>

        <div className="col col-engine">
        <div className="figure-slot" ref={figureRef}>
          <EngineIllustration engineId={engine.id} sensor={state.sensor} readings={record.sensors} onSensor={(key) => dispatch({ type: "sensor", key })} />
        </div>

        <section className="instrument" aria-labelledby="instrument-title">
          <div className="panel-head">
            <h2 id="instrument-title">Instrument</h2>
            <fieldset className="segmented sensor-pick">
              <legend className="sr-only">Sensor shown in the trace</legend>
              {SENSORS.map((s) => (
                <label key={s.key}>
                  <input type="radio" name="sensor" value={s.key} checked={state.sensor === s.key} onChange={() => dispatch({ type: "sensor", key: s.key })} />
                  <span>{s.label}</span>
                </label>
              ))}
            </fieldset>
          </div>
          <SensorTrace engine={engine} cycleIndex={state.cycle} sensor={state.sensor} />
        </section>
        </div>
      </div>

      <FleetResults engines={engines} test={test} cv={cv} headingRef={fleetRef} />
    </>
  );
}
