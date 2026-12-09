import { useEffect, useRef, useState } from "react";
import { EngineScene, HOTSPOTS, MODULES, PRESETS, type ModuleId, type ScreenPoint } from "./engine3d";
import { SENSOR_INFO, sensorLabel, type SensorKey } from "./data";
import { sensorRange } from "./components";
import { SENSOR_COLOR, useApp } from "./state";

declare global { interface Window { __AEROGUARD?: { scene: EngineScene } } }

export interface EngineMode {
  exploded?: boolean; focus?: boolean; preset?: keyof typeof PRESETS; section?: boolean; cowl?: boolean;
  blueprint?: boolean; xray?: boolean; airflow?: boolean;
}

const MODULE_NOTE: Record<ModuleId, string> = {
  fan: "Drives the large bypass stream and feeds the core. Turned by the low-pressure turbine.",
  lpc: "Booster stages that raise core pressure ahead of the high-pressure compressor.",
  hpc: "Raises core pressure before combustion. FD001 simulates degradation of this module.",
  combustor: "Burns fuel in the compressed air, raising the gas temperature.",
  hpt: "Extracts work from the hottest gas to drive the high-pressure compressor.",
  lpt: "Extracts the remaining work to drive the fan and booster.",
  exhaust: "Nozzle and centre body that discharge the core flow.",
};

function Glyph({ d }: { d: string }) {
  return <svg className="glyph-i" viewBox="0 0 20 20" aria-hidden="true"><path d={d} /></svg>;
}
const G = {
  assembled: "M3 10h14M5 6v8M9 5v10M13 6v8M17 8v4",
  exploded: "M2 10h16M3 7v6M8 5v10M13 6v8M18 8v4",
  section: "M10 2v16M4 5a7 7 0 0 0 0 10M6 7.5a3.5 3.5 0 0 0 0 5",
  cowl: "M3 6c4-3 10-3 14 0M3 14c4 3 10 3 14 0M3 6v8M17 6v8",
  xray: "M10 3a7 7 0 1 0 0 14a7 7 0 1 0 0-14M10 7a3 3 0 1 0 0 6",
  blueprint: "M3 3h14v14H3zM3 8h14M8 3v14M12 12h3",
  airflow: "M2 7c4-2 8 2 12 0s4-1 4-1M2 13c4-2 8 2 12 0s4-1 4-1",
  rotors: "M10 10l0-7M10 10l6 4M10 10l-6 4M10 8a2 2 0 1 0 0 4",
  focus: "M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4M10 8a2 2 0 1 0 0 4",
  reset: "M4 10a6 6 0 1 0 2-4.5M4 3v3h3",
  full: "M3 8V3h5M12 3h5v5M17 12v5h-5M8 17H3v-5",
};

