// Headed recordings of the studio interaction journey and the presentation deck.
//   node scripts/review/journey.mjs <outDir> [baseURL]
import { chromium } from "@playwright/test";
import { mkdirSync, renameSync } from "node:fs";
const [out = "D:/Temp/ag-journey", base = "http://127.0.0.1:5181/"] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: false, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const errors = [];
async function record(name, fn) {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, recordVideo: { dir: out, size: { width: 1280, height: 720 } } });
  const page = await ctx.newPage();
  page.on("console", (m) => m.type() === "error" && errors.push(`${name}: ${m.text()}`));
  page.on("pageerror", (e) => errors.push(`${name}: ${e}`));
  await fn(page);
  const video = page.video();
  await ctx.close();
  renameSync(await video.path(), `${out}/${name}.webm`);
}
const shot = (page, n) => page.screenshot({ path: `${out}/${n}.png` });
const ready = (page) => page.waitForFunction(() => (window.__AEROGUARD?.scene.stats().frames ?? 0) > 30, null, { timeout: 30000 });

await record("studio-journey", async (page) => {
  await page.goto(base + "#/studio");
  await ready(page);
  await page.waitForTimeout(2600); await shot(page, "j01-intro");
  await page.getByRole("radio", { name: "Exploded" }).click();
  await page.waitForTimeout(700); await shot(page, "j02-explode-midflight");
  await page.getByRole("radio", { name: "Assembled" }).click(); // interrupt
  await page.waitForTimeout(500);
  await page.getByRole("radio", { name: "Exploded" }).click();
  await page.waitForTimeout(2400); await shot(page, "j03-exploded");
  await page.locator(".viewer-bar select").nth(1).selectOption("hpc");
  await page.getByRole("button", { name: "Isolate" }).click();
  await page.waitForTimeout(1800); await shot(page, "j04-isolated-hpc");
  await page.getByRole("button", { name: "Show all modules" }).click();
  await page.getByRole("radio", { name: "Assembled" }).click();
  await page.waitForTimeout(2200);
  for (const [k, n] of [["Sensor 3", "j05-sensor3"], ["Sensor 11", "j06-sensor11"], ["Sensor 4", "j07-sensor4"]]) {
    await page.locator(".sensor-card", { hasText: k }).click();
    await page.waitForTimeout(2000); await shot(page, n);
  }
  await page.getByRole("button", { name: "Exterior" }).click();
  await page.getByRole("button", { name: "Section" }).click();
  await page.waitForTimeout(2600); await shot(page, "j08-section");
  await page.getByRole("button", { name: "Blueprint" }).click();
  await page.waitForTimeout(2600); await shot(page, "j09-blueprint");
  await page.getByRole("button", { name: "Reset view" }).click();
  await page.waitForTimeout(2400); await shot(page, "j10-reset");
});

await record("presentation", async (page) => {
  await page.goto(base + "#/present?slide=1");
  await ready(page);
  await page.waitForTimeout(2200);
  for (let k = 1; k <= 10; k++) {
    await shot(page, `p${String(k).padStart(2, "0")}`);
    if (k < 10) { await page.keyboard.press("ArrowRight"); await page.waitForTimeout(1700); }
  }
  await page.keyboard.press("ArrowLeft"); await page.waitForTimeout(1200);
});

console.log("errors", JSON.stringify(errors));
await browser.close();
