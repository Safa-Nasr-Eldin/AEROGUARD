// Canonical data layer. Every number shown by the app comes from:
//  - public/data/canonical/*  byte-identical copies of ../explorer_data (R exports), and
//  - public/data/derived/*    outputs of scripts/data/export_model_evidence.R, which runs the
//                             project's own R fits (lm, CR1 inference, grouped CV) read-only.
// Parsing and validation of the canonical files reuse the original explorer's module.
import {
  DataError, MODELS, SENSORS, parseCycles, parseScores,
  type Engine, type ModelKey, type ScoreRow, type SensorKey,
} from "../../web/lib/fleet.ts";

export * from "../../web/lib/fleet.ts";

export const TERMS = ["cycle", "sensor_3", "sensor_11", "sensor_4"] as const;
export type Term = (typeof TERMS)[number];
export const MODEL_TERMS: Record<ModelKey, readonly Term[]> = {
  age: ["cycle"],
  age_sensor_3: ["cycle", "sensor_3"],
  expanded: ["cycle", "sensor_3", "sensor_11", "sensor_4"],
};

export interface Coefficients { intercept: number; slopes: Partial<Record<Term, number>> }
export interface Fit { n: number; engines: number; r2: number; adjR2: number }
export interface InferenceRow { term: string; estimate: number; se: number; lower: number; upper: number; p: number; df: number }
export interface CvRow { engine: number; fold: number; cycle: number; actual: number; errors: Record<ModelKey, number> }
export interface Stat { mean: number; sd: number; min: number; max: number }

export interface Evidence {
  engines: Engine[];
  testScores: ScoreRow[];
  cvScores: ScoreRow[];
  coefficients: Record<ModelKey, Coefficients>;
  fit: Record<ModelKey, Fit>;
  inference: InferenceRow[];
  wald: { F: number; df1: number; df2: number; p: number };
  vif: Record<Term, number>;
  training: Record<"rul" | Term, Stat>;
  cv: CvRow[];
  /** Largest |canonical prediction − max(0, b·x)| over all 13,096 rows × 3 models. */
  reproductionError: number;
}

function table(text: string, file: string, required: readonly string[]): Record<string, string>[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l !== "");
  const unq = (c: string) => (c.startsWith('"') && c.endsWith('"') ? c.slice(1, -1) : c);
  const header = (lines.shift() ?? "").split(",").map(unq);
  const missing = required.filter((r) => !header.includes(r));
  if (missing.length) throw new DataError(`${file}: missing column(s) ${missing.join(", ")}.`);
  if (!lines.length) throw new DataError(`${file}: no data rows.`);
  return lines.map((line, i) => {
    const cells = line.split(",").map(unq);
    if (cells.length !== header.length) throw new DataError(`${file} line ${i + 2}: expected ${header.length} fields.`);
    return Object.fromEntries(header.map((h, j) => [h, cells[j] ?? ""]));
  });
}

function num(v: string | undefined, where: string): number {
  if (v === undefined || v.trim() === "") throw new DataError(`${where}: blank value.`);
  const n = Number(v);
  if (!Number.isFinite(n)) throw new DataError(`${where}: "${v}" is not a finite number.`);
  return n;
}

const isModel = (m: string): m is ModelKey => MODELS.some((x) => x.key === m);
const isTerm = (t: string): t is Term => (TERMS as readonly string[]).includes(t);

export function parseCoefficients(text: string): Record<ModelKey, Coefficients> {
  const file = "model_coefficients.csv";
  const out: Partial<Record<ModelKey, Coefficients>> = {};
  table(text, file, ["model", "term", "estimate"]).forEach((r, i) => {
    const at = `${file} line ${i + 2}`;
    if (!r.model || !isModel(r.model)) throw new DataError(`${at}: unknown model "${r.model}".`);
    const c = (out[r.model] ??= { intercept: NaN, slopes: {} });
    const value = num(r.estimate, at);
    if (r.term === "(Intercept)") c.intercept = value;
    else if (r.term && isTerm(r.term)) c.slopes[r.term] = value;
    else throw new DataError(`${at}: unknown term "${r.term}".`);
  });
  for (const m of MODELS) {
    const c = out[m.key];
    if (!c || !Number.isFinite(c.intercept)) throw new DataError(`${file}: model ${m.key} has no intercept.`);
    const terms = Object.keys(c.slopes).sort().join();
    if (terms !== [...MODEL_TERMS[m.key]].sort().join()) throw new DataError(`${file}: model ${m.key} terms are ${terms}.`);
  }
  return out as Record<ModelKey, Coefficients>;
}

export function inputs(engine: Engine, index: number): Record<Term, number> {
  const r = engine.cycles[index];
  if (!r) throw new DataError(`Engine ${engine.id} has no cycle index ${index}.`);
  return { cycle: r.cycle, sensor_3: r.sensors.sensor_3, sensor_11: r.sensors.sensor_11, sensor_4: r.sensors.sensor_4 };
}

