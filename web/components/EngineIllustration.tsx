import { SENSORS, type SensorKey } from "@/lib/fleet";

// Original illustrative two-spool turbofan section. Geometry is written as radius
// profiles r(x) for the upper half, then mirrored about the shaft centreline.
const W = 1200;
const H = 560;
const CY = 272;
type Profile = readonly (readonly [number, number])[];

const radiusAt = (profile: Profile, x: number) => {
  for (let i = 1; i < profile.length; i++) {
    const [x0, r0] = profile[i - 1]!;
    const [x1, r1] = profile[i]!;
    if (x <= x1) return r0 + ((r1 - r0) * (x - x0)) / (x1 - x0);
  }
  return profile[profile.length - 1]![1];
};
const lineTo = (profile: Profile) => profile.map(([x, r]) => `L${x} ${CY - r}`).join(" ");
const line = (profile: Profile) => `M${lineTo(profile).slice(1)}`;

const NACELLE_OUTER: Profile = [[76, 203], [120, 213], [260, 219], [520, 207], [770, 180]];
const NACELLE_INNER: Profile = [[76, 192], [205, 190], [340, 188], [520, 182], [770, 172]];
const CORE_COWL: Profile = [[288, 100], [304, 112], [430, 124], [640, 120], [780, 110], [968, 96]];
const CASE: Profile = [[292, 98], [390, 92], [414, 90], [604, 64], [618, 70], [634, 88], [700, 88], [714, 80], [764, 82], [892, 104], [968, 92]];
const HUB: Profile = [[228, 62], [300, 64], [392, 62], [414, 48], [604, 55], [618, 50], [634, 44], [700, 44], [714, 46], [764, 48], [892, 56], [906, 56]];

type Stage = { x: number; w: number; rotor: boolean };
const stages = (from: number, to: number, count: number, w: number): Stage[] =>
  Array.from({ length: count * 2 }, (_, i) => ({ x: from + ((to - from) * i) / (count * 2 - 1), w, rotor: i % 2 === 0 }));
const LPC = stages(314, 384, 3, 7);
const HPC = stages(426, 594, 8, 6);
const HPT = stages(718, 756, 2, 10);
const LPT = stages(774, 884, 4, 10);

const MODULES = [
  { label: "Fan", from: 205, to: 285 },
  { label: "LPC", from: 300, to: 392 },
  { label: "HPC", from: 414, to: 604 },
  { label: "Combustor", from: 612, to: 706 },
  { label: "HPT", from: 712, to: 762 },
  { label: "LPT", from: 768, to: 892 },
  { label: "Exhaust", from: 900, to: 1060 },
] as const;

// Positions follow the Table 2 order caveat in the Method panel. Illustrative only.
const PROBES: Record<SensorKey, { x: number; r: number; tagX: number }> = {
  sensor_3: { x: 598, r: 74, tagX: 30 },
  sensor_11: { x: 610, r: 60, tagX: 53 },
  sensor_4: { x: 900, r: 84, tagX: 78 },
};
const TAG_Y = 532;

function Blades({ list, fill }: { list: Stage[]; fill: string }) {
  return list.map(({ x, w, rotor }) => {
    const top = CY - radiusAt(CASE, x) + 1.5;
    const bottom = CY - radiusAt(HUB, x) - 1.5;
    return rotor ? (
      <rect key={x} x={x - w / 2} y={top} width={w} height={bottom - top} rx={1.5} fill={fill} stroke="var(--eng-blade)" strokeWidth={1} />
    ) : (
      <line key={x} x1={x} x2={x} y1={top + 3} y2={bottom - 3} stroke="var(--eng-hair)" strokeWidth={1} />
    );
  });
}

