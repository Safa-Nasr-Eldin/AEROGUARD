import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { EngineView, type EngineMode } from "../EngineView";
import { MetricBars, TimeChart } from "../charts";
import { Contributions, EnginePicker, EquationLive, Illustrative, ModelSwitch, RulReadout, RulTimeline, SensorCards, SensorDetail, SignalPath, Transport } from "../components";
import { useWide } from "./Studio";
import { MODELS, SENSORS, endpointOutcome, fmt, modelLabel, pValue, score, signed } from "../data";
import { MODEL_COLOR, SENSOR_COLOR, useApp } from "../state";
import { ScoreTable } from "./Regression";

interface Slide { title: string; body: ReactNode; visual: ReactNode; wide?: boolean; engine?: EngineMode }

export function Presentation() {
  const { ev, state, dispatch, engine, go } = useApp();
  const wide = useWide();
  const [back, setBack] = useState(false);
  const [i, setI] = useState(() => Math.max(0, Math.min(9, Number(new URLSearchParams(location.hash.split("?")[1]).get("slide") ?? 1) - 1)));
  const total = ev.engines.reduce((s, e) => s + e.cycles.length, 0);
  const xs = useMemo(() => engine.cycles.map((c) => c.cycle), [engine]);
  const t = (scope: "all_test_endpoints" | "actual_rul_50_or_less" | "training_cv_pooled", k: (typeof MODELS)[number]["key"]) =>
    score(scope === "training_cv_pooled" ? ev.cvScores : ev.testScores, scope, k);
  const lengths = useMemo(() => ev.engines.map((e) => e.cycles.length), [ev.engines]);

  const slides: Slide[] = [
    { title: "The engineering problem",
      body: <><p>A turbofan's hot section and compressor wear with every flight cycle. Replace parts too early and serviceable life is wasted; too late and an engine is operated beyond its safe margin.</p><p>The question for this project: <b>from an engine's recorded operating history, how many cycles of useful life remain?</b> That quantity, remaining useful life (RUL), is what three regression models estimate.</p></>,
      engine: { cowl: true, preset: "wide" },
      visual: <div className="slide-statement float"><span>Input</span><b>age + sensor readings at a cycle</b><span>Output</span><b>predicted RUL, in operating cycles</b><span>Method</span><b>ordinary least squares regression</b></div> },
    { title: "NASA C-MAPSS FD001",
      body: <><p>Simulated run-to-failure data for a fleet of turbofans: one operating condition, one fault mode (HPC degradation), 21 sensor channels.</p><ul><li><b>{ev.fit.age.engines}</b> training engines run to failure, {ev.fit.age.n.toLocaleString("en-US")} cycles</li><li><b>{ev.engines.length}</b> test engines stopped early, {total.toLocaleString("en-US")} cycles</li><li>Official RUL known only at each test engine's last recorded cycle</li></ul></>,
      visual: <figure className="lengths"><figcaption>Recorded length of each test engine (cycles), sorted</figcaption>
        <svg viewBox={`0 0 ${lengths.length * 6} 160`} role="img" aria-label="Test engine record lengths">
          {[...lengths].sort((a, b) => a - b).map((l, k) => <rect key={k} x={k * 6} y={160 - (l / Math.max(...lengths)) * 150} width={4.5} height={(l / Math.max(...lengths)) * 150} fill="#5E7F82" />)}
        </svg><p className="note">Shortest {Math.min(...lengths)}, longest {Math.max(...lengths)} cycles.</p></figure> },
    { title: "Interactive engine anatomy", wide: true,
      body: <><p>A generic two-spool turbofan in seven modules: fan, low- and high-pressure compressors, combustor, high- and low-pressure turbines, exhaust. Select a module to highlight it; explode, x-ray or isolate it from the toolbar.</p><Illustrative>Illustrative geometry, not the simulated engine.</Illustrative></>,
      engine: { exploded: true }, visual: null },
    { title: "Sensor selection", wide: true,
      body: <><p>The models use three of the 21 channels. Sensors 3 and 11 sit at the HPC outlet (station 3), Sensor 4 at the LPT outlet (station 5), under a conditional mapping to Saxena et al. (2008) Table 2.</p><SensorCards /><Illustrative>Positions are illustrative stations, not installation coordinates.</Illustrative></>,
      engine: { focus: true }, visual: null },
    { title: "Recorded telemetry",
      body: <><EnginePicker /><Transport /><p>Engine {engine.id}, replayed from the test file. Sensor values drift as the engine degrades; the noise is in the recorded data itself.</p></>,
      visual: <div className="stack">{SENSORS.map((s) => <TimeChart key={s.key} title={`${s.label} recorded values`} xs={xs} cursor={state.cycle} height={140} compact yLabel={s.label}
        series={[{ key: s.key, label: s.label, color: SENSOR_COLOR[s.key], values: engine.cycles.map((c) => c.sensors[s.key]) }]} onScrub={(k) => dispatch({ type: "cycle", index: k })} />)}</div> },
    { title: "Regression inputs",
      body: <><p>Each model is one linear equation fitted on all training rows. The dependent variable is RUL; the independent variables are cycle and the sensors.</p>{MODELS.map((m) => <div key={m.key} className="eq-row" style={{ ["--model" as string]: MODEL_COLOR[m.key] }}><b>{m.label}</b><EquationLive model={m.key} showInputs={m.key === state.model} /></div>)}</>,
      visual: <div><h3>How {modelLabel(state.model)} builds the prediction at cycle {engine.cycles[state.cycle]?.cycle}</h3><ModelSwitch compact /><Contributions /></div> },
    { title: "RUL prediction",
      body: <><EnginePicker /><Transport /><RulReadout large /></>,
      visual: <RulTimeline height={360} /> },
    { title: "Comparing the three models",
      body: <><ModelSwitch /><p>Age alone gives every engine of the same age the same answer. Adding sensors lets two engines of the same age receive different predictions according to their condition.</p></>,
      visual: <div className="stack"><SignalPath /><RulTimeline height={260} /><SensorDetail /></div> },
    { title: "Evaluation results",
      body: <><p>On the 100 official test endpoints the expanded model has the lowest RMSE, {t("all_test_endpoints", "expanded").RMSE.toFixed(2)} cycles against {t("all_test_endpoints", "age").RMSE.toFixed(2)} for age only. The gap is largest near failure, and grouped cross-validation on training engines agrees.</p>
        <MetricBars max={50} rows={MODELS.map((m) => ({ label: `${m.label}, near failure MAE`, value: t("actual_rul_50_or_less", m.key).MAE, color: MODEL_COLOR[m.key] }))} /></>,
      visual: <ScoreTable highlight="expanded" /> },
    { title: "Conclusions and limitations",
      body: <ul className="conclusions">
        <li>Sensor information improves RUL prediction over age alone on every evaluation: official endpoint RMSE {t("all_test_endpoints", "age").RMSE.toFixed(1)} → {t("all_test_endpoints", "expanded").RMSE.toFixed(1)}, near-failure MAE {t("actual_rul_50_or_less", "age").MAE.toFixed(1)} → {t("actual_rul_50_or_less", "expanded").MAE.toFixed(1)}, CV RMSE {t("training_cv_pooled", "age").RMSE.toFixed(1)} → {t("training_cv_pooled", "expanded").RMSE.toFixed(1)}.</li>
        <li>The three sensor coefficients are jointly significant under engine-clustered inference (F = {ev.wald.F.toFixed(1)}, p {pValue(ev.wald.p)}).</li>
        <li>All models overestimate on average (expanded endpoint bias {signed(t("all_test_endpoints", "expanded").bias, 1)} cycles): predictions would err toward late maintenance.</li>
        <li>Simulated single-condition data, a conditional sensor mapping and a linear form limit how far these results generalise.</li></ul>,
      engine: { cowl: true, preset: "wide" },
      visual: <div className="slide-statement float"><span>Best model by every reported metric</span><b>Expanded: cycle + Sensors 3, 11, 4</b><span>Engines where it was the single closest at the endpoint</span><b>{ev.engines.filter((e) => { const c = endpointOutcome(e).closest; return c.length === 1 && c[0] === "expanded"; }).length} of {ev.engines.length}</b><span>Training R²</span><b>{fmt(ev.fit.expanded.r2, 3)}</b></div> },
  ];

  const n = slides.length;
  const move = useCallback((to: number) => {
    const k = Math.max(0, Math.min(n - 1, to));
    setBack(k < i);
    setI(k);
    history.replaceState(null, "", `#/present?slide=${k + 1}`);
  }, [n, i]);
  // Deep links (#/present?slide=N) also work while the deck is already open.
  useEffect(() => {
    const on = () => {
      const k = Number(new URLSearchParams(location.hash.split("?")[1]).get("slide"));
      if (k >= 1 && k <= n) setI(k - 1);
    };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, [n]);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "SELECT" || tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowRight" || e.key === "PageDown" || (e.key === " " && tag !== "BUTTON")) { e.preventDefault(); move(i + 1); }
      else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); move(i - 1); }
      else if (e.key === "Home") move(0);
      else if (e.key === "End") move(n - 1);
      else if (e.key === "Escape" && !document.fullscreenElement) go("home");
      else if (e.key.toLowerCase() === "f") void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());
    };
    addEventListener("keydown", on);
    return () => removeEventListener("keydown", on);
  }, [i, n, move, go]);

  const slide = slides[i]!;
  // One engine layer for the whole deck: it re-composes per slide and pauses when hidden.
  // Hidden slides keep the engine where the last engine slide left it.
  const engineMode: EngineMode = slides.slice(0, i + 1).reverse().find((s) => s.engine)?.engine ?? slides[0]!.engine!;
  const words = slide.title.split(" ");
  return (
    <div className={`present slide-at-${i} ${slide.engine ? "has-engine" : ""}`} aria-roledescription="presentation">
      <div className={`present-engine ${slide.engine ? "on" : ""}`}>
        <EngineView mode={engineMode} minimal={i !== 2} active={!!slide.engine} shift={wide ? (i === 2 ? -0.12 : -0.2) * innerWidth : 0} />
      </div>
      <span key={`w${i}`} className={`present-wipe ${back ? "back" : ""}`} aria-hidden="true" />
      <header className="present-bar">
        <a href="#/home" className="brand"><span className="brand-mark" aria-hidden="true" />AEROGUARD</a>
        <ol className="progress" aria-label="Slides">
          {slides.map((s, k) => (
            <li key={s.title}><button onClick={() => move(k)} aria-current={k === i ? "step" : undefined} className={k < i ? "done" : ""} title={s.title}>
              <span className="sr">{k + 1}. {s.title}</span></button></li>
          ))}
        </ol>
        <span className="present-count">{i + 1} / {n}</span>
        <button className="btn small" onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}>Fullscreen</button>
        <button className="btn small" onClick={() => go("studio")}>Exit</button>
      </header>
      <section key={i} className={`slide ${slide.wide ? "wide" : ""} ${back ? "back" : ""}`} aria-live="polite" aria-label={`Slide ${i + 1} of ${n}: ${slide.title}`}>
        <div className="slide-text">
          <span className="slide-num">{String(i + 1).padStart(2, "0")} <i>of {n}</i></span>
          <h1 aria-label={slide.title}>{words.map((w, k) => <span key={k} className="word" aria-hidden="true"><span style={{ animationDelay: `${0.05 * k + 0.15}s` }}>{w}</span></span>)}</h1>
          <div className="slide-body">{slide.body}</div>
        </div>
        <div className="slide-visual">{slide.visual}</div>
      </section>
      <footer className="present-foot">
        <button className="btn" onClick={() => move(i - 1)} disabled={i === 0}>Previous</button>
        <span className="hint">Arrow keys move between slides · F toggles fullscreen · Esc leaves</span>
        <button className="btn primary" onClick={() => move(i + 1)} disabled={i === n - 1}>Next</button>
      </footer>
    </div>
  );
}
