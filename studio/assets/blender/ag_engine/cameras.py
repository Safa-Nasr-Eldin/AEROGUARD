"""Look-development shots: cameras plus everything a shot needs to render.

Each shot names its visible collections, render-only cutaways, lighting
scale (rig sized to the subject), resolution and whether it is exported as a
browser camera preset. Coordinates are Blender engine space (Z up, axis +X,
intake toward +X). Camera shift places the subject off-centre so the frame
keeps clear negative space for type (framing studies).
"""
from __future__ import annotations

import math

import bpy
from mathutils import Vector

HERO = (2560, 1440)
MACRO = (2048, 2048)
TILE = (768, 768)

# id: dict(loc, target, lens, res, show, cutaways, rig_scale, shift, ortho, floor, preset)
SHOTS = {
    "fan_front": dict(loc=(6.4, 0.0, 0.18), target=(0.05, 0.0, 0.0), lens=42, res=HERO, show=("FAN",),
                      shift=(-0.16, 0.0), rig_scale=1.0, preset=True),
    "fan_34": dict(loc=(3.7, -4.6, -0.55), target=(-0.18, 0.0, -0.05), lens=50, res=HERO, show=("FAN",),
                   shift=(-0.12, 0.0), rig_scale=1.0, floor=True, preset=True),
    "fan_macro": dict(loc=(0.42, 0.78, -0.30), target=(-0.10, 0.30, 0.02), lens=70, res=MACRO, show=("FAN",),
                      rig_target=(0.05, 0.0, 0.0), rig_azimuth=math.pi / 2, rig_scale=1.0, preset=False),
    "hpc_stage": dict(loc=(-0.74, -0.77, 0.985), target=(-1.29, -0.27, 0.22), lens=50, res=HERO, show=("HPC",),
                      cutaways=("hpc",), shift=(-0.12, 0.0), rig_scale=0.45, preset=True),
    "hpc_macro": dict(loc=(-1.00, -0.62, 0.60), target=(-1.262, -0.30, 0.235), lens=85, res=MACRO, show=("HPC",),
                      cutaways=("hpc",), rig_scale=0.25, preset=False),
    "comb_detail": dict(loc=(-2.62, -0.95, 1.22), target=(-1.97, -0.33, 0.21), lens=45, res=HERO, show=("COMB",),
                        cutaways=("comb", "comb_liner"), shift=(-0.10, 0.0), rig_scale=0.5, preset=True),
    "comb_macro": dict(loc=(-1.80, -0.74, 0.10), target=(-1.958, -0.4542, 0.0), lens=85, res=MACRO, show=("COMB",),
                       cutaways=("comb", "comb_liner"), rig_scale=0.15, preset=False),
    "flange_macro": dict(loc=(-1.48, 0.50, 0.78), target=(-1.765, 0.2815, 0.4876), lens=85, res=MACRO,
                         show=("COMB",), rig_scale=0.15, preset=False),
    "side_technical": dict(loc=(-0.15, -9.0, 0.0), target=(-0.15, 0.0, 0.0), ortho=3.9, res=HERO, show=("FAN",),
                           cutaways=("fan_half",), shift=(-0.14, 0.0), rig_scale=1.2, preset=True),
    "study_34": dict(loc=(6.2, -7.4, 0.9), target=(-1.25, 0.0, -0.10), lens=55, res=HERO, show=("FAN", "STUDY"),
                     shift=(-0.10, 0.0), rig_scale=1.4, rig_gain=0.55, floor=True, preset=True),
    "study_side": dict(loc=(-1.40, -12.5, 0.0), target=(-1.40, 0.0, 0.0), lens=70, res=HERO, show=("FAN", "STUDY"),
                       shift=(0.0, 0.06), rig_scale=1.6, rig_gain=0.55, floor=True, preset=False),
    "study_front": dict(loc=(8.2, 0.0, 0.25), target=(0.0, 0.0, 0.0), lens=50, res=HERO, show=("FAN", "STUDY"),
                        shift=(-0.16, 0.0), rig_scale=1.2, rig_gain=0.6, floor=True, preset=False),
    # Material tiles on real parts (6 families), rendered under each rig.
    "mat_titanium": dict(loc=(0.42, 0.78, -0.30), target=(-0.16, 0.50, -0.02), lens=85, res=TILE, show=("FAN",),
                         rig_target=(0.05, 0.0, 0.0), rig_azimuth=math.pi / 2, rig_scale=1.0),
    "mat_steel": dict(loc=(-1.05, -0.55, 0.52), target=(-1.262, -0.29, 0.24), lens=85, res=TILE, show=("HPC",),
                      cutaways=("hpc",), rig_scale=0.2),
    "mat_nickel": dict(loc=(-1.25, 0.80, 1.02), target=(-1.80, 0.28, 0.49), lens=85, res=TILE, show=("COMB",),
                       rig_scale=0.25),
    "mat_tbc": dict(loc=(-2.35, -0.66, 0.40), target=(-1.87, -0.335, 0.195), lens=85, res=TILE, show=("COMB",),
                    cutaways=("comb", "comb_liner"), rig_scale=0.2),
    "mat_composite": dict(loc=(0.25, -0.95, 1.65), target=(-0.38, -0.352, 0.968), lens=85, res=TILE,
                          show=("FAN",), rig_scale=0.3),
    "mat_paint": dict(loc=(1.20, -0.72, 0.50), target=(0.30, -0.12, 0.17), lens=85, res=TILE, show=("FAN",),
                      rig_target=(0.05, 0.0, 0.0), rig_azimuth=math.pi / 2, rig_scale=1.0),
}

MATERIAL_TILES = ("mat_titanium", "mat_steel", "mat_nickel", "mat_tbc", "mat_composite", "mat_paint")


def azimuth(shot):
    """Rotation about Z that turns the rig's local -Y toward the camera."""
    dx = shot["loc"][0] - shot["target"][0]
    dy = shot["loc"][1] - shot["target"][1]
    return math.atan2(dx, -dy)


def build(coll):
    cams = {}
    for sid, s in SHOTS.items():
        data = bpy.data.cameras.new("CAM_" + sid)
        if "ortho" in s:
            data.type = "ORTHO"
            data.ortho_scale = s["ortho"]
        else:
            data.lens = s["lens"]
        data.sensor_fit = "HORIZONTAL"
        data.sensor_width = 36.0
        data.shift_x, data.shift_y = s.get("shift", (0.0, 0.0))
        data.clip_start, data.clip_end = 0.01, 60.0
        ob = bpy.data.objects.new("CAM_" + sid, data)
        coll.objects.link(ob)
        ob.location = s["loc"]
        d = Vector(s["target"]) - Vector(s["loc"])
        ob.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        ob["ag_render_only"] = True
        ob["ag_target"] = list(s["target"])
        cams[sid] = ob
    return cams
