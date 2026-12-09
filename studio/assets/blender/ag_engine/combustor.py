"""Representative annular combustor: stepped (louvre-cooled) inner and outer
liners with plunged dilution holes, dome bulkhead with TBC heat-shield
segments, swirler cups, 20 fuel nozzles, diffuser, cases, flanges, igniters.
Heat tint and effusion cooling are illustrative surface treatments."""
from __future__ import annotations

import math

import bpy
import numpy as np

from . import flowpath as fp
from .booleans import add_cutaway, boolean_difference
from .conventions import node, polar
from .materials import TILE
from .meshutil import MeshData, TAU, empty, fillet, part, revolve, ring, rot_x, translate
from .parts import about_z, bolt_ring, extrude, hex_bolt, place, smooth_path, stadium, tube

C = fp.COMB
X_DOME, X_EXIT = -1.862, -2.235
R_OUT, R_IN = 0.452, 0.330
R_DOME = 0.391
NOZ = C["nozzles"]


def _liner_cold(r0, outer, panels=5, step=0.0045):
    """Cold-side (case-facing) line of the stepped liner, front to rear."""
    xs = np.linspace(X_DOME, X_EXIT, panels + 1)
    sgn = 1.0 if outer else -1.0
    cold = []
    for i in range(panels):
        rr = r0 - sgn * 0.0012 * i
        cold += [(xs[i], rr + sgn * step * 0.5), (xs[i + 1] + 0.006, rr - sgn * step * 0.5),
                 (xs[i + 1] + 0.006, rr - sgn * step * 0.5 + sgn * 0.0015)]
    cold.append((X_EXIT, cold[-1][1]))
    return cold


def _liner_r(r0, outer, x):
    """Cold-face radius of the liner at axial station x."""
    c = np.array(_liner_cold(r0, outer))[::-1]
    return float(np.interp(x, c[:, 0], c[:, 1]))


def _liner(r0, outer, panels=5, step=0.0045, thick=0.0022):
    """Stepped liner: each panel tapers toward the gas path, then steps back
    out at the next cooling slot. outer=True steps outward (larger r)."""
    xs = np.linspace(X_DOME, X_EXIT, panels + 1)
    sgn = 1.0 if outer else -1.0
    cold = []
    for i in range(panels):
        rr = r0 - sgn * 0.0012 * i
        cold += [(xs[i], rr + sgn * step * 0.5), (xs[i + 1] + 0.006, rr - sgn * step * 0.5),
                 (xs[i + 1] + 0.006, rr - sgn * step * 0.5 + sgn * 0.0015)]
    cold.append((X_EXIT, cold[-1][1]))
    hot = [(x, r - sgn * thick) for x, r in cold[::-1]]
    return fillet(cold + hot, 0.0006, 2)


