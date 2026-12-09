import { useMemo, useState } from "react";
import { TimeChart } from "../charts";
import { ModelSwitch } from "../components";
import { closestCounts, describeClosest, endpointOutcome, fmt, modelLabel, MODELS, signed } from "../data";
import { ACTUAL_COLOR, MODEL_COLOR, useApp } from "../state";

type Sort = "id" | "actual" | "error" | "length";

/** Every test endpoint as a dumbbell: official RUL to the selected model's prediction, on one cycle scale. */
export function Fleet() {
  const { ev, state, dispatch, go } = useApp();
  const [sort, setSort] = useState<Sort>("actual");
  const [near, setNear] = useState(false);
  const [focus, setFocus] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number[]>([]);
  const m = state.model;
  const rows = useMemo(() => ev.engines.map((e) => ({ e, o: endpointOutcome(e), pred: e.cycles[e.cycles.length - 1]!.predictions[m] })), [ev.engines, m]);
  const shown = rows.filter((r) => !near || r.o.actual <= 50).sort((a, b) =>
    sort === "id" ? a.e.id - b.e.id : sort === "actual" ? a.o.actual - b.o.actual || a.e.id - b.e.id : sort === "length" ? b.e.cycles.length - a.e.cycles.length : Math.abs(b.o.errors[m]) - Math.abs(a.o.errors[m]));
  const counts = useMemo(() => closestCounts(ev.engines, (e) => !near || e.actualRul <= 50), [ev.engines, near]);
  const max = Math.ceil(Math.max(...rows.map((r) => Math.max(r.o.actual, r.pred))) / 50) * 50;
  const pct = (v: number) => `${(Math.max(0, v) / max) * 100}%`;
  const focusId = focus ?? pinned[pinned.length - 1] ?? shown[0]?.e.id ?? null;
  const f = rows.find((r) => r.e.id === focusId);
  const pin = (id: number) => setPinned((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id].slice(-3)));
  const fxs = useMemo(() => f?.e.cycles.map((c) => c.cycle) ?? [], [f]);
  return (
    <div className="page fleet">
      <header className="page-head">
        <h1>Fleet explorer</h1>
        <p>All 100 FD001 test engines at their last recorded cycle, the only point where the official RUL is known. Each line runs from the official RUL to {modelLabel(m)}'s prediction. Hover to inspect an engine; select to pin it for comparison.</p>
      </header>
      <div className="fleet-controls">
        <ModelSwitch compact />
        <label>Sort by
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="id">Engine number</option><option value="actual">Official RUL, lowest first</option>
            <option value="error">Largest error first</option><option value="length">Longest record first</option>
          </select>
        </label>
        <label className="check"><input type="checkbox" checked={near} onChange={(e) => setNear(e.target.checked)} /> Only engines with actual RUL ≤ 50</label>
      </div>
      <div className="fleet-summary" aria-live="polite">
        <span>Single closest model across {counts.engines} engines:</span>
        {MODELS.map((mm) => <span key={mm.key} className="fs-item"><span className="swatch" style={{ background: MODEL_COLOR[mm.key] }} />{mm.label} <b>{counts.sole[mm.key]}</b></span>)}
        {counts.ties > 0 && <span className="fs-item">Ties <b>{counts.ties}</b></span>}
      </div>
      <div className="fleet-layout">
        <div className="fleet-field" style={{ ["--model" as string]: MODEL_COLOR[m] }} onPointerLeave={() => setFocus(null)}>
          <div className="ff-axis" aria-hidden="true">{Array.from({ length: max / 50 + 1 }, (_, k) => <span key={k} style={{ left: pct(k * 50) }}>{k * 50}</span>)}</div>
          <ol key={`${sort}-${m}-${near}`} className="ff-rows">
            {shown.map(({ e, o, pred }, i) => {
              const err = o.errors[m];
              return (
                <li key={e.id} style={{ ["--i" as string]: i }}>
                  <button className={`ff-row ${focusId === e.id ? "focus" : ""} ${pinned.includes(e.id) ? "pinned" : ""}`} aria-pressed={pinned.includes(e.id)}
                    onPointerEnter={() => setFocus(e.id)} onFocus={() => setFocus(e.id)} onClick={() => pin(e.id)}
                    aria-label={`Engine ${e.id}: official RUL ${o.actual}, ${modelLabel(m)} predicted ${pred.toFixed(1)}. ${describeClosest(o)}. Select to pin for comparison.`}>
                    <span className="ff-id">{e.id}</span>
                    <span className="ff-track">
                      <span className={`ff-err ${err > 0 ? "over" : "under"}`} style={{ left: pct(Math.min(o.actual, pred)), width: `${(Math.abs(err) / max) * 100}%`, transformOrigin: err > 0 ? "left" : "right" }} />
                      <span className="ff-act" style={{ left: pct(o.actual) }} />
                      <span className="ff-pred" style={{ left: pct(pred) }} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          <p className="note"><span className="key-act" /> official RUL <span className="key-pred" /> prediction. Red lines overestimate remaining life, blue lines underestimate it. Scale in cycles.</p>
        </div>
        <aside className="fleet-focus" aria-live="polite">
          {f && (
            <div key={f.e.id} className="ffc">
              <span className="ffc-k">Engine</span>
              <b className="ffc-id">{f.e.id}</b>
              <dl className="ffc-figs">
                <div><dt>Official RUL</dt><dd style={{ color: ACTUAL_COLOR }}>{f.o.actual}</dd></div>
                {MODELS.map((mm) => <div key={mm.key} className={mm.key === m ? "on" : ""}><dt><span className="swatch" style={{ background: MODEL_COLOR[mm.key] }} />{mm.label}</dt><dd>{fmt(f.e.cycles[f.e.cycles.length - 1]!.predictions[mm.key], 1)} <small>{signed(f.o.errors[mm.key], 1)}</small></dd></div>)}
              </dl>
              <p className="ffc-note">{f.e.cycles.length} recorded cycles. {describeClosest(f.o)}.</p>
              <TimeChart title={`Engine ${f.e.id}: predicted RUL by cycle, three models`} xs={fxs} cursor={fxs.length - 1} height={150} compact yLabel="Predicted RUL" drawKey={f.e.id}
                series={MODELS.map((mm) => ({ key: mm.key, label: mm.label, color: MODEL_COLOR[mm.key], values: f.e.cycles.map((c) => c.predictions[mm.key]), width: mm.key === m ? 2.2 : 1.1, muted: mm.key !== m }))}
                markers={[{ x: fxs[fxs.length - 1]!, y: f.o.actual, color: ACTUAL_COLOR, label: `Actual ${f.o.actual}` }]} />
              <div className="ffc-actions">
                <button className="btn small primary" onClick={() => { dispatch({ type: "engine", id: f.e.id, cycle: f.e.cycles.length - 1 }); go("studio"); }}>Open in studio at last cycle</button>
                <button className="btn small" onClick={() => pin(f.e.id)}>{pinned.includes(f.e.id) ? "Unpin" : "Pin for comparison"}</button>
              </div>
            </div>
          )}
          {pinned.length > 0 && (
            <table className="scores compare">
              <caption>Pinned engines (up to three)</caption>
              <thead><tr><th scope="col">Engine</th><th scope="col">Cycles</th><th scope="col">Official</th>{MODELS.map((mm) => <th key={mm.key} scope="col">{mm.label}</th>)}</tr></thead>
              <tbody>{pinned.map((id) => { const r = rows.find((q) => q.e.id === id)!; return (
                <tr key={id}><th scope="row"><button className="link" onClick={() => setFocus(id)}>{id}</button></th><td>{r.e.cycles.length}</td><td>{r.o.actual}</td>
                  {MODELS.map((mm) => <td key={mm.key}>{fmt(r.e.cycles[r.e.cycles.length - 1]!.predictions[mm.key], 1)}<small> {signed(r.o.errors[mm.key], 0)}</small></td>)}</tr>); })}</tbody>
            </table>
          )}
        </aside>
      </div>
    </div>
  );
}
