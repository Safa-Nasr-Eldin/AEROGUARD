"""Procedural, tileable surface maps generated with numpy (fully original).

Each family gets an ORM-style map (R = occlusion, G = roughness, B = metalness)
and a tangent-space normal map (OpenGL convention, as glTF and Blender expect);
some also get an sRGB base colour map. Saved as PNG under studio/assets/build.
"""
from __future__ import annotations

import numpy as np
import bpy

from .conventions import BUILD_DIR, safe_out

N = 1024
TAU = 2 * np.pi


def _noise(n, sx, sy, seed):
    """Periodic Gaussian-filtered noise, zero mean, unit std; sx/sy in pixels."""
    rng = np.random.default_rng(seed)
    w = rng.standard_normal((n, n))
    fx = np.fft.fftfreq(n)[None, :]
    fy = np.fft.fftfreq(n)[:, None]
    H = np.exp(-0.5 * ((fx * sx * TAU) ** 2 + (fy * sy * TAU) ** 2))
    out = np.real(np.fft.ifft2(np.fft.fft2(w) * H))
    return (out - out.mean()) / (out.std() + 1e-12)


def _normal(h, strength):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * strength
    # Rows are flipped on save (row 0 = image top), so +row is -V: OpenGL +Y = +dy here.
    n = np.stack([-dx, dy, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5


def _holes(n, pitch, radius, stagger=True, depth=1.0):
    """Height field with round dimples on a (staggered) grid; returns (height, mask)."""
    y, x = np.mgrid[0:n, 0:n].astype(float)
    row = np.floor(y / pitch)
    xo = x + (row % 2) * pitch * 0.5 if stagger else x
    dxp = (xo % pitch) - pitch / 2
    dyp = (y % pitch) - pitch / 2
    d = np.sqrt(dxp ** 2 + dyp ** 2)
    mask = np.clip((radius - d) / 1.2 + 0.5, 0, 1)
    rim = np.exp(-((d - radius) ** 2) / (2 * 1.2 ** 2)) * 0.15
    return -depth * mask + rim, mask


def _save(name, rgb, data=True):
    path = safe_out(BUILD_DIR / "textures" / f"{name}.png")
    h, w = rgb.shape[:2]
    rgba = np.concatenate([np.clip(rgb, 0, 1), np.ones((h, w, 1))], -1)[::-1].astype(np.float32)
    img = bpy.data.images.get(name) or bpy.data.images.new(name, w, h, alpha=False)
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = str(path)
    img.file_format = "PNG"
    img.save()
    img.colorspace_settings.name = "Non-Color" if data else "sRGB"
    return img


def _orm(rough, metal, occ=None):
    occ = np.ones_like(rough) if occ is None else occ
    return np.stack([occ, np.clip(rough, 0.02, 1), np.full_like(rough, metal)], -1)


# Nickel mottle (feature size px, ORM amplitude, normal amplitude, liner ORM amplitude).
# Phase 1A look-dev values; the production build overrides them (AG-1A-01: half the
# amplitude, about 3x the spatial frequency).
MOTTLE = (40, 0.010, 0.05, 0.03)


def generate():
    """Build every map once; returns {name: bpy image}."""
    out = {}
    # Brushed titanium: long streaks along image Y (blade chordwise direction).
    streak = _noise(N, 0.9, 90, 1)
    patch = _noise(N, 60, 60, 2)
    out["ti_orm"] = _save("ti_orm", _orm(0.26 + 0.018 * streak + 0.02 * patch, 1.0))
    out["ti_nrm"] = _save("ti_nrm", _normal(0.35 * streak + 0.1 * _noise(N, 2, 2, 3), 0.6))

    # Compressor steel: fine isotropic polish with faint patches.
    fine = _noise(N, 1.2, 1.2, 4)
    out["steel_orm"] = _save("steel_orm", _orm(0.30 + 0.02 * fine + 0.012 * _noise(N, 80, 80, 5), 1.0))
    out["steel_nrm"] = _save("steel_nrm", _normal(0.25 * fine, 0.4))

    # Nickel superalloy: cast/heat-exposed mottling.
    size, a_orm, a_nrm, a_liner = MOTTLE
    mott = _noise(N, size, size, 6)
    grain = _noise(N, 1.5, 1.5, 7)
    out["ni_orm"] = _save("ni_orm", _orm(0.38 + a_orm * mott + 0.015 * grain, 1.0))
    out["ni_nrm"] = _save("ni_nrm", _normal(0.18 * grain + a_nrm * mott, 0.4))

    # Nickel liner with effusion cooling holes (staggered).
    h, m = _holes(N, 64, 6.5)
    out["nieff_orm"] = _save("nieff_orm", _orm(0.42 + a_liner * mott + 0.25 * m, 1.0, occ=1 - 0.85 * m))
    out["nieff_nrm"] = _save("nieff_nrm", _normal(3.0 * h + 0.15 * grain, 1.0))

    # Ceramic thermal barrier coating: matte, granular, warm off-white.
    tg = _noise(N, 1.4, 1.4, 8)
    tm = _noise(N, 30, 30, 9)
    out["tbc_orm"] = _save("tbc_orm", _orm(0.74 + 0.05 * tg + 0.04 * tm, 0.0))
    out["tbc_nrm"] = _save("tbc_nrm", _normal(1.0 * tg + 0.4 * tm, 0.9))
    base = np.array([0.80, 0.77, 0.70])[None, None, :] * (1 + 0.035 * tm[..., None] + 0.02 * tg[..., None])
    out["tbc_col"] = _save("tbc_col", base, data=False)

    # Carbon composite: 2x2 twill under clear resin.
    y, x = np.mgrid[0:N, 0:N].astype(float)
    tow = 64.0
    i, j = np.floor(x / tow), np.floor(y / tow)
    fx, fy = (x % tow) / tow, (y % tow) / tow
    warp_top = ((i + j) % 4) < 2
    prof_x, prof_y = np.sin(np.pi * fx) ** 0.6, np.sin(np.pi * fy) ** 0.6
    fib = _noise(N, 0.8, 25, 10)
    fib2 = _noise(N, 25, 0.8, 11)
    hgt = np.where(warp_top, prof_x + 0.15 * fib, prof_y + 0.15 * fib2)
    out["cfrp_orm"] = _save("cfrp_orm", _orm(0.42 + 0.05 * np.where(warp_top, fib, fib2), 0.0, occ=0.75 + 0.25 * hgt))
    out["cfrp_nrm"] = _save("cfrp_nrm", _normal(hgt * 2.2, 1.0))
    tone = np.where(warp_top, 1.0, 0.82)[..., None] * (1 + 0.05 * fib[..., None])
    out["cfrp_col"] = _save("cfrp_col", np.array([0.085, 0.092, 0.095])[None, None, :] * tone, data=False)

    # Satin paint: gentle orange peel.
    peel = _noise(N, 7, 7, 12)
    out["paint_orm"] = _save("paint_orm", _orm(0.38 + 0.02 * peel, 0.0))
    out["paint_nrm"] = _save("paint_nrm", _normal(peel, 0.35))

    # Perforated acoustic liner face sheet.
    h2, m2 = _holes(N, 32, 5.0)
    out["perf_orm"] = _save("perf_orm", _orm(0.46 + 0.3 * m2 + 0.03 * fine, 1.0, occ=1 - 0.9 * m2))
    out["perf_nrm"] = _save("perf_nrm", _normal(2.0 * h2, 1.0))

    # Hangar floor (render only): sealed concrete with damp patches.
    blot = _noise(N, 90, 90, 13)
    speck = _noise(N, 1.2, 1.2, 14)
    wet = np.clip(0.5 + 0.8 * blot, 0, 1)
    out["floor_orm"] = _save("floor_orm", _orm(0.52 - 0.07 * wet + 0.04 * speck, 0.0))
    out["floor_nrm"] = _save("floor_nrm", _normal(0.6 * speck + 0.4 * _noise(N, 6, 6, 15), 0.6))
    out["floor_col"] = _save("floor_col", np.array([0.060, 0.080, 0.085])[None, None, :]
                             * (1 + 0.10 * speck[..., None] + 0.12 * blot[..., None]), data=False)

    # Illustrative heat-tint ramp along the liner (straw -> bronze -> blue oxide).
    u = np.linspace(0, 1, 256)
    stops = np.array([0.00, 0.30, 0.52, 0.72, 1.00])
    cols = np.array([[0.70, 0.68, 0.64], [0.72, 0.66, 0.56], [0.64, 0.55, 0.46],
                     [0.53, 0.51, 0.55], [0.58, 0.60, 0.62]])  # restrained: tint, not rainbow
    ramp = np.stack([np.interp(u, stops, cols[:, k]) for k in range(3)], -1)
    out["heat_col"] = _save("heat_col", np.repeat(ramp[None], 8, 0), data=False)
    return out