def _heat_uv(ob):
    me = ob.data
    uv = me.uv_layers.new(name="HeatUV")
    vi = np.zeros(len(me.loops), np.int32)
    me.loops.foreach_get("vertex_index", vi)
    co = np.zeros(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    x = co.reshape(-1, 3)[vi, 0] + ob.parent.parent.location.x if ob.parent and ob.parent.parent else co.reshape(-1, 3)[vi, 0]
    u = np.clip((X_DOME - x) / (X_DOME - X_EXIT), 0, 1)
    uv.data.foreach_set("uv", np.column_stack([u, np.full_like(u, 0.5)]).astype(np.float32).ravel())
    me.uv_layers.active_index = 0


def _hole_cutters(r_lo, r_hi):
    parts = []
    for x, count, rad, phase in ((-1.958, NOZ, 0.0125, 0.0), (-2.100, 2 * NOZ, 0.0085, TAU / (4 * NOZ))):
        for k in range(count):
            a = phase + TAU * k / count
            p0, p1 = np.array(polar(x, r_lo, a)), np.array(polar(x, r_hi, a))
            parts.append(tube([p0, p1], rad, 20))
    return MeshData.concat(parts)


def _hole_collars(r_liner, outward):
    collar = about_z(revolve(fillet([(0.0, 0.0125), (0.0, 0.0150), (0.0014, 0.0150), (0.0024, 0.0125)],
                                    0.0005, 2), 28))
    small = about_z(revolve(fillet([(0.0, 0.0085), (0.0, 0.0105), (0.0012, 0.0105), (0.0020, 0.0085)],
                                   0.0004, 2), 24))
    parts = []
    for x, count, md, phase in ((-1.958, NOZ, collar, 0.0), (-2.100, 2 * NOZ, small, TAU / (4 * NOZ))):
        for k in range(count):
            a = phase + TAU * k / count
            radial = np.array([0.0, math.cos(a), math.sin(a)])
            n = radial if outward else -radial
            # Seat on the liner's actual (stepped, conical) cold face, sunk 0.3 mm so the
            # flat collar base never floats where the panel slopes.
            r_seat = _liner_r(r_liner, outward, x) - (0.0003 if outward else -0.0003)
            parts.append(place(md, np.array(polar(x, r_seat, a)), n, np.array([1.0, 0, 0])))
    return MeshData.concat(parts)


def build(ctx):
    mats, coll = ctx.mats, ctx.coll("COMB")
    px = fp.pivot_x("COMB")
    mod = empty(node("MOD", "COMB"), ctx.root, (px, 0, 0), coll, "CUBE", 0.05)
    sta = empty(node("STA", "COMB", "1"), mod, (0, 0, 0), coll, "PLAIN_AXES", 0.3)
    for ob, kind in ((mod, "module"), (sta, "stator")):
        ob["ag_kind"] = kind
        ob["ag_module"] = "combustor"
    mod["ag_note"] = "Phase 1A look-development: representative combustor"

    # Liners with dilution holes (exact boolean) and raised collars.
    outer = part(node("COMB", "LinerOuter"), revolve(_liner(R_OUT, True), 240, tile=TILE["liner"]), sta,
                 mats["liner"], coll, px, sharp_deg=50)
    inner = part(node("COMB", "LinerInner"), revolve(_liner(R_IN, False), 200, tile=TILE["liner"]), sta,
                 mats["liner"], coll, px, sharp_deg=50)
    boolean_difference(outer, _hole_cutters(R_OUT - 0.03, R_OUT + 0.03), px)
    boolean_difference(inner, _hole_cutters(R_IN - 0.03, R_IN + 0.03), px)
    for ob in (outer, inner):
        _heat_uv(ob)
    collars = part(node("COMB", "DilutionCollars"), MeshData.concat([
        _hole_collars(R_OUT, True), _hole_collars(R_IN, False)]),
        sta, mats["nickel"], coll, px, weld=1e-7)

    # Dome bulkhead, cowls (snouts) and swirler cups.
    dome = fillet([(-1.856, R_IN - 0.004), (-1.856, R_OUT + 0.004), (-1.866, R_OUT + 0.004), (-1.866, R_IN - 0.004)],
                  0.0012, 2)
    dome_ob = part(node("COMB", "Dome"), revolve(dome, 240, tile=TILE["nickel"]), sta, mats["nickel"], coll, px)
    cup = revolve(fillet([(-1.835, 0.0), (-1.835, 0.0215), (-1.850, 0.0215), (-1.858, 0.0260), (-1.874, 0.0300),
                          (-1.874, 0.0270), (-1.860, 0.0225), (-1.846, 0.0190), (-1.846, 0.0)], 0.0012, 2, closed=False),
                  40, closed=False)
    holes = ring(revolve([(-1.84, 0.0), (-1.84, 0.0205), (-1.88, 0.0205), (-1.88, 0.0)], 40, closed=False)
                 .transformed(translate(0, R_DOME, 0)), NOZ)
    boolean_difference(dome_ob, holes, px)
    swirl_vanes = []
    for j in range(10):
        a = TAU * j / 10
        v = extrude(np.array([(-0.0045, -0.0006), (0.0045, -0.0006), (0.0045, 0.0006), (-0.0045, 0.0006)]), 0.011)
        v = place(v, np.array([-1.842, 0.0085 * math.cos(a), 0.0085 * math.sin(a)]),
                  np.array([0.0, math.cos(a), math.sin(a)]), np.array([math.cos(0.6), -math.sin(0.6) * math.sin(a),
                                                                       math.sin(0.6) * math.cos(a)]))
        swirl_vanes.append(v)
    one_cup = MeshData.concat([cup, MeshData.concat(swirl_vanes)]).transformed(translate(0, R_DOME, 0))
    part(node("COMB", "Swirlers"), ring(one_cup, NOZ), sta, mats["nickel"], coll, px, weld=1e-7)
    cowl_o = fillet([(-1.856, R_OUT + 0.004), (-1.826, 0.433), (-1.818, 0.426), (-1.822, 0.424),
                     (-1.830, 0.430), (-1.856, R_OUT + 0.0015)], 0.002, 3)
    cowl_i = fillet([(-1.856, R_IN - 0.004), (-1.826, 0.350), (-1.818, 0.357), (-1.822, 0.359),
                     (-1.830, 0.353), (-1.856, R_IN - 0.0015)], 0.002, 3)
    part(node("COMB", "Cowls"), MeshData.concat([revolve(cowl_o, 240), revolve(cowl_i, 200)]), sta, mats["nickel"],
         coll, px)

    # TBC heat-shield segments on the aft face of the dome.
    seg = revolve(fillet([(-1.8665, R_IN + 0.004), (-1.8665, R_OUT - 0.004), (-1.8725, R_OUT - 0.004),
                          (-1.8725, R_IN + 0.004)], 0.0010, 2), 10, -TAU / NOZ / 2 + 0.006, TAU / NOZ / 2 - 0.006,
                  tile=TILE["tbc"])
    shields = part(node("COMB", "HeatShields"), ring(seg, NOZ), sta, mats["tbc"], coll, px)
    boolean_difference(shields, ring(revolve([(-1.86, 0.0), (-1.86, 0.0240), (-1.88, 0.0240), (-1.88, 0.0)], 40,
                                             closed=False).transformed(translate(0, R_DOME, 0)), NOZ), px)

    # Fuel nozzles: mounting flange on the case boss, bent stem into the swirler.
    flange = extrude(stadium(0.060, 0.026), 0.006)
    fit = MeshData.concat([about_z(revolve(fillet([(0.0, 0.0), (0.0, 0.009), (0.020, 0.009), (0.022, 0.006),
                                                   (0.032, 0.006), (0.032, 0.0)], 0.001, 2, closed=False), 20,
                                           closed=False)),
                           hex_bolt(0.016, 0.008, washer=False, stud=0).transformed(translate(0, 0, 0.020))])
    noz = []
    for k in range(NOZ):
        a = TAU * k / NOZ
        radial = np.array([0.0, math.cos(a), math.sin(a)])
        tang = np.array([0.0, -math.sin(a), math.cos(a)])
        x0 = -1.800
        path = smooth_path([np.array([x0, 0, 0]) + 0.552 * radial, np.array([x0, 0, 0]) + 0.415 * radial,
                            np.array([-1.832, 0, 0]) + R_DOME * radial], 0.03)
        noz += [tube(path, 0.0085, 18),
                place(flange, np.array([x0, 0, 0]) + 0.5455 * radial, radial, tang),
                place(fit, np.array([x0, 0, 0]) + 0.5515 * radial, radial, tang)]
        for s in (-0.0195, 0.0195):
            noz.append(place(hex_bolt(0.008, 0.005), np.array([x0, 0, 0]) + 0.5515 * radial + s * tang, radial, tang))
    noz_ob = part(node("COMB", "FuelNozzles"), MeshData.concat(noz), sta, mats["nickel"], coll, px, weld=1e-7)

    # Diffuser walls and struts (station 3 region).
    dif_o = fillet([(-1.752, 0.3850), (-1.826, 0.4220), (-1.826, 0.4250), (-1.752, 0.3880)], 0.0006, 2)
    dif_i = fillet([(-1.752, 0.3550), (-1.826, 0.3340), (-1.826, 0.3310), (-1.752, 0.3520)], 0.0006, 2)
    struts = ring(extrude(stadium(0.050, 0.008), 0.034).transformed(
        np.array([[0, 0, -1, -1.790], [0, 1, 0, 0], [1, 0, 0, 0.0], [0, 0, 0, 1]], float) @
        np.array([[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0], [0, 0, 0, 1]], float)), 12)
    part(node("COMB", "Diffuser"), MeshData.concat([revolve(dif_o, 200), revolve(dif_i, 200)]), sta,
         mats["nickel"], coll, px)
    part(node("COMB", "DiffuserStruts"), struts.transformed(translate(0, 0, 0)), sta, mats["nickel"], coll, px)

    # Cases, flanges, bosses, bolts and igniters.
    oc = fillet([(-1.760, 0.5350), (-2.270, 0.5350), (-2.270, 0.5800), (-2.262, 0.5800), (-2.262, 0.5450),
                 (-1.822, 0.5450), (-1.822, 0.5520), (-1.778, 0.5520), (-1.778, 0.5450), (-1.768, 0.5450),
                 (-1.768, 0.5800), (-1.760, 0.5800)], 0.0015, 2)
    case_ob = part(node("COMB", "OuterCase"), revolve(oc, 288, tile=TILE["nickel"]), sta, mats["nickel"], coll, px)
    ic = fillet([(-1.80, 0.280), (-2.26, 0.280), (-2.26, 0.288), (-1.80, 0.288)], 0.001, 2)
    part(node("COMB", "InnerCase"), revolve(ic, 160, tile=TILE["nickel"]), sta, mats["nickel"], coll, px)
    fb = hex_bolt(0.0105, 0.0065)
    bolts = part(node("COMB", "CaseBolts"), MeshData.concat([
        bolt_ring(fb, 60, -1.760, 0.563, "fwd"), bolt_ring(fb, 60, -2.270, 0.563, "aft", phase=0.02)]),
        sta, mats["fastener"], coll, px, weld=1e-7)
    ign = []
    for a in (math.radians(50), math.radians(130)):
        radial = np.array([0.0, math.cos(a), math.sin(a)])
        tang = np.array([0.0, -math.sin(a), math.cos(a)])
        base = np.array([-1.905, 0, 0]) + 0.545 * radial
        ign += [tube([base - 0.10 * radial, base + 0.045 * radial], 0.0075, 18),
                place(hex_bolt(0.020, 0.010, washer=True, stud=0), base + 0.012 * radial, radial, tang),
                place(about_z(revolve([(0.0, 0.0), (0.0, 0.016), (0.008, 0.016), (0.008, 0.0)], 24, closed=False)),
                      base, radial, tang)]
    ign_ob = part(node("COMB", "Igniters"), MeshData.concat(ign), sta, mats["nickel"], coll, px, weld=1e-7)

    # Illustrative sensor hotspots at station 3 (HPC exit / diffuser), stored in
    # module-local coordinates so they follow the module (amendment §7, review 5.2).
    for sensor, symbol, a in (("sensor_3", "T30", math.radians(70)), ("sensor_11", "Ps30", math.radians(110))):
        hot = empty(node("HOT", sensor.upper()), mod, (-1.788 - px, 0.405 * math.cos(a), 0.405 * math.sin(a)), coll,
                    "SPHERE", 0.012)
        hot["ag_kind"] = "hotspot"
        hot["ag_sensor"] = sensor
        hot["ag_station"] = "3"
        hot["ag_mapping_status"] = "conditional"
        hot["ag_assumed_symbol"] = symbol
        hot["ag_note"] = "Illustrative location; assumes dataset columns follow Saxena et al. (2008) Table 2 order"

    ctx.cutaways["comb"] = add_cutaway("comb", [case_ob, noz_ob, ign_ob], (-1.7695, -2.2605), (0.50, 0.62),
                                       (math.radians(112), math.radians(184)), sta, px)
    # Second, narrower step through the outer liner so the dome, swirlers and
    # heat shields read inside the annulus (museum-style stepped cutaway).
    ctx.cutaways["comb_liner"] = add_cutaway("comb_liner", [outer, collars], (-1.872, -2.30), (0.436, 0.47),
                                             (math.radians(124), math.radians(172)), sta, px)
    return mod
