"""Render look-development shots from the built .blend (Cycles CPU + OIDN).

  blender -b studio/assets/build/aeroguard_lookdev.blend --python studio/assets/blender/render_lookdev.py -- \
      --shots fan_front,fan_34 --rigs nocturne --scale 100 --samples 128 --tag final

Per shot: camera, visible collections, render-only cutaways, rig aligned and
scaled to the subject, resolution. Writes PNGs plus timing JSON to
studio/.artifacts/renders/<tag>/ (ignored). --scale is a resolution percentage
(previews only; previews are never presented as final).
"""
from __future__ import annotations

import argparse
import json
import pathlib
import sys
import time

import bpy

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

from ag_engine import cameras, lighting  # noqa: E402
from ag_engine.conventions import STUDIO_ROOT, safe_out  # noqa: E402

COLLS = {"FAN": "AG_FAN", "HPC": "AG_HPC", "COMB": "AG_COMB", "STUDY": "STUDY"}


def args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--shots", default=",".join(cameras.SHOTS))
    p.add_argument("--rigs", default="nocturne")
    p.add_argument("--scale", type=int, default=100)
    p.add_argument("--samples", type=int, default=128)
    p.add_argument("--tag", default="preview")
    p.add_argument("--override", default="", help="JSON {shot: {loc, target, lens, shift}} for framing iteration")
    return p.parse_args(argv)


def setup_shot(sid, rig, scale, samples):
    s = cameras.SHOTS[sid]
    sc = bpy.context.scene
    for key, cname in COLLS.items():
        c = bpy.data.collections.get(cname)
        if c is not None:
            c.hide_render = key not in s["show"]
    floor = bpy.data.objects["LOOKDEV_Floor"]
    floor.hide_render = not s.get("floor", False)
    wanted = {"CUTAWAY_" + c for c in s.get("cutaways", ())}
    for ob in bpy.data.objects:
        for m in ob.modifiers:
            if m.name.startswith("CUTAWAY_"):
                m.show_render = m.name in wanted
    rigs = {n: bpy.data.collections["RIG_" + n] for n in lighting.RIGS}
    # Rig anchor defaults to the camera target; shots inside a case (fan macro)
    # anchor the rig to the module so the lights are not occluded by the case.
    lighting.activate(rig, rigs, bpy.data.objects["RIG_ROOT"], s.get("rig_target", s["target"]),
                      s.get("rig_azimuth", cameras.azimuth(s)), s["rig_scale"], s.get("rig_gain", 1.0))
    cam = bpy.data.objects["CAM_" + sid]
    from mathutils import Vector
    cam.location = s["loc"]
    cam.rotation_euler = (Vector(s["target"]) - Vector(s["loc"])).to_track_quat("-Z", "Y").to_euler()
    if "ortho" in s:
        cam.data.ortho_scale = s["ortho"]
    else:
        cam.data.lens = s["lens"]
    cam.data.shift_x, cam.data.shift_y = s.get("shift", (0.0, 0.0))
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = s["res"]
    sc.render.resolution_percentage = scale
    sc.cycles.samples = samples


def main():
    a = args()
    if a.override:
        for sid, upd in json.loads(a.override).items():
            cameras.SHOTS[sid].update(upd)
    out_dir = STUDIO_ROOT / ".artifacts" / "renders" / a.tag
    log_path = safe_out(out_dir / "render-log.json")
    log = json.loads(log_path.read_text(encoding="utf-8")) if log_path.exists() else {}
    bpy.context.scene.render.threads_mode = "AUTO"
    for sid in a.shots.split(","):
        for rig in a.rigs.split(","):
            setup_shot(sid, rig, a.scale, a.samples)
            path = safe_out(out_dir / f"{sid}__{rig}.png")
            bpy.context.scene.render.filepath = str(path)
            t = time.perf_counter()
            bpy.ops.render.render(write_still=True)
            dt = round(time.perf_counter() - t, 1)
            sc = bpy.context.scene
            log[f"{sid}__{rig}"] = {
                "file": path.name, "seconds": dt, "samples": a.samples, "denoiser": sc.cycles.denoiser,
                "resolution": [sc.render.resolution_x * a.scale // 100, sc.render.resolution_y * a.scale // 100],
                "device": sc.cycles.device, "view_transform": sc.view_settings.view_transform,
                "blender": bpy.app.version_string, "renderedAt": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
            }
            log_path.write_text(json.dumps(log, indent=2), encoding="utf-8")
            print(f"RENDERED {sid} {rig} {dt}s", flush=True)


if __name__ == "__main__":
    main()
