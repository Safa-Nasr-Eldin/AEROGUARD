// Reads the R exports. All statistics come from R; this module only parses,
// validates, indexes, compares and formats them.

export const MODELS = [
  { key: "age", column: "age_rul", label: "Age only", formula: "cycle", mark: "A" },
  { key: "age_sensor_3", column: "age_sensor_3_rul", label: "Age + Sensor 3", formula: "cycle + Sensor 3", mark: "S" },
  { key: "expanded", column: "expanded_rul", label: "Expanded", formula: "cycle + Sensors 3, 11, 4", mark: "X" },
] as const;
export type ModelKey = (typeof MODELS)[number]["key"];

export const SENSORS = [
  { key: "sensor_3", label: "Sensor 3", short: "S3" },
  { key: "sensor_11", label: "Sensor 11", short: "S11" },
  { key: "sensor_4", label: "Sensor 4", short: "S4" },
] as const;
export type SensorKey = (typeof SENSORS)[number]["key"];

export const OFFICIAL_ENGINES = 100;

export interface CycleRecord {
  cycle: number;
  sensors: Record<SensorKey, number>;
  predictions: Record<ModelKey, number>;
}

export interface Engine {
  id: number;
  cycles: CycleRecord[];
  /** Official RUL at the last observed cycle; the export leaves it blank elsewhere. */
  actualRul: number;
}

export type Scope = "all_test_endpoints" | "actual_rul_50_or_less" | "training_cv_pooled";

export interface ScoreRow {
  scope: Scope;
  model: ModelKey;
  engines: number;
  MAE: number;
  RMSE: number;
  bias: number;
  expandedTerms: string | null;
}

export class DataError extends Error {}

// shortcut: no quoted commas or escaped quotes in these R exports (checked by the
// column count test below); switch to a real CSV parser if text fields ever gain commas.
function readCsv(text: string, file: string, required: readonly string[]) {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((line) => line !== "");
  const unquote = (cell: string) => (cell.startsWith('"') && cell.endsWith('"') ? cell.slice(1, -1) : cell);
  const header = (lines.shift() ?? "").split(",").map(unquote);
  const missing = required.filter((name) => !header.includes(name));
  if (missing.length) throw new DataError(`${file}: missing column(s) ${missing.join(", ")}.`);
  if (!lines.length) throw new DataError(`${file}: no data rows.`);
  return lines.map((line, index) => {
    const cells = line.split(",").map(unquote);
    if (cells.length !== header.length) {
      throw new DataError(`${file} line ${index + 2}: expected ${header.length} fields, found ${cells.length}.`);
    }
    return Object.fromEntries(header.map((name, i) => [name, cells[i] ?? ""])) as Record<string, string>;
  });
}

function finite(value: string | undefined, where: string): number {
  // Number("") is 0, so a blank must be rejected before conversion.
  if (value === undefined || value.trim() === "") throw new DataError(`${where}: value is blank.`);
  const number = Number(value);
  if (!Number.isFinite(number)) throw new DataError(`${where}: "${value}" is not a finite number.`);
  return number;
}

function positiveInteger(value: string | undefined, where: string): number {
  const number = finite(value, where);
  if (!Number.isInteger(number) || number < 1) throw new DataError(`${where}: "${value}" is not a positive integer.`);
  return number;
}

export function parseCycles(text: string, expectedEngines = OFFICIAL_ENGINES): Engine[] {
  const file = "fd001_test_cycles.csv";
  const columns = ["engine_id", "cycle", ...SENSORS.map((s) => s.key), ...MODELS.map((m) => m.column), "is_endpoint", "actual_endpoint_rul"];
  const byEngine = new Map<number, { records: CycleRecord[]; endpoints: { cycle: number; actual: number }[] }>();

  readCsv(text, file, columns).forEach((row, index) => {
    const at = `${file} line ${index + 2}`;
    const id = positiveInteger(row.engine_id, `${at} engine_id`);
    const cycle = positiveInteger(row.cycle, `${at} cycle`);
    const sensors = Object.fromEntries(SENSORS.map((s) => [s.key, finite(row[s.key], `${at} ${s.key}`)])) as Record<SensorKey, number>;
    const predictions = Object.fromEntries(
      MODELS.map((m) => {
        const value = finite(row[m.column], `${at} ${m.column}`);
        if (value < 0) throw new DataError(`${at} ${m.column}: R bounds predictions at zero, found ${value}.`);
        return [m.key, value];
      }),
    ) as Record<ModelKey, number>;

    const flag = row.is_endpoint;
    if (flag !== "TRUE" && flag !== "FALSE") throw new DataError(`${at} is_endpoint: expected TRUE or FALSE, found "${flag}".`);
    const blank = (row.actual_endpoint_rul ?? "").trim() === "";
    if (flag === "FALSE" && !blank) throw new DataError(`${at}: actual RUL must be blank before the endpoint.`);

    const engine = byEngine.get(id) ?? { records: [], endpoints: [] };
    byEngine.set(id, engine);
    engine.records.push({ cycle, sensors, predictions });
    if (flag === "TRUE") {
      const actual = finite(row.actual_endpoint_rul, `${at} actual_endpoint_rul`);
      if (actual < 0) throw new DataError(`${at} actual_endpoint_rul: negative RUL ${actual}.`);
      engine.endpoints.push({ cycle, actual });
    }
  });

  const engines = [...byEngine].sort(([a], [b]) => a - b).map(([id, { records, endpoints }]) => {
    records.sort((a, b) => a.cycle - b.cycle);
    records.forEach((record, i) => {
      if (record.cycle === records[i - 1]?.cycle) throw new DataError(`${file}: engine ${id} repeats cycle ${record.cycle}.`);
      if (record.cycle !== i + 1) throw new DataError(`${file}: engine ${id} cycles are not contiguous from 1 (found ${record.cycle} at position ${i + 1}).`);
    });
    const last = records.length;
    const endpoint = endpoints[0];
    if (endpoints.length !== 1 || !endpoint) throw new DataError(`${file}: engine ${id} has ${endpoints.length} endpoint rows, expected 1.`);
    if (endpoint.cycle !== last) throw new DataError(`${file}: engine ${id} endpoint is cycle ${endpoint.cycle}, but its last cycle is ${last}.`);
    return { id, cycles: records, actualRul: endpoint.actual };
  });

  if (engines.length !== expectedEngines) throw new DataError(`${file}: found ${engines.length} engines, expected ${expectedEngines}.`);
  return engines;
}

