// Phase 1A look-dev bench: loads the Meshopt GLB + manifest from local files
// only, matches Blender's view transform (Khronos PBR Neutral ->
// NeutralToneMapping), camera presets and Nocturne rig, and reports renderer
// statistics. A measurement harness, not the application.
//
// Lighting parity model:
//   env_nocturne.hdr = Nocturne rig baked WITHOUT its key (strips, rim, bounce, world),
//   rotated per preset by (rig azimuth - bake azimuth), intensity = rig gain;
//   N_Key = shadowing DirectionalLight at the manifest keyLight position, intensity
//   measured in Cycles (calibrate_key.py) x rig gain. Nothing is counted twice.
//   Image-based light has no occlusion, while Cycles hides the overhead strips
//   behind the fan case; the environment therefore runs at ENV_PARITY (0.1, swept
//   against the Cycles fan_34 frame: fan-region mean 28.6 vs 30.2) until baked
//   AO / specular occlusion lands in Phase 1C. Override with ?envI=.
//   env_neutral.hdr = complete neutral rig; the key light is off for it.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const BASE = './lookdev/';
const ENV_PARITY = 0.1;
const params = new URLSearchParams(location.search);
const num = (k, d) => (params.has(k) ? Number(params.get(k)) : d);
const $ = (id) => document.getElementById(id);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(num('dpr', 1));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
document.body.prepend(renderer.domElement);

const gl = renderer.getContext();
const dbg = gl.getExtension('WEBGL_debug_renderer_info');
const rendererString = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
$('renderer').textContent = rendererString;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#182B30');
const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.01, 80);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

// Shadows: ?shadow=0 disables, ?shadowSize=N sets the map size. The scene is
// static, so the shadow map is re-rendered only when the view setup changes.
renderer.shadowMap.enabled = params.get('shadow') !== '0';
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
const key = new THREE.DirectionalLight('#ffffff', 1);
key.castShadow = true;
const shadowSize = num('shadowSize', 2048);
key.shadow.mapSize.set(shadowSize, shadowSize);
key.shadow.bias = -0.0002;
key.shadow.normalBias = 0.004;
key.shadow.radius = num('shadowRadius', 3);
scene.add(key, key.target);

// Floor stand-in for presets whose Blender shot has the render-only hangar floor.
const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60),
  new THREE.MeshStandardMaterial({ color: '#10181A', roughness: 0.5, metalness: 0, envMapIntensity: 0 }));  // key-lit only, as in Cycles
floor.rotation.x = -Math.PI / 2;
floor.position.y = -1.40;
floor.receiveShadow = true;
floor.name = 'BENCH_FloorStandIn';
scene.add(floor);

const pmrem = new THREE.PMREMGenerator(renderer);
const envs = {};
let envName = params.get('env') || 'nocturne';
async function loadEnv(name) {
  if (!envs[name]) {
    const hdr = await new HDRLoader().loadAsync(`${BASE}env_${name}.hdr`);
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    envs[name] = pmrem.fromEquirectangular(hdr).texture;
    hdr.dispose();
  }
  return envs[name];
}

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const [manifest, envMeta, engine, study] = await Promise.all([
  fetch(`${BASE}aeroguard-lookdev.manifest.json`).then((r) => r.json()),
  fetch(`${BASE}env_meta.json`).then((r) => r.json()),
  loader.loadAsync(`${BASE}aeroguard-lookdev.meshopt.glb`),
  loader.loadAsync(`${BASE}aeroguard-study.meshopt.glb`),
]);
scene.add(engine.scene, study.scene);
for (const root of [engine.scene, study.scene]) root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
const keyRGB = manifest.keyCalibration.directionalIntensityRGB;
scene.environment = await loadEnv(envName);
// three applies material.envMapIntensity only to materials with their own envMap.
floor.material.envMap = scene.environment;

const moduleRoot = { FAN: 'AG_MOD_FAN', HPC: 'AG_MOD_HPC', COMB: 'AG_MOD_COMB' };
function show(keys) {
  for (const [k, n] of Object.entries(moduleRoot)) {
    const o = engine.scene.getObjectByName(n);
    if (o) o.visible = keys.includes(k);
  }
  study.scene.visible = keys.includes('STUDY');
}

let current = params.get('preset') || 'fan_34';
let preset = null;

