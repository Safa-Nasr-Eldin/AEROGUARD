// Quick headed look at the running app: screenshots of given routes + motion diagnostics.
//   node scripts/review/look.mjs <outDir> [baseURL] [route ...]
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const [out = "D:/Temp/ag-look", base = "http://127.0.0.1:5180/", ...routes] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: false, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 960 } });
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));
for (const r of routes.length ? routes : ["home", "studio", "telemetry", "regression", "fleet", "method", "present"]) {
  await page.goto(`${base}?v=${encodeURIComponent(r)}#/${r}`);
  await page.waitForTimeout(r === "studio" || r.startsWith("present") ? 4000 : 1500);
  await page.screenshot({ path: `${out}/${r.replace(/[^a-z0-9]+/gi, "_")}.png` });
  if (r === "home") {
    const full = await page.evaluate(() => document.documentElement.scrollHeight);
    console.log("home scrollHeight", full);
  }
}
console.log(JSON.stringify(await page.evaluate(() => ({
  reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
  noPref: matchMedia("(prefers-reduced-motion: no-preference)").matches,
}))));
console.log("errors", JSON.stringify(errors));
await browser.close();
