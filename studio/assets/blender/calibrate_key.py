"""Measure the Nocturne key's irradiance for the browser's DirectionalLight.

  blender -b studio/assets/build/aeroguard_lookdev.blend --python studio/assets/blender/calibrate_key.py

Renders a white Lambert card at the rig target, facing N_Key, lit by N_Key
alone (world black, Standard view, no geometry). For a card facing the light,
Cycles pixel v = albedo * E / pi, and three.js gives albedo * I / pi for a
DirectionalLight of intensity I. So I = pi * v / albedo, independent of the
rig scale (positions, sizes and power scale together). Writes the result to
studio/assets/build/key_calibration.json. The .blend is not saved.
"""
from __future__ import annotations

import json
import math
import pathlib
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

from ag_engine import cameras, lighting  # noqa: E402
from ag_engine.conventions import STUDIO_ROOT, safe_out  # noqa: E402

ALBEDO = 0.8


def main():
    sc = bpy.context.scene
    rigs = {n: bpy.data.collections["RIG_" + n] for n in lighting.RIGS}
    target = (0.05, 0.0, 0.0)
    lighting.activate("nocturne", rigs, bpy.data.objects["RIG_ROOT"], target, cameras.azimuth(cameras.SHOTS["fan_34"]), 1.0)
    for ob in bpy.data.objects:
        if ob.type == "MESH":
            ob.hide_render = True
        if ob.type == "LIGHT" and ob.name != "N_Key":
            ob.hide_render = True
    for n in ("AG_Lit", "AG_Cam"):
        sc.world.node_tree.nodes[n].inputs["Strength"].default_value = 0.0
    bpy.context.view_layer.update()
    key = bpy.data.objects["N_Key"].matrix_world.translation.copy()
    d = (key - Vector(target)).normalized()

    bpy.ops.mesh.primitive_plane_add(size=0.02, location=target)
    card = bpy.context.active_object
    card.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    mat = bpy.data.materials.new("CAL_White")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (ALBEDO, ALBEDO, ALBEDO, 1)
    bsdf.inputs["Roughness"].default_value = 1.0
    bsdf.inputs["Specular IOR Level"].default_value = 0.0
    card.data.materials.append(mat)

    cam_d = bpy.data.cameras.new("CAL_CAM")
    cam_d.type = "ORTHO"
    cam_d.ortho_scale = 0.005
    cam = bpy.data.objects.new("CAL_CAM", cam_d)
    sc.collection.objects.link(cam)
    cam.location = Vector(target) + d * 0.5
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    sc.camera = cam
    sc.render.resolution_x = sc.render.resolution_y = 16
    sc.render.resolution_percentage = 100
    sc.cycles.samples = 256
    sc.cycles.use_denoising = False
    sc.view_settings.view_transform = "Standard"
    sc.render.image_settings.file_format = "OPEN_EXR"
    tmp = safe_out(STUDIO_ROOT / "assets" / "build" / "key_calibration.exr")
    sc.render.filepath = str(tmp)
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(str(tmp))
    px = np.array(img.pixels[:]).reshape(-1, 4)[:, :3]
    v = px.mean(axis=0)
    intensity = (math.pi * v / ALBEDO).tolist()
    lum = float(0.2126 * intensity[0] + 0.7152 * intensity[1] + 0.0722 * intensity[2])
    out = {"light": "N_Key", "basePowerW": bpy.data.objects["N_Key"]["ag_base_power"], "albedo": ALBEDO,
           "pixelLinear": v.tolist(), "directionalIntensityRGB": intensity, "directionalIntensityLuminance": lum,
           "method": "white Lambert card facing N_Key, N_Key only, Standard view; I = pi * v / albedo"}
    path = safe_out(STUDIO_ROOT / "assets" / "build" / "key_calibration.json")
    path.write_text(json.dumps(out, indent=2), encoding="utf-8")
    print("KEYCAL", json.dumps(out))


if __name__ == "__main__":
    main()
