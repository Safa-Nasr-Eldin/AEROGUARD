"""Production engine build + GLB export for the AEROGUARD Studio application.

  blender --factory-startup -b --python studio/assets/blender/build_production.py

Reuses the Phase 1A generators unchanged in geometry (fan, HPC stage 3,
combustor) and completes the engine with ag_engine.core_modules (LPC, HPC
stages 1-2 and 4-9, HPT, LPT, exhaust). Applies AG-1A-01 (finer, weaker nickel
mottle). Writes only beside the Phase 1A outputs, never over them:
  studio/assets/build/production/      .blend, textures, build report (ignored)
  studio/assets/build/production/aeroguard-engine.raw.glb (compressed into
  studio/public/engine/aeroguard-engine.glb by
  scripts/assets/compress-production.mjs)
Render-only items (cutaway cutters and modifiers, study, rigs, cameras) are not built or are stripped.
"""
from __future__ import annotations

import json
import os
import pathlib
import sys
import time

HERE = pathlib.Path(__file__).resolve().parent
STUDIO = HERE.parents[1]
os.environ["AG_BUILD_DIR"] = str(STUDIO / "assets" / "build" / "production")
sys.path.insert(0, str(HERE))

import bpy  # noqa: E402

from ag_engine import combustor, core_modules, fan, hpc, materials, textures  # noqa: E402
from ag_engine.conventions import BUILD_DIR, STUDIO_ROOT, blender_quat_to_gltf, blender_to_gltf, node, safe_out  # noqa: E402

OUT = STUDIO_ROOT / "public" / "engine"


class Ctx:
    def __init__(self, mats, root):
        self.mats, self.root, self.cutaways, self._colls = mats, root, {}, {}

    def coll(self, name):
        if name not in self._colls:
            c = bpy.data.collections.new("AG_" + name)
            bpy.context.scene.collection.children.link(c)
            self._colls[name] = c
        return self._colls[name]


def reset_scene():
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob)
    for coll in list(bpy.data.collections):
        bpy.data.collections.remove(coll)
    for block in (bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras, bpy.data.images):
        for item in list(block):
            block.remove(item)


def tris(ob):
    ob.data.calc_loop_triangles()
    return len(ob.data.loop_triangles)


def trs(ob):
    loc, rot, scl = ob.matrix_local.decompose()
    return {"t": [round(v, 6) for v in blender_to_gltf(tuple(loc))],
            "r": [round(v, 6) for v in blender_quat_to_gltf(tuple(rot))],
            "s": [round(v, 6) for v in (scl.x, scl.z, scl.y)]}


def descendants(root):
    out = [root]
    for ch in root.children:
        out += descendants(ch)
    return out


