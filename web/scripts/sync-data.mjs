// Copy the canonical R exports into public/ so the app fetches them at runtime.
// ../explorer_data is the only source of truth; never edit public/data by hand.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const source = new URL("../../explorer_data/", import.meta.url);
const target = new URL("../public/data/", import.meta.url);
const files = ["fd001_test_cycles.csv", "fd001_test_scores.csv", "fd001_cv_scores.csv"];

mkdirSync(target, { recursive: true });
const missing = files.filter((file) => !existsSync(new URL(file, source)));
if (missing.length) {
  console.error(
    `Missing R exports in ${fileURLToPath(source)}: ${missing.join(", ")}\n` +
      "Run export_explorer_data.R and export_cv_scores.R from the project root first.",
  );
  process.exit(1);
}
for (const file of files) copyFileSync(new URL(file, source), new URL(file, target));
console.log(`Synced ${files.length} exports to ${fileURLToPath(target)}`);
