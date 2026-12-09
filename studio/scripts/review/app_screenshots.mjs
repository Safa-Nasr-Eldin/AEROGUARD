// Representative application screenshots (production preview must be running on :5181).
//   node scripts/review/app_screenshots.mjs
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const OUT = new URL("../../docs/app/screenshots/", import.meta.url);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const shots = [
  ["01-overview", "#/home", []],
  ["02-studio", "#/studio", []],
  ["03-studio-exploded", "#/studio", ['button[role=radio]:has-text("Exploded")']],
  ["04-studio-sensor4-focus", "#/studio", ['.sensor-card:has-text("Sensor 4")']],
  ["05-studio-xray-airflow", "#/studio", ['button:has-text("X-ray")', 'button:has-text("Airflow")']],
  ["06-studio-endpoint-reveal", "#/studio", ['button:has-text("Last cycle")', 'button:has-text("Reveal the official RUL")']],
  ["07-telemetry", "#/telemetry", []],
  ["08-regression", "#/regression", []],
  ["09-fleet", "#/fleet", []],
  ["10-methodology", "#/method", []],
  ["11-presentation-anatomy", "#/present?slide=3", []],
  ["12-presentation-evaluation", "#/present?slide=9", []],
];
for (const [name, hash, clicks] of shots) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await page.goto(`http://127.0.0.1:5181/${hash}`);
  await page.waitForTimeout(hash.includes("studio") || hash.includes("slide=3") ? 5000 : 1500);
  for (const c of clicks) { await page.locator(c).first().click(); await page.waitForTimeout(1600); }
  await page.screenshot({ path: fileURLToPath(new URL(`${name}.png`, OUT)) });
  await page.close();
}
const m = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await m.goto("http://127.0.0.1:5181/#/studio");
await m.waitForTimeout(5000);
await m.screenshot({ path: fileURLToPath(new URL("13-mobile-studio.png", OUT)) });
await browser.close();
console.log("screenshots written");
