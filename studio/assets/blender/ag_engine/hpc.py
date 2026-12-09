"""Representative HPC stage (stage 3 of 9): blisk rotor with drum and
labyrinth knife edges; variable stator vanes on spindles with levers and a
unison ring; inner shroud; superalloy casing with bolted flanges."""
from __future__ import annotations

import math

import numpy as np

from . import flowpath as fp
from .airfoil import blade, clustered, deg
from .booleans import add_cutaway
from .conventions import node
from .materials import TILE
from .meshutil import MeshData, TAU, empty, fillet, part, revolve, ring
from .parts import bolt_ring, extrude, hex_bolt, place, stadium, tube

S = fp.HPC_STAGE
R_HUB, R_TIP, R_CASE = 0.3185, 0.4140, 0.4185
X_VANE_PIVOT = -1.322


def rotor_spec(eta):
    e = max(eta, 0.0)
    tc = 0.072 - 0.036 * e
    if eta < 0.05:
        tc += 0.05 * ((0.05 - eta) / 0.08) ** 2
    return dict(r=R_HUB + eta * (R_TIP - R_HUB), chord=0.050 - 0.004 * e,
                beta_in=deg(44 + 12 * e), beta_out=deg(16 + 20 * e), tc=tc,
                x_le=S["x_rotor"][0] - 0.004 * e, theta_le=0.0, sign=1.0)


def stator_spec(eta):
    return dict(r=0.3195 + eta * (R_CASE - 0.3195), chord=0.045, beta_in=deg(46 - 6 * eta),
                beta_out=deg(-2.0), tc=0.07, x_le=S["x_stator"][0], theta_le=0.0, sign=-1.0)