// Blender cameras use sensor_fit HORIZONTAL: the horizontal FOV is fixed and both
// shift components are fractions of the image width. Ortho shots use a perspective
// stand-in with the same width at the target distance (manifest fovXDeg).
function updateProjection() {
  const w = innerWidth, h = innerHeight;
  const fx = THREE.MathUtils.degToRad(preset.fovXDeg);
  camera.aspect = w / h;
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(fx / 2) / camera.aspect));
  camera.setViewOffset(w, h, preset.shift[0] * w, -preset.shift[1] * w, w, h);
  camera.updateProjectionMatrix();
}

// Tight orthographic shadow frustum around what is visible, in light space.
const _box = new THREE.Box3(), _pts = Array.from({ length: 8 }, () => new THREE.Vector3());
function fitShadow() {
  _box.makeEmpty();
  for (const r of [engine.scene, study.scene]) r.traverse((o) => {
    if (o.isMesh && isShown(o)) _box.expandByObject(o);
  });
  if (_box.isEmpty()) return;
  key.updateMatrixWorld(); key.target.updateMatrixWorld();
  const view = new THREE.Matrix4().lookAt(key.position, key.target.position, new THREE.Vector3(0, 1, 0));
  const inv = new THREE.Matrix4().makeTranslation(key.position.x, key.position.y, key.position.z).multiply(view).invert();
  const { min, max } = _box;
  const ls = new THREE.Box3();
  [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]].forEach((c, i) =>
    ls.expandByPoint(_pts[i].set(c[0] ? max.x : min.x, c[1] ? max.y : min.y, c[2] ? max.z : min.z).applyMatrix4(inv)));
  const pad = 0.05;
  Object.assign(key.shadow.camera, { left: ls.min.x - pad, right: ls.max.x + pad, top: ls.max.y + pad, bottom: ls.min.y - pad,
    near: Math.max(0.01, -ls.max.z - pad), far: -ls.min.z + pad + (preset.floor ? 4 : 0) });
  key.shadow.camera.updateProjectionMatrix();
  renderer.shadowMap.needsUpdate = true;
}

function applyLighting() {
  const gain = preset.rigGain ?? 1;
  const nocturne = envName === 'nocturne';
  key.visible = nocturne;
  key.color.setRGB(keyRGB[0], keyRGB[1], keyRGB[2], THREE.LinearSRGBColorSpace);
  key.intensity = num('keyX', 1) * gain;
  scene.environmentIntensity = (nocturne ? num('envI', ENV_PARITY) * gain : num('envI', 1));
  // Blender Rz(theta) == glTF Ry(theta); three rotates the environment by +theta.
  scene.environmentRotation.y = preset.rigAzimuthRad - envMeta.bakeAzimuthRad + THREE.MathUtils.degToRad(num('envRot', 0));
  renderer.shadowMap.needsUpdate = true;
}

function applyPreset(id) {
  preset = manifest.cameras.find((x) => x.id === id);
  current = id;
  $('preset').value = id;  // keep the HUD selector in step when driven by the harness
  show(preset.show);
  floor.visible = !!preset.floor;
  camera.position.fromArray(preset.position);
  controls.target.fromArray(preset.target);
  camera.up.set(0, 1, 0);
  updateProjection();
  camera.lookAt(controls.target);
  controls.update();
  key.position.fromArray(preset.keyLight);
  key.target.position.fromArray(preset.target);
  applyLighting();
  fitShadow();
}

for (const c of manifest.cameras) $('preset').add(new Option(c.id + (c.ortho ? ' (ortho → persp stand-in)' : ''), c.id));
$('preset').value = current;
$('preset').onchange = (e) => applyPreset(e.target.value);
$('env').value = envName;
async function setEnv(name) { envName = name; scene.environment = floor.material.envMap = await loadEnv(name); applyLighting(); }
$('env').onchange = (e) => setEnv(e.target.value);
applyPreset(current);

// Pre-warm every program with all modules visible, so first appearance of a
// module does not include shader compilation in the frame timings.
show(['FAN', 'HPC', 'COMB', 'STUDY']);
await renderer.compileAsync(scene, camera);
show(preset.show);
$('status').remove();

