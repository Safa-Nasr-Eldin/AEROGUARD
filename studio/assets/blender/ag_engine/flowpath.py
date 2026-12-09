"""Meridional flowpath: the single geometric definition every module derives from.

Generic two-spool high-bypass proportions (illustrative, not a replica of any
named engine): fan tip radius 0.965 m (about 2 m fan), visual bypass ratio
about 5-6. Axial coordinate x in metres, +X forward, fan leading edge at hub
x = 0.02. Each module's pivot (x_c) is the midpoint of its axial span.
"""
from __future__ import annotations

import numpy as np

# Core gas path (x, hub radius, tip radius), front to rear.
CORE = np.array([
    # Fan blade passage (hub = annulus fillers, tip = fan case rub strip)
    (0.02, 0.315, 0.965), (-0.30, 0.350, 0.965),
    # Booster / LPC
    (-0.45, 0.370, 0.530), (-0.85, 0.400, 0.480),
    # Gooseneck into the HPC
    (-1.05, 0.300, 0.430),
    # HPC: hub rises, tip falls (converging annulus)
    (-1.75, 0.355, 0.385),
    # Diffuser and combustor
    (-1.85, 0.330, 0.420), (-2.25, 0.360, 0.450),
    # HPT, LPT (diverging), exhaust
    (-2.40, 0.360, 0.450), (-3.00, 0.360, 0.600),
], dtype=float)

FAN = dict(
    x_le_hub=0.02, r_hub=0.315, r_tip=0.965, casing_r=0.975,
    blades=22, spinner_nose_x=0.50, splitter_x=-0.42, splitter_r=0.56,
    ogv_x=(-0.56, -0.74), ogv_r=(0.60, 0.975), ogv_count=44,
)

HPC_STAGE = dict(  # representative stage 3 of 9
    stage=3, x_rotor=(-1.235, -1.285), x_stator=(-1.300, -1.345),
    rotor_blades=48, stator_vanes=64,
)

COMB = dict(
    x=(-1.82, -2.25), inner_liner_r=0.315, outer_liner_r=0.470,
    inner_case_r=0.285, outer_case_r=0.535, nozzles=20,
)

# Module axial spans (front, rear) used for pivots.
MODULE_SPANS = {
    "FAN": (0.50, -0.75),
    "LPC": (-0.42, -0.90),
    "HPC": (-1.05, -1.78),
    "COMB": (-1.78, -2.27),
    "HPT": (-2.25, -2.42),
    "LPT": (-2.42, -3.02),
    "EXH": (-3.00, -3.65),
}


def pivot_x(module: str) -> float:
    a, b = MODULE_SPANS[module]
    return 0.5 * (a + b)


def hub_r(x: float) -> float:
    xs, rs = CORE[::-1, 0], CORE[::-1, 1]
    return float(np.interp(x, xs, rs))


def tip_r(x: float) -> float:
    xs, rs = CORE[::-1, 0], CORE[::-1, 2]
    return float(np.interp(x, xs, rs))


# Silhouette-study nacelle (outer and inner lines), front to rear: (x, r).
NACELLE_OUTER = [(0.86, 0.985), (0.84, 1.040), (0.78, 1.080), (0.62, 1.115), (0.35, 1.130),
                 (-0.20, 1.128), (-0.80, 1.110), (-1.30, 1.070), (-1.70, 1.010), (-2.02, 0.950)]
NACELLE_INNER = [(0.86, 0.985), (0.84, 0.950), (0.78, 0.935), (0.55, 0.965), (0.20, 0.975),
                 (-0.40, 0.975), (-0.80, 0.975), (-1.40, 0.955), (-1.90, 0.935), (-2.02, 0.935)]
CORE_COWL = [(-0.88, 0.585), (-1.30, 0.625), (-1.90, 0.630), (-2.30, 0.600), (-2.70, 0.540), (-2.95, 0.492),
             (-3.00, 0.486)]
PLUG = [(-3.00, 0.360), (-3.20, 0.330), (-3.40, 0.250), (-3.55, 0.150), (-3.65, 0.040)]
