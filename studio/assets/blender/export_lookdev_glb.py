"""Export the Phase 1A look-dev subset to GLB + manifest for the browser bench.

  blender -b studio/assets/build/aeroguard_lookdev.blend --python studio/assets/blender/export_lookdev_glb.py

Strips every render-only item (LOOKDEV_*, CUTAWAY_* objects and modifiers,
rigs, cameras, STUDY_* for the engine file), keeps semantic empties and their
extras, exports Y-up (Blender (x, y, z) -> glTF (x, z, -y)), and writes
aeroguard-lookdev.manifest.json with glTF-space TRS, parent-local hotspots
and camera presets. Output: studio/bench/public/lookdev/ (ignored). The
.blend on disk is never saved over.
"""
from __future__ import annotations

import hashlib
import json
import math
import pathlib
import sys

import bpy

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

from ag_engine import cameras, lighting  # noqa: E402
from ag_engine.conventions import STUDIO_ROOT, blender_quat_to_gltf, blender_to_gltf, safe_out  # noqa: E402

OUT = STUDIO_ROOT / "bench" / "public" / "lookdev"
HERE = pathlib.Path(__file__).resolve().parent


def sha(path):
    return hashlib.sha256(pathlib.Path(path).read_bytes()).hexdigest()


def strip_render_only():
    for ob in list(bpy.data.objects):
        for m in list(ob.modifiers):
            if m.name.startswith("CUTAWAY_"):
                ob.modifiers.remove(m)
    for ob in list(bpy.data.objects):
        if ob.name.startswith(("CUTAWAY_", "LOOKDEV_", "RIG_", "CAM_")) or ob.type in {"LIGHT", "CAMERA"}                 or ob.get("ag_render_only") or ob.name == "STUDY_CoreVoid":
            bpy.data.objects.remove(ob)


def descendants(root):
    out = [root]
    for ch in root.children:
        out += descendants(ch)
    return out


def export(objs, path):
    bpy.ops.object.select_all(action="DESELECT")
    for ob in objs:
        ob.hide_set(False)
        ob.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(path), export_format="GLB", use_selection=True, export_yup=True, export_extras=True,
        export_apply=False, export_tangents=True, export_normals=True, export_texcoords=True,
        export_materials="EXPORT", export_image_format="WEBP", export_image_quality=100, export_cameras=False,
        export_lights=False, export_attributes=False, export_hierarchy_flatten_objs=False,
    )


def trs(ob):
    loc, rot, scl = ob.matrix_local.decompose()
    return {"t": [round(v, 6) for v in blender_to_gltf(tuple(loc))],
            "r": [round(v, 6) for v in blender_quat_to_gltf(tuple(rot))],
            "s": [round(v, 6) for v in (scl.x, scl.z, scl.y)]}


def props(ob):
    return {k: (list(v) if hasattr(v, "__len__") and not isinstance(v, str) else v) for k, v in ob.items()}


def camera_presets():
    out = []
    for sid, s in cameras.SHOTS.items():
        if not s.get("preset"):
            continue
        w, h = s["res"]
        aspect = w / h
        # Key light position from the same rig geometry (Nocturne key), for the browser's shadowing light.
        az, sc = s.get("rig_azimuth", cameras.azimuth(s)), s["rig_scale"]
        kx, ky, kz = lighting.KEY_LOCAL
        rt = s.get("rig_target", s["target"])
        key = (rt[0] + sc * (kx * math.cos(az) - ky * math.sin(az)), rt[1] + sc * (kx * math.sin(az) + ky * math.cos(az)),
               rt[2] + sc * kz)
        entry = {"id": sid, "position": [round(v, 5) for v in blender_to_gltf(s["loc"])],
                 "keyLight": [round(v, 5) for v in blender_to_gltf(key)],
                 "target": [round(v, 5) for v in blender_to_gltf(s["target"])], "up": [0, 1, 0],
                 "aspect": round(aspect, 5), "shift": list(s.get("shift", (0.0, 0.0))),
                 "show": list(s["show"]), "floor": bool(s.get("floor", False)),
                 # Rig yaw about the engine's vertical (Blender Rz == glTF Ry) and power gain.
                 "rigAzimuthRad": round(az, 6), "rigGain": s.get("rig_gain", 1.0)}
        # Cameras use sensor_fit HORIZONTAL: Blender fixes the horizontal FOV and applies
        # shift as a fraction of the image width.
        if "ortho" in s:
            dist = math.dist(s["loc"], s["target"])
            fov_x = 2 * math.atan(s["ortho"] / 2 / dist)  # perspective stand-in with equal width at the target
            entry.update(ortho=True, orthoWidth=s["ortho"], orthoDistance=round(dist, 5))
        else:
            fov_x = 2 * math.atan(18.0 / s["lens"])
        entry["fovXDeg"] = round(math.degrees(fov_x), 5)
        entry["fovYDeg"] = round(math.degrees(2 * math.atan(math.tan(fov_x / 2) / aspect)), 5)
        out.append(entry)
    return out


