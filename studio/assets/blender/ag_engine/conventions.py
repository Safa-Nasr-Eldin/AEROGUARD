"""Coordinate, naming and write-safety conventions (Phase 0 amendment §7).

Blender authoring frame: right-handed, Z-up, metres, scale 1.
Engine axis: +X, intake facing +X (forward). Pylon/top: +Z.
Rotor rotation: right-handed about +X (counter-clockwise seen from the front).
glTF / three.js frame: right-handed, Y-up. The exporter's +Y-up conversion maps
Blender (x, y, z) -> glTF (x, z, -y), so the engine axis stays +X everywhere.

Circumferential angle theta: a point at radius r and angle theta sits at
(x, r*cos(theta), r*sin(theta)) in Blender; theta = 0 is +Y, theta = 90 deg is +Z.
"""
from __future__ import annotations

import math
import os
import pathlib
import stat

STUDIO_ROOT = pathlib.Path(__file__).resolve().parents[3]
# AG_BUILD_DIR lets the production build write beside, never over, the Phase 1A outputs.
BUILD_DIR = pathlib.Path(os.environ["AG_BUILD_DIR"]) if os.environ.get("AG_BUILD_DIR") else STUDIO_ROOT / "assets" / "build"

ENGINE_AXIS = (1.0, 0.0, 0.0)
TAU = 2.0 * math.pi


def blender_to_gltf(v):
    x, y, z = v
    return (x, z, -y)


def blender_quat_to_gltf(q):
    """Blender (w, x, y, z) quaternion -> glTF (x, y, z, w) in the Y-up frame."""
    w, x, y, z = q
    return (x, z, -y, w)


def polar(x: float, r: float, theta: float):
    return (x, r * math.cos(theta), r * math.sin(theta))


# --- Stable identifiers ------------------------------------------------------
# AG_ENGINE            root, identity
# AG_MOD_<MODULE>      module root (stationary), explicit assembled transform
# AG_ROT_<MODULE>_<n>  rotating group (child of a module root)
# AG_STA_<MODULE>_<n>  stationary group (child of a module root, never of a rotor)
# AG_HOT_<SENSOR>      illustrative hotspot anchor (child of its module root)
# AG_<MODULE>_<Part>   meshes
MODULES = ("FAN", "LPC", "HPC", "COMB", "HPT", "LPT", "EXH")


def node(*parts: str) -> str:
    return "AG_" + "_".join(parts)


# --- Write safety --------------------------------------------------------------
_REPARSE = getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400)


def _is_link(p: pathlib.Path) -> bool:
    try:
        st = os.lstat(p)
    except FileNotFoundError:
        return False
    if stat.S_ISLNK(st.st_mode):
        return True
    return bool(getattr(st, "st_file_attributes", 0) & _REPARSE)


def safe_out(path) -> pathlib.Path:
    """Resolve a write target and refuse anything outside studio/ or through a link."""
    target = pathlib.Path(path).absolute()
    root = STUDIO_ROOT.resolve()
    probe = target
    while True:
        if _is_link(probe):
            raise RuntimeError(f"write target passes through a link or junction: {probe}")
        if probe == probe.parent:
            break
        probe = probe.parent
    resolved = target.resolve()
    if resolved != root and root not in resolved.parents:
        raise RuntimeError(f"write target escapes studio/: {resolved}")
    resolved.parent.mkdir(parents=True, exist_ok=True)
    return resolved
