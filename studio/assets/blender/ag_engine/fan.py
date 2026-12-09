"""Fan module: swept wide-chord blades, dovetail attachment, spinner, disk,
annulus fillers, composite case, rub strip, acoustic liners, splitter, OGVs."""
from __future__ import annotations

import math

import numpy as np

from . import flowpath as fp
from .airfoil import blade, clustered, deg, section
from .booleans import add_cutaway, boolean_difference
from .conventions import node
from .materials import TILE
from .meshutil import MeshData, TAU, empty, fillet, part, revolve, ring
from .parts import bolt_ring, extrude, hex_bolt, place, socket_screw, stadium, tube

F = fp.FAN


def fan_spec(eta):
    e = max(eta, 0.0)
    tc = 0.10 - 0.072 * e ** 0.8
    if eta < 0.06:  # root flare reads as the blade-to-platform fillet
        tc += 0.06 * ((0.06 - eta) / 0.10) ** 2
    return dict(
        r=F["r_hub"] + eta * (F["r_tip"] - F["r_hub"]),
        chord=0.27 + 0.19 * e - 0.04 * e * e,
        beta_in=deg(30 + 33 * e), beta_out=deg(-4 + 50 * e ** 1.1),
        tc=tc, x_le=F["x_le_hub"] + 0.06 * e - 0.17 * e ** 2.2,
        theta_le=0.09 * e * e, sign=1.0,
    )


ROOT_R = 0.280  # dovetail slot reference radius
DOVETAIL = [(-0.0105, 0.3040), (-0.0105, 0.2990), (-0.0200, 0.2760), (-0.0175, 0.2595),
            (0.0175, 0.2595), (0.0200, 0.2760), (0.0105, 0.2990), (0.0105, 0.3040)]


def _slot_frame():
    """Straight broached slot following the root chord, at the reference radius."""
    p = fan_spec(-0.04)
    loop = section(p["beta_in"], p["beta_out"], p["chord"], p["tc"], 36, 1.0)
    le, te = loop[35], loop[0]  # loop runs TE -> LE (upper), LE -> TE (lower)
    pts = []
    for m, t in (le, te):
        th = t / p["r"]
        pts.append(np.array([p["x_le"] + m, ROOT_R * math.cos(th), ROOT_R * math.sin(th)]))
    a, b = pts
    axis = (b - a) / np.linalg.norm(b - a)
    centre = 0.5 * (a + b)
    radial = np.array([0.0, centre[1], centre[2]]); radial /= np.linalg.norm(radial)
    radial = radial - axis * np.dot(axis, radial); radial /= np.linalg.norm(radial)
    tang = np.cross(radial, axis)
    length = np.linalg.norm(b - a) + 0.02
    M = np.eye(4)
    M[:3, 0], M[:3, 1], M[:3, 2] = tang, radial, axis
    M[:3, 3] = centre - axis * length / 2
    return M, length


def dovetail(scale=1.0, extra=0.0):
    M, length = _slot_frame()
    poly = np.array([(w * scale, (r - ROOT_R) * scale + (extra if r > 0.30 else 0.0)) for w, r in DOVETAIL])
    poly = fillet(poly, 0.0018, 2)
    md = extrude(poly, length + 2 * extra, tile=TILE["titanium"])
    shift = np.eye(4); shift[2, 3] = -extra
    return md.transformed(M @ shift)


def spinner_curve(t):
    nose, base_x, R = F["spinner_nose_x"], 0.028, 0.319
    return nose - (nose - base_x) * t, R * math.sin(math.pi * t / 2) ** 0.8


