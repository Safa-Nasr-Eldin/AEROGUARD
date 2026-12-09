import { lazy, Suspense, useCallback, useEffect, useMemo, useReducer, useState } from "react";
import { DataError, loadEvidence, type Evidence } from "./data";
import { Ctx, initialState, reducer, VIEWS, type AppCtx, type ViewId } from "./state";
import { Home } from "./views/Home";
import { Telemetry } from "./views/Telemetry";
import { Regression } from "./views/Regression";
import { Fleet } from "./views/Fleet";
import { Methodology } from "./views/Methodology";

// The 3D views are code-split so the scientific views never wait for three.js.
const Studio = lazy(() => import("./views/Studio").then((m) => ({ default: m.Studio })));
const Presentation = lazy(() => import("./views/Presentation").then((m) => ({ default: m.Presentation })));

const viewFromHash = (): ViewId => {
  const id = location.hash.replace(/^#\/?/, "").split("?")[0];
  return (VIEWS.find((v) => v.id === id)?.id ?? "home") as ViewId;
};

function useReducedMotion() {
  const q = "(prefers-reduced-motion: reduce)";
  const [reduced, setReduced] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const mq = matchMedia(q);
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduced;
}

export function App() {
  const [ev, setEv] = useState<Evidence | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState<ViewId>(viewFromHash);
  const [state, dispatch] = useReducer(reducer, initialState);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    let live = true;
    loadEvidence().then((e) => live && setEv(e)).catch((e: unknown) => live && setError(e instanceof DataError || e instanceof Error ? e.message : String(e)));
    return () => { live = false; };
  }, [attempt]);

  useEffect(() => {
    const on = () => setView(viewFromHash());
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  useEffect(() => { document.title = `AEROGUARD — ${VIEWS.find((v) => v.id === view)?.label}`; }, [view]);

  const go = useCallback((v: ViewId) => { location.hash = `/${v}`; window.scrollTo({ top: 0 }); }, []);
  const engine = ev?.engines.find((e) => e.id === state.engine);
  const last = (engine?.cycles.length ?? 1) - 1;

  useEffect(() => {
    if (!state.playing) return;
    const id = setInterval(() => dispatch({ type: "tick", last }), 1000 / state.speed);
    return () => clearInterval(id);
  }, [state.playing, state.speed, last]);

  const ctx = useMemo<AppCtx | null>(() => (ev && engine ? { ev, state, dispatch, engine, go, reducedMotion } : null), [ev, engine, state, go, reducedMotion]);

  if (error) {
    return (
      <main className="fatal" role="alert">
        <h1>The evidence files could not be loaded</h1>
        <p>{error}</p>
        <p>Run <code>npm run data:sync</code> in <code>studio/</code> to copy the canonical R exports, then retry.</p>
        <button className="btn primary" onClick={() => { setError(null); setAttempt((a) => a + 1); }}>Retry</button>
      </main>
    );
  }
  if (!ctx) return <main className="loading" aria-busy="true"><span className="loading-mark" />Validating 13,096 recorded cycles against the R model evidence…</main>;

  if (view === "present") {
    return <Ctx.Provider value={ctx}><Suspense fallback={<main className="loading">Loading presentation…</main>}><Presentation /></Suspense></Ctx.Provider>;
  }
  return (
    <Ctx.Provider value={ctx}>
      <div className={`shell shell-${view}`}>
        <span key={`t-${view}`} className="transit" aria-hidden="true" />
        <header className={`topbar ${view === "home" ? "over" : ""}`}>
          <a href="#/home" className="brand" aria-label="AEROGUARD overview"><span className="brand-mark" aria-hidden="true" />AEROGUARD</a>
          <nav aria-label="Primary">
            {VIEWS.map((v) => (
              <a key={v.id} href={`#/${v.id}`} aria-current={v.id === view ? "page" : undefined} className={v.id === "present" ? "nav-present" : undefined}>{v.label}</a>
            ))}
          </nav>
        </header>
        <main id="main" key={view} className={`view view-${view}`}>
          {view === "home" && <Home />}
          {view === "studio" && <Suspense fallback={<div className="loading">Loading engine studio…</div>}><Studio /></Suspense>}
          {view === "telemetry" && <Telemetry />}
          {view === "regression" && <Regression />}
          {view === "fleet" && <Fleet />}
          {view === "method" && <Methodology />}
        </main>
      </div>
    </Ctx.Provider>
  );
}
