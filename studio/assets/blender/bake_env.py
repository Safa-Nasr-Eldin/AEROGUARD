"""Bake the look-dev lighting rigs into equirectangular HDR environments.

  blender -b studio/assets/build/aeroguard_lookdev.blend --python studio/assets/blender/bake_env.py

An original environment (no downloaded HDRI): the rig's area lights are made
camera-visible and seen from the fan centre by a panoramic camera with all
geometry hidden. The browser bench uses it as scene.environment (PMREM), so
reflections follow the same rig as the Cycles renders. The Nocturne bake omits
N_Key: the browser carries that light as a shadowing DirectionalLight calibrated
by calibrate_key.py, so it is never counted twice. The neutral control bake keeps
all its lights (the browser turns its key off for it). The .blend is not saved.
"""
from __future__ import annotations

import pathlib
import sys

import bpy

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

from ag_engine import cameras, lighting  # noqa: E402
from ag_engine.conventions import STUDIO_ROOT, safe_out  # noqa: E402


def main():
    sc = bpy.context.scene
    for c in bpy.data.collections:  # LOOKDEV stays visible: it parents the RIG_* collections
        if not c.name.startswith(("RIG_", "LOOKDEV")):
            c.hide_render = True
    bpy.data.objects["LOOKDEV_Floor"].hide_render = True
    for ob in sc.collection.objects:
        ob.hide_render = ob.type == "MESH"
    rigs = {n: bpy.data.collections["RIG_" + n] for n in lighting.RIGS}
    cam_data = bpy.data.cameras.new("ENV_CAM")
    cam_data.type = "PANO"
    cam_data.panorama_type = "EQUIRECTANGULAR"
    cam = bpy.data.objects.new("ENV_CAM", cam_data)
    sc.collection.objects.link(cam)
    # Equirect centre = Blender +X = glTF +X, which is the centre of three.js's equirect mapping.
    cam.rotation_euler = (1.5707963, 0.0, -1.5707963)
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 1024, 512, 100
    sc.cycles.samples = 64
    sc.render.image_settings.file_format = "HDR"
    shot = cameras.SHOTS["fan_34"]
    for name in ("nocturne", "neutral"):
        lighting.activate(name, rigs, bpy.data.objects["RIG_ROOT"], (0.05, 0.0, 0.0), cameras.azimuth(shot), 1.0)
        for ob in rigs[name].objects:
            ob.visible_camera = True
            ob.hide_render = ob.name == "N_Key"
        # Reflections in Cycles see the world at its lighting strength, not the backdrop value.
        sc.world.node_tree.nodes["AG_Cam"].inputs["Strength"].default_value = lighting.WORLD[name][1]
        cam.location = (0.05, 0.0, 0.0)
        path = safe_out(STUDIO_ROOT / "bench" / "public" / "lookdev" / f"env_{name}.hdr")
        sc.render.filepath = str(path)
        bpy.ops.render.render(write_still=True)
        print("ENV", name, path)
    az = cameras.azimuth(shot)
    meta = {"bakeAzimuthRad": az, "bakeTarget": [0.05, 0.0, 0.0], "rigScale": 1.0,
            "omitted": {"nocturne": ["N_Key"], "neutral": []},
            "equirectCentre": "+X", "resolution": [1024, 512], "samples": 64}
    safe_out(STUDIO_ROOT / "bench" / "public" / "lookdev" / "env_meta.json").write_text(
        __import__("json").dumps(meta, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
