// Hand-built SVG charts (no chart dependency). Values are passed in untouched;
// these components only scale and draw them.
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setWidth(Math.max(40, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

export function ticks(lo: number, hi: number, n = 5): number[] {
  const span = hi - lo || 1;
  const step0 = span / n, mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) ?? step0;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}

function extent(values: number[], pad = 0.06): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (const v of values) { if (v < lo) lo = v; if (v > hi) hi = v; }
  if (!Number.isFinite(lo)) return [0, 1];
  const p = (hi - lo || Math.abs(hi) || 1) * pad;
  return [lo - p, hi + p];
}

export interface Series { key: string; label: string; color: string; values: number[]; width?: number; dash?: string; muted?: boolean }
export interface Marker { x: number; y: number; color: string; label: string }

const fmtTick = (v: number) => (Math.abs(v) >= 1000 ? v.toLocaleString("en-US", { maximumFractionDigits: 0 }) : String(+v.toFixed(2)));

/**
 * Line chart over cycles with a scrub cursor. Keyboard: arrows step, Home/End jump.
 * `drawKey` replays the line draw-in when it changes; `hover`/`onHover` drive a ghost cursor
 * that several charts can share. Values are drawn untouched: only the reveal is animated.
 */
export function TimeChart({ xs, series, cursor, onScrub, height = 220, yLabel, markers = [], yDomain, title, compact, drawKey, hover, onHover, digits = 2 }: {
  xs: number[]; series: Series[]; cursor: number; onScrub?: (i: number) => void; height?: number; yLabel: string;
  markers?: Marker[]; yDomain?: [number, number]; title: string; compact?: boolean; drawKey?: string | number;
  hover?: number | null; onHover?: (i: number | null) => void; digits?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const m = compact ? { l: 44, r: 10, t: 10, b: 22 } : { l: 56, r: 16, t: 14, b: 30 };
  const iw = width - m.l - m.r, ih = height - m.t - m.b;
  const [x0, x1] = [xs[0] ?? 1, xs[xs.length - 1] ?? 1];
  const [y0, y1] = yDomain ?? extent([...series.flatMap((s) => s.values), ...markers.map((k) => k.y)]);
  const sx = (x: number) => m.l + ((x - x0) / (x1 - x0 || 1)) * iw;
  const sy = (y: number) => m.t + (1 - (y - y0) / (y1 - y0 || 1)) * ih;
  const path = (vals: number[]) => vals.map((v, i) => `${i ? "L" : "M"}${sx(xs[i] ?? 0).toFixed(1)},${sy(v).toFixed(1)}`).join("");
  const dragging = useRef(false);
  const toIndex = useCallback((clientX: number, el: Element) => {
    const r = el.getBoundingClientRect();
    const x = x0 + ((clientX - r.left - m.l) / iw) * (x1 - x0);
    return Math.max(0, Math.min(xs.length - 1, Math.round(x - x0)));
  }, [x0, x1, iw, m.l, xs.length]);
  const onDown = (e: PointerEvent<SVGSVGElement>) => { if (!onScrub) return; dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); onScrub(toIndex(e.clientX, e.currentTarget)); };
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    if (dragging.current && onScrub) onScrub(toIndex(e.clientX, e.currentTarget));
    else if (onHover && e.pointerType === "mouse") onHover(toIndex(e.clientX, e.currentTarget));
  };
  const onKey = (e: KeyboardEvent) => {
    if (!onScrub) return;
    const step = e.shiftKey ? 10 : 1;
    const next = e.key === "ArrowRight" ? cursor + step : e.key === "ArrowLeft" ? cursor - step : e.key === "Home" ? 0 : e.key === "End" ? xs.length - 1 : null;
    if (next === null) return;
    e.preventDefault();
    onScrub(Math.max(0, Math.min(xs.length - 1, next)));
  };
  const cx = sx(xs[cursor] ?? x0);
  return (
    <div ref={ref} className="chart">
      <svg width={width} height={height} role={onScrub ? "slider" : "img"} aria-label={title}
        aria-valuemin={onScrub ? x0 : undefined} aria-valuemax={onScrub ? x1 : undefined} aria-valuenow={onScrub ? xs[cursor] : undefined}
        aria-valuetext={onScrub ? `Cycle ${xs[cursor]}` : undefined} tabIndex={onScrub ? 0 : undefined}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={() => (dragging.current = false)} onPointerLeave={() => onHover?.(null)} onKeyDown={onKey}
        style={{ cursor: onScrub ? "ew-resize" : "default", touchAction: "none" }}>
        {ticks(y0, y1, compact ? 3 : 4).map((v) => (
          <g key={v}><line x1={m.l} x2={width - m.r} y1={sy(v)} y2={sy(v)} className="grid" /><text x={m.l - 8} y={sy(v) + 4} className="tick" textAnchor="end">{fmtTick(v)}</text></g>
        ))}
        {ticks(x0, x1, compact ? 4 : 8).map((v) => <text key={v} x={sx(v)} y={height - (compact ? 6 : 10)} className="tick" textAnchor="middle">{v}</text>)}
        {!compact && <text x={14} y={m.t + ih / 2} className="axis" transform={`rotate(-90 14 ${m.t + ih / 2})`} textAnchor="middle">{yLabel}</text>}
        <g key={drawKey ?? "static"} className={drawKey !== undefined && width > 40 ? "draw" : undefined}>
          {series.map((s) => <path key={s.key} d={path(s.values)} fill="none" stroke={s.color} strokeWidth={s.width ?? 1.6} strokeDasharray={s.dash}
            pathLength={s.dash ? undefined : 1} className={s.dash ? undefined : "line"} opacity={s.muted ? 0.35 : 1} strokeLinejoin="round" />)}
        </g>
        <line x1={0} x2={0} y1={m.t} y2={m.t + ih} className="cursor" style={{ transform: `translateX(${cx}px)` }} />
        {series.filter((s) => !s.muted).map((s) => s.values[cursor] !== undefined && <circle key={s.key} cx={cx} cy={sy(s.values[cursor]!)} r={3.5} fill={s.color} stroke="#0B100E" strokeWidth={1.5} className="cursor-dot" />)}
        {hover != null && xs[hover] !== undefined && (
          <g className="hover" pointerEvents="none">
            <line x1={sx(xs[hover]!)} x2={sx(xs[hover]!)} y1={m.t} y2={m.t + ih} />
            {series.filter((s) => !s.muted).map((s, k) => s.values[hover] !== undefined && (
              <g key={s.key}>
                <circle cx={sx(xs[hover]!)} cy={sy(s.values[hover]!)} r={3} fill="none" stroke={s.color} />
                <text x={sx(xs[hover]!) + (sx(xs[hover]!) > width - 110 ? -8 : 8)} y={m.t + 12 + k * 14} textAnchor={sx(xs[hover]!) > width - 110 ? "end" : "start"} fill={s.color}>
                  {k === 0 ? `cycle ${xs[hover]} · ` : ""}{s.values[hover]!.toFixed(digits)}
                </text>
              </g>
            ))}
          </g>
        )}
        {markers.map((k) => (
          <g key={k.label}><rect x={sx(k.x) - 5} y={sy(k.y) - 5} width={10} height={10} fill={k.color} transform={`rotate(45 ${sx(k.x)} ${sy(k.y)})`} />
            <text x={sx(k.x) - 10} y={sy(k.y) - 10} className="marker-label" textAnchor="end" fill={k.color}>{k.label}</text></g>
        ))}
      </svg>
    </div>
  );
}

