// Production GLB optimisation: raw Blender export -> application asset.
//   node scripts/assets/compress-production.mjs
// Steps: weld + meshopt simplify per part category (error-bounded), prune
// (keeps semantic leaves and extras), dedup, meshopt quantise/compress.
// Then verifies that every AG_* semantic node, parent chain, extras and
// material assignment survived, and writes a JSON report beside the GLB.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, simplifyPrimitive, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { createHash } from 'node:crypto';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const STUDIO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIR = resolve(STUDIO, 'public', 'engine');
const RAW = resolve(STUDIO, 'assets', 'build', 'production', 'aeroguard-engine.raw.glb');
const OUT = resolve(DIR, 'aeroguard-engine.glb');

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

// [pattern, ratio, error (fraction of mesh radius)]; first match wins. Light
// production rows (LPC/HPT/LPT/EXH, HPC stages != 3) are already at budget.
const RULES = [
  [/Bolts|Fastener|Nuts|Screws/i, 0.08, 0.02],
  [/^AG_(LPC|HPT|LPT|EXH)_|^AG_HPC_[RS][124-9]_|^AG_HPC_(Drum|Case)(Fwd|Aft)/, 1, 0],
  [/Blades|Vanes|OGV/i, 0.22, 0.004],
  [/.*/, 0.22, 0.003],
];

function triangles(doc) {
  let n = 0;
  for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) n += (p.getIndices()?.getCount() ?? 0) / 3;
  return n;
}

function semantics(doc) {
  const out = {};
  for (const n of doc.getRoot().listNodes()) {
    if (!n.getName().startsWith('AG_')) continue;
    const chain = [];
    for (let p = n.getParentNode(); p; p = p.getParentNode()) chain.push(p.getName());
    out[n.getName()] = JSON.stringify([chain, n.getExtras(), n.getMesh()?.listPrimitives().map((p) => p.getMaterial()?.getName())]);
  }
  return out;
}

const doc = await io.read(RAW);
const before = semantics(doc);
const rawTriangles = triangles(doc);
await doc.transform(weld());
const perPart = {};
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  const [, ratio, error] = RULES.find(([re]) => re.test(node.getName()));
  for (const prim of mesh.listPrimitives()) {
    const t0 = prim.getIndices().getCount() / 3;
    if (ratio < 1) simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio, error, lockBorder: false });
    perPart[node.getName()] = [t0, prim.getIndices().getCount() / 3];
  }
}
await doc.transform(prune({ keepLeaves: true, keepExtras: true, keepAttributes: true }), dedup(), meshopt({ encoder: MeshoptEncoder, level: 'high' }));
await io.write(OUT, doc);

const after = semantics(await io.read(OUT));
const diffs = Object.keys(before).filter((k) => before[k] !== after[k]);
const report = {
  raw: { bytes: statSync(RAW).size, triangles: rawTriangles },
  output: { file: 'aeroguard-engine.glb', bytes: statSync(OUT).size, triangles: triangles(doc),
    sha256: createHash('sha256').update(readFileSync(OUT)).digest('hex') },
  semanticNodes: Object.keys(before).length, semanticDifferences: diffs, perPart,
};
writeFileSync(resolve(DIR, 'compress-report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ raw: report.raw, output: { ...report.output, sha256: undefined }, semanticNodes: report.semanticNodes, diffs: diffs.length }));
if (diffs.length) process.exit(1);