export function EngineView({ minimal, initial, mode, shift = 0, active = true }: {
  minimal?: boolean; initial?: EngineMode; mode?: EngineMode; shift?: number; active?: boolean;
}) {
  const { state, dispatch, engine, reducedMotion } = useApp();
  const start = mode ?? initial ?? {};
  const stage = useRef<HTMLDivElement>(null);
  const [s, setScene] = useState<EngineScene | null>(null);
  const [failed, setFailed] = useState(false);
  const [failure, setFailure] = useState("");
  const labelEls = useRef<Partial<Record<SensorKey, HTMLButtonElement | null>>>({});
  const modEls = useRef<Partial<Record<ModuleId, HTMLButtonElement | null>>>({});
  const [exploded, setExploded] = useState(start.exploded ?? false);
  const [xray, setXray] = useState(start.xray ?? false);
  const [airflow, setAirflow] = useState(start.airflow ?? false);
  const [section, setSection] = useState(start.section ?? false);
  const [cowl, setCowl] = useState(start.cowl ?? false);
  const [blueprint, setBlueprint] = useState(start.blueprint ?? false);
  const [spin, setSpin] = useState(!reducedMotion);
  const [selected, setSelected] = useState<ModuleId | null>(null);
  const [hovered, setHovered] = useState<ModuleId | null>(null);
  const [isolated, setIsolated] = useState<ModuleId | null>(null);
  const [focusOn, setFocusOn] = useState(start.focus ?? false);
  const [scan, setScan] = useState(0);
  const seenSeq = useRef(state.focusSeq);
  const ui = useRef({ exploded, hovered, selected, isolated });
  ui.current = { exploded, hovered, selected, isolated };

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    let scene: EngineScene;
    const fail = (e: unknown) => { setFailure(e instanceof Error ? e.message : String(e)); setFailed(true); };
    try {
      scene = new EngineScene(el, reducedMotion);
    } catch (e) {
      queueMicrotask(() => fail(e));
      return;
    }
    window.__AEROGUARD = { scene };
    // Labels follow their 3D anchors imperatively (no React render per frame).
    scene.onFrame = () => {
      for (const [k, l] of Object.entries(scene.hotspotScreen()) as [SensorKey, ScreenPoint][]) {
        const b = labelEls.current[k];
        if (!b) continue;
        b.style.transform = `translate(${l.x.toFixed(1)}px, ${l.y.toFixed(1)}px) ${k === "sensor_11" ? "translate(calc(-100% - 18px), -50%)" : "translate(18px, -50%)"}`;
        b.style.visibility = l.visible ? "visible" : "hidden";
      }
      const u = ui.current;
      for (const [id, p] of Object.entries(scene.moduleScreen()) as [ModuleId, ScreenPoint & { k: number; below: boolean }][]) {
        const b = modEls.current[id];
        if (!b) continue;
        const show = p.visible && !u.isolated && (p.k > 0.55 || u.hovered === id || (u.selected === id && !u.exploded));
        b.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, ${p.below ? "18px" : "calc(-100% - 18px)"})`;
        b.dataset.show = show ? "1" : "0";
        b.dataset.below = p.below ? "1" : "0";
      }
    };
    scene.onPick = (p) => {
      if (p.sensor) dispatch({ type: "sensor", sensor: p.sensor });
      else if (!p.module) setFocusOn(false);
      setSelected(p.module ?? null);
    };
    scene.onHover = setHovered;
    scene.load().then(() => { scene.intro(); setScene(scene); }).catch(fail);
    return () => { scene.dispose(); setScene(null); if (window.__AEROGUARD?.scene === scene) delete window.__AEROGUARD; };
  }, [dispatch, reducedMotion]);

  // Controlled modes (presentation): re-apply whenever the requested composition changes.
  const modeKey = mode ? JSON.stringify(mode) : "";
  useEffect(() => {
    if (!mode) return;
    setExploded(mode.exploded ?? false); setSection(mode.section ?? false); setCowl(mode.cowl ?? false);
    setBlueprint(mode.blueprint ?? false); setXray(mode.xray ?? false); setAirflow(mode.airflow ?? false);
    setFocusOn(mode.focus ?? false); setSelected(null); setIsolated(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modeKey]);

  useEffect(() => { s?.setExploded(exploded); }, [s, exploded]);
  useEffect(() => { s?.setFlags({ xray, airflow, spin }); }, [s, xray, airflow, spin]);
  useEffect(() => { s?.setSection(section); }, [s, section]);
  useEffect(() => { s?.setCowl(cowl); }, [s, cowl]);
  useEffect(() => { s?.setBlueprint(blueprint); }, [s, blueprint]);
  useEffect(() => { s?.select(selected); }, [s, selected]);
  useEffect(() => { s?.isolate(isolated); }, [s, isolated]);
  useEffect(() => { s?.setFrameShift(shift); }, [s, shift]);
  useEffect(() => { s?.setActive(active); }, [s, active]);
  // Any sensor selection (card, chart, equation term, hotspot, 3D marker) flies the camera to its station.
  useEffect(() => {
    if (!s) return;
    if (state.focusSeq !== seenSeq.current) { seenSeq.current = state.focusSeq; setFocusOn(true); s.focusSensor(state.sensor, true); return; }
    s.focusSensor(focusOn ? state.sensor : null, focusOn);
  }, [s, focusOn, state.sensor, state.focusSeq]);
  const preset = mode?.preset ?? initial?.preset;
  useEffect(() => { if (preset && !(mode?.focus ?? initial?.focus) && !(mode?.exploded ?? initial?.exploded)) s?.preset(preset); }, [s, preset, modeKey, mode?.focus, mode?.exploded, initial?.focus, initial?.exploded]);
  useEffect(() => {
    if (!s) return;
    const rec = engine.cycles[state.cycle];
    if (!rec) return;
    const levels: Partial<Record<SensorKey, number>> = {};
    for (const h of HOTSPOTS) { const [lo, hi] = sensorRange(engine, h.key); levels[h.key] = hi > lo ? (rec.sensors[h.key] - lo) / (hi - lo) : 0.5; }
    s.setLevels(levels);
  }, [s, engine, state.cycle]);

  const rec = engine.cycles[state.cycle]!;
  const mod = MODULES.find((m) => m.id === selected);
  const modIndex = MODULES.findIndex((m) => m.id === selected);
  const sensorsHere = (id: ModuleId) => HOTSPOTS.filter((h) => SENSOR_INFO[h.key].module === id).map((h) => sensorLabel(h.key));
  const toggle = (set: (f: (v: boolean) => boolean) => void) => () => { set((v) => !v); setScan((n) => n + 1); };
  const tbtn = (label: string, glyph: string, on: boolean, onClick: () => void, disabled?: boolean) => (
    <button className="toggle" aria-pressed={on} onClick={onClick} disabled={disabled}><Glyph d={glyph} /><span>{label}</span></button>
  );

  return (
    <div className={`engine-view ${minimal ? "minimal" : ""} ${blueprint ? "is-blueprint" : ""} ${hovered ? "is-hover" : ""}`}>
      <div className="stage" ref={stage}>
        {!s && !failed && <div className="stage-msg" role="status"><span className="stage-loader" aria-hidden="true" />Loading the 3D engine (8 MB, local)…</div>}
        {failed && (
          <div className="stage-msg failed" role="alert">
            <strong>3D view unavailable</strong>
            <span>{failure || "WebGL could not start."} The telemetry, predictions and regression results remain fully usable.</span>
          </div>
        )}
        {blueprint && s && (
          <div className="bp-overlay" aria-hidden="true">
            <div className="bp-block"><b>Technical inspection</b><span>Generic two-spool turbofan · illustrative geometry</span><span>Surface shading by view angle; not a measured section</span></div>
          </div>
        )}
        {scan > 0 && <span key={scan} className="scan" aria-hidden="true" />}
        {s && MODULES.map((m) => (
          <button key={m.id} ref={(el) => { modEls.current[m.id] = el; }} className={`mod-label ${selected === m.id ? "on" : ""}`} data-show="0" tabIndex={-1}
            onClick={() => setSelected(m.id)} aria-hidden="true">
            <b>{m.label}</b><span>{m.spool === "—" ? "static" : `${m.spool} spool`}</span>
          </button>
        ))}
        {s && HOTSPOTS.map((h) => {
          const active = state.sensor === h.key;
          const info = SENSOR_INFO[h.key];
          return (
            <button key={h.key} ref={(el) => { labelEls.current[h.key] = el; }} className={`hotspot ${active ? "active" : ""} ${h.key === "sensor_11" ? "left" : ""}`} style={{ visibility: "hidden", ["--sensor" as string]: SENSOR_COLOR[h.key] }}
              onClick={() => dispatch({ type: "sensor", sensor: h.key })}
              aria-pressed={active} aria-label={`${sensorLabel(h.key)}: ${rec.sensors[h.key].toFixed(2)}. ${info.station}, illustrative position.`}>
              <span className="hs-name">{sensorLabel(h.key)}</span>
              <span className="hs-val">{rec.sensors[h.key].toFixed(2)}</span>
              {active && (
                <span key={state.focusSeq} className="hs-more" aria-hidden="true">
                  <span>{info.station}</span>
                  <span>{info.assumed} if mapped per Saxena et al.</span>
                  <span>Recorded, cycle {rec.cycle} · illustrative position</span>
                </span>
              )}
            </button>
          );
        })}
        {mod && !minimal && (
          <aside key={mod.id} className="module-card" aria-live="polite">
            <span className="mc-index">Module {modIndex + 1} of {MODULES.length}, front to rear</span>
            <strong>{mod.label}</strong>
            <span>{mod.spool === "—" ? "Static module" : `${mod.spool} spool`}{sensorsHere(mod.id).length ? ` · anchors ${sensorsHere(mod.id).join(", ")}` : ""}</span>
            <p>{MODULE_NOTE[mod.id]}</p>
            <div className="mc-actions">
              <button className="btn small" onClick={() => setIsolated(isolated === mod.id ? null : mod.id)}>{isolated === mod.id ? "Show all modules" : "Isolate"}</button>
              <button className="btn small" onClick={() => { setSelected(null); setIsolated(null); }}>Clear</button>
            </div>
          </aside>
        )}
      </div>
      {!minimal && (
        <div className="viewer-bar" role="toolbar" aria-label="3D view controls">
          <div className="seg" role="radiogroup" aria-label="Configuration">
            <button role="radio" aria-checked={!exploded} onClick={() => { setExploded(false); setFocusOn(false); }}><Glyph d={G.assembled} /><span>Assembled</span></button>
            <button role="radio" aria-checked={exploded} onClick={() => { setExploded(true); setFocusOn(false); setSection(false); setCowl(false); }}><Glyph d={G.exploded} /><span>Exploded</span></button>
          </div>
          <span className="vb-sep" aria-hidden="true" />
          {tbtn("Section", G.section, section, toggle(setSection))}
          {tbtn("Exterior", G.cowl, cowl, toggle(setCowl))}
          {tbtn("X-ray", G.xray, xray, toggle(setXray))}
          {tbtn("Blueprint", G.blueprint, blueprint, toggle(setBlueprint))}
          {tbtn("Airflow", G.airflow, airflow, toggle(setAirflow))}
          {tbtn("Rotors", G.rotors, spin, () => setSpin(!spin), reducedMotion)}
          {tbtn("Focus sensor", G.focus, focusOn, () => setFocusOn(!focusOn))}
          <span className="vb-sep" aria-hidden="true" />
          <label className="preset"><span>View</span>
            <select defaultValue="" onChange={(e) => { if (e.target.value) { setFocusOn(false); s?.preset(e.target.value as keyof typeof PRESETS); e.target.value = ""; } }}>
              <option value="" disabled>Camera…</option>
              {Object.entries(PRESETS).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
            </select>
          </label>
          <label className="preset"><span>Module</span>
            <select value={selected ?? ""} onChange={(e) => setSelected((e.target.value || null) as ModuleId | null)}>
              <option value="">None</option>
              {MODULES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          </label>
          <button className="toggle" onClick={() => { setExploded(false); setXray(false); setAirflow(false); setSection(false); setCowl(false); setBlueprint(false); setSelected(null); setIsolated(null); setFocusOn(false); s?.reset(); setScan((n) => n + 1); }}><Glyph d={G.reset} /><span>Reset view</span></button>
          <button className="toggle" onClick={() => void s?.fullscreen()}><Glyph d={G.full} /><span>Fullscreen</span></button>
        </div>
      )}
    </div>
  );
}
