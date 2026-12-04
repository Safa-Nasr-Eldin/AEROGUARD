// Run with `npm test`. Checks the parser and outcome logic against the real R exports.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  DataError, closestCounts, describeClosest, describeError, endpointOutcome, parseCycles, parseScores, sensorVerdict,
} from "./fleet.ts";

const exportFile = (name: string) => readFileSync(new URL(`../../explorer_data/${name}`, import.meta.url), "utf8");
const cyclesText = exportFile("fd001_test_cycles.csv");
const engines = parseCycles(cyclesText);
const engine = (id: number) => engines.find((e) => e.id === id)!;

test("indexes all 100 official engines and 13,096 cycles", () => {
  assert.equal(engines.length, 100);
  assert.equal(engines.reduce((sum, e) => sum + e.cycles.length, 0), 13096);
});

test("Engine 1: 31 cycles, 112 cycles remaining, baseline closest", () => {
  const e1 = engine(1);
  assert.equal(e1.cycles.length, 31);
  assert.equal(e1.actualRul, 112);
  assert.deepEqual(e1.cycles[0]?.sensors, { sensor_3: 1585.29, sensor_11: 47.2, sensor_4: 1398.21 });
  const outcome = endpointOutcome(e1);
  assert.deepEqual(outcome.closest, ["age"]);
  assert.equal(describeError(outcome.errors.age), "overestimated by 53.1 cycles");
  assert.equal(sensorVerdict(outcome).answer, "No");
});

test("Engine 3 underestimate, Engine 49 three-way tie at the zero floor", () => {
  const e3 = endpointOutcome(engine(3));
  assert.deepEqual(e3.closest, ["expanded"]);
  assert.equal(describeError(e3.errors.expanded), "underestimated by 0.2 cycles");
  const e49 = endpointOutcome(engine(49));
  assert.deepEqual(e49.closest, ["age", "age_sensor_3", "expanded"]);
  assert.equal(describeClosest(e49), "Three-way tie: all models were equally close");
  assert.equal(sensorVerdict(e49).answer, "No difference");
});

test("error wording handles exact and tiny errors", () => {
  assert.equal(describeError(0), "matched exactly");
  assert.equal(describeError(-0.01), "underestimated by less than 0.1 cycles");
  assert.equal(describeError(12), "overestimated by 12.0 cycles");
});

test("closest-model counts and the RUL <= 50 cohort size", () => {
  assert.deepEqual(closestCounts(engines), { engines: 100, sole: { age: 28, age_sensor_3: 21, expanded: 50 }, ties: 1 });
  assert.equal(closestCounts(engines, (e) => e.actualRul <= 50).engines, 33);
});

test("scores match the established official values", () => {
  const scores = parseScores(exportFile("fd001_test_scores.csv"), "scores", ["all_test_endpoints", "actual_rul_50_or_less"]);
  const pick = (scope: string, model: string) => scores.find((s) => s.scope === scope && s.model === model)!;
  assert.deepEqual(["age", "age_sensor_3", "expanded"].map((m) => pick("all_test_endpoints", m).MAE.toFixed(2)), ["33.46", "31.33", "26.61"]);
  assert.deepEqual(["age", "age_sensor_3", "expanded"].map((m) => pick("all_test_endpoints", m).RMSE.toFixed(2)), ["39.31", "37.54", "31.75"]);
  const nearFailure = pick("actual_rul_50_or_less", "expanded");
  assert.equal(nearFailure.engines, 33);
  assert.equal(nearFailure.bias.toFixed(2), "21.47");
  const cv = parseScores(exportFile("fd001_cv_scores.csv"), "cv", ["training_cv_pooled"]);
  assert.equal(cv.length, 3);
  assert.equal(cv[0]?.expandedTerms, "sensor_3 + sensor_11 + sensor_4");
});

test("rejects malformed exports instead of guessing", () => {
  const [header, first] = cyclesText.split(/\r?\n/);
  const broken = (row: string) => () => parseCycles(`${header}\n${row}\n`, 1);
  assert.throws(broken(first!.replace("FALSE", "yes")), DataError);
  assert.throws(broken(first!.replace("FALSE,", "FALSE,7")), /must be blank/);
  assert.throws(broken(first!.replace(/,FALSE,$/, ",TRUE,")), /is blank/); // missing actual never becomes 0
  assert.throws(broken(first!.replace("187.180386851295", "")), /is blank/);
  assert.throws(broken(first!.replace("187.180386851295", "NaN")), /finite/);
  assert.throws(() => parseCycles(cyclesText.replace("1,2,1588.45", "1,1,1588.45")), /repeats cycle 1/);
  assert.throws(() => parseCycles(header!.replace("sensor_11", "s11") + "\n" + first), /missing column/);
});
