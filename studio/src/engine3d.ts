// Imperative three.js engine scene. One instance per mounted viewer; the parsed
// GLB is cached at module level so remounting (landing <-> studio <-> presentation) is cheap.
//
// Motion model: every visual mode is a continuous value that eases toward a target
// each frame (explode clock, section sweep, x-ray ghosting, focus dimming, cowl
// opacity, rotor spool, exposure). Any mode can therefore be reversed or interrupted
// mid-flight without corrupting state: a new target simply changes direction.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import type { SensorKey } from "./data";
import { DUR, approach, clamp01, easeInOutCubic, easeInOutQuint, easeOutExpo } from "./motion";

export const MODULES = [
  { id: "fan", node: "AG_MOD_FAN", label: "Fan", spool: "LP", explode: 1.15 },
  { id: "lpc", node: "AG_MOD_LPC", label: "Low-pressure compressor", spool: "LP", explode: 0.62 },
  { id: "hpc", node: "AG_MOD_HPC", label: "High-pressure compressor", spool: "HP", explode: 0.12 },
  { id: "combustor", node: "AG_MOD_COMB", label: "Combustor", spool: "—", explode: -0.36 },
  { id: "hpt", node: "AG_MOD_HPT", label: "High-pressure turbine", spool: "HP", explode: -0.78 },
  { id: "lpt", node: "AG_MOD_LPT", label: "Low-pressure turbine", spool: "LP", explode: -1.18 },
  { id: "exhaust", node: "AG_MOD_EXH", label: "Exhaust", spool: "—", explode: -1.72 },
] as const;
export type ModuleId = (typeof MODULES)[number]["id"];

export const HOTSPOTS: { key: SensorKey; node: string; color: string }[] = [
  { key: "sensor_3", node: "AG_HOT_SENSOR_3", color: "#E8A35C" },
  { key: "sensor_11", node: "AG_HOT_SENSOR_11", color: "#79B8D1" },
  { key: "sensor_4", node: "AG_HOT_SENSOR_4", color: "#E07A68" },
];

export type View = { pos: THREE.Vector3Tuple; target: THREE.Vector3Tuple };
export const PRESETS: Record<string, View & { label: string }> = {
  hero: { label: "Three-quarter", pos: [2.7, 1.35, 4.3], target: [-1.35, -0.05, 0] },
  side: { label: "Profile", pos: [-1.5, 0.25, 6.4], target: [-1.5, 0, 0] },
  front: { label: "Intake", pos: [4.6, 0.35, 0.6], target: [0, 0, 0] },
  aft: { label: "Exhaust", pos: [-6.4, 1.1, 2.4], target: [-2.4, 0, 0] },
  wide: { label: "Wide", pos: [6.2, 1.9, 9.4], target: [-1.4, 0.1, 0] },
};
export const EXPLODED_VIEW: View = { pos: [-0.4, 2.3, 7.9], target: [-2.0, -0.05, 0] };
const INTRO_VIEW: View = { pos: [9.5, -0.4, 7.5], target: [-0.6, 0.2, 0] };

// ---- asset cache + real download progress -------------------------------------------
let gltfPromise: Promise<GLTF> | null = null;
let envPromise: Promise<THREE.DataTexture> | null = null;
let loadFraction = 0;
const progressSubs = new Set<(f: number) => void>();
const report = (f: number) => { loadFraction = Math.max(loadFraction, f); progressSubs.forEach((fn) => fn(loadFraction)); };
/** Subscribe to the GLB download fraction (0..1). Returns an unsubscribe function. */
export function onEngineProgress(fn: (f: number) => void) { progressSubs.add(fn); fn(loadFraction); return () => { progressSubs.delete(fn); }; }
export function preloadEngine(base = import.meta.env.BASE_URL) {
  gltfPromise ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .loadAsync(base + "engine/aeroguard-engine.glb", (e) => { if (e.total) report(0.96 * (e.loaded / e.total)); })
    .then((g) => { report(1); return g; });
  envPromise ??= new HDRLoader().loadAsync(base + "engine/env_nocturne.hdr");
  return Promise.all([gltfPromise, envPromise]);
}

export interface Pick { module?: ModuleId; sensor?: SensorKey }
export interface Stats { triangles: number; calls: number; p50: number; p95: number; frames: number; pixelRatio: number; renderer: string }
export interface ScreenPoint { x: number; y: number; visible: boolean }
export interface SceneOptions { interactive?: boolean }

type Mat = THREE.MeshStandardMaterial & { userData: { base: { color: THREE.Color; emissive: THREE.Color; opacity: number; side: THREE.Side } } };
interface Look { g: number; d: number; s: number; h: number; iso: number }
interface Mod {
  id: ModuleId; node: THREE.Object3D; base: THREE.Vector3; offset: number; mats: Mat[]; meshes: THREE.Mesh[];
  delay: number; lift: number; center: THREE.Vector3; radius: number; k: number; look: Look;
}
interface Hot { node: THREE.Object3D; module: ModuleId; marker: THREE.Mesh; halo: THREE.Mesh; wave: THREE.Mesh; level: number }

