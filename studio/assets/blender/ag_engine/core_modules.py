"""Production modules that complete the engine around the Phase 1A look-dev set.

LPC (3-stage booster), the remaining HPC stages (1-2, 4-9) around the Phase 1A
stage 3, a 2-stage HPT, a 4-stage LPT and the exhaust (turbine rear frame,
core nozzle, plug). Every row follows the shared meridional flowpath, so the
modules join without gaps in the assembled configuration.

Geometry is illustrative and generic (not a replica of a named engine). Blade
rows are deliberately light (few span stations, coarse sections) to respect the
~650k-triangle production budget; counts are visual, not engineering data.
"""
from __future__ import annotations

import math

import numpy as np

from . import flowpath as fp
from .airfoil import blade, deg
from .conventions import node
from .materials import TILE
from .meshutil import empty, fillet, part, revolve, ring
from .parts import tube

SPAN = np.linspace(-0.02, 1.02, 5)
SECTION_PTS = 7


def _module(ctx, key, module_id, note):
    coll = ctx.coll(key)
    px = fp.pivot_x(key)
    mod = empty(node("MOD", key), ctx.root, (px, 0, 0), coll, "CUBE", 0.05)
    mod["ag_kind"], mod["ag_module"], mod["ag_note"] = "module", module_id, note
    return mod, coll, px


def _group(kind, name, parent, coll, module_id, spool=None):
    ob = empty(name, parent, (0, 0, 0), coll, "CIRCLE" if kind == "rotor" else "PLAIN_AXES", 0.3)
    ob["ag_kind"], ob["ag_module"] = kind, module_id
    if spool:
        ob["ag_spool"], ob["ag_axis"] = spool, [1.0, 0.0, 0.0]
    return ob


def _row(x_le, chord, count, rotor, beta, tc=0.07, hub=None, tip=None, tile=TILE["steel"]):
    """One blade row following the flowpath at its mid-chord station."""
    xm = x_le - 0.5 * chord
    r0 = (hub if hub is not None else fp.hub_r(xm)) + 0.001
    r1 = (tip if tip is not None else fp.tip_r(xm)) - (0.002 if rotor else 0.0)
    b_in, b_out = beta

    def spec(eta):
        e = min(max(eta, 0.0), 1.0)
        return dict(r=r0 + eta * (r1 - r0), chord=chord * (1.0 - 0.12 * e), beta_in=deg(b_in + 10 * e),
                    beta_out=deg(b_out + (12 * e if rotor else 0.0)), tc=tc - 0.02 * e, x_le=x_le, theta_le=0.0,
                    sign=1.0 if rotor else -1.0)

    return ring(blade(SPAN, spec, n=SECTION_PTS, tile=tile), count, phase=0.0 if rotor else math.pi / count)


def _band(x0, x1, inner, thick, n=14):
    """Closed (x, r) profile hugging a flowpath line: inner=True follows the hub
    (solid toward the axis), otherwise the tip (solid outward)."""
    xs = np.linspace(x0, x1, n)
    line = [(x, fp.hub_r(x) if inner else fp.tip_r(x) + 0.003) for x in xs]
    off = -thick if inner else thick
    return line + [(x, r + off) for x, r in line[::-1]]


def build_lpc(ctx):
    mats = ctx.mats
    mod, coll, px = _module(ctx, "LPC", "lpc", "Production: illustrative 3-stage booster on the LP spool")
    rot = _group("rotor", node("ROT", "LPC", "1"), mod, coll, "lpc", "LP")
    sta = _group("stator", node("STA", "LPC", "1"), mod, coll, "lpc")
    for i, x in enumerate((-0.47, -0.59, -0.71)):
        part(node("LPC", f"R{i + 1}", "Blades"), _row(x, 0.042, 46, True, (48, 22)), rot, mats["titanium"], coll, px,
             sharp_deg=75)
        part(node("LPC", f"S{i + 1}", "Vanes"), _row(x - 0.058, 0.040, 58, False, (44, -2)), sta, mats["steel"], coll,
             px, sharp_deg=75)
    part(node("LPC", "Drum"), revolve(fillet(_band(-0.44, -0.86, True, 0.035), 0.002, 1), 128, tile=TILE["steel"]),
         rot, mats["steel"], coll, px, sharp_deg=50)
    part(node("LPC", "Case"), revolve(fillet(_band(-0.44, -0.86, False, 0.018), 0.002, 1), 160, tile=TILE["titanium"]),
         sta, mats["titanium"], coll, px, sharp_deg=50)
    # Gooseneck transition duct into the HPC, with structural struts.
    duct_o = [(x, fp.tip_r(x) + 0.003) for x in np.linspace(-0.86, -1.05, 8)]
    duct = duct_o + [(x, r + 0.016) for x, r in duct_o[::-1]]
    part(node("LPC", "TransitionDuct"), revolve(fillet(duct, 0.002, 1), 128, tile=TILE["nickel"]), sta,
         mats["paint_dark"], coll, px, sharp_deg=50)
    struts = ring(_row(-0.875, 0.12, 1, False, (0, 0), tc=0.12, hub=fp.hub_r(-0.93), tip=fp.tip_r(-0.93)), 8)
    part(node("LPC", "Struts"), struts, sta, mats["paint_dark"], coll, px, sharp_deg=60)
    return mod


