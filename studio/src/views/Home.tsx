import { useEffect, useMemo, useRef, useState, type PointerEvent as RPE } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { TimeChart } from "../charts";
import { useGaugeMax } from "../components";
import {
  MODELS, MODEL_TERMS, SENSORS, SENSOR_INFO, TERM_LABEL, contributions, describeError, endpointOutcome, fmt, inputs, score, signed,
  type ModelKey, type Scope, type SensorKey, type Term,
} from "../data";
import { EngineScene, MODULES, onEngineProgress, type ScreenPoint, type View } from "../engine3d";
import { smoothstep } from "../motion";
import { MODEL_COLOR, SENSOR_COLOR, useApp, type ViewId } from "../state";
import "../film.css";

gsap.registerPlugin(ScrollTrigger, SplitText);

const SENSOR_ORDER: SensorKey[] = ["sensor_3", "sensor_11", "sensor_4"];
type Key = "hero" | "stats" | "mega" | "inside" | "stack" | "signals" | "ribbons" | "math" | "split" | "table" | "life" | "horizon" | "faq" | "enter" | "foot";
interface Comp { vis: number; shot: View; shift: number; cowl: boolean; section: boolean; exploded: boolean; blueprint: boolean; focus: SensorKey | null; spin: boolean }
const WIDE: View = { pos: [7.6, 3.2, 10.5], target: [-1.6, 0, 0] };

/** Engine state for section `key` at local progress p (0..1). The engine is one persistent layer behind the film. */
function compose(key: Key, p: number, w: number, sensorShot: (k: SensorKey) => View | null): Comp {
  const base: Comp = { vis: 0, shot: WIDE, shift: 0, cowl: false, section: false, exploded: false, blueprint: false, focus: null, spin: true };
  const wide = w > 900 ? 1 : 0;
  switch (key) {
    case "hero": return { ...base, vis: 0.9, cowl: true, shot: { pos: [6.6, 3.4, 10.8], target: [-1.3, 2.7, 0] }, shift: -0.27 * w * wide };
    case "inside": {
      const exploded = p > 0.55;
      return { ...base, vis: 1, cowl: p < 0.28, section: p > 0.18 && p < 0.55, exploded,
        shot: exploded ? { pos: [-0.7, 2.7, 12.2], target: [-1.95, 0.15, 0] } : { pos: [2.6, 1.9, 9.8], target: [-1.5, 0, 0] } };
    }
    case "stack": return { ...base, vis: 1, shot: { pos: [2.9, 1.2, 4.6], target: [-1.35, -0.05, 0] }, shift: 0.2 * w * wide };
    case "signals": {
      const k = SENSOR_ORDER[Math.min(2, Math.floor(p * 3))]!;
      const v = sensorShot(k);
      const shot: View = v ? { pos: v.pos.map((c, j) => c + [2.0, 0.8, 2.4][j]!) as View["pos"], target: v.target } : { pos: [1, 1, 5], target: [-2, 0, 0] };
      return { ...base, vis: 1, focus: k, shot, shift: 0.2 * w * wide };
    }
    case "math": return { ...base, vis: 0.32, blueprint: true, spin: false, shot: { pos: [-1.6, 0.9, 11.5], target: [-1.6, 2.6, 0] } };
        default: return base;
  }
}

function rng(seed: number) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// Decorative regression notation only: no numbers, so nothing here can be read as data.
const GLYPHS = ["ŷ", "β₀", "Σ βᵢ·(xᵢ − x̄ᵢ)", "R²", "s₃", "s₁₁", "s₄", "t", "x − x̄", "ε", "∂ŷ/∂t", "β·Δx", "min Σ e²", "ŷ = Xβ"];

function Loader({ done }: { done: boolean }) {
  const [f, setF] = useState(0);
  useEffect(() => onEngineProgress(setF), []);
  return (
    <div className={`intro-loader ${done ? "out" : ""}`} aria-hidden={done} role="status">
      <b>AEROGUARD</b>
      <span className="pct">{Math.round(f * 100)}%</span>
      <span className="bar"><span style={{ transform: `scaleX(${f})` }} /></span>
      <small>Loading engine geometry</small>
    </div>
  );
}

