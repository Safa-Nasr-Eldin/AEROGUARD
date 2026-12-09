"""Boolean operations.

boolean_difference(): exact boolean baked into the mesh data (deterministic,
exports cleanly). add_cutaway(): a render-only cutaway; the modifier is
disabled in the viewport (so the glTF exporter never applies it) and enabled
per shot by the render script. Export strips every CUTAWAY_* modifier anyway.
"""
from __future__ import annotations

import math

import bpy

from .meshutil import revolve, to_mesh, translate


def _cutter_object(name, md, parent, pivot_x):
    me = to_mesh(name, md.transformed(translate(-pivot_x)), weld=1e-7, smooth=False)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.parent = parent
    ob.hide_render = True
    ob.display_type = "WIRE"
    return ob


def boolean_difference(target, cutter_md, pivot_x=0.0, sharp_deg=50.0):
    cut = _cutter_object(target.name + "_cutter", cutter_md, target.parent, pivot_x)
    mod = target.modifiers.new("bake_difference", "BOOLEAN")
    mod.operation, mod.solver, mod.object = "DIFFERENCE", "EXACT", cut
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    new = bpy.data.meshes.new_from_object(target.evaluated_get(deps))
    old = target.data
    target.modifiers.remove(mod)
    target.data = new
    name = old.name
    bpy.data.meshes.remove(old)
    new.name = name
    # Faces from the cutter arrive flat-shaded: re-smooth, keeping crisp hole rims.
    new.shade_smooth()
    new.set_sharp_from_angle(angle=math.radians(sharp_deg))
    cme = cut.data
    bpy.data.objects.remove(cut)
    bpy.data.meshes.remove(cme)
    return target


def add_cutaway(name, targets, x_range, r_range, theta_range, parent, pivot_x):
    """Wedge cutter (render-only) applied to targets as CUTAWAY_<name> modifiers."""
    (x0, x1), (r0, r1), (t0, t1) = x_range, r_range, theta_range
    wedge = revolve([(x0, r0), (x1, r0), (x1, r1), (x0, r1)], 48, t0, t1)
    cut = _cutter_object("CUTAWAY_" + name, wedge, parent, pivot_x)
    cut["ag_render_only"] = True
    section = bpy.data.materials.get("LOOKDEV_SectionRed")
    if section is not None:  # cut faces take the cutter's red section paint
        cut.data.materials.append(section)
    for ob in targets:
        mod = ob.modifiers.new("CUTAWAY_" + name, "BOOLEAN")
        mod.operation, mod.solver, mod.object = "DIFFERENCE", "EXACT", cut
        mod.material_mode = "TRANSFER"
        mod.show_viewport = False
        mod.show_render = False
    return cut
