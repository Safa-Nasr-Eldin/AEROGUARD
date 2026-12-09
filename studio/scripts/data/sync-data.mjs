// Copy the canonical R exports (../explorer_data, never edited) into public/data/canonical
// and record their SHA-256 so the app and tests can prove they are byte-identical copies.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const source = new URL('../../../explorer_data/', import.meta.url);
const target = new URL('../../public/data/canonical/', import.meta.url);
const files = ['fd001_test_cycles.csv', 'fd001_test_scores.csv', 'fd001_cv_scores.csv'];
const missing = files.filter((f) => !existsSync(new URL(f, source)));
if (missing.length) {
  console.error(`Missing canonical exports in ${fileURLToPath(source)}: ${missing.join(', ')}`);
  process.exit(1);
}
mkdirSync(target, { recursive: true });
const manifest = {};
for (const f of files) {
  copyFileSync(new URL(f, source), new URL(f, target));
  manifest[f] = createHash('sha256').update(readFileSync(new URL(f, source))).digest('hex');
}
writeFileSync(new URL('sha256.json', target), JSON.stringify(manifest, null, 2));
console.log(`Synced ${files.length} canonical exports`);