export function Home() {
  const { ev, go, dispatch, reducedMotion } = useApp();
  // Feature the near-failure test engine where sensors help most at the endpoint (chosen from data, not by hand).
  const featured = useMemo(() => {
    const near = ev.engines.filter((e) => e.actualRul <= 50);
    return near.reduce((best, e) => {
      const o = endpointOutcome(e), b = endpointOutcome(best);
      const gain = (x: typeof o) => Math.abs(x.errors.age) - Math.abs(x.errors.expanded);
      return gain(o) > gain(b) ? e : best;
    }, near[0] ?? ev.engines[0]!);
  }, [ev.engines]);
  const lastIdx = featured.cycles.length - 1;
  const lastRec = featured.cycles[lastIdx]!;
  const xs = useMemo(() => featured.cycles.map((c) => c.cycle), [featured]);
  const gaugeMax = useGaugeMax();
  const totalCycles = ev.engines.reduce((s, e) => s + e.cycles.length, 0);
  const n = (v: number) => v.toLocaleString("en-US");

  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<EngineScene | null>(null);
  const hotRefs = useRef<Partial<Record<SensorKey, HTMLSpanElement | null>>>({});
  const introRef = useRef<gsap.core.Timeline | null>(null);
  const [ready, setReady] = useState(false);
  const readyRef = useRef(false);
  const [failed, setFailed] = useState(false);
  const [phase, setPhase] = useState(0); // inside: cowl / section / exploded
  const [step, setStep] = useState(0); // signals: sensor step
  const [terms, setTerms] = useState(reducedMotion ? 5 : 0); // math: lit terms
  const [life, setLife] = useState(reducedMotion ? 3 : 0); // timeline step
  const [revealed, setRevealed] = useState(false);
  const [col, setCol] = useState(2);
  const [scope, setScope] = useState<Scope>("all_test_endpoints");

  // ---- persistent engine layer ----
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    let s: EngineScene;
    try { s = new EngineScene(el, reducedMotion, { interactive: false }); } catch { queueMicrotask(() => { setFailed(true); setReady(true); }); return; }
    sceneRef.current = s;
    window.__AEROGUARD = { scene: s };
    s.onFrame = () => {
      for (const [k, l] of Object.entries(s.hotspotScreen()) as [SensorKey, ScreenPoint][]) {
        const b = hotRefs.current[k];
        if (b) { b.style.transform = `translate(${l.x.toFixed(1)}px, ${l.y.toFixed(1)}px)`; b.dataset.vis = l.visible ? "1" : "0"; }
      }
    };
    const minShow = new Promise((r) => setTimeout(r, reducedMotion ? 0 : 900));
    s.load().then(() => minShow).then(() => {
      const c = compose("hero", 0, innerWidth, (k) => s.sensorShot(k));
      s.setFrameShift(c.shift); s.setCowl(true); s.setFlags({ spin: !reducedMotion });
      s.intro(c.shot);
      setReady(true);
    }).catch(() => { setFailed(true); setReady(true); });
    const safety = setTimeout(() => setReady(true), 8000);
    return () => { clearTimeout(safety); s.dispose(); sceneRef.current = null; if (window.__AEROGUARD?.scene === s) delete window.__AEROGUARD; };
  }, [reducedMotion]);

  // Applies a composition to the engine, touching only what changed.
  const last = useRef<Partial<Comp> & { key?: Key }>({});
  const apply = useRef((key: Key, p: number) => {
    const s = sceneRef.current, cv = canvasRef.current;
    if (!s || !cv || !readyRef.current) return;
    const c = compose(key, p, innerWidth, (k) => s.sensorShot(k));
    const L = last.current;
    if (L.vis !== c.vis) {
      if (c.vis > 0) s.setActive(true);
      gsap.to(cv, { opacity: c.vis, duration: reducedMotion ? 0 : 0.9, ease: "power2.out", overwrite: true, onComplete: () => { if (c.vis === 0) s.setActive(false); } });
    }
    if (c.vis > 0 && (L.key !== key || L.shot?.pos.join() !== c.shot.pos.join())) s.followShot(c.shot);
    {
      if (L.shift !== c.shift) s.setFrameShift(c.shift, true);
      if (L.cowl !== c.cowl) s.setCowl(c.cowl);
      if (L.section !== c.section) s.setSection(c.section);
      if (L.exploded !== c.exploded) s.setExploded(c.exploded, false);
      if (L.blueprint !== c.blueprint) s.setBlueprint(c.blueprint);
      if (L.focus !== c.focus) s.focusSensor(c.focus, false);
      if (L.spin !== c.spin) s.setFlags({ spin: c.spin && !reducedMotion });
      // Hidden sections still reset modes, so the engine never reappears in a stale state.
      last.current = { ...c, key, shot: c.vis > 0 ? c.shot : L.shot };
    }
  });

  // ---- choreography ----
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const q = <T extends Element = HTMLElement>(sel: string) => [...root.querySelectorAll<T & Element>(sel)] as T[];
    const one = <T extends Element = HTMLElement>(sel: string) => root.querySelector(sel) as T;
    const mm = gsap.matchMedia();
    mm.add({ motion: "(prefers-reduced-motion: no-preference)", desktop: "(min-width: 901px)" }, (ctx) => {
      const { motion, desktop } = ctx.conditions as { motion: boolean; desktop: boolean };
      const film = motion && desktop; // full pinned film; otherwise a calm, readable stack
      const driver = (key: Key, trigger: Element, opts: ScrollTrigger.Vars = {}, onP?: (p: number) => void) => ({
        trigger, start: "top 55%", end: "bottom 55%", ...opts,
        onToggle: (st: ScrollTrigger) => { root.classList.toggle(`in-${key}`, st.isActive); if (st.isActive) apply.current(key, st.progress); },
        onUpdate: (st: ScrollTrigger) => { if (st.isActive) apply.current(key, st.progress); onP?.(st.progress); },
      });
      const pinned = (key: Key, sel: string, len: string, onP?: (p: number) => void) => {
        const sec = one(sel);
        return gsap.timeline({ defaults: { ease: "none" }, scrollTrigger: film
          ? driver(key, sec, { start: "top top", end: `+=${len}`, pin: true, scrub: 1, anticipatePin: 1 }, onP)
          : driver(key, sec, {}, onP) });
      };
      const split = (el: Element, type = "chars,words,lines") => SplitText.create(el, { type, mask: "lines", linesClass: "f-line" });

      // 1 Hero: intro (played when the engine is ready), then scroll-out with parallax glyphs.
      ScrollTrigger.create(driver("hero", one(".f-hero"), { start: "top bottom", end: "bottom 55%" }));
      if (motion) {
        const h1 = split(one(".f-hero h1"));
        // background-clip text does not reach transformed children, so the gradient is laid per glyph.
        const gc = h1.chars.filter((c) => (c as HTMLElement).closest(".grad")) as HTMLElement[];
        gc.forEach((c, i) => { c.style.color = gsap.utils.interpolate("#F0FFF6", "#36D17D", i / Math.max(1, gc.length - 1)); });
        const tl = gsap.timeline({ paused: true });
        tl.from(".film-cone", { opacity: 0, scaleY: 0.2, duration: 1.8, ease: "expo.out" })
          .from(h1.chars, { yPercent: 120, opacity: 0, filter: "blur(10px)", stagger: 0.018, duration: 1.1, ease: "expo.out" }, 0.25)
          .from(".f-hero .f-eyebrow, .f-hero .lede, .f-hero .actions, .f-hero-facts, .f-scroll", { y: 24, opacity: 0, stagger: 0.08, duration: 1, ease: "expo.out" }, 0.7)
          .from(".f-glyph", { opacity: 0, scale: 0.6, stagger: { each: 0.05, from: "random" }, duration: 1.4, ease: "expo.out" }, 0.4)
          .to(".film-cone", { keyframes: { opacity: [1, 0.55, 1, 0.8, 1] }, duration: 0.6, ease: "none" }, 1.1);
        introRef.current = tl;
        if (readyRef.current) tl.play();
        q(".f-glyph").forEach((g) => gsap.to(g, { y: gsap.utils.random(-26, 26), x: gsap.utils.random(-14, 14), rotation: gsap.utils.random(-6, 6), duration: gsap.utils.random(4, 7), yoyo: true, repeat: -1, ease: "sine.inOut" }));
        gsap.timeline({ scrollTrigger: { trigger: ".f-hero", start: "top top", end: "bottom top", scrub: 0.6 } })
          .to(".f-hero .copy", { yPercent: -40, opacity: 0, ease: "none" }, 0)
          .to(".f-glyphs", { yPercent: -25, ease: "none" }, 0)
          .to(".film-cone", { opacity: 0.35, ease: "none" }, 0);
      }

      // 2 Stats: crosshair lines draw, numbers rise glyph by glyph (the exact text, never interpolated).
      ScrollTrigger.create(driver("stats", one(".f-stats")));
      if (motion) {
        const st = { trigger: ".f-grid", start: "top 85%", end: "top 30%", scrub: 1 };
        gsap.from(".f-grid .ln.h", { scaleX: 0, stagger: 0.1, scrollTrigger: st });
        gsap.from(".f-grid .ln.v", { scaleY: 0, stagger: 0.1, scrollTrigger: st });
        split(one(".f-stats h2"), "words,lines").words.forEach((w, i) => gsap.from(w, { yPercent: 110, duration: 1, delay: i * 0.03, ease: "expo.out", scrollTrigger: { trigger: ".f-stats h2", start: "top 85%", toggleActions: "play none none reverse" } }));
        q(".f-stat").forEach((s) => {
          const ch = split(s.querySelector("b")!, "chars").chars;
          gsap.timeline({ scrollTrigger: { trigger: s, start: "top 88%", toggleActions: "play none none reverse" } })
            .from(ch, { yPercent: 110, stagger: 0.05, duration: 0.9, ease: "expo.out" })
            .from(s.querySelector("span"), { opacity: 0, y: 10, duration: 0.6 }, 0.3);
        });
      }

      // 3 Mega line: pinned, scrubbed sideways.
      {
        const line = one(".f-mega-line");
        const tl = pinned("mega", ".f-mega", "260%");
        if (film) tl.to(line, { x: () => -(line.scrollWidth - innerWidth * 0.94), ease: "none" });
      }

      // 4 Inside the machine: cowl off, section sweep, exploded; the copy arrives in two halves.
      {
        const tl = pinned("inside", ".f-inside", "240%", (p) => setPhase(p < 0.18 ? 0 : p < 0.55 ? 1 : 2));
        if (film) {
          tl.from(".f-inside h2 .l1", { xPercent: -30, opacity: 0, duration: 0.15 }, 0)
            .from(".f-inside h2 .l2", { xPercent: 30, opacity: 0, duration: 0.15 }, 0.03)
            .from(".f-inside .side > *", { x: 40, opacity: 0, stagger: 0.02, duration: 0.12 }, 0.08)
            .from(".f-modules li", { x: 30, opacity: 0, stagger: 0.015, duration: 0.08 }, 0.12)
            .to({}, { duration: 0.6 });
        }
      }

      // 5 Stacked type: lines slide in from alternating sides around the engine.
      ScrollTrigger.create(driver("stack", one(".f-stack")));
      if (motion) {
        q(".f-stack-lines span").forEach((s, i) => gsap.from(s, { xPercent: i % 2 ? 22 : -22, opacity: 0, ease: "none", scrollTrigger: { trigger: ".f-stack", start: `top ${90 - i * 4}%`, end: "top 20%", scrub: 1 } }));
        gsap.from(".f-stack .copy > *", { y: 30, opacity: 0, stagger: 0.1, duration: 1, ease: "expo.out", scrollTrigger: { trigger: ".f-stack", start: "top 60%", toggleActions: "play none none reverse" } });
      }

      // 6 Signals: three steps, one sensor each; the engine flies to its station.
      {
        const steps = q(".f-step");
        const tl = pinned("signals", ".f-signals", "300%", (p) => {
          setStep(Math.min(2, Math.floor(p * 3)));
          steps.forEach((s, i) => s.style.setProperty("--fill", String(gsap.utils.clamp(0, 1, p * 3 - i))));
        });
        if (film) tl.from(".f-signals .head > *", { y: 40, opacity: 0, stagger: 0.03, duration: 0.1 }, 0).from(".f-panel", { y: 80, rotateX: 18, opacity: 0, duration: 0.14 }, 0.03).to({}, { duration: 0.8 });
        if (motion) q(".f-silk path").forEach((p, i) => gsap.to(p, { x: i % 2 ? 40 : -40, y: (i % 3) * 6 - 6, duration: 6 + i * 0.4, yoyo: true, repeat: -1, ease: "sine.inOut" }));
      }

      // 7 Ribbons: recorded traces draw in along the scroll.
      {
        const tl = pinned("ribbons", ".f-ribbons", "160%");
        const paths = q<SVGPathElement>(".f-ribbon-svg path");
        if (film) {
          paths.forEach((p) => { const L = p.getTotalLength(); gsap.set(p, { strokeDasharray: L, strokeDashoffset: L }); });
          tl.to(paths, { strokeDashoffset: 0, stagger: 0.02, duration: 0.6 }, 0)
            .from(".f-ribbon-svg text", { opacity: 0, stagger: 0.02, duration: 0.2 }, 0.3)
            .from(".f-ribbons h2", { scale: 0.85, opacity: 0, filter: "blur(12px)", duration: 0.3 }, 0.1)
            .to(".f-ribbon-svg", { rotateZ: -6, scale: 1.3, duration: 1 }, 0);
        }
      }

      // 8 Mathematics: terms light one by one.
      {
        const tl = pinned("math", ".f-math", "260%", (p) => film && setTerms(Math.min(5, Math.floor(smoothstep(0.08, 0.85, p) * 6))));
        if (film) tl.from(".f-math .intro > *", { y: 40, opacity: 0, stagger: 0.04, duration: 0.12 }, 0).to({}, { duration: 0.9 });
        if (!film) setTerms(5);
      }

      // 9 Recorded / Predicted: the words part and the prediction card turns into view.
      {
        const tl = pinned("split", ".f-split", "200%");
        if (film) {
          tl.from(".f-split-words span:first-child", { xPercent: 40, duration: 0.35 }, 0)
            .from(".f-split-words span:last-child", { xPercent: -40, duration: 0.35 }, 0)
            .from(".f-card", { rotateX: 55, rotateY: -28, y: 160, scale: 0.6, opacity: 0, duration: 0.4, ease: "power2.out" }, 0.05)
            .to(".f-split-words span:first-child", { xPercent: -18, duration: 0.5 }, 0.45)
            .to(".f-split-words span:last-child", { xPercent: 18, duration: 0.5 }, 0.45)
            .to(".f-card", { rotateY: 8, rotateX: 6, duration: 0.5 }, 0.45);
          gsap.from(".f-card .ring circle.arc", { strokeDashoffset: 478, duration: 1.6, ease: "expo.out", scrollTrigger: { trigger: ".f-split", start: "top top", toggleActions: "play none none reverse" } });
        }
      }

      // 10 Model table.
      ScrollTrigger.create(driver("table", one(".f-table")));
      if (motion) {
        gsap.from(".f-table h2, .f-table > p, .f-tabs", { y: 30, opacity: 0, stagger: 0.08, duration: 1, ease: "expo.out", scrollTrigger: { trigger: ".f-table", start: "top 70%", toggleActions: "play none none reverse" } });
        gsap.from(".f-models > *", { opacity: 0, y: 14, stagger: 0.012, duration: 0.7, ease: "expo.out", scrollTrigger: { trigger: ".f-models", start: "top 80%", toggleActions: "play none none reverse" } });
      }

      // 11 Life of one engine: pins rise in sequence.
      {
        const tl = pinned("life", ".f-life", "240%", (p) => film && setLife(Math.min(3, Math.floor(p * 4.2))));
        if (film) {
          tl.from(".f-floor-grid", { opacity: 0, rotateX: 88, duration: 0.15 }, 0)
            .from(".f-life .head > *", { y: 30, opacity: 0, stagger: 0.03, duration: 0.1 }, 0);
          q(".f-pinpt").forEach((pt, i) => tl.from(pt.querySelector("i"), { scaleY: 0, duration: 0.12 }, 0.12 + i * 0.2).from(pt.querySelector("b"), { opacity: 0, y: 20, duration: 0.08 }, 0.2 + i * 0.2));
          tl.to({}, { duration: 0.35 });
        }
        if (!film) setLife(3);
      }

      // 12 Horizon: the planet rises under the final readout.
      ScrollTrigger.create(driver("horizon", one(".f-horizon")));
      if (motion) {
        gsap.from(".f-arc", { yPercent: 18, ease: "none", scrollTrigger: { trigger: ".f-horizon", start: "top bottom", end: "top top", scrub: 1 } });
        gsap.from(".f-horizon .readout > *", { y: 40, opacity: 0, stagger: 0.1, duration: 1.2, ease: "expo.out", scrollTrigger: { trigger: ".f-horizon", start: "top 40%", toggleActions: "play none none reverse" } });
        q(".f-stars i").forEach((s) => gsap.to(s, { opacity: gsap.utils.random(0.1, 0.9), duration: gsap.utils.random(1, 3), repeat: -1, yoyo: true, ease: "sine.inOut" }));
      }

      // 13–15 Questions, studio, footer.
      ScrollTrigger.create(driver("faq", one(".f-faq")));
      ScrollTrigger.create(driver("enter", one(".f-enter")));
      ScrollTrigger.create(driver("foot", one(".f-foot"), { end: "bottom bottom" }));
      if (motion) {
        gsap.from(".f-faq details", { y: 20, opacity: 0, stagger: 0.06, duration: 0.8, ease: "expo.out", scrollTrigger: { trigger: ".f-faq", start: "top 60%", toggleActions: "play none none reverse" } });
        gsap.from(".f-shot button", { rotateX: 42, y: 120, opacity: 0.2, ease: "none", scrollTrigger: { trigger: ".f-shot", start: "top bottom", end: "top 25%", scrub: 1 } });
        gsap.from(".f-enter .head > *", { y: 30, opacity: 0, stagger: 0.08, duration: 1, ease: "expo.out", scrollTrigger: { trigger: ".f-enter", start: "top 65%", toggleActions: "play none none reverse" } });
        gsap.fromTo(".f-foot-mega", { xPercent: 10 }, { xPercent: -42, ease: "none", scrollTrigger: { trigger: ".f-foot", start: "top bottom", end: "bottom bottom", scrub: 1 } });
      }
      return () => { introRef.current = null; };
    });
    const refresh = () => ScrollTrigger.refresh();
    document.fonts?.ready.then(refresh);
    return () => mm.revert();
  }, []);

  useEffect(() => {
    readyRef.current = ready;
    if (!ready) return;
    introRef.current?.play();
    ScrollTrigger.refresh();
    // Re-apply whichever section is current now that the engine exists.
    const active = ScrollTrigger.getAll().filter((t) => t.isActive && t.vars.onToggle);
    active.forEach((t) => (t.vars.onToggle as (s: ScrollTrigger) => void)(t));
  }, [ready]);

  // Pointer: hero glyph parallax and the stats crosshair follow the cursor.
  const onHeroMove = (e: RPE<HTMLElement>) => {
    if (reducedMotion || e.pointerType !== "mouse") return;
    gsap.to(".f-glyphs", { x: (e.clientX / innerWidth - 0.5) * -40, y: (e.clientY / innerHeight - 0.5) * -24, duration: 1.2, ease: "power3.out", overwrite: "auto" });
  };
  const onGridMove = (e: RPE<HTMLDivElement>) => {
    if (reducedMotion || e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    gsap.to(e.currentTarget, { "--sx": x, "--sy": y, duration: 0.8, ease: "power3.out", overwrite: "auto" });
    gsap.to(e.currentTarget.querySelector(".ln.h.lit"), { top: `${y * 100}%`, duration: 0.8, ease: "power3.out", overwrite: "auto" });
    gsap.to(e.currentTarget.querySelector(".ln.v.lit"), { left: `${x * 100}%`, duration: 0.8, ease: "power3.out", overwrite: "auto" });
  };

  const openStudio = (at?: number) => { if (at !== undefined) dispatch({ type: "engine", id: featured.id, cycle: at }); go("studio"); };
  const coef = ev.coefficients.expanded;
  const parts = contributions(coef, inputs(featured, lastIdx), ev.training);
  const sensorKey = SENSOR_ORDER[step]!;

  // Ribbons: recorded Sensor 11 of the first engines, each scaled to its own band (shape only; labels carry the exact readings).
  const ribbons = useMemo(() => {
    const es = ev.engines.slice(0, 7);
    const all = es.flatMap((e) => e.cycles.map((c) => c.sensors.sensor_11));
    const lo = Math.min(...all), hi = Math.max(...all);
    return es.map((e, j) => {
      const m = e.cycles.length;
      // ponytail: 9-cycle centred moving average for the ribbon shape only; the labels are raw readings.
      const sm = e.cycles.map((_, i) => { const w = e.cycles.slice(Math.max(0, i - 4), i + 5); return w.reduce((a, c) => a + c.sensors.sensor_11, 0) / w.length; });
      const pts = sm.map((v, i) => [40 + (i / Math.max(1, m - 1)) * 1120, 120 + j * 62 + (1 - (v - lo) / (hi - lo)) * 160] as const);
      const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
      const labels = [0.3, 0.75].map((f) => { const i = Math.round(f * (m - 1)); return { x: pts[i]![0], y: pts[i]![1] - 12, v: e.cycles[i]!.sensors.sensor_11.toFixed(2) }; });
      return { id: e.id, d, labels };
    });
  }, [ev.engines]);

  const checkpoints = useMemo(() => [0, 1 / 3, 2 / 3, 1].map((f) => {
    const i = Math.round(f * lastIdx), c = featured.cycles[i]!;
    return { i, cycle: c.cycle, pred: c.predictions.expanded };
  }), [featured, lastIdx]);

  const stars = useMemo(() => { const r = rng(7); return Array.from({ length: 70 }, () => ({ l: r() * 100, t: r() * 60 })); }, []);
  const glyphs = useMemo(() => { const r = rng(3); return GLYPHS.map((g, i) => ({ g, l: 4 + r() * 88, t: 8 + r() * 78, box: i % 4 === 1, big: i % 5 === 0 })).filter((x) => !(x.l > 28 && x.l < 72 && x.t > 22 && x.t < 70)); }, []);

  const scopeRows = (k: ModelKey) => (scope === "training_cv_pooled" ? score(ev.cvScores, scope, k) : score(ev.testScores, scope, k));
  const best = (vals: number[], f: (v: number) => number) => { const s = vals.map(f); const m = Math.min(...s); return s.map((v) => v === m); };
  const rmse = MODELS.map((m) => scopeRows(m.key).RMSE), mae = MODELS.map((m) => scopeRows(m.key).MAE), bias = MODELS.map((m) => scopeRows(m.key).bias), r2 = MODELS.map((m) => ev.fit[m.key].r2);
  const ringFrac = Math.min(1, lastRec.predictions.expanded / gaugeMax);

  return (
    <div ref={rootRef} className={`film ${ready ? "go" : ""}`}>
      <Loader done={ready} />
      <div ref={stageRef} className="film-stage" aria-hidden="true">
        <div className="film-cone" />
        <div ref={canvasRef} className="film-canvas" />
        {SENSORS.map((s) => (
          <span key={s.key} ref={(el) => { hotRefs.current[s.key] = el; }} className={`film-hot ${sensorKey === s.key ? "on" : ""}`} data-vis="0" style={{ ["--sensor" as string]: SENSOR_COLOR[s.key] }}>
            <b>{s.label}</b><i>{SENSOR_INFO[s.key].station} · illustrative position</i>
          </span>
        ))}
        <div className="film-vignette" />
        <div className="film-grain" />
      </div>

      {/* 1 — Hero */}
      <section className="f-sec f-hero" data-scene="hero" onPointerMove={onHeroMove} aria-labelledby="f-hero-h">
        <div className="f-glyphs" aria-hidden="true">
          {glyphs.map((x) => <span key={x.g} className={`f-glyph ${x.box ? "box" : ""} ${x.big ? "big" : ""}`} style={{ left: `${x.l}%`, top: `${x.t}%` }}>{x.g}</span>)}
        </div>
        <div className="f-pin">
          <div className="copy">
            <span className="f-eyebrow">NASA C-MAPSS FD001 · linear regression in R</span>
            <h1 id="f-hero-h">How many cycles does this engine <span className="grad">have left?</span></h1>
            <p className="lede">AEROGUARD estimates a turbofan's remaining useful life: the operating cycles before failure. Three linear regressions read the engine's age and up to three recorded sensors, and every number they produce is shown exactly.</p>
            <div className="actions">
              <button className="f-btn" onClick={() => openStudio()}>Enter the engine studio</button>
              <button className="f-btn ghost" onClick={() => go("present")}>Start the presentation</button>
            </div>
          </div>
          <dl className="f-hero-facts" aria-label="Key figures">
            <div><dt>Test engines</dt><dd><b>{ev.engines.length}</b></dd></div>
            <div><dt>Recorded cycles</dt><dd><b>{n(totalCycles)}</b></dd></div>
            <div><dt>Endpoint RMSE, age → expanded</dt><dd><b>{score(ev.testScores, "all_test_endpoints", "age").RMSE.toFixed(1)} → {score(ev.testScores, "all_test_endpoints", "expanded").RMSE.toFixed(1)}</b></dd></div>
          </dl>
          <span className="f-scroll">Scroll to follow one reading to a prediction</span>
        </div>
      </section>

      {/* 2 — Stats crosshair */}
      <section className="f-sec f-stats" data-scene="stats" aria-labelledby="f-stats-h">
        <h2 id="f-stats-h">One hundred engines, each stopped short of failure.</h2>
        <p>NASA's FD001 simulation runs turbofans with one degrading module. The test records end early; the official remaining life at each last cycle is the answer the models must find.</p>
        <div className="f-grid" onPointerMove={onGridMove}>
          <span className="f-spot" />
          <span className="ln h" style={{ top: "33%" }} /><span className="ln h" style={{ top: "70%" }} />
          <span className="ln v" style={{ left: "36%" }} /><span className="ln v" style={{ left: "66%" }} />
          <span className="ln h lit" style={{ top: "50%" }} /><span className="ln v lit" style={{ left: "50%" }} />
          <div className="f-stat" style={{ left: "4%", top: "6%" }}><b>{n(totalCycles)}</b><span>recorded test cycles across {ev.engines.length} engines</span></div>
          <div className="f-stat" style={{ left: "42%", top: "18%" }}><b>{n(ev.fit.expanded.n)}</b><span>training rows behind every coefficient</span></div>
          <div className="f-stat" style={{ left: "6%", top: "46%" }}><b>{n(totalCycles * MODELS.length)}</b><span>canonical predictions, reproduced to within 1e-9 cycles</span></div>
          <div className="f-stat" style={{ left: "70%", top: "40%" }}><b>{ev.fit.expanded.r2.toFixed(3)}</b><span>training R² of the expanded model</span></div>
          <div className="f-stat" style={{ left: "44%", top: "76%" }}><b>{score(ev.testScores, "all_test_endpoints", "expanded").RMSE.toFixed(1)}<em>c</em></b><span>endpoint RMSE in cycles, expanded model, {ev.engines.length} engines</span></div>
        </div>
      </section>

      {/* 3 — Mega line */}
      <section className="f-sec f-mega" data-scene="mega" aria-label="The data in one line">
        <div className="f-pin">
          <p className="f-mega-line">{ev.engines.length} engines · {n(totalCycles)} cycles · 21 sensors · 3 that matter · one equation</p>
          <p className="f-mega-sub">Of 21 recorded channels, three enter the models: Sensors 3, 11 and 4.</p>
        </div>
      </section>

      {/* 4 — Inside */}
      <section className="f-sec f-inside" data-scene="inside" aria-labelledby="f-inside-h">
        <div className="f-pin">
          <h2 id="f-inside-h"><span className="l1">Inside</span><span className="l2">the <em className="grad">machine</em></span></h2>
          <div className="side">
            <p>A two-spool turbofan in seven modules. FD001 simulates one fault: a degrading high-pressure compressor.</p>
            <ol className="f-modules">{MODULES.map((m) => <li key={m.id}><b>{m.label}</b><span>{m.spool === "—" ? "static" : `${m.spool} spool`}</span></li>)}</ol>
            <p className="f-note">Illustrative geometry, not the simulated engine.</p>
          </div>
          <div className="f-phase" aria-hidden="true">{["Cowl", "Section", "Exploded"].map((t, i) => <span key={t} className={phase === i ? "on" : ""}>{t}</span>)}</div>
        </div>
      </section>

      {/* 5 — Stacked type */}
      <section className="f-sec f-stack" data-scene="stack" aria-labelledby="f-stack-h">
        <div className="f-pin">
          <div className="copy">
            <h3 id="f-stack-h">Every cycle, the engine reports itself.</h3>
            <p>Temperatures, pressures and speeds, recorded once per flight cycle. Degradation is in there, under the noise.</p>
          </div>
          <div className="f-stack-lines" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <span key={i}>Read the signal</span>)}</div>
        </div>
      </section>

      {/* 6 — Signals */}
      <section className="f-sec f-signals" data-scene="signals" aria-labelledby="f-signals-h">
        <div className="f-pin">
          <div className="head">
            <span className="f-eyebrow">Engine {featured.id} · {featured.cycles.length} recorded cycles</span>
            <h2 id="f-signals-h">Three sensors, three stations</h2>
          </div>
          <div className="f-panel">
            <svg className="f-silk" viewBox="0 0 1000 420" preserveAspectRatio="none" aria-hidden="true">
              <defs><linearGradient id="f-silk-g" x1="0" x2="1"><stop offset="0" stopColor="#5CE08F" stopOpacity="0" /><stop offset=".35" stopColor="#5CE08F" stopOpacity=".55" /><stop offset="1" stopColor="#1f8a50" stopOpacity="0" /></linearGradient></defs>
              {Array.from({ length: 16 }, (_, i) => <path key={i} d={`M-50 ${330 - i * 6} C 200 ${120 + i * 9}, 420 ${420 - i * 4}, 620 ${200 + i * 5} S 900 ${60 + i * 8}, 1080 ${140 + i * 7}`} stroke="url(#f-silk-g)" strokeWidth={i % 4 === 0 ? 1.6 : 0.8} opacity={0.25 + (i % 5) * 0.12} />)}
            </svg>
            <figure className="f-sig" style={{ ["--sensor" as string]: SENSOR_COLOR[sensorKey] }}>
              <figcaption><b>{SENSORS.find((s) => s.key === sensorKey)!.label}</b><span>{SENSOR_INFO[sensorKey].station}</span><output>{lastRec.sensors[sensorKey].toFixed(2)}</output></figcaption>
              <TimeChart title={`${sensorKey} recorded values, engine ${featured.id}`} xs={xs} cursor={lastIdx} height={150} compact yLabel={sensorKey}
                series={[{ key: sensorKey, label: sensorKey, color: SENSOR_COLOR[sensorKey], values: featured.cycles.map((c) => c.sensors[sensorKey]) }]} drawKey={`k-${sensorKey}`} />
            </figure>
          </div>
          <div className="f-steps">
            {SENSOR_ORDER.map((k, i) => (
              <button key={k} type="button" className={`f-step ${step === i ? "on" : ""}`} onClick={() => setStep(i)} aria-pressed={step === i}>
                <small>Step {i + 1}</small><b>{SENSORS.find((s) => s.key === k)!.label} · {SENSOR_INFO[k].station}</b>{SENSOR_INFO[k].assumed} under a conditional mapping
              </button>
            ))}
          </div>
          <p className="f-note" style={{ textAlign: "center", margin: "14px auto 0" }}>Recorded values, unsmoothed. Station markers are illustrative positions, not installation coordinates.</p>
        </div>
      </section>

      {/* 7 — Ribbons */}
      <section className="f-sec f-ribbons" data-scene="ribbons" aria-labelledby="f-rib-h">
        <div className="f-pin">
          <svg className="f-ribbon-svg" viewBox="0 0 1200 640" aria-hidden="true">
            <defs><filter id="f-blur"><feGaussianBlur stdDeviation="6" /></filter><filter id="f-tglow"><feGaussianBlur stdDeviation="2.5" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter></defs>
            {ribbons.map((r) => <g key={r.id}><path className="halo" d={r.d} /><path className="edge" d={r.d} transform="translate(0 6)" /><path className="core" d={r.d} /></g>)}
            {ribbons.flatMap((r) => r.labels.map((l, i) => <text key={`${r.id}-${i}`} x={l.x} y={l.y} fill="#EAFBF1" fontSize="15" filter="url(#f-tglow)">{l.v}</text>))}
          </svg>
          <h2 id="f-rib-h">Every cycle, recorded.</h2>
          <p className="f-note cap">Sensor 11 for test engines 1–7, one band per engine. Ribbon shapes are a 9-cycle moving average; the labels are exact recorded readings.</p>
        </div>
      </section>

      {/* 8 — Mathematics */}
      <section className="f-sec f-math" data-scene="math" aria-labelledby="f-math-h">
        <div className="f-pin">
          <div className="intro">
            <h2 id="f-math-h">One equation, <span className="grad">read term by term</span></h2>
            <p>Least squares on {n(ev.fit.expanded.n)} training rows. Written around the training means, every prediction is the average training RUL plus one term per input, and the terms add exactly.</p>
          </div>
          <div className="f-eq" role="group" aria-label="Expanded model equation">
            <span className="t lhs">ŷ<sub>RUL</sub></span><span className="op">=</span>
            <span className={`t ${terms >= 0 ? "on" : ""}`}>{fmt(coef.intercept, 2)}</span>
            {MODEL_TERMS.expanded.map((t, k) => {
              const b = coef.slopes[t]!;
              return <span key={t} className={`t ${terms >= k + 1 ? "on" : ""}`} style={{ ["--sensor" as string]: t === "cycle" ? "#EEF3EF" : SENSOR_COLOR[t as SensorKey] }}>
                <span className="op">{b < 0 ? "− " : "+ "}</span>{fmt(Math.abs(b), 4)}<i>·{TERM_LABEL[t]}</i></span>;
            })}
          </div>
          <div className="f-decomp" role="group" aria-label={`Decomposition for engine ${featured.id} at cycle ${lastRec.cycle}`}>
            <div className={terms >= 0 ? "on" : ""}><b>{fmt(parts.baseline, 1)}</b><span>training mean RUL</span></div>
            {parts.items.map((it, k) => (
              <div key={it.term} className={terms >= k + 1 ? "on" : ""} style={{ ["--sensor" as string]: it.term === "cycle" ? "#EEF3EF" : SENSOR_COLOR[it.term as SensorKey] }}>
                <b>{it.effect < 0 ? "−" : "+"}{fmt(Math.abs(it.effect), 1)}</b><span>{TERM_LABEL[it.term as Term]} at {fmt(it.value, 2)}</span></div>
            ))}
            <div className={terms >= 5 ? "on" : ""}><b style={{ color: "#5CE08F" }}>= {fmt(parts.bounded, 1)}</b><span>predicted RUL, cycles</span></div>
          </div>
          <p className="f-note">Engine {featured.id} at cycle {lastRec.cycle}. Each term is coefficient × (reading − training mean). Raw coefficients are not comparable as importance: the readings have different scales.</p>
        </div>
      </section>

      {/* 9 — Recorded / Predicted */}
      <section className="f-sec f-split" data-scene="split" aria-labelledby="f-split-h">
        <div className="f-pin">
          <div className="f-split-words" aria-hidden="true"><span>Recorded</span><span>Predicted</span></div>
          <article className="f-card" aria-labelledby="f-split-h">
            <header><b id="f-split-h">Engine {featured.id} · last recorded cycle {lastRec.cycle}</b><span>Expanded</span></header>
            <div className="ring">
              <svg viewBox="0 0 168 168" aria-hidden="true">
                <circle cx="84" cy="84" r="76" fill="none" stroke="rgba(230,234,231,.08)" strokeWidth="6" />
                <circle className="arc" cx="84" cy="84" r="76" fill="none" stroke="#5CE08F" strokeWidth="6" strokeLinecap="round" transform="rotate(-90 84 84)" strokeDasharray="477.5" strokeDashoffset={477.5 * (1 - ringFrac)} style={{ filter: "drop-shadow(0 0 8px #5CE08F)" }} />
              </svg>
              <output>{fmt(lastRec.predictions.expanded, 1)}</output><small>cycles predicted · scale 0–{gaugeMax}</small>
            </div>
            <dl>{MODELS.map((m) => <div key={m.key} style={{ ["--m" as string]: MODEL_COLOR[m.key] }}><dt>{m.label}</dt><dd>{fmt(lastRec.predictions[m.key], 1)}{revealed && <span>{signed(lastRec.predictions[m.key] - featured.actualRul, 1)} vs official</span>}</dd></div>)}</dl>
            {!revealed
              ? <button className="f-btn reveal" onClick={() => setRevealed(true)}>Reveal the official RUL</button>
              : <p className="revealed" role="status">Official RUL <strong>{featured.actualRul} cycles</strong>. The expanded model {describeError(lastRec.predictions.expanded - featured.actualRul)}.</p>}
          </article>
          <p className="f-note cap">The official RUL exists only at the last recorded cycle; it is shown only when you ask.</p>
        </div>
      </section>

      {/* 10 — Models */}
      <section className="f-sec f-table" data-scene="table" aria-labelledby="f-table-h">
        <h2 id="f-table-h">Three models, <span className="grad">one question</span></h2>
        <p>Each model adds inputs to the one before. The scores below are read straight from the R exports.</p>
        <div className="f-tabs" role="group" aria-label="Evaluation scope">
          {([["all_test_endpoints", `All ${ev.engines.length} test endpoints`], ["actual_rul_50_or_less", "Actual RUL ≤ 50"], ["training_cv_pooled", "Training cross-validation"]] as [Scope, string][]).map(([k, t]) =>
            <button key={k} type="button" aria-pressed={scope === k} onClick={() => setScope(k)}>{t}</button>)}
        </div>
        <div className="f-models" role="table" aria-label="Model comparison">
          <span className="f-col-glow" style={{ left: `${((1.1 + col) / 4.1) * 100}%`, width: `${100 / 4.1}%` }} aria-hidden="true" />
          <div role="row" style={{ display: "contents" }}>
            <span className="rh hd" role="columnheader">Model</span>
            {MODELS.map((m, i) => <span key={m.key} className="c hd" role="columnheader" onPointerEnter={() => setCol(i)}><b>{m.label}</b><span>{m.formula}</span></span>)}
          </div>
          {([["RMSE, cycles", rmse, best(rmse, (v) => v)], ["MAE, cycles", mae, best(mae, (v) => v)], ["Bias, cycles", bias, best(bias, (v) => Math.abs(v))], ["Training R²", r2, best(r2, (v) => -v)]] as [string, number[], boolean[]][]).map(([label, vals, isBest]) => (
            <div key={label} role="row" style={{ display: "contents" }}>
              <span className="rh" role="rowheader">{label}</span>
              {vals.map((v, i) => <span key={i} role="cell" className={`c ${isBest[i] ? "best" : ""}`} onPointerEnter={() => setCol(i)}>{label === "Training R²" ? v.toFixed(3) : label.startsWith("Bias") ? signed(v, 2) : v.toFixed(2)}</span>)}
            </div>
          ))}
          <div role="row" style={{ display: "contents" }}>
            <span className="rh" role="rowheader">Engines scored</span>
            {MODELS.map((m, i) => <span key={m.key} role="cell" className="c" onPointerEnter={() => setCol(i)}>{scopeRows(m.key).engines}</span>)}
          </div>
        </div>
        <p className="f-note">● marks the best value in each row for the chosen scope. R² is from the training fit and does not change with scope.</p>
      </section>

      {/* 11 — Life of one engine */}
      <section className="f-sec f-life" data-scene="life" aria-labelledby="f-life-h">
        <div className="f-pin">
          <div className="head"><span className="f-eyebrow">Engine {featured.id}</span><h2 id="f-life-h">The prediction, <span className="grad">cycle by cycle</span></h2></div>
          <div className="f-life-copy">
            {checkpoints.map((c, k) => (
              <p key={k} className={life >= k ? "on" : ""}>
                {k === 0 ? <>Recording starts at <b>cycle {c.cycle}</b>; the expanded model reads {fmt(c.pred, 1)} cycles left.</>
                  : k < 3 ? <>At <b>cycle {c.cycle}</b> the reading is {fmt(c.pred, 1)} cycles.</>
                  : <>At the last recorded cycle, <b>{c.cycle}</b>, it is {fmt(c.pred, 1)} cycles.</>}
              </p>
            ))}
            <button className="f-btn ghost" onClick={() => openStudio(0)}>Replay engine {featured.id} in the studio</button>
          </div>
          <div className="f-floor" aria-label={`Expanded-model predictions for engine ${featured.id} at four recorded cycles`} role="img">
            <div className="f-floor-grid" />
            {checkpoints.map((c, k) => (
              <span key={k} className="f-pinpt" style={{ left: `${6 + (k / 3) * 82}%`, ["--h" as string]: `${Math.max(14, (c.pred / gaugeMax) * 300)}px` }}>
                <i /><b>{fmt(c.pred, 1)}<span>cycles · at cycle {c.cycle}</span></b>
              </span>
            ))}
            <div className="f-axis">{checkpoints.map((c, k) => <span key={c.i} style={{ left: `${6 + (k / 3) * 82}%` }}>Cycle {c.cycle}</span>)}</div>
          </div>
        </div>
      </section>

      {/* 12 — Horizon */}
      <section className="f-sec f-horizon" data-scene="horizon" aria-labelledby="f-hor-h">
        <div className="f-pin">
          <div className="f-stars" aria-hidden="true">{stars.map((s, i) => <i key={i} style={{ left: `${s.l}%`, top: `${s.t}%` }} />)}</div>
          <div className="f-arc" aria-hidden="true" />
          <div className="readout">
            <small id="f-hor-h">Engine {featured.id} · predicted remaining useful life</small>
            <output>{fmt(lastRec.predictions.expanded, 1)}</output>
            <p>cycles, expanded model, at cycle {lastRec.cycle}</p>
          </div>
        </div>
      </section>

      {/* 13 — Questions */}
      <section className="f-sec f-faq" data-scene="faq" aria-labelledby="f-faq-h">
        <h2 id="f-faq-h">Questions worth asking</h2>
        {([
          ["What is remaining useful life?", "The number of operating cycles an engine has left before failure. In FD001's test set every record stops before failure, and NASA publishes the true RUL at that last recorded cycle only."],
          ["Why linear regression?", "Because every prediction can be written as a sum of exact, inspectable terms: the training mean plus one coefficient × (reading − mean) per input. Three nested models show what each added sensor contributes."],
          ["Are the sensor positions on the engine real?", "No. FD001 does not publish installation coordinates. The stations shown are illustrative positions under a conditional mapping, and they are labelled that way everywhere."],
          ["Does the app show prediction intervals?", "No. The project estimated intervals for the coefficients (CR1 robust standard errors), not for single predictions, so none are drawn."],
          ["Is a larger coefficient a more important sensor?", "Not by itself: the readings have different scales. The regression lab shows the effect of a one-standard-deviation change instead."],
          ["When is the official RUL shown?", "Only at an engine's last recorded cycle, and only after you choose to reveal it. It is withdrawn as soon as the cycle moves."],
        ] as [string, string][]).map(([qn, a]) => <details key={qn}><summary>{qn}</summary><p>{a}</p></details>)}
      </section>

      {/* 14 — Studio */}
      <section className="f-sec f-enter" data-scene="enter" aria-labelledby="f-enter-h">
        <div className="cone" aria-hidden="true" />
        <div className="head">
          <span className="f-eyebrow">The intelligence studio</span>
          <h2 id="f-enter-h">All of it, <span className="grad">in one place</span></h2>
          <p>Replay any of the {ev.engines.length} test engines cycle by cycle: the 3D engine, its recorded sensors, the live equation and all three predictions, in sync.</p>
          <button className="f-btn" onClick={() => openStudio()}>Open the engine studio</button>
        </div>
        <div className="f-shot"><button type="button" onClick={() => openStudio()} aria-label="Open the engine studio"><img src={`${import.meta.env.BASE_URL}film/studio.webp`} alt="The engine studio: 3D engine, live equation, sensor cards and RUL dial" loading="lazy" /></button></div>
        <ul className="f-index">
          {([["telemetry", "Telemetry"], ["regression", "Regression lab"], ["fleet", "Fleet"], ["method", "Methodology"], ["present", "Presentation"]] as [ViewId, string][]).map(([id, t]) => <li key={id}><button onClick={() => go(id)}>{t}</button></li>)}
        </ul>
        {failed && <p className="f-note" style={{ textAlign: "center" }}>The 3D engine could not start in this browser; every value above is still exact.</p>}
      </section>

      {/* 15 — Footer */}
      <footer className="f-sec f-foot" data-scene="foot">
        <div className="f-foot-mega" aria-hidden="true">AEROGUARD <span>AEROGUARD</span> AEROGUARD</div>
        <div className="f-foot-cols">
          <div><h4>Explore</h4><ul>{([["studio", "Engine studio"], ["telemetry", "Telemetry"], ["regression", "Regression"], ["fleet", "Fleet"]] as [ViewId, string][]).map(([id, t]) => <li key={id}><button onClick={() => go(id)}>{t}</button></li>)}</ul></div>
          <div><h4>Method</h4><ul>{([["method", "Methodology"], ["present", "Presentation"]] as [ViewId, string][]).map(([id, t]) => <li key={id}><button onClick={() => go(id)}>{t}</button></li>)}</ul></div>
          <div><h4>Data</h4><p>NASA C-MAPSS FD001</p><p>Models fitted in R</p><p>{n(totalCycles)} cycles · {MODELS.length} models</p></div>
          <div><h4>AEROGUARD</h4><p>Every value on this page is read from the canonical R exports. Animation moves glyphs and geometry, never numbers.</p></div>
        </div>
      </footer>
    </div>
  );
}
