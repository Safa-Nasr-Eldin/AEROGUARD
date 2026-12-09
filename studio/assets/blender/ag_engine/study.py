"""Complete-engine silhouette STUDY (render-only proxies, never production).

Nacelle, core cowl, core nozzle and plug built as simple revolves from the
flowpath study lines, so the fan module can be judged inside a credible
overall silhouette. Everything is named STUDY_* and excluded from the
production export; framing sheets label these renders "STUDY".
"""
from __future__ import annotations

import numpy as np

from . import flowpath as fp
from .materials import TILE
from .meshutil import empty, fillet, part, revolve


def spline(points, per_seg=6):
    """Centripetal Catmull-Rom resample of a profile polyline.

    The flowpath study lines have only ~10 vertices; revolved as-is, each
    segment is a conical band and smooth shading shows axial stripes. Resampling
    to a C1 curve through the same points removes the banding without moving
    any defining point.
    """
    P = np.asarray(points, float)
    P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1:i + 3]
        t0 = 0.0
        t1 = t0 + np.linalg.norm(p1 - p0) ** 0.5
        t2 = t1 + np.linalg.norm(p2 - p1) ** 0.5
        t3 = t2 + np.linalg.norm(p3 - p2) ** 0.5
        for t in np.linspace(t1, t2, per_seg, endpoint=False):
            a1 = (t1 - t) / (t1 - t0) * p0 + (t - t0) / (t1 - t0) * p1
            a2 = (t2 - t) / (t2 - t1) * p1 + (t - t1) / (t2 - t1) * p2
            a3 = (t3 - t) / (t3 - t2) * p2 + (t - t2) / (t3 - t2) * p3
            b1 = (t2 - t) / (t2 - t0) * a1 + (t - t0) / (t2 - t0) * a2
            b2 = (t3 - t) / (t3 - t1) * a2 + (t - t1) / (t3 - t1) * a3
            out.append(tuple((t2 - t) / (t2 - t1) * b1 + (t - t1) / (t2 - t1) * b2))
    out.append(tuple(P[-2]))
    return out


def build(ctx):
    mats, coll = ctx.mats, ctx.coll("STUDY")
    root = empty("STUDY_ROOT", None, (0, 0, 0), coll, "PLAIN_AXES", 0.2)
    root["ag_kind"] = "study"
    root["ag_note"] = "Silhouette study only: not a production asset"

    # Nacelle: outer line front->rear, then the inner wall back to the lip.
    # The inner wall steps out around the fan case (x 0.215 .. -0.83).
    inner_rear = [(-2.02, 0.928), (-1.90, 0.935), (-1.40, 0.955), (-0.83, 0.978), (-0.83, 1.080),
                  (0.215, 1.080), (0.215, 0.980), (0.55, 0.965), (0.78, 0.935), (0.84, 0.950)]
    prof = spline(fp.NACELLE_OUTER) + inner_rear
    part("STUDY_Nacelle", revolve(fillet(prof, 0.008, 1), 192, tile=TILE["paint"]), root, mats["paint_light"],
         coll, sharp_deg=35)

    # Core cowl and core nozzle sleeve.
    outer = spline(fp.CORE_COWL)
    cc = outer + [(x, r - 0.018) for x, r in outer[::-1]]
    part("STUDY_CoreCowl", revolve(fillet(cc, 0.004, 1), 160, tile=TILE["paint"]), root, mats["paint_light"],
         coll, sharp_deg=35)
    sleeve = [(-2.94, 0.468), (-3.03, 0.470), (-3.03, 0.486), (-2.94, 0.492)]
    part("STUDY_CoreNozzle", revolve(fillet(sleeve, 0.002, 2), 160, tile=TILE["nickel"]), root, mats["nickel"],
         coll)

    # Exhaust plug (closed to the axis).
    plug = spline(fp.PLUG) + [(-3.665, 0.0)]
    plug = [(-3.0, 0.0)] + plug
    part("STUDY_Plug", revolve(fillet(plug, 0.01, 3, closed=False), 128, closed=False, tile=TILE["nickel"]), root,
         mats["nickel"], coll, weld=1e-6)

    # Dark core so the bypass duct reads as depth, not as a hole to the backdrop.
    core = [(-0.90, 0.0), (-0.90, 0.56), (-3.0, 0.465), (-3.0, 0.0)]
    part("STUDY_CoreVoid", revolve(core, 64, closed=False), root, mats["void"], coll, weld=1e-6)
    return root
