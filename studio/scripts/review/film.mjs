// Headed capture of the landing film: frames inside every section (pinned ranges included).
//   node scripts/review/film.mjs <outDir> [baseURL] [--video] [--only=key1,key2]
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const args = process.argv.slice(2);
const [out = "D:/Temp/ag-film", base = "http://127.0.0.1:5180/"] = args.filter((a) => !a.startsWith("--"));
const only = args.find((a) => a.startsWith("--only="))?.slice(7).split(",");
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: false, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-background-timer-throttling"] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, ...(args.includes("--video") ? { recordVideo: { dir: out, size: { width: 1280, height: 720 } } } : {}) });
const page = await ctx.newPage();
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(base + "#/home");
await page.waitForTimeout(1000);
await page.screenshot({ path: `${out}/00-loader.png`, timeout: 8000 }).catch(() => console.log("loader shot timed out"));
const fps = () => page.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const tick = () => { n++; if (performance.now() - t0 < 1000) requestAnimationFrame(tick); else res(n); }; requestAnimationFrame(tick); }));
console.log("fps at load", await fps());
await page.waitForFunction(() => document.querySelector(".intro-loader.out"), null, { timeout: 20000 });
await page.waitForTimeout(2600);
await page.screenshot({ path: `${out}/01-hero.png` });
const ranges = await page.evaluate(() => [...document.querySelectorAll("[data-scene]")].map((el) => {
  const box = el.parentElement?.classList.contains("pin-spacer") ? el.parentElement : el;
  const top = box.getBoundingClientRect().top + scrollY;
  return { key: el.dataset.scene, top, len: Math.max(0, box.offsetHeight - innerHeight) };
}));
const smooth = (y) => page.evaluate(async (y) => { const from = scrollY, n = Math.max(1, Math.round(Math.abs(y - from) / 60));
  for (let i = 1; i <= n; i++) { scrollTo(0, from + ((y - from) * i) / n); await new Promise((r) => requestAnimationFrame(r)); } }, y);
let k = 2;
for (const r of ranges) {
  if (only && !only.includes(r.key)) continue;
  for (const f of r.len > 200 ? [0.1, 0.5, 0.92] : [0.0, 0.6]) {
    await smooth(r.top + r.len * f + (r.len > 200 ? 0 : -120));
    await page.waitForTimeout(1700);
    if (args.includes("--fps")) console.log(r.key, f, "fps", await page.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const tick = () => { n++; if (performance.now() - t0 < 1000) requestAnimationFrame(tick); else res(n); }; requestAnimationFrame(tick); })));
    if (!args.includes("--noshot")) await page.screenshot({ path: `${out}/${String(k++).padStart(2, "0")}-${r.key}-${Math.round(f * 100)}.png` });
  }
}
console.log("modes", JSON.stringify(await page.evaluate(() => window.__AEROGUARD?.scene.modes())));
console.log("errors", JSON.stringify(errors));
await ctx.close(); await browser.close();
