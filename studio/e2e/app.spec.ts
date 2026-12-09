import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

// Canonical values straight from the R export, for checking what the UI shows.
const rows = readFileSync(new URL("../public/data/canonical/fd001_test_cycles.csv", import.meta.url), "utf8").trim().split(/\r?\n/).slice(1)
  .map((l) => l.split(","));
const row = (engine: number, cycle: number) => rows.find((r) => Number(r[0]) === engine && Number(r[1]) === cycle)!;
const lastCycle = (engine: number) => Math.max(...rows.filter((r) => Number(r[0]) === engine).map((r) => Number(r[1])));
const COL = { s3: 2, s11: 3, s4: 4, age: 5, age_sensor_3: 6, expanded: 7, actual: 9 };

function watch(page: Page) {
  const errors: string[] = [];
  const external: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("request", (r) => { if (!r.url().startsWith("http://127.0.0.1:5181/") && !r.url().startsWith("data:") && !r.url().startsWith("blob:")) external.push(r.url()); });
  return { errors, external };
}
const rul = (page: Page) => page.locator(".rul-value output").first();
const waitScene = (page: Page) => page.waitForFunction(() => ((window as unknown as { __AEROGUARD?: { scene: { stats(): { frames: number } } } }).__AEROGUARD?.scene.stats().frames ?? 0) > 30, null, { timeout: 30_000 });

test("every primary route renders with no errors and no external requests", async ({ page }) => {
  const w = watch(page);
  for (const [hash, heading] of [["home", "How many cycles"], ["studio", "Predicted remaining useful life"], ["telemetry", "Recorded telemetry"],
    ["regression", "Regression analysis"], ["fleet", "Fleet explorer"], ["method", "Methodology"], ["present", "The engineering problem"]] as const) {
    await page.goto(`#/${hash}`);
    await expect(page.getByText(heading).first()).toBeVisible();
  }
  expect(w.errors).toEqual([]);
  expect(w.external).toEqual([]);
});

test("studio: engine, cycle scrub and model switch show the canonical predictions", async ({ page }) => {
  await page.goto("#/studio");
  await page.locator("#engine-select").selectOption("31");
  await expect(rul(page)).toHaveText(Number(row(31, 1)[COL.expanded]).toFixed(1));
  const slider = page.getByRole("slider", { name: /Predicted remaining useful life of engine 31/ });
  await slider.focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press("Shift+ArrowRight"); // +50 cycles
  await expect(page.locator(".cycle-readout b")).toHaveText("51");
  await expect(rul(page)).toHaveText(Number(row(31, 51)[COL.expanded]).toFixed(1));
  await page.getByRole("radio", { name: "Age only" }).first().click();
  await expect(rul(page)).toHaveText(Number(row(31, 51)[COL.age]).toFixed(1));
  await page.getByRole("radio", { name: "Age + Sensor 3" }).first().click();
  await expect(rul(page)).toHaveText(Number(row(31, 51)[COL.age_sensor_3]).toFixed(1));
  // Sensor cards show the recorded readings for that cycle.
  await expect(page.locator(".sensor-card", { hasText: "Sensor 11" }).locator(".sc-value")).toHaveText(Number(row(31, 51)[COL.s11]).toFixed(2));
});

test("playback advances cycles and the prediction follows", async ({ page }) => {
  await page.goto("#/studio");
  await page.getByRole("button", { name: "Play recorded cycles" }).click();
  await page.waitForTimeout(1200);
  await page.getByRole("button", { name: "Pause playback" }).click();
  const cycle = Number(await page.locator(".cycle-readout b").textContent());
  expect(cycle).toBeGreaterThan(5);
  await expect(rul(page)).toHaveText(Number(row(24, cycle)[COL.expanded]).toFixed(1));
});