export interface Point { x: number; y: number; id: number | string; color: string; title: string }

/** Scatter with an optional y = x reference (actual vs predicted) or y = 0 (residuals). */
export function Scatter({ points, xLabel, yLabel, reference, height = 300, title, onSelect, selected, domain }: {
  points: Point[]; xLabel: string; yLabel: string; reference: "identity" | "zero"; height?: number; title: string;
  onSelect?: (id: Point["id"]) => void; selected?: Point["id"]; domain?: { x: [number, number]; y: [number, number] };
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const m = { l: 56, r: 14, t: 12, b: 40 };
  const iw = width - m.l - m.r, ih = height - m.t - m.b;
  const allX = points.map((p) => p.x), allY = points.map((p) => p.y);
  const both = extent([...allX, ...allY], 0.04);
  const [x0, x1] = domain?.x ?? (reference === "identity" ? both : extent(allX, 0.04));
  const [y0, y1] = domain?.y ?? (reference === "identity" ? both : extent([...allY, 0], 0.08));
  const sx = (x: number) => m.l + ((x - x0) / (x1 - x0)) * iw;
  const sy = (y: number) => m.t + (1 - (y - y0) / (y1 - y0)) * ih;
  return (
    <div ref={ref} className="chart">
      <svg width={width} height={height} role="img" aria-label={title}>
        {ticks(y0, y1, 5).map((v) => <g key={`y${v}`}><line x1={m.l} x2={width - m.r} y1={sy(v)} y2={sy(v)} className="grid" /><text x={m.l - 8} y={sy(v) + 4} className="tick" textAnchor="end">{fmtTick(v)}</text></g>)}
        {ticks(x0, x1, 6).map((v) => <text key={`x${v}`} x={sx(v)} y={height - 22} className="tick" textAnchor="middle">{fmtTick(v)}</text>)}
        <text x={m.l + iw / 2} y={height - 4} className="axis" textAnchor="middle">{xLabel}</text>
        <text x={14} y={m.t + ih / 2} className="axis" transform={`rotate(-90 14 ${m.t + ih / 2})`} textAnchor="middle">{yLabel}</text>
        {reference === "identity"
          ? <line x1={sx(Math.max(x0, y0))} y1={sy(Math.max(x0, y0))} x2={sx(Math.min(x1, y1))} y2={sy(Math.min(x1, y1))} className="ref" />
          : <line x1={m.l} x2={width - m.r} y1={sy(0)} y2={sy(0)} className="ref" />}
        {points.map((p) => (
          <circle key={p.id} className="pt" cx={sx(p.x)} cy={sy(p.y)} r={p.id === selected ? 6 : 3.6} fill={p.color} fillOpacity={p.id === selected ? 1 : 0.78}
            stroke={p.id === selected ? "#E6EAE7" : "none"} strokeWidth={2} onClick={onSelect ? () => onSelect(p.id) : undefined}
            style={{ cursor: onSelect ? "pointer" : "default", animationDelay: `${(typeof p.id === "number" ? p.id : 0) * 6}ms` }}><title>{p.title}</title></circle>
        ))}
      </svg>
    </div>
  );
}

/** Horizontal metric bars, one group per model. */
export function MetricBars({ rows, max, unit = "cycles" }: { rows: { label: string; value: number; color: string; note?: ReactNode }[]; max: number; unit?: string }) {
  return (
    <div className="bars">
      {rows.map((r) => (
        <div className="bar-row" key={r.label}>
          <span className="bar-label">{r.label}</span>
          <span className="bar-track"><span className="bar-fill" style={{ transform: `scaleX(${Math.max(0, Math.min(1, Math.abs(r.value) / max))})`, background: r.color }} /></span>
          <span className="bar-value">{r.value.toFixed(2)} <small>{unit}</small></span>
        </div>
      ))}
    </div>
  );
}

export function Sparkline({ values, cursor, color, height = 34 }: { values: number[]; cursor: number; color: string; height?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [lo, hi] = extent(values, 0.1);
  const sx = (i: number) => (i / Math.max(1, values.length - 1)) * (width - 4) + 2;
  const sy = (v: number) => 2 + (1 - (v - lo) / (hi - lo || 1)) * (height - 4);
  const d = values.map((v, i) => `${i ? "L" : "M"}${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join("");
  return (
    <div ref={ref} className="spark" aria-hidden="true">
      {width > 0 && <svg width={width} height={height}><path d={d} fill="none" stroke={color} strokeWidth={1.3} opacity={0.9} />
        {values[cursor] !== undefined && <circle cx={sx(cursor)} cy={sy(values[cursor]!)} r={3} fill={color} />}</svg>}
    </div>
  );
}
