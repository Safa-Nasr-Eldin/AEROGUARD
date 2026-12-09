import { useSyncExternalStore } from "react";
import { EngineView } from "../EngineView";
import {
  Contributions, EnginePicker, EquationLive, Illustrative, ModelSwitch, RulReadout, RulTimeline, SensorCards, SensorDetail, SignalPath, Transport,
} from "../components";
import { modelLabel } from "../data";
import { useApp } from "../state";

const wideQuery = "(min-width: 1101px)";
const subscribe = (cb: () => void) => { const mq = matchMedia(wideQuery); mq.addEventListener("change", cb); return () => mq.removeEventListener("change", cb); };
export const useWide = () => useSyncExternalStore(subscribe, () => matchMedia(wideQuery).matches);

export function Studio() {
  const { state } = useApp();
  const wide = useWide();
  return (
    <div className="studio">
      <section className="studio-hero" aria-label="Engine intelligence studio">
        <EngineView shift={wide ? 150 : 0} />
        <div className="hud-eq"><EquationLive /></div>
        <aside className="studio-panel" aria-label="Prediction instrument">
          <EnginePicker />
          <RulReadout />
          <ModelSwitch compact />
          <SensorCards />
        </aside>
        <div className="hud-path"><SignalPath /></div>
      </section>
      <section className="studio-timeline" aria-label="Cycle timeline">
        <Transport />
        <RulTimeline height={150} />
        <Illustrative>Recorded telemetry playback of the NASA C-MAPSS FD001 test file, not live monitoring. Illustrative two-spool turbofan, not the FD001 simulation model; sensor positions follow a conditional mapping and are not installation coordinates. Halo intensity shows the reading within this engine's recorded range. The signal path shows how a reading enters the equation; it is not a physical signal.</Illustrative>
      </section>
      <div className="studio-detail">
        <SensorDetail />
        <section>
          <h3>How {modelLabel(state.model)} builds this prediction</h3>
          <Contributions />
        </section>
      </div>
    </div>
  );
}