def build(ctx):
    mats, coll = ctx.mats, ctx.coll("HPC")
    px = fp.pivot_x("HPC")
    mod = empty(node("MOD", "HPC"), ctx.root, (px, 0, 0), coll, "CUBE", 0.05)
    rot = empty(node("ROT", "HPC", "3"), mod, (0, 0, 0), coll, "CIRCLE", 0.3)
    sta = empty(node("STA", "HPC", "3"), mod, (0, 0, 0), coll, "PLAIN_AXES", 0.3)
    for ob, kind in ((mod, "module"), (rot, "rotor"), (sta, "stator")):
        ob["ag_kind"] = kind
        ob["ag_module"] = "hpc"
    rot["ag_spool"] = "HP"
    rot["ag_axis"] = [1.0, 0.0, 0.0]
    mod["ag_note"] = "Phase 1A look-development: representative stage 3 of 9 only"

    # Rotor: blisk blades + disk with drum arms, knife-edge seals and bolted flanges.
    blades = blade(clustered(22, -0.03, 1.0, 0.6), rotor_spec, n=24, tile=TILE["steel"])
    part(node("HPC", "R3", "Blades"), ring(blades, S["rotor_blades"]), rot, mats["steel"], coll, px, sharp_deg=75)
    disk = [(-1.200, 0.296), (-1.200, 0.312), (-1.226, 0.312), (-1.226, 0.3205), (-1.287, 0.3205),
            (-1.287, 0.3040), (-1.300, 0.3000), (-1.304, 0.3000), (-1.306, 0.3065), (-1.308, 0.3000),
            (-1.320, 0.3000), (-1.322, 0.3065), (-1.324, 0.3000), (-1.336, 0.3000), (-1.338, 0.3065),
            (-1.340, 0.3000), (-1.365, 0.3000), (-1.365, 0.3120), (-1.372, 0.3120), (-1.372, 0.2880),
            (-1.300, 0.2920), (-1.268, 0.2920), (-1.262, 0.2400), (-1.262, 0.2050), (-1.280, 0.2050),
            (-1.280, 0.1700), (-1.232, 0.1700), (-1.232, 0.2050), (-1.250, 0.2050), (-1.250, 0.2400),
            (-1.244, 0.2920), (-1.215, 0.2900)]
    part(node("HPC", "R3", "Disk"), revolve(fillet(disk, 0.0010, 2), 192, tile=TILE["steel"]), rot,
         mats["steel"], coll, px, sharp_deg=50)
    small = hex_bolt(0.0072, 0.0048)
    part(node("HPC", "R3", "DrumBolts"), MeshData.concat([
        bolt_ring(small, 30, -1.200, 0.304, "fwd"), bolt_ring(small, 30, -1.372, 0.300, "aft", phase=0.05)]),
        rot, mats["fastener"], coll, px, weld=1e-7)

    # Stator: variable vanes, inner shroud, casing, VSV linkage.
    vanes = blade(clustered(20, -0.03, 1.03, 0.5), stator_spec, n=22, tile=TILE["steel"])
    part(node("HPC", "S3", "Vanes"), ring(vanes, S["stator_vanes"]), sta, mats["steel"], coll, px, sharp_deg=75)
    shroud = fillet([(-1.296, 0.3080), (-1.350, 0.3080), (-1.350, 0.3205), (-1.296, 0.3205)], 0.0012, 2)
    part(node("HPC", "S3", "InnerShroud"), revolve(shroud, 192, tile=TILE["steel"]), sta, mats["steel"], coll, px)

    casing = fillet([(-1.205, 0.4185), (-1.372, 0.4185), (-1.372, 0.4780), (-1.364, 0.4780), (-1.364, 0.4400),
                     (-1.213, 0.4400), (-1.213, 0.4780), (-1.205, 0.4780)], 0.0015, 2)
    case_ob = part(node("HPC", "Case"), revolve(casing, 256, tile=TILE["nickel"]), sta, mats["nickel"], coll, px)
    flange_bolt = hex_bolt(0.0095, 0.0060)
    case_bolts = part(node("HPC", "CaseBolts"), MeshData.concat([
        bolt_ring(flange_bolt, 48, -1.205, 0.462, "fwd"), bolt_ring(flange_bolt, 48, -1.372, 0.462, "aft", phase=0.03)]),
        sta, mats["fastener"], coll, px, weld=1e-7)

    # One VSV station: boss, spindle, lever, retaining nut and unison-ring pin.
    boss = revolve(fillet([(0.0, 0.0), (0.0, 0.0085), (0.0075, 0.0085), (0.0090, 0.0060), (0.0090, 0.0)], 0.001, 2,
                          closed=False), 24, closed=False)
    lever_poly = stadium(0.036, 0.0090)
    linkage = []
    nut = hex_bolt(0.0080, 0.0040, washer=False, stud=0.0025)
    for k in range(S["stator_vanes"]):
        a = TAU * k / S["stator_vanes"]
        radial = np.array([0.0, math.cos(a), math.sin(a)])
        tang = np.array([0.0, -math.sin(a), math.cos(a)])
        base = np.array([X_VANE_PIVOT, 0, 0]) + 0.4400 * radial
        parts_k = [
            place(_z(boss), base, radial, tang),
            tube([base + 0.004 * radial, base + 0.0215 * radial], 0.0034, 14),
            place(extrude(lever_poly, 0.0028), base + 0.0215 * radial + np.array([-0.0145, 0, 0]), radial,
                  np.array([1.0, 0.0, 0.0])),
            place(nut, base + 0.0243 * radial, radial, tang),
            tube([base + np.array([-0.029, 0, 0]) + 0.0110 * radial, base + np.array([-0.029, 0, 0]) + 0.0262 * radial],
                 0.0019, 10),
        ]
        linkage.append(MeshData.concat(parts_k))
    link_ob = part(node("HPC", "S3", "VSVLinkage"), MeshData.concat(linkage), sta, mats["steel"], coll, px, weld=1e-7)
    unison = fillet([(-1.3570, 0.4560), (-1.3450, 0.4560), (-1.3450, 0.4640), (-1.3570, 0.4640)], 0.0012, 2)
    uni_ob = part(node("HPC", "S3", "UnisonRing"), revolve(unison, 256, tile=TILE["steel"]), sta, mats["steel"],
                  coll, px)

    # Render-only cutaway facing the stage camera.
    ctx.cutaways["hpc"] = add_cutaway("hpc", [case_ob, link_ob, uni_ob], (-1.2145, -1.3625), (0.41, 0.50),
                                      (math.radians(112), math.radians(182)), sta, px)
    return mod


def _z(md):
    from .parts import about_z
    return about_z(md)