test("actual RUL is revealed only at the endpoint, on request, and hidden again after leaving it", async ({ page }) => {
  await page.goto("#/studio");
  await page.locator("#engine-select").selectOption("57");
  await expect(page.getByRole("button", { name: "Reveal the official RUL" })).toHaveCount(0);
  await expect(page.getByText(/Official actual RUL/)).toHaveCount(0);
  await page.getByRole("button", { name: "Last cycle" }).click();
  await expect(page.getByText(/Official actual RUL/)).toHaveCount(0);
  await page.getByRole("button", { name: "Reveal the official RUL" }).click();
  const last = lastCycle(57);
  await expect(page.locator(".revealed strong")).toHaveText(`${Number(row(57, last)[COL.actual])} cycles`);
  await page.getByRole("slider", { name: /Predicted remaining useful life of engine 57/ }).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator(".revealed")).toHaveCount(0);
});

test("sensor selection syncs cards, detail panel, 3D hotspot and camera focus", async ({ page }) => {
  const w = watch(page);
  await page.goto("#/studio");
  await waitScene(page);
  const cam0 = await page.evaluate(() => (window as any).__AEROGUARD.scene.camera.position.toArray());
  await page.locator(".sensor-card", { hasText: "Sensor 4" }).click();
  await expect(page.locator(".sensor-detail h3")).toHaveText("Sensor 4");
  await expect(page.locator(".sensor-detail")).toContainText("Station 5 · LPT outlet");
  await expect(page.locator(".hotspot.active")).toContainText(Number(row(24, 1)[COL.s4]).toFixed(2));
  await page.waitForTimeout(1500);
  const cam1 = await page.evaluate(() => (window as any).__AEROGUARD.scene.camera.position.toArray());
  expect(Math.hypot(...cam1.map((v: number, i: number) => v - cam0[i]))).toBeGreaterThan(0.5);
  // Clicking the 3D label of another sensor selects it everywhere.
  await page.locator(".hotspot", { hasText: "Sensor 11" }).click();
  await expect(page.locator(".sensor-card[aria-checked=true]")).toContainText("Sensor 11");
  await expect(page.locator(".used-by")).toContainText("Expanded");
  expect(w.errors).toEqual([]);
});

test("3D engine: budgets, exploded configuration, isolation and x-ray", async ({ page }) => {
  await page.goto("#/studio");
  await waitScene(page);
  const s0 = await page.evaluate(() => (window as any).__AEROGUARD.scene.stats());
  expect(s0.triangles).toBeLessThanOrEqual(650_000);
  expect(s0.calls).toBeLessThanOrEqual(200);
  const fanX = () => page.evaluate(() => (window as any).__AEROGUARD.scene.scene.getObjectByName("AG_MOD_FAN").position.x);
  const before = await fanX();
  await page.getByRole("radio", { name: "Exploded" }).click();
  await page.waitForTimeout(1500);
  expect(await fanX()).toBeGreaterThan(before + 1);
  await page.locator(".viewer-bar select").nth(1).selectOption("hpc");
  await page.getByRole("button", { name: "Isolate" }).click();
  await page.waitForTimeout(400);
  const visible = await page.evaluate(() => ["AG_MOD_FAN", "AG_MOD_HPC", "AG_MOD_LPT"].map((n) => (window as any).__AEROGUARD.scene.scene.getObjectByName(n).visible));
  expect(visible).toEqual([false, true, false]);
  await page.getByRole("button", { name: "Show all modules" }).click();
  await page.getByRole("button", { name: "X-ray" }).click();
  await page.waitForTimeout(400);
  const xs = await page.evaluate(() => (window as any).__AEROGUARD.scene.stats());
  expect(xs.calls).toBeLessThanOrEqual(200);
  // Hotspots stay attached to their modules: Sensor 4 lives under the LPT module.
  const parent = await page.evaluate(() => (window as any).__AEROGUARD.scene.scene.getObjectByName("AG_HOT_SENSOR_4").parent.name);
  expect(parent).toBe("AG_MOD_LPT");
});