# Stage layout around the Phase 1A stage 3 (rotor LE -1.235, stator LE -1.300).
HPC_STAGES = {1: (-1.070, -1.112), 2: (-1.150, -1.192), 4: (-1.385, -1.425), 5: (-1.455, -1.493),
              6: (-1.523, -1.559), 7: (-1.589, -1.623), 8: (-1.653, -1.685), 9: (-1.715, -1.745)}


def build_hpc_rest(ctx, hpc_mod):
    mats, coll = ctx.mats, ctx.coll("HPC")
    px = fp.pivot_x("HPC")
    for stage, (xr, xs) in HPC_STAGES.items():
        chord = 0.036 - 0.0016 * stage
        rot = _group("rotor", node("ROT", "HPC", str(stage)), hpc_mod, coll, "hpc", "HP")
        sta = _group("stator", node("STA", "HPC", str(stage)), hpc_mod, coll, "hpc")
        part(node("HPC", f"R{stage}", "Blades"), _row(xr, chord, 40 + 2 * stage, True, (46, 18)), rot, mats["steel"],
             coll, px, sharp_deg=75)
        part(node("HPC", f"S{stage}", "Vanes"), _row(xs, chord * 0.9, 50 + 2 * stage, False, (44, -2)), sta,
             mats["steel"], coll, px, sharp_deg=75)
    # Forward and aft drums and casings either side of the Phase 1A stage-3 hardware.
    for tag, (x0, x1) in (("Fwd", (-1.05, -1.200)), ("Aft", (-1.372, -1.78))):
        hp = _group("rotor", node("ROT", "HPC", f"Drum{tag}"), hpc_mod, coll, "hpc", "HP")
        part(node("HPC", f"Drum{tag}"), revolve(fillet(_band(x0, x1, True, 0.03, 10), 0.0015, 1), 128,
                                               tile=TILE["steel"]), hp, mats["steel"], coll, px, sharp_deg=50)
        st = _group("stator", node("STA", "HPC", f"Case{tag}"), hpc_mod, coll, "hpc")
        part(node("HPC", f"Case{tag}"), revolve(fillet(_band(x0, x1, False, 0.022, 10), 0.0015, 1), 160,
                                               tile=TILE["nickel"]), st, mats["nickel"], coll, px, sharp_deg=50)


def build_hpt(ctx):
    mats = ctx.mats
    mod, coll, px = _module(ctx, "HPT", "hpt", "Production: illustrative 2-stage HP turbine")
    rot = _group("rotor", node("ROT", "HPT", "1"), mod, coll, "hpt", "HP")
    sta = _group("stator", node("STA", "HPT", "1"), mod, coll, "hpt")
    for i, (xn, xr) in enumerate(((-2.258, -2.300), (-2.338, -2.378))):
        part(node("HPT", f"NGV{i + 1}"), _row(xn, 0.036, 38, False, (0, -62), tc=0.16, tile=TILE["tbc"]), sta,
             mats["tbc"], coll, px, sharp_deg=70)
        part(node("HPT", f"R{i + 1}", "Blades"), _row(xr, 0.032, 54, True, (40, -58), tc=0.14, tile=TILE["nickel"]),
             rot, mats["nickel"], coll, px, sharp_deg=70)
    disk = [(-2.296, 0.358), (-2.296, 0.20), (-2.312, 0.12), (-2.366, 0.12), (-2.382, 0.20), (-2.382, 0.358)]
    part(node("HPT", "Disks"), revolve(fillet(disk, 0.004, 2), 128, tile=TILE["nickel"]), rot, mats["nickel"], coll, px)
    part(node("HPT", "Case"), revolve(fillet(_band(-2.25, -2.42, False, 0.03, 6), 0.002, 1), 160, tile=TILE["nickel"]),
         sta, mats["nickel"], coll, px, sharp_deg=50)
    return mod