/** The OLS linear predictor b0 + Σ bj·xj, before the zero floor the R export applies. */
export function linearPredictor(c: Coefficients, x: Record<Term, number>): number {
  return TERMS.reduce((sum, t) => sum + (c.slopes[t] ?? 0) * x[t], c.intercept);
}

export function reproductionError(engines: Engine[], coefs: Record<ModelKey, Coefficients>): number {
  let worst = 0;
  for (const e of engines) {
    e.cycles.forEach((rec, i) => {
      for (const m of MODELS) {
        const d = Math.abs(rec.predictions[m.key] - Math.max(0, linearPredictor(coefs[m.key], inputs(e, i))));
        if (d > worst) worst = d;
      }
    });
  }
  return worst;
}

export interface Contribution { term: Term; coefficient: number; value: number; mean: number; effect: number }

/**
 * Exact additive decomposition of an OLS prediction around the training means:
 *   ŷ = ȳ + Σ bj (xj − x̄j), because b0 = ȳ − Σ bj x̄j for OLS with an intercept.
 * The tests check the identity against the R coefficients and means.
 */
export function contributions(c: Coefficients, x: Record<Term, number>, training: Evidence["training"]) {
  const items: Contribution[] = TERMS.filter((t) => c.slopes[t] !== undefined).map((t) => {
    const b = c.slopes[t] ?? 0;
    return { term: t, coefficient: b, value: x[t], mean: training[t].mean, effect: b * (x[t] - training[t].mean) };
  });
  const baseline = training.rul.mean;
  const raw = baseline + items.reduce((s, it) => s + it.effect, 0);
  return { baseline, items, raw, bounded: Math.max(0, raw) };
}

export function parseEvidence(files: Record<string, string>): Evidence {
  const get = (name: string) => {
    const text = files[name];
    if (text === undefined) throw new DataError(`${name}: file not loaded.`);
    return text;
  };
  const engines = parseCycles(get("fd001_test_cycles.csv"));
  const testScores = parseScores(get("fd001_test_scores.csv"), "fd001_test_scores.csv", ["all_test_endpoints", "actual_rul_50_or_less"]);
  const cvScores = parseScores(get("fd001_cv_scores.csv"), "fd001_cv_scores.csv", ["training_cv_pooled"]);
  const coefficients = parseCoefficients(get("model_coefficients.csv"));

  const fit = Object.fromEntries(table(get("model_fit.csv"), "model_fit.csv", ["model", "n", "engines", "r_squared", "adj_r_squared"])
    .map((r, i) => [r.model, { n: num(r.n, `model_fit ${i}`), engines: num(r.engines, `model_fit ${i}`), r2: num(r.r_squared, `model_fit ${i}`), adjR2: num(r.adj_r_squared, `model_fit ${i}`) }])) as Record<ModelKey, Fit>;
  const inference = table(get("expanded_inference.csv"), "expanded_inference.csv", ["term", "estimate", "se_cr1", "lower_95", "upper_95", "p", "df"])
    .map((r, i) => ({ term: r.term ?? "", estimate: num(r.estimate, `inference ${i}`), se: num(r.se_cr1, `inference ${i}`), lower: num(r.lower_95, `inference ${i}`), upper: num(r.upper_95, `inference ${i}`), p: num(r.p, `inference ${i}`), df: num(r.df, `inference ${i}`) }));
  const w = table(get("expanded_wald.csv"), "expanded_wald.csv", ["F", "df1", "df2", "p"])[0] ?? {};
  const wald = { F: num(w.F, "wald F"), df1: num(w.df1, "wald df1"), df2: num(w.df2, "wald df2"), p: num(w.p, "wald p") };
  const vif = Object.fromEntries(table(get("expanded_vif.csv"), "expanded_vif.csv", ["term", "vif"]).map((r, i) => [r.term, num(r.vif, `vif ${i}`)])) as Record<Term, number>;
  const training = Object.fromEntries(table(get("training_means.csv"), "training_means.csv", ["variable", "mean", "sd", "min", "max"])
    .map((r, i) => [r.variable, { mean: num(r.mean, `means ${i}`), sd: num(r.sd, `means ${i}`), min: num(r.min, `means ${i}`), max: num(r.max, `means ${i}`) }])) as Evidence["training"];
  const cv = table(get("cv_checkpoints.csv"), "cv_checkpoints.csv", ["engine_id", "fold", "cycle", "rul", "age_error", "age_sensor_error", "expanded_error"])
    .map((r, i) => ({ engine: num(r.engine_id, `cv ${i}`), fold: num(r.fold, `cv ${i}`), cycle: num(r.cycle, `cv ${i}`), actual: num(r.rul, `cv ${i}`),
      errors: { age: num(r.age_error, `cv ${i}`), age_sensor_3: num(r.age_sensor_error, `cv ${i}`), expanded: num(r.expanded_error, `cv ${i}`) } }));

  for (const t of ["rul", ...TERMS] as const) if (!training[t]) throw new DataError(`training_means.csv: missing ${t}.`);
  for (const m of MODELS) if (!fit[m.key]) throw new DataError(`model_fit.csv: missing ${m.key}.`);
  if (cv.length !== 100) throw new DataError(`cv_checkpoints.csv: expected 100 engines, found ${cv.length}.`);

  // Cross-check: the derived CV checkpoints must reproduce the canonical pooled CV scores.
  for (const m of MODELS) {
    const mae = cv.reduce((s, r) => s + Math.abs(r.errors[m.key]), 0) / cv.length;
    const row = cvScores.find((s) => s.model === m.key);
    if (!row || Math.abs(row.MAE - mae) > 1e-9) throw new DataError(`cv_checkpoints.csv does not reproduce the canonical CV MAE for ${m.key}.`);
  }
  // Cross-check: inference estimates are the frozen expanded model.
  const exp = coefficients.expanded;
  for (const r of inference) {
    const b = r.term === "(Intercept)" ? exp.intercept : isTerm(r.term) ? exp.slopes[r.term] : undefined;
    if (b === undefined || Math.abs(b - r.estimate) > 1e-9 * Math.max(1, Math.abs(b))) throw new DataError(`expanded_inference.csv: ${r.term} differs from the frozen model.`);
  }
  const error = reproductionError(engines, coefficients);
  if (error > 1e-6) throw new DataError(`R coefficients do not reproduce the canonical predictions (max difference ${error}).`);

  return { engines, testScores, cvScores, coefficients, fit, inference, wald, vif, training, cv, reproductionError: error };
}