export function parseScores(text: string, file: string, scopes: readonly Scope[]): ScoreRow[] {
  const rows = readCsv(text, file, ["scope", "model", "engines", "MAE", "RMSE", "bias"]).map((row, index) => {
    const at = `${file} line ${index + 2}`;
    const scope = row.scope as Scope;
    const model = row.model as ModelKey;
    if (!scopes.includes(scope)) throw new DataError(`${at}: unexpected scope "${row.scope}".`);
    if (!MODELS.some((m) => m.key === model)) throw new DataError(`${at}: unexpected model "${row.model}".`);
    const MAE = finite(row.MAE, `${at} MAE`);
    const RMSE = finite(row.RMSE, `${at} RMSE`);
    if (MAE < 0 || RMSE < 0) throw new DataError(`${at}: MAE and RMSE cannot be negative.`);
    const terms = (row.expanded_terms ?? "").trim();
    return {
      scope, model, MAE, RMSE,
      engines: positiveInteger(row.engines, `${at} engines`),
      bias: finite(row.bias, `${at} bias`),
      expandedTerms: terms === "" ? null : terms,
    };
  });
  for (const scope of scopes) {
    for (const { key } of MODELS) {
      const count = rows.filter((r) => r.scope === scope && r.model === key).length;
      if (count !== 1) throw new DataError(`${file}: expected one ${scope} row for model ${key}, found ${count}.`);
    }
  }
  return rows;
}

export interface Outcome {
  actual: number;
  errors: Record<ModelKey, number>;
  /** Every model whose absolute error equals the minimum, compared at full precision. */
  closest: ModelKey[];
}

export function endpointOutcome(engine: Engine): Outcome {
  const endpoint = engine.cycles[engine.cycles.length - 1];
  if (!endpoint) throw new DataError(`Engine ${engine.id} has no cycles.`);
  const errors = Object.fromEntries(MODELS.map((m) => [m.key, endpoint.predictions[m.key] - engine.actualRul])) as Record<ModelKey, number>;
  const best = Math.min(...MODELS.map((m) => Math.abs(errors[m.key])));
  return { actual: engine.actualRul, errors, closest: MODELS.filter((m) => Math.abs(errors[m.key]) === best).map((m) => m.key) };
}

export const cycles1 = (value: number) => value.toFixed(1);
export const modelLabel = (key: ModelKey) => MODELS.find((m) => m.key === key)?.label ?? key;

/** Prediction minus actual, in plain words. */
export function describeError(error: number): string {
  if (error === 0) return "matched exactly";
  const direction = error > 0 ? "overestimated" : "underestimated";
  const size = Math.abs(error);
  return size < 0.05 ? `${direction} by less than 0.1 cycles` : `${direction} by ${cycles1(size)} cycles`;
}

export function describeClosest(outcome: Outcome): string {
  const names = outcome.closest.map(modelLabel);
  if (names.length === MODELS.length) return "Three-way tie: all models were equally close";
  if (names.length === 2) return `Tie: ${names[0]} and ${names[1]} were equally close`;
  return `${names[0]} was closest`;
}

/** Did adding sensors move this engine's estimate closer to the official RUL? */
export function sensorVerdict(outcome: Outcome): { answer: string; detail: string } {
  const [age, s3, expanded] = MODELS.map((m) => Math.abs(outcome.errors[m.key])) as [number, number, number];
  if (age === s3 && age === expanded) {
    return { answer: "No difference", detail: "All three models were the same distance from the actual RUL." };
  }
  if (s3 < age && expanded < age) {
    return { answer: "Yes", detail: "Both sensor models landed closer to the actual RUL than age alone." };
  }
  if (s3 >= age && expanded >= age) {
    return { answer: "No", detail: "For this engine, adding sensors did not bring the estimate closer than age alone." };
  }
  return s3 < age
    ? { answer: "Partly", detail: "Sensor 3 alone helped, but the expanded model did not beat age alone." }
    : { answer: "Partly", detail: "The expanded model helped, but Sensor 3 alone did not beat age alone." };
}

export interface ClosestCounts {
  engines: number;
  sole: Record<ModelKey, number>;
  ties: number;
}

export function closestCounts(engines: Engine[], include: (engine: Engine) => boolean = () => true): ClosestCounts {
  const counts: ClosestCounts = { engines: 0, sole: { age: 0, age_sensor_3: 0, expanded: 0 }, ties: 0 };
  for (const engine of engines.filter(include)) {
    const { closest } = endpointOutcome(engine);
    counts.engines += 1;
    const [only] = closest;
    if (closest.length === 1 && only) counts.sole[only] += 1;
    else counts.ties += 1;
  }
  return counts;
}
