// Headed capture of the landing story: screenshots at scroll positions + optional video.
//   node scripts/review/story.mjs <outDir> [baseURL] [--video]
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const [out = "D:/Temp/ag-story", base = "http://127.0.0.1:5180/", flag] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: false, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, ...(flag === "--video" ? { recordVideo: { dir: out, size: { width: 1280, height: 720 } } } : {}) });
const page = await ctx.newPage();
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(base + "#/home");
await page.waitForTimeout(1200);
await page.screenshot({ path: `${out}/00-loader.png` });
await page.waitForTimeout(3200);
await page.screenshot({ path: `${out}/01-hero.png` });
const H = await page.evaluate(() => document.documentElement.scrollHeight);
const stops = [0.07, 0.13, 0.2, 0.3, 0.36, 0.43, 0.52, 0.58, 0.68, 0.76, 0.86, 1];
let k = 2;
for (const f of stops) {
  await page.evaluate(async (y) => { const step = 40; const from = scrollY; const n = Math.max(1, Math.round(Math.abs(y - from) / step));
    for (let i = 1; i <= n; i++) { scrollTo(0, from + ((y - from) * i) / n); await new Promise((r) => requestAnimationFrame(r)); } }, f * (H - 900));
  await page.waitForTimeout(1900);
  await page.screenshot({ path: `${out}/${String(k++).padStart(2, "0")}-at-${Math.round(f * 100)}.png` });
}
console.log("modes", JSON.stringify(await page.evaluate(() => window.__AEROGUARD?.scene.modes())));
console.log("errors", JSON.stringify(errors));
await ctx.close(); await browser.close();