test("scientific views stay usable when WebGL is unavailable", async ({ page }) => {
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    // @ts-expect-error test override
    HTMLCanvasElement.prototype.getContext = function (type: string, ...a: unknown[]) { return /webgl/.test(type) ? null : orig.call(this, type, ...a); };
  });
  await page.goto("#/studio");
  await expect(page.getByText("3D view unavailable")).toBeVisible();
  await expect(rul(page)).toHaveText(Number(row(24, 1)[COL.expanded]).toFixed(1));
  await page.locator(".sensor-card", { hasText: "Sensor 3" }).click();
  await expect(page.locator(".sensor-detail h3")).toHaveText("Sensor 3");
});

test("regression view shows the R coefficients and canonical scores", async ({ page }) => {
  await page.goto("#/regression");
  await expect(page.getByLabel("Age only fitted equation")).toContainText("187.917 − 0.7362");
  await expect(page.locator(".model-card", { hasText: "Expanded" })).toContainText("31.75");
  await page.getByRole("radio", { name: "Near failure (actual RUL ≤ 50)" }).click();
  await expect(page.locator(".eval-grid")).toContainText("26.50");
  await page.getByRole("radio", { name: "Grouped 5-fold cross-validation" }).click();
  await expect(page.locator(".eval-grid")).toContainText("35.87");
});

test("presentation: ten slides with keyboard navigation and progress", async ({ page }) => {
  await page.goto("#/present");
  await expect(page.locator(".progress button")).toHaveCount(10);
  await expect(page.locator(".present-count")).toHaveText("1 / 10");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("heading", { name: "NASA C-MAPSS FD001" })).toBeVisible();
  await page.keyboard.press("End");
  await expect(page.getByRole("heading", { name: "Conclusions and limitations" })).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator(".present-count")).toHaveText("9 / 10");
  await page.locator(".progress button").nth(3).click();
  await expect(page.getByRole("heading", { name: "Sensor selection" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/#\/home/);
});

test("mobile layout has no horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const hash of ["home", "studio", "regression", "fleet", "present"]) {
    await page.goto(`#/${hash}`);
    await page.waitForTimeout(800);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow, hash).toBeLessThanOrEqual(1);
  }
});

test("performance: 5 timed 10 s orbits of the assembled engine", async ({ page, headless }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("#/studio");
  await waitScene(page);
  const runs: { p50: number; p95: number; triangles: number; calls: number; renderer: string; frames: number }[] = [];
  for (let i = 0; i < 5; i++) {
    runs.push(await page.evaluate(async () => {
      const s = (window as any).__AEROGUARD.scene;
      s.controls.autoRotate = true; s.controls.autoRotateSpeed = 12; // ~1 turn per 5 s
      s.resetStats();
      await new Promise((r) => setTimeout(r, 10_000));
      s.controls.autoRotate = false;
      return s.stats();
    }));
  }
  const med = (k: "p50" | "p95") => [...runs].map((r) => r[k]).sort((a, b) => a - b)[2];
  const result = { measuredAt: new Date().toISOString(), viewport: "1920x1080", headless, runs, medianP50: med("p50"), medianP95: med("p95"),
    note: headless ? "Headless Chromium (Playwright 1.58), ANGLE D3D11; rAF intervals capped by the 60 Hz headless frame clock." : "Headed Chromium (Playwright 1.58), ANGLE D3D11; rAF intervals bound by the display refresh." };
  mkdirSync(new URL("../.artifacts/performance/", import.meta.url), { recursive: true });
  writeFileSync(new URL(`../.artifacts/performance/app-perf-${headless ? "headless" : "headed"}.json`, import.meta.url), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ medianP50: result.medianP50, medianP95: result.medianP95, triangles: runs[0]!.triangles, calls: runs[0]!.calls, renderer: runs[0]!.renderer }));
  expect(result.medianP95).toBeLessThanOrEqual(25);
});
