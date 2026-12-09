import { createContext, useContext, type Dispatch } from "react";
import type { Engine, Evidence, ModelKey, SensorKey } from "./data";

export const VIEWS = [
  { id: "home", label: "Overview" },
  { id: "studio", label: "Engine studio" },
  { id: "telemetry", label: "Telemetry" },
  { id: "regression", label: "Regression" },
  { id: "fleet", label: "Fleet" },
  { id: "method", label: "Methodology" },
  { id: "present", label: "Presentation" },
] as const;
export type ViewId = (typeof VIEWS)[number]["id"];

export const MODEL_COLOR: Record<ModelKey, string> = { age: "#8FA9AA", age_sensor_3: "#C9A45C", expanded: "#EDECE7" };
export const SENSOR_COLOR: Record<SensorKey, string> = { sensor_3: "#E8A35C", sensor_11: "#79B8D1", sensor_4: "#E07A68" };
export const ACTUAL_COLOR = "#EA6A55";

export interface State {
  engine: number; // engine id, 1..100
  cycle: number; // index into engine.cycles
  model: ModelKey;
  sensor: SensorKey;
  playing: boolean;
  revealed: boolean;
  speed: number; // cycles per second
  focusSeq: number; // increments on every sensor selection so 3D views fly to it
}

export type Action =
  | { type: "engine"; id: number; cycle?: number }
  | { type: "cycle"; index: number }
  | { type: "tick"; last: number }
  | { type: "play"; last: number } | { type: "pause" } | { type: "restart" } | { type: "end"; last: number }
  | { type: "model"; model: ModelKey }
  | { type: "sensor"; sensor: SensorKey }
  | { type: "speed"; speed: number }
  | { type: "reveal"; last: number };

export const initialState: State = { engine: 24, cycle: 0, model: "expanded", sensor: "sensor_3", playing: false, revealed: false, speed: 18, focusSeq: 0 };

// The official actual RUL exists only at each engine's last observed cycle, so the
// reveal is only possible there and is withdrawn as soon as the cycle moves away.
export function reducer(s: State, a: Action): State {
  switch (a.type) {
    case "engine": return { ...s, engine: a.id, cycle: a.cycle ?? 0, playing: false, revealed: false };
    case "cycle": return { ...s, cycle: a.index, playing: false, revealed: false };
    case "tick": return s.cycle >= a.last ? { ...s, playing: false } : { ...s, cycle: s.cycle + 1 };
    case "play": return { ...s, playing: true, revealed: false, cycle: s.cycle >= a.last ? 0 : s.cycle };
    case "pause": return { ...s, playing: false };
    case "restart": return { ...s, cycle: 0, playing: true, revealed: false };
    case "end": return { ...s, cycle: a.last, playing: false };
    case "model": return { ...s, model: a.model };
    case "sensor": return { ...s, sensor: a.sensor, focusSeq: s.focusSeq + 1 };
    case "speed": return { ...s, speed: a.speed };
    case "reveal": return s.cycle === a.last ? { ...s, revealed: true, playing: false } : s;
  }
}

export interface AppCtx {
  ev: Evidence;
  state: State;
  dispatch: Dispatch<Action>;
  engine: Engine;
  go: (view: ViewId) => void;
  reducedMotion: boolean;
}
export const Ctx = createContext<AppCtx | null>(null);
export function useApp(): AppCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useApp outside provider");
  return c;
}