def build(ctx):
    mats, coll = ctx.mats, ctx.coll("FAN")
    px = fp.pivot_x("FAN")
    mod = empty(node("MOD", "FAN"), ctx.root, (px, 0, 0), coll, "CUBE", 0.05)
    rot = empty(node("ROT", "FAN", "1"), mod, (0, 0, 0), coll, "CIRCLE", 0.4)
    sta = empty(node("STA", "FAN", "1"), mod, (0, 0, 0), coll, "PLAIN_AXES", 0.3)
    rot.rotation_mode = "XYZ"
    for ob, kind in ((mod, "module"), (rot, "rotor"), (sta, "stator")):
        ob["ag_kind"] = kind
        ob["ag_module"] = "fan"
    rot["ag_spool"] = "LP"
    rot["ag_axis"] = [1.0, 0.0, 0.0]

    # Blades: stacked sections plus a dovetail root, patterned 22 times.
    etas = clustered(34, -0.04, 1.0, 0.6)
    one = MeshData.concat([blade(etas, fan_spec, n=36, tile=TILE["titanium"]), dovetail()])
    part(node("FAN", "Blades"), ring(one, F["blades"]), rot, mats["titanium"], coll, px, sharp_deg=75)

    # Disk with 22 broached dovetail slots (exact boolean).
    disk_prof = fillet([(0.012, 0.300), (-0.27, 0.300), (-0.27, 0.255), (-0.16, 0.250), (-0.16, 0.140),
                        (-0.19, 0.140), (-0.19, 0.100), (-0.09, 0.100), (-0.09, 0.140), (-0.12, 0.140),
                        (-0.12, 0.250), (0.012, 0.255)], 0.005, 3)
    disk = part(node("FAN", "Disk"), revolve(disk_prof, 176, tile=TILE["titanium"]), rot, mats["titanium"], coll, px)
    cutter = ring(dovetail(1.06, 0.04), F["blades"])  # cutter overruns both disk faces
    boolean_difference(disk, cutter, px)

    # Spinner: painted cone + titanium rear fairing with a socket-screw ring.
    ts = np.linspace(0, 0.86, 44)
    cone = [spinner_curve(t) for t in ts]
    xe, re = spinner_curve(0.86)
    cone += [(xe - 0.002, re - 0.006), (xe - 0.010, 0.0)]
    part(node("FAN", "Spinner"), revolve(cone, 128, closed=False, tile=TILE["paint"]), rot,
         mats["paint_dark"], coll, px, weld=1e-6, sharp_deg=60)
    tf = np.linspace(0.866, 1.0, 14)
    fair = [spinner_curve(t) for t in tf]
    x1, r1 = spinner_curve(1.0)
    x0, r0 = spinner_curve(0.866)
    fair += [(x1 - 0.004, r1), (x1 - 0.004, r1 - 0.022), (x0 - 0.002, r0 - 0.020)]
    fairing = part(node("FAN", "SpinnerFairing"), revolve(fillet(fair, 0.0015, 2), 128, tile=TILE["titanium"]),
                   rot, mats["titanium"], coll, px)
    xs, rs = spinner_curve(0.935)
    part(node("FAN", "SpinnerScrews"), bolt_ring(socket_screw(), 16, xs, rs - 0.0008, "radial", phase=0.1),
         rot, mats["fastener"], coll, px, weld=1e-7)

    # Annulus fillers (hub flowpath between blades).
    xs_h = np.linspace(0.035, -0.345, 24)
    r_out = np.interp(xs_h, [-0.345, -0.30, 0.035], [0.352, 0.350, 0.3165])
    filler = [(x, r) for x, r in zip(xs_h, r_out)] + [(x, r - 0.014) for x, r in zip(xs_h[::-1], r_out[::-1])]
    fillers = part(node("FAN", "AnnulusFillers"), revolve(fillet(filler, 0.002, 2), 220, tile=TILE["paint"]), rot,
                   mats["paint_dark"], coll, px)

    # Composite fan case with flanges, ribs and the containment wrap.
    case = fillet([(0.20, 0.980), (-0.82, 0.980), (-0.82, 1.065), (-0.80, 1.065), (-0.80, 1.012),
                   (-0.62, 1.012), (-0.62, 1.042), (-0.60, 1.042), (-0.60, 1.012), (-0.48, 1.012),
                   (-0.46, 1.034), (0.06, 1.034), (0.08, 1.012), (0.17, 1.012), (0.17, 1.070),
                   (0.20, 1.070)], 0.004, 3)
    shell = [part(node("FAN", "Case"), revolve(case, 256, tile=TILE["composite"]), sta, mats["composite"], coll, px)]
    rub = fillet([(0.06, 0.9755), (-0.40, 0.9755), (-0.40, 0.9801), (0.06, 0.9801)], 0.001, 2)
    shell += [part(node("FAN", "RubStrip"), revolve(rub, 256, tile=TILE["perf"]), sta, mats["abradable"], coll, px)]
    for name, (xa, xb) in (("LinerFwd", (0.198, 0.066)), ("LinerAft", (-0.405, -0.815))):
        liner = fillet([(xa, 0.9760), (xb, 0.9760), (xb, 0.9801), (xa, 0.9801)], 0.001, 2)
        shell.append(part(node("FAN", name), revolve(liner, 256, tile=TILE["perf"]), sta, mats["perf"], coll, px))
    bolt = hex_bolt(0.013, 0.008)
    part(node("FAN", "CaseBolts"), MeshData.concat([
        bolt_ring(bolt, 64, 0.20, 1.045, "fwd"), bolt_ring(bolt, 64, -0.82, 1.045, "aft", phase=0.05)]),
        sta, mats["fastener"], coll, px, weld=1e-7)

    # Case dressing: containment stiffener ribs, instrumentation/drain bosses,
    # forward mount lugs and a harness run with P-clips (detail hierarchy, ref. B2).
    ribs = []
    for xr in (-0.08, -0.20, -0.32):
        rib = fillet([(xr + 0.009, 1.034), (xr + 0.004, 1.046), (xr - 0.004, 1.046), (xr - 0.009, 1.034)], 0.0015, 2)
        ribs.append(revolve(rib, 256, tile=TILE["composite"]))
    shell.append(part(node("FAN", "CaseRibs"), MeshData.concat(ribs), sta, mats["composite"], coll, px))
    dressing = []
    boss = revolve(fillet([(0.0, 0.0), (0.0, 0.024), (0.010, 0.024), (0.018, 0.018), (0.018, 0.0)], 0.002, 2,
                          closed=False), 28, closed=False)
    from .parts import about_z
    boss_z = about_z(boss)
    for a_deg in (25, 70, 160, 205, 250, 335):
        a = math.radians(a_deg)
        radial = np.array([0.0, math.cos(a), math.sin(a)])
        o = np.array([-0.71, 0, 0]) + 1.012 * radial
        dressing.append(place(boss_z, o, radial, np.array([1.0, 0, 0])))
        for s in (-1, 1):
            dressing.append(place(hex_bolt(0.007, 0.0045), o + 0.018 * radial + s * 0.012 * np.array([1.0, 0, 0]),
                                  radial, np.array([1.0, 0, 0])))
    lug = extrude(fillet([(-0.045, 0.0), (0.045, 0.0), (0.030, 0.055), (-0.030, 0.055)], 0.006, 3), 0.028)
    for a_deg in (80, 100):
        a = math.radians(a_deg)
        radial = np.array([0.0, math.cos(a), math.sin(a)])
        o = np.array([-0.70, 0, 0]) + 1.040 * radial
        dressing.append(place(lug.transformed(np.array([[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0], [0, 0, 0, 1]],
                                                        float) @ np.array([[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, -0.014],
                                                                           [0, 0, 0, 1]], float)),
                              o, radial, np.array([1.0, 0, 0])))
    harness, clips = [], []
    for k in range(40):
        a = math.radians(205 + 100 * k / 39)
        harness.append(np.array([-0.40 - 0.25 * k / 39, 1.052 * math.cos(a), 1.052 * math.sin(a)]))
    dressing.append(tube(harness, 0.0065, 14))
    clip = extrude(stadium(0.030, 0.010), 0.004)
    for k in range(4, 40, 7):
        p = harness[k]
        radial = np.array([0.0, p[1], p[2]]) / np.hypot(p[1], p[2])
        clips.append(place(clip, p - 0.010 * radial, radial, np.array([1.0, 0, 0])))
    shell.append(part(node("FAN", "CaseDressing"), MeshData.concat(dressing + clips), sta, mats["nickel"], coll, px,
                      weld=1e-7))
    # Render-only half-section window on the -Y side, between the bolted flanges.
    ctx.cutaways["fan_half"] = add_cutaway("fan_half", shell, (0.165, -0.795), (0.970, 1.10),
                                           (math.radians(122), math.radians(238)), sta, px)

    # Splitter and outlet guide vanes in the bypass duct.
    split = fillet([(-0.418, 0.560), (-0.425, 0.574), (-0.45, 0.586), (-0.56, 0.600), (-0.76, 0.605),
                    (-0.90, 0.600), (-0.90, 0.560), (-0.85, 0.510), (-0.60, 0.528), (-0.46, 0.540),
                    (-0.425, 0.548)], 0.003, 3)
    part(node("FAN", "Splitter"), revolve(split, 192, tile=TILE["steel"]), sta, mats["steel"], coll, px)

    def ogv_spec(eta):
        return dict(r=0.598 + eta * (0.982 - 0.598), chord=0.165, beta_in=deg(32 - 6 * eta),
                    beta_out=deg(-4.0), tc=0.065, x_le=-0.56, theta_le=0.0, sign=-1.0)

    ogv = blade(clustered(16, -0.02, 1.02, 0.5), ogv_spec, n=22, tile=TILE["steel"])
    part(node("FAN", "OGV"), ring(ogv, F["ogv_count"], phase=0.03), sta, mats["steel"], coll, px, sharp_deg=75)

    # Render-only: dark core inlet void so the passage does not show the backdrop.
    # Render-only cutaway for the root macro: opens disk and fillers so a dovetail shows in its slot.
    ctx.cutaways["fan"] = add_cutaway("fan", [disk, fillers, fairing], (0.08, -0.36), (0.08, 0.358),
                                      (math.radians(-8), math.radians(12)), rot, px)

    void = [(-0.62, 0.30), (-0.62, 0.565), (-0.64, 0.565), (-0.64, 0.30)]
    part("LOOKDEV_FanCoreVoid", revolve(void, 64), sta, mats["void"], coll, px)
    return mod