def build_lpt(ctx):
    mats = ctx.mats
    mod, coll, px = _module(ctx, "LPT", "lpt", "Production: illustrative 4-stage LP turbine on the LP spool")
    rot = _group("rotor", node("ROT", "LPT", "1"), mod, coll, "lpt", "LP")
    sta = _group("stator", node("STA", "LPT", "1"), mod, coll, "lpt")
    for i in range(4):
        xn = -2.432 - 0.142 * i
        chord = 0.046 + 0.006 * i
        part(node("LPT", f"NGV{i + 1}"), _row(xn, chord, 56 + 4 * i, False, (0, -55), tc=0.12, tile=TILE["nickel"]),
             sta, mats["nickel"], coll, px, sharp_deg=70)
        part(node("LPT", f"R{i + 1}", "Blades"), _row(xn - chord - 0.012, chord, 62 + 4 * i, True, (35, -55), tc=0.10,
                                                     tile=TILE["nickel"]), rot, mats["nickel"], coll, px, sharp_deg=70)
    part(node("LPT", "Drum"), revolve(fillet(_band(-2.42, -3.00, True, 0.04, 12), 0.003, 1), 128, tile=TILE["nickel"]),
         rot, mats["nickel"], coll, px, sharp_deg=50)
    part(node("LPT", "Case"), revolve(fillet(_band(-2.42, -3.02, False, 0.025, 12), 0.003, 1), 192, tile=TILE["nickel"]),
         sta, mats["nickel"], coll, px, sharp_deg=50)
    # Illustrative sensor hotspot at station 5 (LPT outlet).
    a = math.radians(90)
    hot = empty(node("HOT", "SENSOR_4"), mod, (-2.995 - px, 0.632 * math.cos(a), 0.632 * math.sin(a)), coll,
                "SPHERE", 0.012)
    hot["ag_kind"], hot["ag_sensor"], hot["ag_station"] = "hotspot", "sensor_4", "5"
    hot["ag_mapping_status"], hot["ag_assumed_symbol"] = "conditional", "T50"
    hot["ag_note"] = "Illustrative location; assumes dataset columns follow Saxena et al. (2008) Table 2 order"
    return mod


def build_exhaust(ctx):
    mats = ctx.mats
    mod, coll, px = _module(ctx, "EXH", "exhaust", "Production: illustrative turbine rear frame, core nozzle and plug")
    sta = _group("stator", node("STA", "EXH", "1"), mod, coll, "exhaust")
    frame = [(-3.00, 0.36), (-3.00, 0.632), (-3.14, 0.612), (-3.14, 0.585), (-3.02, 0.600), (-3.02, 0.378),
             (-3.14, 0.372), (-3.14, 0.35)]
    part(node("EXH", "RearFrame"), revolve(fillet(frame, 0.003, 1), 160, tile=TILE["nickel"]), sta, mats["nickel"],
         coll, px, sharp_deg=50)
    vanes = ring(_row(-3.025, 0.10, 1, False, (0, 0), tc=0.14, hub=0.372, tip=0.600), 12)
    part(node("EXH", "FrameStruts"), vanes, sta, mats["nickel"], coll, px, sharp_deg=60)
    sleeve = [(-3.14, 0.612), (-3.30, 0.560), (-3.42, 0.515), (-3.42, 0.498), (-3.30, 0.540), (-3.14, 0.592)]
    part(node("EXH", "CoreNozzle"), revolve(fillet(sleeve, 0.003, 1), 160, tile=TILE["paint"]), sta,
         mats["paint_dark"], coll, px, sharp_deg=40)
    plug = [(-3.10, 0.0), (-3.10, 0.345)] + [(x, r) for x, r in fp.PLUG if x < -3.10] + [(-3.66, 0.0)]
    part(node("EXH", "Plug"), revolve(plug, 128, tile=TILE["nickel"]), sta, mats["nickel"], coll, px, sharp_deg=30)
    # LP shaft stub visible in the exploded view.
    part(node("EXH", "ShaftStub"), tube([np.array([-3.14, 0, 0]), np.array([-2.98, 0, 0])], 0.06, 32), sta,
         mats["steel"], coll, px, sharp_deg=40)
    return mod
