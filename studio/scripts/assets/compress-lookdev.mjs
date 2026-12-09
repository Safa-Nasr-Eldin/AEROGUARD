// Phase 1A: Meshopt-compress the look-dev GLB without touching semantics.
// Allowed (amendment §7.6): prune({keepLeaves, keepExtras}), dedup(), meshopt().
// Forbidden here: optimize, flatten, join, center, simplify.
// Then compares raw vs compressed: AG_* names, parent chains, semantic-node
// local TRS, extras, per-mesh material names, vertex attribute semantics, index
// counts and world-space bounds (1 mm, quantisation-aware). Exits 1 on any difference.
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { createHash } from 'node:crypto';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const STUDIO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIR = resolve(STUDIO, 'bench', 'public', 'lookdev');
if (!DIR.startsWith(STUDIO)) throw new Error('output outside studio/');

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

function describe(doc) {
  const out = {};
  for (const n of doc.getRoot().listNodes()) {
    const name = n.getName();
    let p = n.getParentNode();
    const chain = [];
    while (p) { chain.push(p.getName()); p = p.getParentNode(); }
    const semantic = !n.getMesh();
    out[name] = {
      chain: chain.join('<'),
      extras: JSON.stringify(n.getExtras()),
      trs: semantic ? [...n.getTranslation(), ...n.getRotation(), ...n.getScale()] : null,
      materials: n.getMesh() ? n.getMesh().listPrimitives().map((p) => p.getMaterial()?.getName()).join(',') : null,
      attributes: n.getMesh() ? n.getMesh().listPrimitives().map((p) => p.listSemantics().sort().join('+')).join(',') : null,
      indices: n.getMesh() ? n.getMesh().listPrimitives().map((p) => p.getIndices()?.getCount() ?? -1).join(',') : null,
      bounds: n.getMesh() ? (({ min, max }) => [...min, ...max])(getBounds(n)) : null,
    };
  }
  return out;
}

function compare(a, b) {
  const errs = [];
  const ka = Object.keys(a).sort(), kb = Object.keys(b).sort();
  if (JSON.stringify(ka) !== JSON.stringify(kb)) errs.push('node name sets differ');
  for (const k of ka) {
    if (!b[k]) continue;
    for (const f of ['chain', 'extras', 'materials', 'attributes', 'indices']) if (a[k][f] !== b[k][f]) errs.push(`${k}: ${f} differs`);
    if (a[k].bounds) {
      const d = Math.max(...a[k].bounds.map((v, i) => Math.abs(v - b[k].bounds[i])));
      if (!(d <= 1e-3)) errs.push(`${k}: world bounds differ by ${d}`);
    }
    if (a[k].trs) {
      const d = Math.max(...a[k].trs.map((v, i) => Math.abs(v - b[k].trs[i])));
      if (!(d <= 1e-6)) errs.push(`${k}: semantic TRS differs by ${d}`);
    }
  }
  return errs;
}

const report = { files: {} };
for (const name of ['aeroguard-lookdev', 'aeroguard-study']) {
  const raw = resolve(DIR, `${name}.glb`);
  const out = resolve(DIR, `${name}.meshopt.glb`);
  const doc = await io.read(raw);
  const before = describe(doc);
  await doc.transform(prune({ keepLeaves: true, keepExtras: true, keepAttributes: true }), dedup(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(out, doc);
  const after = describe(await io.read(out));
  const errs = compare(before, after);
  const sha = createHash('sha256').update(readFileSync(out)).digest('hex');
  report.files[name] = { rawBytes: statSync(raw).size, meshoptBytes: statSync(out).size, sha256: sha,
    nodes: Object.keys(before).length, structuralErrors: errs };
  console.log(name, statSync(raw).size, '->', statSync(out).size, errs.length ? errs : 'structure identical');
}
writeFileSync(resolve(DIR, 'compress-report.json'), JSON.stringify(report, null, 2));
process.exit(Object.values(report.files).some((f) => f.structuralErrors.length) ? 1 : 0);