const OX = new THREE.Color("#5CE08F");
const TEAL = new THREE.Color("#3fae74");
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const BLUEPRINT_VERT = /* glsl */ `
  #include <clipping_planes_pars_vertex>
  varying vec3 vN; varying vec3 vV; varying float vX;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vX = world.x;
    vec4 mvPosition = viewMatrix * world;
    vN = normalize(normalMatrix * normal);
    vV = -mvPosition.xyz;
    gl_Position = projectionMatrix * mvPosition;
    #include <clipping_planes_vertex>
  }`;
const BLUEPRINT_FRAG = /* glsl */ `
  #include <clipping_planes_pars_fragment>
  uniform float uSweep; uniform vec3 uField; uniform vec3 uLine; uniform vec3 uScan;
  varying vec3 vN; varying vec3 vV; varying float vX;
  void main() {
    #include <clipping_planes_fragment>
    if (vX < uSweep) discard; // blueprint draws itself front-to-back behind the scan line
    float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.4);
    vec3 c = mix(uField, uLine, clamp(f * 1.35, 0.0, 1.0));
    float scan = smoothstep(0.08, 0.0, abs(vX - uSweep));
    gl_FragColor = vec4(c + uScan * scan * 1.4, 1.0);
  }`;

export class EngineScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(32, 1, 0.05, 60);
  readonly controls: OrbitControls;
  onPick: (p: Pick) => void = () => {};
  onHover: (m: ModuleId | null) => void = () => {};
  onFrame: () => void = () => {};

  private modules = new Map<ModuleId, Mod>();
  private rotors: { node: THREE.Object3D; rate: number }[] = [];
  private hot = new Map<SensorKey, Hot>();
  private airflow: THREE.Points | null = null;
  private flow: { x: Float32Array; r: Float32Array; a: Float32Array; core: Uint8Array } | null = null;
  private cowl: THREE.Mesh | null = null;
  private sectionSheet: THREE.Group | null = null;
  private blueprintMat: THREE.ShaderMaterial | null = null;
  private clip = new THREE.Plane(new THREE.Vector3(0, 0, -1), 2);

  // continuous mode values (current, target)
  private explodeS = 0; private explodeTarget = 0; private explodeBusy = true;
  private section = 0; private sectionTarget = 0;
  private cowlK = 0; private cowlTarget = 0;
  private spinK = 0;
  private flowK = 0;
  private bp = 0; private bpTarget = 0;
  private exposure = 1; private exposureT0 = 0;
  private lookBusy = true;
  private warmMats: THREE.Material[] = [];

  private flags = { xray: false, airflow: false, spin: false };
  private selected: ModuleId | null = null;
  private hovered: ModuleId | null = null;
  private isolated: ModuleId | null = null;
  private focused: SensorKey | null = null;
  private waveT0 = 0;
  private tween: { from: View; to: View; t0: number; dur: number; ease: (t: number) => number } | null = null;
  private follow: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
  private shift = 0; private shiftTarget = 0;
  private active = true;
  private dirty = true;
  private last = 0;
  private times: number[] = [];
  private raycaster = new THREE.Raycaster();
  private down: { x: number; y: number } | null = null;
  private hoverAt = 0; private hoverEvt: PointerEvent | null = null;
  private ro: ResizeObserver;
  private disposed = false;
  private tmpV = new THREE.Vector3(); private tmpC = new THREE.Color();

  private container: HTMLElement;
  private reducedMotion: boolean;
  private interactive: boolean;

  constructor(container: HTMLElement, reducedMotion: boolean, opts: SceneOptions = {}) {
    this.container = container;
    this.reducedMotion = reducedMotion;
    this.interactive = opts.interactive ?? true;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.localClippingEnabled = true;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.setClearColor("#0B100E", 0);
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.setAttribute("aria-label", "Interactive 3D turbofan engine. Drag to orbit, scroll to zoom.");
    if (this.interactive) this.renderer.domElement.tabIndex = 0;
    else this.renderer.domElement.setAttribute("aria-hidden", "true");
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enabled = this.interactive;
    this.controls.enableDamping = !reducedMotion;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 1.2;
    this.controls.maxDistance = 14;
    this.controls.addEventListener("change", () => (this.dirty = true));
    this.controls.addEventListener("start", () => { this.tween = null; this.follow = null; });
    this.setView(PRESETS.hero!);

    const key = new THREE.DirectionalLight("#ffffff", 2.2);
    key.position.set(3, 5, 4);
    const rim = new THREE.DirectionalLight("#E6EAE7", 0.9);
    rim.position.set(-6, 2, -4);
    this.scene.add(key, rim, new THREE.HemisphereLight("#2b4448", "#0c1517", 0.6));

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    const el = this.renderer.domElement;
    if (this.interactive) {
      el.addEventListener("pointerdown", (e) => (this.down = { x: e.clientX, y: e.clientY }));
      el.addEventListener("pointerup", (e) => {
        if (this.down && Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) < 5) this.pick(e);
        this.down = null;
      });
      el.addEventListener("pointermove", (e) => { if (!this.down && e.pointerType === "mouse") this.hoverEvt = e; });
      el.addEventListener("pointerleave", () => { this.hoverEvt = null; this.setHovered(null); });
    }
    this.resize();
    this.renderer.setAnimationLoop((t) => this.frame(t));
  }

  async load() {
    const [gltf, env] = await preloadEngine();
    if (this.disposed) return;
    env.mapping = THREE.EquirectangularReflectionMapping;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromEquirectangular(env).texture;
    pmrem.dispose();
    this.scene.environmentIntensity = 0.16;
    const root = gltf.scene.clone(true);
    this.scene.add(root);
    root.updateWorldMatrix(true, true);
    // Outermost modules leave first; the core (HPC) last. Reversal plays it backwards.
    const rank = [...MODULES].sort((a, b) => Math.abs(b.explode) - Math.abs(a.explode)).map((m) => m.id as ModuleId);
    MODULES.forEach((m, i) => {
      const node = root.getObjectByName(m.node);
      if (!node) throw new Error(`GLB is missing ${m.node}`);
      const mats: Mat[] = [], meshes: THREE.Mesh[] = [];
      node.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        // Per-module material clones so highlight/x-ray never leak across modules.
        const mat = (o.material as THREE.MeshStandardMaterial).clone() as Mat;
        if (mat.name === "AG_Nickel_Superalloy") mat.roughness = Math.min(1, mat.roughness * 1.12); // AG-1A-02: softer case highlights
        mat.userData.base = { color: mat.color.clone(), emissive: mat.emissive.clone(), opacity: mat.opacity, side: mat.side };
        mat.clippingPlanes = [this.clip];
        o.material = mat;
        o.userData.orig = mat;
        mats.push(mat); meshes.push(o);
        o.userData.module = m.id;
      });
      const box = new THREE.Box3().setFromObject(node);
      const worldCenter = box.getCenter(new THREE.Vector3());
      const center = node.worldToLocal(worldCenter.clone());
      this.modules.set(m.id, {
        id: m.id, node, base: node.position.clone(), offset: m.explode, mats, meshes,
        delay: rank.indexOf(m.id) * 0.07, lift: (i % 2 ? -1 : 1) * (0.12 + 0.07 * Math.abs(m.explode)),
        center, radius: (box.max.y - box.min.y) / 2, k: 0, look: { g: 0, d: 0, s: 0, h: 0, iso: 0 },
      });
    });
    root.traverse((o) => {
      if (o.name.startsWith("AG_ROT_")) {
        const spool = (o.userData.ag_spool as string | undefined) ?? "LP";
        this.rotors.push({ node: o, rate: spool === "HP" ? 2.6 : 1.1 });
      }
    });
    const ringGeo = new THREE.RingGeometry(0.045, 0.06, 48);
    const waveGeo = new THREE.RingGeometry(0.052, 0.058, 64);
    for (const h of HOTSPOTS) {
      const node = root.getObjectByName(h.node);
      if (!node) throw new Error(`GLB is missing ${h.node}`);
      let p: THREE.Object3D | null = node.parent;
      while (p && ![...this.modules.values()].some((m) => m.node === p)) p = p.parent;
      const module = [...this.modules.values()].find((m) => m.node === p)?.id ?? "hpc";
      const marker = new THREE.Mesh(new THREE.SphereGeometry(0.028, 24, 16), new THREE.MeshBasicMaterial({ color: h.color, toneMapped: false }));
      const halo = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: h.color, transparent: true, opacity: 0.7, side: THREE.DoubleSide, toneMapped: false, depthTest: false }));
      const wave = new THREE.Mesh(waveGeo, new THREE.MeshBasicMaterial({ color: h.color, transparent: true, opacity: 0, side: THREE.DoubleSide, toneMapped: false, depthTest: false, depthWrite: false }));
      halo.renderOrder = 10; wave.renderOrder = 11; wave.visible = false;
      wave.raycast = () => {};
      marker.userData.sensor = halo.userData.sensor = h.key;
      node.add(marker, halo, wave);
      this.hot.set(h.key, { node, module, marker, halo, wave, level: 0.5 });
    }
    this.buildCowl();
    this.buildSection();
    this.buildAirflow();
    this.blueprintMat = new THREE.ShaderMaterial({
      vertexShader: BLUEPRINT_VERT, fragmentShader: BLUEPRINT_FRAG, clipping: true, clippingPlanes: [this.clip],
      uniforms: { uSweep: { value: 1.4 }, uField: { value: new THREE.Color("#0f2a1f") }, uLine: { value: new THREE.Color("#E6EAE7") }, uScan: { value: new THREE.Color("#5CE08F") } },
    });
    this.lookBusy = true;
    this.dirty = true;
    this.warmTransparent();
  }

  /** Fades (isolate, x-ray) flip materials to transparent, which is a different shader program.
   *  Compile those variants in the background now so the first fade does not stall a frame. */
  private warmTransparent() {
    // Transparent clones hold the compiled programs in three's cache (a program with no user is released);
    // the swap happens inside one task, so no frame ever renders a clone.
    const swaps: [THREE.Mesh, THREE.Material | THREE.Material[]][] = [];
    const conv = (mt: THREE.Material) => { const c = mt.clone(); c.transparent = true; c.forceSinglePass = true; this.warmMats.push(c); return c; };
    for (const m of this.modules.values()) m.node.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      swaps.push([o, o.material]);
      o.material = Array.isArray(o.material) ? o.material.map(conv) : conv(o.material);
    });
    this.renderer.compile(this.scene, this.camera);
    for (const [mesh, mat] of swaps) mesh.material = mat;
  }

  /** Lightweight exterior nacelle (one lathe mesh): fan cowl + inlet lip, hollow so the core stays visible from aft. */
  private buildCowl() {
    // [axial x, radius] profile: outer skin front-to-back, then inner (fan duct) back-to-front.
    const prof: [number, number][] = [
      [0.86, 1.19], [0.8, 1.26], [0.62, 1.31], [0.25, 1.33], [-0.3, 1.3], [-0.85, 1.22], [-1.3, 1.11], [-1.58, 1.02],
      [-1.6, 0.99], [-1.25, 1.05], [-0.7, 1.15], [-0.1, 1.18], [0.5, 1.18], [0.8, 1.17], [0.86, 1.19],
    ];
    const g = new THREE.LatheGeometry(prof.map(([x, r]) => new THREE.Vector2(r, x)), 120);
    g.rotateZ(-Math.PI / 2); // lathe axis (y) -> engine axis (x)
    g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ color: "#c4c7c1", metalness: 0.15, roughness: 0.42, transparent: true, opacity: 0, clippingPlanes: [this.clip], side: THREE.DoubleSide });
    this.cowl = new THREE.Mesh(g, m);
    this.cowl.visible = false;
    this.cowl.renderOrder = 2;
    this.cowl.userData.orig = m;
    this.scene.add(this.cowl);
  }

  /** Translucent oxblood sheet that rides the section plane while the cut sweeps. */
  private buildSection() {
    const plane = new THREE.PlaneGeometry(6.4, 3.0);
    plane.translate(-1.45, 0, 0);
    const sheet = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ color: "#5CE08F", transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(plane), new THREE.LineBasicMaterial({ color: "#E6EAE7", transparent: true, opacity: 0, toneMapped: false }));
    this.sectionSheet = new THREE.Group();
    this.sectionSheet.add(sheet, edge);
    this.sectionSheet.visible = false;
    this.scene.add(this.sectionSheet);
  }

  private buildAirflow() {
    // Illustrative flow: bypass stream and core stream along the flowpath (not CFD).
    const n = 2400;
    const x = new Float32Array(n), r = new Float32Array(n), a = new Float32Array(n), core = new Uint8Array(n);
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      core[i] = i % 3 === 0 ? 0 : 1;
      x[i] = 0.8 - Math.random() * (core[i] ? 4.6 : 2.0);
      r[i] = Math.random();
      a[i] = Math.random() * Math.PI * 2;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    this.airflow = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.022, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    this.airflow.visible = false;
    this.airflow.frustumCulled = false;
    this.scene.add(this.airflow);
    this.flow = { x, r, a, core };
  }

  private static CORE: [number, number, number][] = [
    [0.6, 0.2, 0.34], [0.02, 0.315, 0.55], [-0.45, 0.37, 0.53], [-0.85, 0.4, 0.48], [-1.05, 0.3, 0.43], [-1.75, 0.355, 0.385],
    [-1.85, 0.33, 0.42], [-2.25, 0.36, 0.45], [-2.4, 0.36, 0.45], [-3.0, 0.36, 0.6], [-3.4, 0.25, 0.51], [-3.8, 0.1, 0.48],
  ];
  private static band(x: number): [number, number] {
    const c = EngineScene.CORE;
    for (let i = 0; i < c.length - 1; i++) {
      const [x0, h0, t0] = c[i]!, [x1, h1, t1] = c[i + 1]!;
      if (x <= x0 && x >= x1) { const u = (x0 - x) / (x0 - x1); return [h0 + u * (h1 - h0), t0 + u * (t1 - t0)]; }
    }
    return [0.3, 0.4];
  }
  private static heat(x: number, out: THREE.Color) {
    // Cold intake (blue) -> compressor (bone) -> combustor/turbine (amber/red) -> exhaust. Illustrative only.
    const stops: [number, string][] = [[0.6, "#79B8D1"], [-1.0, "#B9D4D6"], [-1.78, "#E8A35C"], [-2.1, "#E0533F"], [-3.0, "#E8A35C"], [-3.8, "#8E6A55"]];
    for (let i = 0; i < stops.length - 1; i++) {
      const [x0, c0] = stops[i]!, [x1, c1] = stops[i + 1]!;
      if (x <= x0 && x >= x1) return out.set(c0).lerp(new THREE.Color(c1), (x0 - x) / (x0 - x1));
    }
    return out.set("#79B8D1");
  }

  private stepAirflow(dt: number) {
    if (!this.airflow || !this.flow || !this.airflow.visible) return;
    const { x, r, a, core } = this.flow;
    const pos = this.airflow.geometry.getAttribute("position") as THREE.BufferAttribute;
    const col = this.airflow.geometry.getAttribute("color") as THREE.BufferAttribute;
    const c = this.tmpC;
    for (let i = 0; i < x.length; i++) {
      x[i] = x[i]! - dt * (core[i] ? 1.1 : 1.6);
      a[i] = a[i]! + dt * 0.4;
      if (core[i] ? x[i]! < -3.8 : x[i]! < -1.3) x[i] = 0.8;
      const [h, t] = core[i] ? EngineScene.band(x[i]!) : [0.62, 0.94];
      const rr = h + 0.15 * (t - h) + 0.7 * (t - h) * r[i]!;
      pos.setXYZ(i, x[i]!, rr * Math.cos(a[i]!), rr * Math.sin(a[i]!));
      if (core[i]) EngineScene.heat(x[i]!, c); else c.set("#79B8D1");
      col.setXYZ(i, c.r, c.g, c.b);
    }
    pos.needsUpdate = col.needsUpdate = true;
  }

  private resize() {
    const w = Math.max(1, this.container.clientWidth), h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.camera.aspect = w / h;
    if (this.shift) this.camera.setViewOffset(w, h, this.shift, 0, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  private setView(v: View) {
    this.camera.position.set(...v.pos);
    this.controls.target.set(...v.target);
    this.controls.update();
    this.dirty = true;
  }

  private flyTo(to: View, dur: number = DUR.camera, ease = easeInOutQuint) {
    this.follow = null;
    if (this.reducedMotion) return this.setView(to);
    const from: View = { pos: this.camera.position.toArray() as THREE.Vector3Tuple, target: this.controls.target.toArray() as THREE.Vector3Tuple };
    this.tween = { from, to, t0: performance.now(), dur, ease };
  }

  private pick(e: PointerEvent) {
    const hit = this.raycast(e);
    if (!hit) return this.onPick({});
    if (hit.userData.sensor) return this.onPick({ sensor: hit.userData.sensor as SensorKey });
    const mod = this.moduleOf(hit);
    if (this.flags.xray && mod !== this.selected && this.selected) return; // x-ray ghosts are not pickable
    this.onPick({ module: mod ?? undefined });
  }
  private raycast(e: PointerEvent): THREE.Object3D | undefined {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const targets = [...this.modules.values()].filter((m) => m.node.visible).map((m) => m.node);
    for (const h of this.hot.values()) targets.push(h.marker);
    return this.raycaster.intersectObjects(targets, true).find((h) => h.object.visible && h.object.type === "Mesh" && this.visibleChain(h.object) && !this.clippedAway(h.point))?.object;
  }
  private clippedAway(p: THREE.Vector3) { return this.section > 0.01 && this.clip.distanceToPoint(p) < 0; }
  private moduleOf(o: THREE.Object3D): ModuleId | null {
    let p: THREE.Object3D | null = o;
    while (p && !p.userData.module) p = p.parent;
    return (p?.userData.module as ModuleId | undefined) ?? null;
  }
  private setHovered(m: ModuleId | null) {
    if (m === this.hovered) return;
    this.hovered = m; this.lookBusy = true; this.onHover(m);
  }

  private visibleChain(o: THREE.Object3D) {
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
    return true;
  }

  // ---- public controls ---------------------------------------------------------
  /** Cinematic startup: exposure ramps up from black while the camera flies in. */
  intro(to: View = PRESETS.hero!) {
    if (this.reducedMotion) { this.exposure = 1; this.setView(to); return; }
    this.exposure = 0; this.exposureT0 = performance.now();
    this.setView(INTRO_VIEW);
    this.flyTo(to, DUR.intro, easeOutExpo);
  }
  setExploded(on: boolean, fly = true) {
    this.explodeTarget = on ? 1 : 0;
    this.explodeBusy = true;
    if (this.reducedMotion) this.explodeS = this.explodeTarget;
    if (fly) { this.focused = null; this.flyTo(on ? EXPLODED_VIEW : PRESETS.hero!, DUR.explode); }
    this.lookBusy = true; this.dirty = true;
  }
  setFlags(f: Partial<typeof this.flags>) {
    Object.assign(this.flags, f);
    if (this.airflow && this.flags.airflow) this.airflow.visible = true;
    this.lookBusy = true;
  }
  /** Section cut: removes the half of the engine facing the camera, sweeping the plane through the axis. */
  setSection(on: boolean) {
    if (on && this.sectionTarget === 0 && this.section < 0.01) {
      const toCam = this.camera.position.clone().sub(this.controls.target);
      toCam.x = 0;
      if (toCam.lengthSq() < 1e-4) toCam.set(0, 0, 1);
      this.clip.normal.copy(toCam.normalize().negate());
      this.sectionSheet?.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), this.clip.normal);
    }
    this.sectionTarget = on ? 1 : 0;
    if (this.reducedMotion) this.section = this.sectionTarget;
    this.setDoubleSided(on || this.section > 0.01);
    this.dirty = true;
  }
  setCowl(on: boolean) {
    this.cowlTarget = on ? 1 : 0;
    if (this.reducedMotion) this.cowlK = this.cowlTarget;
    if (on && this.cowl) this.cowl.visible = true;
    this.dirty = true;
  }
  setBlueprint(on: boolean) {
    if (!this.blueprintMat || on === (this.bpTarget === 1)) return;
    this.bpTarget = on ? 1 : 0;
    this.bp = on && !this.reducedMotion ? 0 : this.bpTarget;
    for (const m of this.modules.values()) for (const mesh of m.meshes) mesh.material = on ? this.blueprintMat : (mesh.userData.orig as THREE.Material);
    if (this.cowl) this.cowl.material = on ? this.blueprintMat : (this.cowl.userData.orig as THREE.Material);
    this.dirty = true;
  }
  select(id: ModuleId | null) { this.selected = id; this.lookBusy = true; }
  isolate(id: ModuleId | null) {
    this.isolated = id;
    for (const [mid, m] of this.modules) if (!id || mid === id) m.node.visible = true;
    if (id) {
      const box = new THREE.Box3().setFromObject(this.modules.get(id)!.node);
      const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3()).length();
      this.flyTo({ pos: [c.x + s * 0.9, c.y + s * 0.35, c.z + s * 1.25], target: c.toArray() as THREE.Vector3Tuple });
    }
    this.lookBusy = true;
  }
  /** Camera shot that frames a sensor station from outside its radial position. */
  sensorShot(key: SensorKey): View | null {
    const h = this.hot.get(key);
    if (!h) return null;
    const w = h.node.getWorldPosition(new THREE.Vector3());
    const radial = new THREE.Vector3(0, w.y, w.z).normalize();
    const pos = w.clone().addScaledVector(radial, 1.9).add(new THREE.Vector3(1.9, 0.4, 1.9));
    return { pos: pos.toArray() as THREE.Vector3Tuple, target: w.toArray() as THREE.Vector3Tuple };
  }
  focusSensor(key: SensorKey | null, fly = true) {
    if (key !== this.focused) this.waveT0 = performance.now();
    this.focused = key;
    if (key && fly) { const v = this.sensorShot(key); if (v) this.flyTo(v); }
    this.lookBusy = true; this.dirty = true;
  }
  /** 0..1 per sensor: the current reading within this engine's recorded range. */
  setLevels(levels: Partial<Record<SensorKey, number>>) {
    for (const [k, v] of Object.entries(levels) as [SensorKey, number][]) { const h = this.hot.get(k); if (h) h.level = v; }
    this.dirty = true;
  }
  preset(name: keyof typeof PRESETS) { this.focused = null; this.lookBusy = true; this.flyTo(PRESETS[name]!); }
  /** Scroll-driven camera: the camera eases toward this shot every frame (no tween). */
  followShot(v: View) {
    if (this.reducedMotion || !this.follow && !this.tween && this.last === 0) return this.setView(v);
    if (this.tween && performance.now() - this.tween.t0 < this.tween.dur * 0.6) { this.tween.to = v; return; }
    this.tween = null;
    this.follow = { pos: new THREE.Vector3(...v.pos), target: new THREE.Vector3(...v.target) };
  }
  /** Shift the projection centre (px) so overlay panels do not cover the engine. */
  setFrameShift(px: number, smooth = false) {
    this.shiftTarget = px;
    if (!smooth || this.reducedMotion) { if (px !== this.shift) { this.shift = px; this.resize(); } }
  }
  private applyShift() {
    const w = Math.max(1, this.container.clientWidth), h = Math.max(1, this.container.clientHeight);
    this.camera.setViewOffset(w, h, this.shift, 0, w, h);
    this.camera.updateProjectionMatrix();
  }
  setActive(on: boolean) { this.active = on; this.dirty = true; }
  reset() {
    this.isolate(null); this.select(null); this.focusSensor(null); this.setExploded(false);
    this.setSection(false); this.setCowl(false); this.setBlueprint(false);
    this.setFlags({ xray: false, airflow: false }); this.flyTo(PRESETS.hero!);
  }
  /** Current continuous mode values, for tests and UI state. */
  modes() {
    return { explode: this.explodeS, section: this.section, cowl: this.cowlK, blueprint: this.bpTarget, spin: this.spinK, focused: this.focused, selected: this.selected, isolated: this.isolated,
      modules: Object.fromEntries([...this.modules].map(([id, m]) => [id, +m.k.toFixed(3)])) };
  }
  /** Screen positions (CSS px within the container) for HTML hotspot labels. */
  hotspotScreen(): Partial<Record<SensorKey, ScreenPoint>> {
    const out: Partial<Record<SensorKey, ScreenPoint>> = {};
    const w = this.container.clientWidth, h = this.container.clientHeight, v = this.tmpV;
    for (const [k, hs] of this.hot) {
      hs.node.getWorldPosition(v).project(this.camera);
      out[k] = { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, visible: v.z < 1 && this.visibleChain(hs.node) };
    }
    return out;
  }
  /** Screen anchor above (even modules) or below (odd) each module, for exploded-view labels. */
  moduleScreen(): Partial<Record<ModuleId, ScreenPoint & { k: number; below: boolean }>> {
    const out: Partial<Record<ModuleId, ScreenPoint & { k: number; below: boolean }>> = {};
    const w = this.container.clientWidth, h = this.container.clientHeight;
    let i = 0;
    for (const [id, m] of this.modules) {
      const below = i++ % 2 === 1;
      const v = this.tmpV.copy(m.center); v.y += (below ? -1 : 1) * m.radius * 0.98;
      m.node.localToWorld(v).project(this.camera);
      out[id] = { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, visible: v.z < 1 && m.node.visible && m.look.iso < 0.5, k: m.k, below };
    }
    return out;
  }
  stats(): Stats {
    const s = [...this.times].sort((a, b) => a - b);
    const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0;
    const gl = this.renderer.getContext();
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    return { triangles: this.renderer.info.render.triangles, calls: this.renderer.info.render.calls, p50: q(0.5), p95: q(0.95), frames: s.length,
      pixelRatio: this.renderer.getPixelRatio(), renderer: dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : "unknown" };
  }
  resetStats() { this.times = []; }
  async fullscreen() {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await this.container.closest<HTMLElement>(".engine-view")?.requestFullscreen();
  }
  dispose() {
    this.disposed = true;
    this.warmMats.forEach((m) => m.dispose());
    this.renderer.setAnimationLoop(null);
    this.ro.disconnect();
    this.controls.dispose();
    const own = new Set<THREE.Object3D>([this.airflow, this.cowl, ...(this.sectionSheet?.children ?? [])].filter(Boolean) as THREE.Object3D[]);
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.LineSegments) {
        if (o.userData.sensor !== undefined || own.has(o)) o.geometry.dispose();
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: THREE.Material) => m.dispose());
      }
    });
    for (const m of this.modules.values()) m.mats.forEach((x) => x.dispose());
    this.blueprintMat?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  // ---- per-frame animation -------------------------------------------------------
  private setDoubleSided(on: boolean) {
    for (const m of this.modules.values()) for (const mat of m.mats) {
      const side = on ? THREE.DoubleSide : mat.userData.base.side;
      if (mat.side !== side) { mat.side = side; mat.needsUpdate = true; }
    }
  }

  private focusModule(): ModuleId | null {
    if (this.selected) return this.selected;
    return this.focused ? this.hot.get(this.focused)?.module ?? null : null;
  }

  private stepLook(dt: number, t: number) {
    const focus = this.focusModule();
    const r = this.reducedMotion ? 1 : approach(9, dt);
    const riso = this.reducedMotion ? 1 : approach(22, dt);
    let busy = false;
    for (const [id, m] of this.modules) {
      const tg: Look = {
        g: this.flags.xray && id !== this.selected && id !== this.isolated ? 1 : 0,
        d: focus && id !== focus && !this.flags.xray ? 1 : 0,
        s: id === this.selected ? 1 : 0,
        h: id === this.hovered && id !== this.selected ? 1 : 0,
        iso: this.isolated && id !== this.isolated ? 1 : 0,
      };
      const L = m.look;
      for (const k of ["g", "d", "s", "h"] as const) { L[k] += (tg[k] - L[k]) * r; if (Math.abs(tg[k] - L[k]) < 2e-3) L[k] = tg[k]; else busy = true; }
      L.iso += (tg.iso - L.iso) * riso; if (Math.abs(tg.iso - L.iso) < 2e-2) L.iso = tg.iso; else busy = true;
      if (L.iso >= 0.98) m.node.visible = false;
      const pulse = L.s > 0 && !this.reducedMotion ? 0.75 + 0.25 * Math.sin(t / 420) : 1;
      if (L.s > 0 && !this.reducedMotion) busy = true;
      for (const mat of m.mats) {
        const b = mat.userData.base;
        const fade = (1 - 0.91 * L.g) * (1 - L.iso);
        const transparent = fade < 0.999 || b.opacity < 1;
        if (mat.transparent !== transparent) { mat.transparent = transparent; mat.needsUpdate = true; }
        mat.opacity = b.opacity * fade;
        mat.depthWrite = L.g < 0.5 && L.iso < 0.5;
        mat.forceSinglePass = transparent; // keep x-ray at one draw per mesh
        mat.color.copy(b.color).multiplyScalar(1 - 0.6 * L.d);
        mat.emissive.copy(b.emissive).add(this.tmpC.copy(OX).multiplyScalar(0.62 * L.s * pulse)).add(this.tmpC.copy(TEAL).multiplyScalar(0.32 * L.h));
      }
    }
    this.lookBusy = busy;
  }

  private frame(t: number) {
    const dt = this.last ? Math.min(0.1, (t - this.last) / 1000) : 0.016;
    if (this.last) this.times.push(t - this.last);
    if (this.times.length > 600) this.times.shift();
    this.last = t;
    if (!this.active) return;
    let animating = false;
    const now = performance.now();

    if (this.exposure < 1) {
      this.exposure = this.reducedMotion ? 1 : clamp01((now - this.exposureT0) / 1800);
      this.renderer.toneMappingExposure = 1 - (1 - this.exposure) ** 3;
      animating = true;
    }
    if (this.tween) {
      const u = Math.min(1, (now - this.tween.t0) / this.tween.dur), k = this.tween.ease(u);
      const { from, to } = this.tween;
      const a = new THREE.Vector3(...from.pos), b = new THREE.Vector3(...to.pos);
      this.controls.target.fromArray(from.target).lerp(new THREE.Vector3(...to.target), k);
      // Arc the camera slightly outward mid-flight: a dolly-out/in rather than a straight cut.
      const arc = Math.sin(Math.PI * k) * Math.min(1.2, a.distanceTo(b) * 0.18);
      this.camera.position.copy(a).lerp(b, k);
      const away = this.camera.position.clone().sub(this.controls.target).normalize();
      this.camera.position.addScaledVector(away, arc);
      if (u >= 1) this.tween = null;
      animating = true;
    } else if (this.follow) {
      const f = approach(2.8, dt);
      this.camera.position.lerp(this.follow.pos, f);
      this.controls.target.lerp(this.follow.target, f);
      if (this.camera.position.distanceToSquared(this.follow.pos) > 1e-6) animating = true;
    }
    // Explode clock: a single phase value; each module's progress is a staggered, eased window of it.
    if (this.explodeBusy && this.modules.size) {
      const step = dt / (DUR.explode / 1000);
      this.explodeS = this.explodeTarget > this.explodeS ? Math.min(this.explodeTarget, this.explodeS + step) : Math.max(this.explodeTarget, this.explodeS - step);
      for (const m of this.modules.values()) {
        const span = 1 - 0.42;
        m.k = easeInOutQuint(clamp01((this.explodeS - m.delay) / span));
        m.node.position.set(m.base.x + m.offset * m.k, m.base.y + m.lift * Math.sin(Math.PI * m.k), m.base.z);
      }
      if (this.explodeS === this.explodeTarget) this.explodeBusy = false;
      animating = true;
    }
    if (this.section !== this.sectionTarget) {
      const r = approach(2.4, dt);
      this.section += (this.sectionTarget - this.section) * r;
      if (Math.abs(this.section - this.sectionTarget) < 2e-3) { this.section = this.sectionTarget; if (!this.sectionTarget) this.setDoubleSided(false); }
      animating = true;
    }
    this.clip.constant = lerp(1.6, 0.0, easeInOutCubic(this.section));
    if (this.sectionSheet) {
      const sweeping = this.section > 0.005 && this.section < 0.995;
      this.sectionSheet.visible = sweeping;
      if (sweeping) {
        this.sectionSheet.position.copy(this.clip.normal).multiplyScalar(-this.clip.constant);
        const o = Math.sin(Math.PI * this.section);
        ((this.sectionSheet.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.16 * o;
        ((this.sectionSheet.children[1] as THREE.LineSegments).material as THREE.LineBasicMaterial).opacity = 0.6 * o;
      }
    }
    if (this.cowl && this.cowlK !== this.cowlTarget) {
      this.cowlK += (this.cowlTarget - this.cowlK) * approach(3.2, dt);
      if (Math.abs(this.cowlK - this.cowlTarget) < 3e-3) this.cowlK = this.cowlTarget;
      animating = true;
    }
    if (this.cowl) {
      const m = this.cowl.userData.orig as THREE.MeshStandardMaterial;
      m.opacity = this.cowlK; m.depthWrite = this.cowlK > 0.95;
      this.cowl.visible = this.cowlK > 0.003;
    }
    if (this.blueprintMat) {
      if (this.bp < this.bpTarget) { this.bp = Math.min(1, this.bp + dt / 1.4); animating = true; }
      this.blueprintMat.uniforms.uSweep!.value = this.bpTarget ? lerp(1.4, -4.0, easeInOutCubic(this.bp)) : 1.4;
    }
    const spinTarget = this.flags.spin && !this.reducedMotion ? 1 : 0;
    if (spinTarget || this.spinK > 1e-3) {
      this.spinK += (spinTarget - this.spinK) * approach(1.1, dt); // spool inertia
      if (!spinTarget && this.spinK < 1e-3) this.spinK = 0;
      for (const r of this.rotors) r.node.rotation.x += dt * r.rate * this.spinK;
      animating = true;
    }
    if (this.airflow) {
      const target = this.flags.airflow ? 1 : 0;
      this.flowK += (target - this.flowK) * (this.reducedMotion ? 1 : approach(3, dt));
      (this.airflow.material as THREE.PointsMaterial).opacity = 0.85 * this.flowK;
      this.airflow.visible = this.flowK > 0.01;
      if (this.airflow.visible) { this.stepAirflow(this.reducedMotion ? 0 : dt); animating = true; }
    }
    if (this.shift !== this.shiftTarget) {
      this.shift += (this.shiftTarget - this.shift) * approach(2.6, dt);
      if (Math.abs(this.shift - this.shiftTarget) < 0.5) this.shift = this.shiftTarget;
      this.applyShift(); animating = true;
    }
    if (this.lookBusy) { this.stepLook(dt, t); animating = true; }
    if (this.hoverEvt && now - this.hoverAt > 90 && !this.tween) {
      this.hoverAt = now;
      const hit = this.raycast(this.hoverEvt);
      this.hoverEvt = null;
      this.setHovered(hit && !hit.userData.sensor ? this.moduleOf(hit) : null);
    }
    for (const [k, h] of this.hot) {
      const focused = k === this.focused;
      const pulse = this.reducedMotion ? 0 : 0.5 + 0.5 * Math.sin(t / 380 + (k === "sensor_4" ? 2 : k === "sensor_11" ? 1 : 0));
      const s = (focused ? 1.6 : 1) * (1 + 0.35 * h.level * pulse);
      h.halo.scale.setScalar(s);
      h.halo.quaternion.copy(this.camera.quaternion);
      (h.halo.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.55 * h.level;
      // Activation shockwave: two expanding rings per 1.8 s period on the focused station.
      h.wave.visible = focused && !this.reducedMotion;
      if (h.wave.visible) {
        const u = ((now - this.waveT0) % 1800) / 1800;
        h.wave.scale.setScalar(1 + 5 * easeOutExpo(u));
        h.wave.quaternion.copy(this.camera.quaternion);
        (h.wave.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - u) ** 2;
      }
    }
    if (!this.reducedMotion) animating = true; // hotspot halos breathe
    const moved = this.interactive ? this.controls.update() : (this.controls.update(), false);
    if (!(animating || moved || this.dirty)) return;
    this.renderer.render(this.scene, this.camera);
    this.dirty = false;
    this.onFrame();
    // Adaptive resolution: drop the pixel ratio if frames are consistently slow.
    if (this.times.length >= 240 && this.renderer.getPixelRatio() > 1) {
      const s = [...this.times].slice(-240).sort((a, b) => a - b);
      if ((s[Math.floor(0.95 * s.length)] ?? 0) > 30) { this.renderer.setPixelRatio(1); this.resize(); this.times = []; }
    }
  }
}
