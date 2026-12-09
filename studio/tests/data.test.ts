// Integrity tests against the real files: run with `npm test` (node --test, native TS stripping).
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  FILES, MODELS, contributions, endpointOutcome, inputs, linearPredictor, parseEvidence, score, type Evidence,
} from "../src/data.ts";

const pub = new URL("../public/", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, pub), "utf8");
const files = Object.fromEntries(Object.entries(FILES).map(([name, path]) => [name, read(path)]));
const ev: Evidence = parseEvidence(files);

test("canonical copies are byte-identical to ../explorer_data", () => {
  const recorded = JSON.parse(read("data/canonical/sha256.json")) as Record<string, string>;
  for (const [name, sha] of Object.entries(recorded)) {
    const original = readFileSync(new URL(`../../explorer_data/${name}`, import.meta.url));
    assert.equal(createHash("sha256").update(original).digest("hex"), sha, name);
    assert.equal(createHash("sha256").update(readFileSync(new URL(`data/canonical/${name}`, pub))).digest("hex"), sha, name);
  }
});

test("fleet shape: 100 engines, 13,096 cycles, one endpoint each", () => {
  assert.equal(ev.engines.length, 100);
  assert.equal(ev.engines.reduce((s, e) => s + e.cycles.length, 0), 13096);
});

test("R coefficients reproduce every canonical prediction (zero-floored)", () => {
  assert.ok(ev.reproductionError < 1e-9, `max diff ${ev.reproductionError}`);
});

test("contribution decomposition is exact around the training means", () => {
  for (const e of [ev.engines[0]!, ev.engines[49]!, ev.engines[99]!]) {
    for (const i of [0, Math.floor(e.cycles.length / 2), e.cycles.length - 1]) {
      for (const m of MODELS) {
        const x = inputs(e, i);
        const c = contributions(ev.coefficients[m.key], x, ev.training);
        assert.ok(Math.abs(c.raw - linearPredictor(ev.coefficients[m.key], x)) < 1e-7, `${m.key} engine ${e.id}`);
        assert.ok(Math.abs(c.bounded - e.cycles[i]!.predictions[m.key]) < 1e-7);
      }
    }
  }
});

test("endpoint outcomes reproduce the canonical official scores", () => {
  for (const m of MODELS) {
    const errs = ev.engines.map((e) => endpointOutcome(e).errors[m.key]);
    const mae = errs.reduce((s, x) => s + Math.abs(x), 0) / errs.length;
    const rmse = Math.sqrt(errs.reduce((s, x) => s + x * x, 0) / errs.length);
    const bias = errs.reduce((s, x) => s + x, 0) / errs.length;
    const row = score(ev.testScores, "all_test_endpoints", m.key);
    assert.ok(Math.abs(mae - row.MAE) < 1e-9 && Math.abs(rmse - row.RMSE) < 1e-9 && Math.abs(bias - row.bias) < 1e-9, m.key);
    const near = ev.engines.filter((e) => e.actualRul <= 50);
    assert.equal(near.length, score(ev.testScores, "actual_rul_50_or_less", m.key).engines);
  }
});

test("actual RUL is only defined at the endpoint (reveal semantics in the source)", () => {
  const raw = files["fd001_test_cycles.csv"]!.trim().split(/\r?\n/).slice(1);
  const withActual = raw.filter((l) => !l.endsWith(","));
  assert.equal(withActual.length, 100);
  assert.ok(withActual.every((l) => l.includes(",TRUE,")));
});

test("expanded model is best on every reported scope (MAE and RMSE)", () => {
  for (const [rows, scope] of [[ev.testScores, "all_test_endpoints"], [ev.testScores, "actual_rul_50_or_less"], [ev.cvScores, "training_cv_pooled"]] as const) {
    const exp = score(rows, scope, "expanded");
    for (const m of ["age", "age_sensor_3"] as const) {
      assert.ok(exp.MAE < score(rows, scope, m).MAE && exp.RMSE < score(rows, scope, m).RMSE, `${scope} ${m}`);
    }
  }
});