// Material inspector (click a part). Hidden modules are hidden on their AG_MOD_* ancestors.
function isShown(o) { for (let n = o; n; n = n.parent) if (!n.visible) return false; return true; }
const ray = new THREE.Raycaster();
renderer.domElement.addEventListener('click', (ev) => {
  ray.setFromCamera({ x: (ev.clientX / innerWidth) * 2 - 1, y: -(ev.clientY / innerHeight) * 2 + 1 }, camera);
  const hit = ray.intersectObjects([engine.scene, study.scene], true).find((h) => isShown(h.object));
  const box = $('inspect');
  if (!hit) { box.style.display = 'none'; return; }
  const m = hit.object.material;
  let node = hit.object; const chain = [];
  while (node && node !== engine.scene && node !== study.scene) { chain.push(node.name); node = node.parent; }
  $('i-name').textContent = hit.object.name;
  $('i-body').innerHTML = [
    ['material', m.name], ['base colour', '#' + m.color.getHexString(THREE.SRGBColorSpace)],
    ['metalness factor', m.metalness.toFixed(2) + (m.metalnessMap ? ' × ORM B' : '')],
    ['roughness factor', m.roughness.toFixed(2) + (m.roughnessMap ? ' × ORM G' : '')],
    ['base map', m.map ? `uv${m.map.channel}` : '—'], ['ORM map', m.roughnessMap ? 'yes' : '—'],
    ['normal map', m.normalMap ? `yes (${m.normalScale.x.toFixed(2)})` : '—'],
    ['tangents', hit.object.geometry.attributes.tangent ? 'MikkTSpace (glTF)' : 'derived'],
    ['parent chain', chain.slice(1, 4).join(' ‹ ')],
  ].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  box.style.display = 'block';
});

// Scene triangles from visible geometry (renderer.info also counts the shadow pass).
function sceneTriangles() {
  let t = 0;
  for (const r of [engine.scene, study.scene, floor]) r.traverse((o) => {
    if (o.isMesh && isShown(o)) t += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
  });
  return t;
}

// Frame timing: rAF deltas in a rolling window, percentiles on demand.
const deltas = [];
let callsMin = Infinity, callsMax = 0;  // per-run range of draw calls over every frame
let last = performance.now();
function pct(arr, p) { const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0; }
function stats() {
  const i = renderer.info;
  return { triangles: i.render.triangles, sceneTriangles: sceneTriangles(), calls: i.render.calls,
    programs: i.programs.length, geometries: i.memory.geometries, textures: i.memory.textures, frames: i.render.frame,
    callsMin, callsMax, focus: document.hasFocus(), visibility: document.visibilityState,
    maxDelta: deltas.reduce((m, d) => (d > m ? d : m), 0),
    p50: pct(deltas, 0.5), p95: pct(deltas, 0.95), samples: deltas.length, renderer: rendererString,
    size: [renderer.domElement.width, renderer.domElement.height], preset: current, env: envName,
    shadowMapSize: renderer.shadowMap.enabled ? shadowSize : 0 };
}
let hudAt = 0, hudVisible = true;
renderer.setAnimationLoop(() => {
  const now = performance.now();
  deltas.push(now - last); last = now;
  if (deltas.length > 20000) deltas.shift();  // holds a full 10 s run even uncapped
  controls.update();
  renderer.render(scene, camera);
  const c = renderer.info.render.calls; if (c < callsMin) callsMin = c; if (c > callsMax) callsMax = c;
  if (hudVisible && now - hudAt > 500) {  // no percentile sorting while the HUD is hidden (timed runs)
    hudAt = now;
    const s = stats();
    $('stats').innerHTML = [['scene triangles', s.sceneTriangles.toLocaleString('en-US')],
      ['rendered tris (incl. shadow)', s.triangles.toLocaleString('en-US')], ['draw calls', s.calls], ['programs', s.programs],
      ['textures', s.textures], ['frame p50', s.p50.toFixed(1) + ' ms'], ['frame p95', s.p95.toFixed(1) + ' ms']]
      .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  }
});

addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); updateProjection(); });

// Hook for the Playwright harness.
window.__bench = {
  ready: true, manifest, scene, applyPreset, setEnv, stats,
  show(keys) { show(keys); fitShadow(); },
  resetTiming() { deltas.length = 0; callsMin = Infinity; callsMax = 0; },
  hideHud(h = true) { hudVisible = !h; $('hud').style.display = h ? 'none' : ''; $('inspect').style.display = 'none'; },
  orbit(rad) { const o = camera.position.clone().sub(controls.target); o.applyAxisAngle(new THREE.Vector3(0, 1, 0), rad); camera.position.copy(controls.target).add(o); camera.lookAt(controls.target); },
};