function UpperHalf() {
  return (
    <g>
      {/* Solid rotor body (spinner, drums, exhaust cone) and a faint core gas path */}
      <path d={`M150 ${CY} Q164 ${CY - 52} 230 ${CY - 62} ${lineTo(HUB)} Q990 ${CY - 44} 1062 ${CY} Z`} fill="var(--eng-fill)" />
      <path d={`${line(CASE)} ${lineTo([...HUB].reverse())} Z`} fill="var(--eng-core)" />
      {/* Nacelle as a closed section: outer skin, inner duct wall back to a rounded inlet lip */}
      <path d={`${line(NACELLE_OUTER)} ${lineTo([...NACELLE_INNER].reverse())} Q62 ${CY - 197} 76 ${CY - 203} Z`} fill="var(--eng-fill)" stroke="var(--eng-line)" strokeWidth={2.25} strokeLinejoin="round" />
      {/* Core cowl from splitter to core nozzle, closed along the gas-path casing */}
      <path d={`${line(CORE_COWL)} ${lineTo([...CASE].reverse())} Z`} fill="var(--eng-fill)" stroke="var(--eng-line)" strokeWidth={1.75} strokeLinejoin="round" />
      {/* Inner annulus walls */}
      <path d={line(HUB)} fill="none" stroke="var(--eng-mid)" strokeWidth={1.5} />
      {/* Spinner and fan */}
      <path d={`M150 ${CY} Q164 ${CY - 52} 230 ${CY - 62}`} fill="none" stroke="var(--eng-line)" strokeWidth={1.75} />
      <path d={`M232 ${CY - 64} L212 ${CY - 186} L250 ${CY - 186} L262 ${CY - 64} Z`} fill="var(--eng-blade-fill)" stroke="var(--eng-blade)" strokeWidth={1} strokeLinejoin="round" />
      {[0.28, 0.52, 0.76].map((t) => (
        <line key={t} x1={232 - 20 * t} x2={262 - 12 * t} y1={CY - 64 - 122 * t} y2={CY - 64 - 122 * t} stroke="var(--eng-hair)" strokeWidth={0.6} />
      ))}
      {/* Outlet guide vanes in the bypass duct */}
      <path d={`M334 ${CY - 124} L328 ${CY - 187} L338 ${CY - 187} L342 ${CY - 124} Z`} fill="none" stroke="var(--eng-mid)" strokeWidth={1} />
      <Blades list={LPC} fill="var(--eng-blade-fill)" />
      <Blades list={HPC} fill="var(--eng-blade-fill)" />
      {/* Combustor liner and fuel injector */}
      <path d={`M636 ${CY - 52} Q640 ${CY - 82} 672 ${CY - 80} L700 ${CY - 76} L700 ${CY - 52} Q668 ${CY - 48} 636 ${CY - 52} Z`} fill="none" stroke="var(--eng-mid)" strokeWidth={1.25} />
      <line x1={630} x2={642} y1={CY - 94} y2={CY - 66} stroke="var(--eng-hair)" strokeWidth={1} />
      <Blades list={HPT} fill="var(--eng-hot-fill)" />
      <Blades list={LPT} fill="var(--eng-hot-fill)" />
      {/* Exhaust cone */}
      <path d={`M906 ${CY - 56} Q990 ${CY - 44} 1062 ${CY}`} fill="none" stroke="var(--eng-line)" strokeWidth={1.75} />
      {/* Two concentric shafts: LP from fan to LPT, HP from HPC to HPT */}
      <rect x={232} y={CY - 13} width={664} height={7} fill="none" stroke="var(--eng-mid)" strokeWidth={1} />
      <rect x={420} y={CY - 27} width={330} height={8} fill="none" stroke="var(--eng-mid)" strokeWidth={1} />
    </g>
  );
}

interface Props {
  engineId: number;
  sensor: SensorKey;
  readings: Record<SensorKey, number>;
  onSensor: (key: SensorKey) => void;
}

export function EngineIllustration({ engineId, sensor, readings, onSensor }: Props) {
  return (
    <figure className="engine-figure">
      <div className="engine-canvas">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby="engine-svg-title" className="engine-svg">
          <title id="engine-svg-title">Illustrative two-spool turbofan cross-section with fan, compressors, combustor, turbines and exhaust</title>
          <g className="eng-grid" aria-hidden="true">
            {Array.from({ length: 13 }, (_, i) => (
              <line key={i} x1={i * 100} x2={i * 100} y1={56} y2={H - 50} />
            ))}
          </g>
          <line x1={36} x2={1160} y1={CY} y2={CY} stroke="var(--eng-hair)" strokeWidth={0.75} strokeDasharray="22 5 3 5" />
          <UpperHalf />
          <g transform={`matrix(1 0 0 -1 0 ${2 * CY})`} opacity={0.82}>
            <UpperHalf />
          </g>
          <g className="eng-stations" aria-hidden="true">
            {MODULES.map(({ label, from, to }) => (
              <g key={label}>
                <line x1={from} x2={to} y1={42} y2={42} />
                <line x1={from} x2={from} y1={36} y2={48} />
                <line x1={to} x2={to} y1={36} y2={48} />
                <text x={(from + to) / 2} y={28} textAnchor="middle">{label}</text>
              </g>
            ))}
          </g>
          <g aria-hidden="true">
            {SENSORS.map(({ key }) => {
              const probe = PROBES[key];
              const active = key === sensor;
              const py = CY + probe.r;
              const tx = (probe.tagX / 100) * W;
              return (
                <g key={key} className={active ? "probe probe-active" : "probe"}>
                  <path d={`M${probe.x} ${py} L${probe.x} ${py + 18} L${tx} ${TAG_Y - 38} L${tx} ${TAG_Y - 22}`} fill="none" />
                  <circle cx={probe.x} cy={py} r={active ? 7 : 5} />
                </g>
              );
            })}
          </g>
        </svg>
        <div className="engine-tags">
          {SENSORS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              className="engine-tag"
              style={{ left: `${PROBES[key].tagX}%`, top: `${(TAG_Y / H) * 100}%` }}
              aria-pressed={key === sensor}
              aria-label={`${label}: ${readings[key].toFixed(2)} at the selected cycle. Show this instrument.`}
              onClick={() => onSensor(key)}
            >
              <span className="engine-tag-name">
                <span className="long">{label}</span>
                <span className="short">{SENSORS.find((s) => s.key === key)!.short}</span>
              </span>
              <span className="engine-tag-value">{readings[key].toFixed(2)}</span>
            </button>
          ))}
        </div>
      </div>
      <figcaption>
        Engine {engineId}, drawn as an illustrative turbofan. Sensor tag positions are illustrative, not documented locations. See Method.
      </figcaption>
    </figure>
  );
}