def main():
    t0 = time.perf_counter()
    reset_scene()
    textures.MOTTLE = (13, 0.005, 0.025, 0.015)  # AG-1A-01
    mats = materials.build(textures.generate())
    root = bpy.data.objects.new(node("ENGINE"), None)
    bpy.context.scene.collection.objects.link(root)
    root["ag_kind"] = "engine"
    root["ag_note"] = "Production: complete illustrative two-spool turbofan (7 modules)"
    ctx = Ctx(mats, root)

    fan.build(ctx)
    core_modules.build_lpc(ctx)
    hpc_mod = hpc.build(ctx)
    hpc_mod["ag_note"] = "Production: 9 stages; stage 3 is the Phase 1A look-development stage"
    core_modules.build_hpc_rest(ctx, hpc_mod)
    combustor.build(ctx)["ag_note"] = "Production: Phase 1A annular combustor"
    core_modules.build_hpt(ctx)
    core_modules.build_lpt(ctx)
    core_modules.build_exhaust(ctx)
    bpy.data.objects["AG_MOD_FAN"]["ag_note"] = "Production: Phase 1A fan module"

    # Sensor-anchor ownership: station 3 is the HPC outlet. Phase 1A parked the
    # S3/S11 anchors on the combustor (the only module behind it then); with the
    # full 9-stage HPC they belong to AG_MOD_HPC, on the aft case at its exit.
    import math
    from ag_engine import flowpath as fp
    hpc_mod_ob = bpy.data.objects["AG_MOD_HPC"]
    for name, deg_ in (("AG_HOT_SENSOR_3", 70), ("AG_HOT_SENSOR_11", 110)):
        hot = bpy.data.objects[name]
        a, r = math.radians(deg_), 0.432
        hot.parent = hpc_mod_ob
        hot.location = (-1.765 - fp.pivot_x("HPC"), r * math.cos(a), r * math.sin(a))
        hot["ag_note"] = ("Illustrative HPC-outlet (station 3) location; assumes dataset columns follow "
                          "Saxena et al. (2008) Table 2 order")

    # Strip render-only cutaways (cutters and their boolean modifiers).
    for ob in list(bpy.data.objects):
        for m in list(ob.modifiers):
            if m.name.startswith("CUTAWAY_"):
                ob.modifiers.remove(m)
    for ob in list(bpy.data.objects):
        if ob.name.startswith(("CUTAWAY_", "LOOKDEV_")) or ob.get("ag_render_only"):
            bpy.data.objects.remove(ob)

    objs = descendants(root)
    report = {"blender": bpy.app.version_string, "modules": {}}
    for mod in (o for o in objs if o.name.startswith("AG_MOD_")):
        meshes = [o for o in descendants(mod) if o.type == "MESH"]
        report["modules"][mod.name] = {"triangles": sum(tris(o) for o in meshes), "meshes": len(meshes),
                                       "parts": {o.name: tris(o) for o in meshes}}
    report["total_triangles"] = sum(m["triangles"] for m in report["modules"].values())
    leaked = sorted({s.material.name for o in objs if o.type == "MESH" for s in o.material_slots
                     if s.material and s.material.name.startswith("LOOKDEV_")})
    if leaked:
        raise SystemExit(f"render-only materials in production: {leaked}")

    bpy.ops.wm.save_as_mainfile(filepath=str(safe_out(BUILD_DIR / "aeroguard_production.blend")), compress=True)
    bpy.ops.object.select_all(action="DESELECT")
    for ob in objs:
        ob.select_set(True)
    glb = safe_out(BUILD_DIR / "aeroguard-engine.raw.glb")
    bpy.ops.export_scene.gltf(
        filepath=str(glb), export_format="GLB", use_selection=True, export_yup=True, export_extras=True,
        export_apply=False, export_tangents=False, export_normals=True, export_texcoords=True,
        export_materials="EXPORT", export_image_format="WEBP", export_image_quality=82, export_cameras=False,
        export_lights=False, export_attributes=False, export_hierarchy_flatten_objs=False,
    )
    report["modules_manifest"] = [{
        "id": m["ag_module"], "node": m.name, "assembled": trs(m), "note": m.get("ag_note", ""),
        "rotors": [o.name for o in descendants(m) if o.name.startswith("AG_ROT_")],
        "stators": [o.name for o in descendants(m) if o.name.startswith("AG_STA_")],
    } for m in sorted((o for o in objs if o.name.startswith("AG_MOD_")), key=lambda o: -o.location.x)]
    report["hotspots"] = [{"id": o["ag_sensor"], "node": o.name, "parent": o.parent.name,
                           "positionLocal": [round(v, 6) for v in blender_to_gltf(tuple(o.matrix_local.translation))],
                           "station": o["ag_station"], "assumedSymbol": o["ag_assumed_symbol"],
                           "mappingStatus": o["ag_mapping_status"], "note": o["ag_note"]}
                          for o in objs if o.name.startswith("AG_HOT_")]
    report["total_s"] = round(time.perf_counter() - t0, 2)
    safe_out(BUILD_DIR / "build_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print("PRODUCTION OK", report["total_triangles"], {k: v["triangles"] for k, v in report["modules"].items()},
          glb.stat().st_size, report["total_s"], "s")


if __name__ == "__main__":
    main()