export const FILES = {
  "fd001_test_cycles.csv": "data/canonical/fd001_test_cycles.csv",
  "fd001_test_scores.csv": "data/canonical/fd001_test_scores.csv",
  "fd001_cv_scores.csv": "data/canonical/fd001_cv_scores.csv",
  "model_coefficients.csv": "data/derived/model_coefficients.csv",
  "model_fit.csv": "data/derived/model_fit.csv",
  "expanded_inference.csv": "data/derived/expanded_inference.csv",
  "expanded_wald.csv": "data/derived/expanded_wald.csv",
  "expanded_vif.csv": "data/derived/expanded_vif.csv",
  "training_means.csv": "data/derived/training_means.csv",
  "cv_checkpoints.csv": "data/derived/cv_checkpoints.csv",
} as const;

export async function loadEvidence(base = import.meta.env.BASE_URL): Promise<Evidence> {
  const entries = await Promise.all(Object.entries(FILES).map(async ([name, path]) => {
    const res = await fetch(base + path);
    if (!res.ok) throw new DataError(`${name}: HTTP ${res.status} loading ${path}.`);
    return [name, await res.text()] as const;
  }));
  return parseEvidence(Object.fromEntries(entries));
}

// ---- presentation helpers -------------------------------------------------------
export const SENSOR_INFO: Record<SensorKey, { assumed: string; meaning: string; station: string; module: string; models: ModelKey[] }> = {
  sensor_3: { assumed: "T30", meaning: "total temperature at the HPC outlet", station: "Station 3 · HPC outlet", module: "hpc", models: ["age_sensor_3", "expanded"] },
  sensor_11: { assumed: "Ps30", meaning: "static pressure at the HPC outlet", station: "Station 3 · HPC outlet", module: "hpc", models: ["expanded"] },
  sensor_4: { assumed: "T50", meaning: "total temperature at the LPT outlet", station: "Station 5 · LPT outlet", module: "lpt", models: ["expanded"] },
};

export const TERM_LABEL: Record<Term, string> = { cycle: "Cycle", sensor_3: "Sensor 3", sensor_11: "Sensor 11", sensor_4: "Sensor 4" };
export const sensorLabel = (k: SensorKey) => SENSORS.find((s) => s.key === k)?.label ?? k;

export function fmt(n: number, digits = 1): string {
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** Signed with a true minus sign. */
export function signed(n: number, digits = 1): string {
  const s = fmt(Math.abs(n), digits);
  if (Number(s.replace(/,/g, "")) === 0) return s; // never "−0" or "+0.0"
  return n > 0 ? `+${s}` : `−${s}`;
}

export function pValue(p: number): string {
  return p < 1e-4 ? `< 0.0001` : fmt(p, 4);
}

export function score(scores: ScoreRow[], scope: ScoreRow["scope"], model: ModelKey): ScoreRow {
  const row = scores.find((s) => s.scope === scope && s.model === model);
  if (!row) throw new DataError(`No ${scope} score for ${model}.`);
  return row;
}
