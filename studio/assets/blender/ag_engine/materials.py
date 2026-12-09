"""Material families (Phase 0 D03.5), built from glTF-exportable node patterns.

Pattern: [base colour factor or sRGB image] -> Base Color;
ORM image -> Separate Color: G -> Roughness, B -> Metallic;
normal image -> Normal Map -> Normal. Texture coordinates use 'UVMap'
(physical metres / tile) except the heat-tint ramp, which uses 'HeatUV'.
"""
from __future__ import annotations

import bpy


def _srgb_to_linear(c):
    return tuple(((v / 12.92) if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4) for v in c)


def _hex(h):
    h = h.lstrip("#")
    return _srgb_to_linear(tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)))


def _make(name, base, orm=None, nrm=None, nrm_strength=1.0, base_img=None, base_uv="UVMap",
          metallic=None, roughness=None):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial"); out.location = (600, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled"); bsdf.location = (300, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Base Color"].default_value = (*base, 1.0)
    if metallic is not None:
        bsdf.inputs["Metallic"].default_value = metallic
    if roughness is not None:
        bsdf.inputs["Roughness"].default_value = roughness

    def tex(img, x, y, uv="UVMap"):
        t = nt.nodes.new("ShaderNodeTexImage"); t.image = img; t.location = (x, y)
        if uv != "UVMap":
            m = nt.nodes.new("ShaderNodeUVMap"); m.uv_map = uv; m.location = (x - 220, y)
            nt.links.new(m.outputs["UV"], t.inputs["Vector"])
            t.extension = "EXTEND"  # ramp lookups clamp (glTF CLAMP_TO_EDGE), never wrap blue into the dome
        return t

    if base_img is not None:
        nt.links.new(tex(base_img, -300, 300, base_uv).outputs["Color"], bsdf.inputs["Base Color"])
    if orm is not None:
        t = tex(orm, -500, 0)
        sep = nt.nodes.new("ShaderNodeSeparateColor"); sep.location = (-200, 0)
        nt.links.new(t.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    if nrm is not None:
        t = tex(nrm, -500, -300)
        nm = nt.nodes.new("ShaderNodeNormalMap"); nm.location = (-200, -300)
        nm.inputs["Strength"].default_value = nrm_strength
        nt.links.new(t.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


# Physical tile sizes (metres per texture repeat) used when generating UVs.
TILE = dict(titanium=0.30, steel=0.06, nickel=0.12, liner=0.035, tbc=0.10, composite=0.06,
            paint=0.60, perf=0.10, fastener=0.02, floor=4.0)


def build(tex):
    m = {}
    # 1 Brushed titanium (fan blades, spinner fairing)
    m["titanium"] = _make("AG_Titanium_Brushed", _hex("#C9C2B8"), tex["ti_orm"], tex["ti_nrm"], 0.25)
    # 2 Compressor steel (HPC rotor/stator, drums)
    m["steel"] = _make("AG_Steel_Compressor", _hex("#BDBDB8"), tex["steel_orm"], tex["steel_nrm"], 0.25)
    # 3 Nickel superalloy (cases, flanges in the hot section)
    m["nickel"] = _make("AG_Nickel_Superalloy", _hex("#B9B3AA"), tex["ni_orm"], tex["ni_nrm"], 0.25)
    # 3b Nickel liner with illustrative heat tint and effusion holes
    m["liner"] = _make("AG_Nickel_Liner", _hex("#B9B3AA"), tex["nieff_orm"], tex["nieff_nrm"], 0.6,
                       base_img=tex["heat_col"], base_uv="HeatUV")
    # 4 Ceramic thermal barrier coating (dome heat shields)
    m["tbc"] = _make("AG_Ceramic_TBC", _hex("#CFC8B8"), tex["tbc_orm"], tex["tbc_nrm"], 0.5, base_img=tex["tbc_col"])
    # 5 Carbon composite (fan case)
    m["composite"] = _make("AG_Composite_Case", _hex("#16191A"), tex["cfrp_orm"], tex["cfrp_nrm"], 0.45, base_img=tex["cfrp_col"])
    # 6 Satin paint: nacelle (light) and spinner/annulus fillers (graphite)
    m["paint_light"] = _make("AG_Paint_Satin_Light", _hex("#B9B9B3"), tex["paint_orm"], tex["paint_nrm"], 0.07)
    m["paint_dark"] = _make("AG_Paint_Satin_Graphite", _hex("#3B3E3F"), tex["paint_orm"], tex["paint_nrm"], 0.07)
    # Supporting finishes
    m["perf"] = _make("AG_Aluminium_Perforated", _hex("#A9AAA7"), tex["perf_orm"], tex["perf_nrm"], 0.6)
    m["abradable"] = _make("AG_Abradable_Coating", _hex("#9C9A94"), tex["tbc_orm"], tex["tbc_nrm"], 0.3)
    m["fastener"] = _make("AG_Steel_Fastener", _hex("#A8A49B"), metallic=1.0, roughness=0.34)
    # Render-only scene materials (never exported)
    m["floor"] = _make("LOOKDEV_Floor", _hex("#10181A"), tex["floor_orm"], tex["floor_nrm"], 0.3, base_img=tex["floor_col"])
    m["void"] = _make("LOOKDEV_Void", _hex("#050708"), metallic=0.0, roughness=0.9)
    # Museum sectioning convention: cut faces painted flat red (reference register C8).
    m["section"] = _make("LOOKDEV_SectionRed", _hex("#9E291E"), tex["paint_orm"], tex["paint_nrm"], 0.2)
    return m