def main():
    strip_render_only()
    engine = bpy.data.objects["AG_ENGINE"]
    study = bpy.data.objects["STUDY_ROOT"]
    eng_objs = descendants(engine)
    study_objs = descendants(study)
    glb = safe_out(OUT / "aeroguard-lookdev.glb")
    export(eng_objs, glb)
    study_glb = safe_out(OUT / "aeroguard-study.glb")
    export(study_objs, study_glb)
    leaked = sorted({s.material.name for ob in eng_objs + study_objs if ob.type == "MESH"
                     for s in ob.material_slots if s.material and s.material.name.startswith("LOOKDEV_")})
    if leaked:
        raise SystemExit(f"render-only materials in export: {leaked}")

    report = json.loads((STUDIO_ROOT / "assets" / "build" / "build_report.json").read_text(encoding="utf-8"))
    modules = []
    for mod in sorted((o for o in eng_objs if o.name.startswith("AG_MOD_")), key=lambda o: -o.location.x):
        kids = descendants(mod)
        modules.append({
            "id": mod["ag_module"], "node": mod.name, "parent": mod.parent.name, "assembled": trs(mod),
            "rotors": [{"node": o.name, "spool": o.get("ag_spool"), "axis": list(o.get("ag_axis", (1, 0, 0)))}
                       for o in kids if o.name.startswith("AG_ROT_")],
            "stators": [o.name for o in kids if o.name.startswith("AG_STA_")],
            "triangles": report["modules"].get(mod.name, {}).get("triangles"),
            "props": props(mod),
        })
    hotspots = [{"id": o["ag_sensor"], "node": o.name, "parent": o.parent.name,
                 "positionLocal": [round(v, 6) for v in blender_to_gltf(tuple(o.matrix_local.translation))],
                 "station": o["ag_station"], "mappingStatus": o["ag_mapping_status"],
                 "assumedSymbol": o["ag_assumed_symbol"], "note": o["ag_note"]}
                for o in eng_objs if o.name.startswith("AG_HOT_")]
    gen_files = sorted([HERE / "build_lookdev.py", HERE / "export_lookdev_glb.py", HERE / "render_lookdev.py",
                        HERE / "bake_env.py", HERE / "calibrate_key.py",
                        *sorted((HERE / "ag_engine").glob("*.py"))])
    manifest = {
        "schema": 1, "phase": "1A look-development subset (not the production asset)",
        "units": "m", "up": "+Y", "forward": "+X", "engineAxis": "+X",
        "conversion": "Blender (x, y, z) -> glTF (x, z, -y)",
        "source": {"blender": bpy.app.version_string,
                   "generatorFiles": [{"path": str(p.relative_to(STUDIO_ROOT)).replace("\\", "/"), "sha256": sha(p)}
                                      for p in gen_files]},
        "glb": {"lookdev": {"file": glb.name, "bytes": glb.stat().st_size, "sha256": sha(glb)},
                "study": {"file": study_glb.name, "bytes": study_glb.stat().st_size, "sha256": sha(study_glb)}},
        "modules": modules, "hotspots": hotspots, "cameras": camera_presets(),
        "keyCalibration": json.loads((STUDIO_ROOT / "assets" / "build" / "key_calibration.json").read_text(encoding="utf-8")),
        "viewTransform": "Khronos PBR Neutral (three.js NeutralToneMapping)",
        "background": "#182B30",
    }
    mpath = safe_out(OUT / "aeroguard-lookdev.manifest.json")
    mpath.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print("EXPORT OK", glb.stat().st_size, study_glb.stat().st_size, len(modules), "modules", len(hotspots), "hotspots")


if __name__ == "__main__":
    main()
