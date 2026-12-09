"""Phase 1A look-development build (reproducible, headless).

  blender --factory-startup -b --python studio/assets/blender/build_lookdev.py

Builds the fan module, representative HPC stage, representative combustor,
silhouette study, materials, three lighting rigs and all look-dev cameras,
then saves studio/assets/build/aeroguard_lookdev.blend (ignored) and a JSON
build report. Writes nothing outside studio/ (conventions.safe_out).
"""
from __future__ import annotations

import json
import pathlib
import sys
import time

import bpy

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

from ag_engine import cameras, combustor, fan, hpc, lighting, materials, study, textures  # noqa: E402
from ag_engine.conventions import BUILD_DIR, node, safe_out  # noqa: E402
from ag_engine.meshutil import MeshData, part  # noqa: E402


class Ctx:
    def __init__(self, mats, root):
        self.mats, self.root, self.cutaways, self._colls = mats, root, {}, {}

    def coll(self, name):
        if name not in self._colls:
            c = bpy.data.collections.new("AG_" + name if name != "STUDY" else "STUDY")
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
    sc = bpy.context.scene
    sc.unit_settings.system = "METRIC"
    sc.unit_settings.scale_length = 1.0
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 128
    sc.cycles.use_denoising = True
    sc.cycles.denoiser = "OPENIMAGEDENOISE"
    sc.cycles.max_bounces = 8
    sc.cycles.glossy_bounces = 6
    sc.cycles.transparent_max_bounces = 4
    sc.cycles.caustics_reflective = False
    sc.cycles.caustics_refractive = False
    sc.cycles.sample_clamp_indirect = 6.0
    sc.view_settings.view_transform = "Khronos PBR Neutral"
    sc.view_settings.look = "None"
    sc.view_settings.exposure = 0.0
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_depth = "8"


def triangles(ob):
    me = ob.data
    me.calc_loop_triangles()
    return len(me.loop_triangles)


def main():
    t0 = time.perf_counter()
    reset_scene()
    timings = {}

    t = time.perf_counter()
    tex = textures.generate()
    mats = materials.build(tex)
    timings["textures_materials_s"] = round(time.perf_counter() - t, 2)

    root = bpy.data.objects.new(node("ENGINE"), None)
    bpy.context.scene.collection.objects.link(root)
    root["ag_kind"] = "engine"
    root["ag_note"] = "Phase 1A look-development subset: fan, HPC stage 3, combustor"
    ctx = Ctx(mats, root)

    for name, builder in (("fan", fan), ("hpc", hpc), ("comb", combustor), ("study", study)):
        t = time.perf_counter()
        builder.build(ctx)
        timings[name + "_s"] = round(time.perf_counter() - t, 2)

    look = bpy.data.collections.new("LOOKDEV")
    bpy.context.scene.collection.children.link(look)
    # 60 m hangar floor plane below the engine (render only).
    md = MeshData([(-30, -30, -1.40), (30, -30, -1.40), (30, 30, -1.40), (-30, 30, -1.40)], [[0, 1, 2, 3]],
                  [[(0, 0), (15, 0), (15, 15), (0, 15)]])
    floor = part("LOOKDEV_Floor", md, None, mats["floor"], look, smooth=False)
    floor["ag_render_only"] = True

    rig_root, rigs = lighting.build(look)
    lighting.activate("nocturne", rigs, rig_root, (0, 0, 0), 0.0, 1.0)
    cams = cameras.build(look)
    bpy.context.scene.camera = cams["fan_34"]

    report = {"blender": bpy.app.version_string, "timings": timings, "modules": {}, "cutaways": list(ctx.cutaways),
              "materials": sorted(m.name for m in bpy.data.materials if m.users)}
    for ob in bpy.data.objects:
        if ob.type != "MESH" or ob.name.startswith(("CUTAWAY_", "LOOKDEV_")):
            continue
        mod = ob.parent
        while mod is not None and not mod.name.startswith(("AG_MOD_", "STUDY_ROOT")):
            mod = mod.parent
        key = mod.name if mod else "(none)"
        entry = report["modules"].setdefault(key, {"objects": {}, "triangles": 0})
        n = triangles(ob)
        entry["objects"][ob.name] = {"triangles": n, "material": ob.data.materials[0].name if ob.data.materials else None,
                                     "parent": ob.parent.name if ob.parent else None}
        entry["triangles"] += n
    report["semantic_nodes"] = {ob.name: {"parent": ob.parent.name if ob.parent else None,
                                          "location": [round(v, 6) for v in ob.location],
                                          "props": {k: (list(v) if hasattr(v, "__len__") and not isinstance(v, str)
                                                        else v) for k, v in ob.items()}}
                                for ob in bpy.data.objects if ob.type == "EMPTY" and ob.name.startswith("AG_")}
    report["total_s"] = round(time.perf_counter() - t0, 2)

    out = safe_out(BUILD_DIR / "aeroguard_lookdev.blend")
    bpy.ops.wm.save_as_mainfile(filepath=str(out), compress=True)
    rep = safe_out(BUILD_DIR / "build_report.json")
    rep.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print("BUILD OK", out, {k: v["triangles"] for k, v in report["modules"].items()}, report["total_s"], "s")


if __name__ == "__main__":
    main()
