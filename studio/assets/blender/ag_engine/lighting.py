"""Three look-development lighting rigs (render-only, never exported).

Rigs live under one RIG_ROOT empty whose local frame is: camera looks along
+Y, Z up. The render script aligns RIG_ROOT with each shot (location = shot
target, rotation = camera azimuth) and scales it to the subject size, so the
same rig keeps its intent on a 2 m fan and on a 0.1 m blade root.

  nocturne  Hangar Nocturne: raking cool-white key from upper camera-left,
            long overhead reflection strips, low Petrol Teal bounce, soft rim.
  rim       Low-key, rim-dominant: two strong back rims, faint key.
  neutral   Technical control: soft even three-point light, neutral grey world.

Palette: ocean #182B30, teal #164346, titanium #D8D7D2 (environment only).
"""
from __future__ import annotations

import math

import bpy

from .materials import _hex

RIGS = ("nocturne", "rim", "neutral")
KEY_LOCAL = (-3.2, -1.2, 2.6)  # Nocturne key, rig-local (exported for the browser key light)
WORLD = {  # world colour (sRGB hex) and strength per rig
    "nocturne": ("#182B30", 0.18),
    "rim": ("#0F1D21", 0.08),
    "neutral": ("#6E7272", 0.55),
}


def _area(name, coll, parent, loc, power, size, color="#D8D7D2", shape="RECTANGLE", size_y=None, aim=(0, 0, 0),
          spread=None, camera_visible=False):
    data = bpy.data.lights.new(name, "AREA")
    data.energy = power
    data.shape = shape
    data.size = size
    if size_y is not None:
        data.size_y = size_y
    data.color = _hex(color)
    if spread is not None:
        data.spread = spread
    ob = bpy.data.objects.new(name, data)
    coll.objects.link(ob)
    ob.parent = parent
    ob.location = loc
    ob.visible_camera = camera_visible
    # aim the light's -Z at `aim`
    d = [a - b for a, b in zip(aim, loc)]
    from mathutils import Vector
    ob.rotation_euler = Vector(d).to_track_quat("-Z", "Y").to_euler()
    ob["ag_render_only"] = True
    ob["ag_base_power"] = power
    ob["ag_base_size"] = size
    if size_y is not None:
        ob["ag_base_size_y"] = size_y
    return ob


def build(scene_coll):
    root = bpy.data.objects.new("RIG_ROOT", None)
    scene_coll.objects.link(root)
    root["ag_render_only"] = True
    rigs = {}
    for name in RIGS:
        c = bpy.data.collections.new("RIG_" + name)
        scene_coll.children.link(c)
        rigs[name] = c

    c = rigs["nocturne"]
    _area("N_Key", c, root, KEY_LOCAL, 740, 1.6, "#E4E6E6", size_y=3.2)
    _area("N_StripA", c, root, (-0.6, 0.4, 3.4), 200, 5.0, "#D8D7D2", size_y=0.18, spread=math.radians(60))
    _area("N_StripB", c, root, (0.9, 0.9, 3.2), 120, 5.0, "#D8D7D2", size_y=0.12, spread=math.radians(60))
    _area("N_Bounce", c, root, (2.6, -1.8, -1.4), 55, 3.0, "#7F9899")
    _area("N_Rim", c, root, (2.8, 3.6, 1.2), 420, 1.2, "#C7D3D4", size_y=2.4)

    c = rigs["rim"]
    _area("R_RimL", c, root, (-3.0, 3.4, 1.0), 1100, 0.8, "#D8D7D2", size_y=3.0)
    _area("R_RimR", c, root, (3.0, 3.2, 0.6), 900, 0.8, "#C7D3D4", size_y=3.0)
    _area("R_Top", c, root, (0.0, 1.0, 3.6), 140, 4.0, "#D8D7D2", size_y=0.25, spread=math.radians(50))
    _area("R_Key", c, root, (-2.4, -2.6, 1.6), 90, 1.0, "#D8D7D2")

    c = rigs["neutral"]
    _area("T_Key", c, root, (-2.8, -2.8, 2.4), 650, 3.0, "#FFFFFF")
    _area("T_Fill", c, root, (3.2, -2.4, 0.8), 320, 3.5, "#FFFFFF")
    _area("T_Back", c, root, (0.5, 3.5, 2.8), 300, 2.5, "#FFFFFF")
    return root, rigs


def set_world(name):
    world = bpy.context.scene.world or bpy.data.worlds.new("LOOKDEV_World")
    bpy.context.scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    hexc, strength = WORLD[name]
    # Camera rays see the backdrop colour at full value; lighting uses `strength`.
    if "AG_Mix" not in nt.nodes:
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputWorld")
        lit = nt.nodes.new("ShaderNodeBackground"); lit.name = "AG_Lit"
        cam = nt.nodes.new("ShaderNodeBackground"); cam.name = "AG_Cam"
        lp = nt.nodes.new("ShaderNodeLightPath")
        mix = nt.nodes.new("ShaderNodeMixShader"); mix.name = "AG_Mix"
        nt.links.new(lp.outputs["Is Camera Ray"], mix.inputs[0])
        nt.links.new(lit.outputs[0], mix.inputs[1])
        nt.links.new(cam.outputs[0], mix.inputs[2])
        nt.links.new(mix.outputs[0], out.inputs["Surface"])
    col = (*_hex(hexc), 1.0)
    nt.nodes["AG_Lit"].inputs["Color"].default_value = col
    nt.nodes["AG_Lit"].inputs["Strength"].default_value = strength
    nt.nodes["AG_Cam"].inputs["Color"].default_value = col
    nt.nodes["AG_Cam"].inputs["Strength"].default_value = 1.0


def activate(name, rigs, root, target, azimuth, scale, gain=1.0):
    """Enable one rig, align RIG_ROOT to the shot and scale light power by scale^2."""
    for n, c in rigs.items():
        c.hide_render = n != name
        c.hide_viewport = n != name
    root.location = target
    root.rotation_euler = (0.0, 0.0, azimuth)
    root.scale = (scale, scale, scale)
    # Positions and emitter sizes follow RIG_ROOT's scale; total power must grow
    # with distance^2 to keep the same irradiance on the subject.
    for ob in rigs[name].objects:
        ob.data.energy = ob["ag_base_power"] * scale * scale * gain
    set_world(name)
