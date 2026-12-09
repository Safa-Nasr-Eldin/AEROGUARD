// Interaction states introduced by the cinematic redesign. Every value assertion is
// against the canonical R exports, so the motion layer is checked never to alter them.
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const csv = (p: string) => readFileSync(new URL(`../public/data/${p}`, import.meta.url), "utf8").trim().split(/\r?\n/).map((l) => l.split(",").map((c) => c.replace(/^"|"$/g, "")));
const cycles = csv("canonical/fd001_test_cycles.csv").slice(1);
const row = (engine: number, cycle: number) => cycles.find((r) => Number(r[0]) === engine && Number(r[1]) === cycle)!;
const COL = { s3: 2, s11: 3, s4: 4, age: 5, age_sensor_3: 6, expanded: 7 };
const coef = Object.fromEntries(csv("derived/model_coefficients.csv").slice(1).filter((r) => r[0] === "expanded").map((r) => [r[1], Number(r[2])]));
const means = Object.fromEntries(csv("derived/training_means.csv").slice(1).map((r) => [r[0], Number(r[1])]));
const inference = Object.fromEntries(csv("derived/expanded_inference.csv").slice(1).map((r) => [r[0], { se: Number(r[2]) }]));
const signed1 = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)}`;

type Modes = { explode: number; section: number; cowl: number; blueprint: number; focused: string | null; modules: Record<string, number> };
const modes = (page: Page) => page.evaluate(() => (window as any).__AEROGUARD.scene.modes() as Modes);
const waitScene = (page: Page) => page.waitForFunction(() => ((window as any).__AEROGUARD?.scene.stats().frames ?? 0) > 30, null, { timeout: 30_000 });
function watch(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  return errors;
}

test("ordinary users get the motion path (no reduced-motion leak)", async ({ page }) => {
  await page.goto("#/studio");
  expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(false);
  await waitScene(page);
  const spin = await page.evaluate(() => new Promise<number>((r) => setTimeout(() => r((window as any).__AEROGUARD.scene.modes().spin), 2500)));
  expect(spin).toBeGreaterThan(0.5); // rotors spool up under normal preferences
});

test("explode is staggered, interruptible and reverses cleanly", async ({ page }) => {
  await page.goto("#/studio");
  await waitScene(page);
  await page.getByRole("radio", { name: "Exploded" }).click();
  await page.waitForTimeout(650);
  const mid = await modes(page);
  const ks = Object.values(mid.modules);
  expect(Math.max(...ks) - Math.min(...ks)).toBeGreaterThan(0.2); // modules are at different stages: staggered, not lock-step
  expect(mid.modules.exhaust!).toBeGreaterThan(mid.modules.hpc!); // outermost module leads, the core follows
  await page.getByRole("radio", { name: "Assembled" }).click(); // interrupt mid-flight
  await page.waitForTimeout(2600);
  const back = await modes(page);
  expect(back.explode).toBe(0);
  expect(Object.values(back.modules).every((k) => k === 0)).toBe(true);
  const fan = await page.evaluate(() => (window as any).__AEROGUARD.scene.scene.getObjectByName("AG_MOD_FAN").position.toArray());
  expect(Math.abs(fan[0] + 0.125)).toBeLessThan(1e-6);
  expect(Math.abs(fan[1])).toBeLessThan(1e-6);
});

test("section, exterior and blueprint modes transition and reset restores the engine", async ({ page }) => {
  const errors = watch(page);
  await page.goto("#/studio");
  await waitScene(page);
  await page.getByRole("button", { name: "Exterior" }).click();
  await page.getByRole("button", { name: "Section" }).click();
  await page.waitForTimeout(400);
  const sweeping = await modes(page);
  expect(sweeping.section).toBeGreaterThan(0.05);
  expect(sweeping.section).toBeLessThan(1); // still sweeping: a transition, not a cut
  await page.waitForTimeout(2600);
  const cut = await modes(page);
  expect(cut.section).toBe(1);
  expect(cut.cowl).toBe(1);
  await page.getByRole("button", { name: "Blueprint" }).click();
  await expect(page.locator(".bp-overlay")).toBeVisible();
  expect((await modes(page)).blueprint).toBe(1);
  await page.getByRole("button", { name: "Reset view" }).click();
  await page.waitForTimeout(2600);
  const reset = await modes(page);
  expect([reset.section, reset.cowl, reset.blueprint, reset.explode]).toEqual([0, 0, 0, 0]);
  // Hotspots stay on their semantic parents through every mode.
  expect(await page.evaluate(() => ["AG_HOT_SENSOR_3", "AG_HOT_SENSOR_11", "AG_HOT_SENSOR_4"].map((n) => (window as any).__AEROGUARD.scene.scene.getObjectByName(n).parent.name)))
    .toEqual(["AG_MOD_HPC", "AG_MOD_HPC", "AG_MOD_LPT"]);
  expect(errors).toEqual([]);
});

test("sensor-to-prediction journey shows the exact reading, term and prediction", async ({ page }) => {
  await page.goto("#/studio");
  await waitScene(page);
  const cam0 = await page.evaluate(() => (window as any).__AEROGUARD.scene.camera.position.toArray());
  await page.locator(".sensor-card", { hasText: "Sensor 4" }).click();
  const r = row(24, 1);
  const x = Number(r[COL.s4]);
  const path = page.locator(".signal-path");
  await expect(path.locator(".sp-node").nth(0).locator(".sp-val")).toHaveText(x.toFixed(2));
  await expect(path.locator(".sp-node").nth(2).locator(".sp-val")).toHaveText(signed1(coef.sensor_4! * (x - means.sensor_4!)));
  await expect(path.locator(".sp-node").nth(3).locator(".sp-val")).toHaveText(Number(r[COL.expanded]).toFixed(1));
  await expect(page.locator(".eq-term.hl")).toContainText("Sensor 4");
  await expect(page.locator(".hotspot.active .hs-more")).toContainText("Station 5");
  expect((await modes(page)).focused).toBe("sensor_4");
  await page.waitForTimeout(1600);
  const cam1 = await page.evaluate(() => (window as any).__AEROGUARD.scene.camera.position.toArray());
  expect(Math.hypot(...cam1.map((v: number, i: number) => v - cam0[i]))).toBeGreaterThan(0.5);
  // Selecting a term in the equation drives the same journey.
  await page.locator(".hud-eq .eq-term", { hasText: "Sensor 11" }).click();
  await expect(page.locator(".sensor-card[aria-checked=true]")).toContainText("Sensor 11");
  await expect(path.locator(".sp-node").nth(0).locator(".sp-val")).toHaveText(Number(r[COL.s11]).toFixed(2));
});

test("animated RUL readout and dial never show an interpolated value", async ({ page }) => {
  await page.goto("#/studio");
  const slider = page.getByRole("slider", { name: /Predicted remaining useful life of engine 24/ });
  await slider.focus();
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press("Shift+ArrowRight");
    const c = 1 + 10 * (i + 1);
    // Read immediately, while the digits are still rolling in.
    expect(await page.locator(".rul-value output").first().textContent()).toBe(Number(row(24, c)[COL.expanded]).toFixed(1));
  }
  await expect(page.locator(".rul-others .on dd")).toHaveText(Number(row(24, 41)[COL.expanded]).toFixed(1));
});

test("telemetry hover reads other cycles without moving the selected cycle", async ({ page }) => {
  await page.goto("#/telemetry");
  const chart = page.getByRole("slider", { name: "Sensor 3 recorded values" });
  const box = (await chart.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2);
  await expect(page.locator(".channel").first().locator(".ch-at")).toContainText("hover, cycle");
  const label = await page.locator(".channel").first().locator(".ch-at").textContent();
  const hc = Number(label!.match(/cycle (\d+)/)![1]);
  await expect(page.locator(".channel").first().locator(".ch-value")).toHaveText(Number(row(24, hc)[COL.s3]).toFixed(2));
  await expect(page.locator(".channel").nth(1).locator(".ch-value")).toHaveText(Number(row(24, hc)[COL.s11]).toFixed(2)); // synchronised strip
  await expect(page.locator(".cycle-readout b")).toHaveText("1");
});

test("regression lab shows the frozen inference for the inspected term", async ({ page }) => {
  await page.goto("#/regression");
  await page.locator(".lab-term", { hasText: "Sensor 11" }).click();
  await expect(page.locator(".lab-inspect h3")).toHaveText("Sensor 11");
  await expect(page.locator(".lab-figs")).toContainText(inference.sensor_11!.se.toPrecision(4));
  await expect(page.locator(".ci figcaption")).toContainText("not in any single prediction");
  await page.getByRole("radio", { name: "Age only" }).first().click();
  await expect(page.locator(".lab-note")).toBeVisible();
});

test("fleet field focuses and pins engines for comparison", async ({ page }) => {
  await page.goto("#/fleet");
  await expect(page.locator(".ff-row")).toHaveCount(100);
  await page.locator(".ff-row").nth(10).hover();
  const id = await page.locator(".ffc-id").textContent();
  await page.locator(".ff-row").nth(10).click();
  await expect(page.locator("table.compare")).toContainText(id!);
  await page.getByLabel("Only engines with actual RUL ≤ 50").check();
  await expect(page.locator(".ff-row")).toHaveCount(33);
});

test("landing scroll choreography drives the engine through its scenes", async ({ page }) => {
  const errors = watch(page);
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto("#/home");
  await waitScene(page);
  await expect(page.locator(".intro-loader")).toHaveClass(/out/);
  // Scroll to a fraction of a section's pinned range (or just past its top when it is not pinned).
  const goScene = async (key: string, frac: number) => {
    await page.evaluate(([k, f]) => {
      const el = document.querySelector(`[data-scene="${k}"]`) as HTMLElement;
      const box = el.parentElement?.classList.contains("pin-spacer") ? el.parentElement : el;
      scrollTo(0, box.getBoundingClientRect().top + scrollY + Math.max(0, box.offsetHeight - innerHeight) * f + 10);
    }, [key, frac] as const);
    await page.waitForTimeout(2600);
  };
  await expect.poll(async () => (await modes(page)).cowl, { timeout: 8000 }).toBe(1);
  await goScene("inside", 0.85);
  expect((await modes(page)).explode).toBe(1);
  await expect(page.locator(".f-phase .on")).toHaveText("Exploded");
  await goScene("signals", 0.85);
  expect((await modes(page)).focused).toBe("sensor_4");
  await goScene("math", 0.8);
  expect((await modes(page)).blueprint).toBe(1);
  await expect(page.locator(".f-eq .t.on").first()).toBeVisible();
  // The prediction card shows the canonical expanded prediction at the featured engine's last cycle.
  await goScene("split", 0.9);
  const [, id, cyc] = (await page.locator(".f-card header b").textContent())!.match(/Engine (\d+) · last recorded cycle (\d+)/)!;
  await expect(page.locator(".f-card .ring output")).toHaveText(Number(row(Number(id), Number(cyc))[COL.expanded]).toFixed(1));
  await goScene("foot", 0.5);
  const m = await modes(page);
  expect([m.blueprint, m.explode]).toEqual([0, 0]);
  expect(errors).toEqual([]);
});

test("presentation keeps one engine layer across slides and transitions between them", async ({ page }) => {
  await page.goto("#/present?slide=3");
  await waitScene(page);
  await page.evaluate(() => ((window as any).__canvas = document.querySelector(".present-engine canvas")));
  await expect(page.locator(".present-wipe")).toHaveCount(1);
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("heading", { name: "Sensor selection" })).toBeVisible();
  expect(await page.evaluate(() => document.querySelector(".present-engine canvas") === (window as any).__canvas)).toBe(true);
  expect(await page.locator("canvas").count()).toBe(1);
  await page.waitForTimeout(1500);
  expect((await modes(page)).focused).toBe("sensor_3");
});

test.describe("reduced motion", () => {
  test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: "reduce" }));
  test("modes apply instantly and every view stays readable", async ({ page }) => {
    await page.goto("#/studio");
    await waitScene(page);
    await page.getByRole("radio", { name: "Exploded" }).click();
    await page.waitForTimeout(100);
    expect((await modes(page)).explode).toBe(1);
    await expect(page.getByRole("button", { name: "Rotors" })).toBeDisabled();
    await page.goto("#/home");
    await expect(page.getByText("How many cycles")).toBeVisible();
    await expect(page.locator(".intro-loader")).toHaveClass(/out/, { timeout: 15_000 });
  });
});
