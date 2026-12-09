"""Airfoil sections and stacked blades.

A section is built in the unrolled cylinder plane (m = axial, t = r * theta).
The camber line integrates a metal angle that varies linearly from beta_in at
the leading edge to beta_out at the trailing edge (a circular-arc-like camber);
thickness follows the NACA four-digit distribution (rounded leading edge) with
a small finite trailing-edge thickness and a rounded trailing-edge point.

sign = +1 for rotors turning in +theta (chord runs aft and toward -theta);
sign = -1 for stators that remove the rotor's swirl.
"""
from __future__ import annotations

import math

import numpy as np

from .meshutil import MeshData, cap, grid


def half_thickness(s, tc, te=0.006):
    yt = 5 * tc * (0.2969 * np.sqrt(s) - 0.1260 * s - 0.3516 * s**2 + 0.2843 * s**3 - 0.1036 * s**4)
    return yt + 0.5 * te * s


def section(beta_in, beta_out, chord, tc, n=36, sign=1.0, te=0.006):
    """Closed loop (2n points) in (m, t) with the leading edge at the origin."""
    s = 0.5 * (1 - np.cos(np.pi * np.arange(n) / (n - 1)))  # clustered at LE and TE
    beta = beta_in + (beta_out - beta_in) * s
    ds = np.diff(s)
    bmid = 0.5 * (beta[1:] + beta[:-1])
    m = np.concatenate([[0.0], np.cumsum(-np.cos(bmid) * ds * chord)])
    t = np.concatenate([[0.0], np.cumsum(-sign * np.sin(bmid) * ds * chord)])
    T = np.stack([-np.cos(beta), -sign * np.sin(beta)], -1)
    N = np.stack([-T[:, 1], T[:, 0]], -1)
    yt = (half_thickness(s, tc, te) * chord)[:, None]
    c = np.stack([m, t], -1)
    upper, lower = c + yt * N, c - yt * N
    te_tip = c[-1] + T[-1] * yt[-1, 0] * 0.9
    return np.concatenate([upper[::-1], lower[1:], te_tip[None]])


def blade(etas, spec, n=36, caps=(True, True), tile=0.25):
    """Stack sections along span. spec(eta) -> dict(r, chord, beta_in, beta_out,
    tc, x_le, theta_le, sign). Returns MeshData for one blade at theta = 0."""
    rows = []
    for eta in etas:
        p = spec(eta)
        loop = section(p["beta_in"], p["beta_out"], p["chord"], p["tc"], n, p.get("sign", 1.0))
        r = p["r"]
        m = p["x_le"] + loop[:, 0]
        theta = (r * p["theta_le"] + loop[:, 1]) / r
        rows.append(np.stack([m, r * np.cos(theta), r * np.sin(theta)], -1))
    P = np.stack(rows)  # [span, loop, 3]
    md = grid(P, close_u=False, close_v=True, tile=tile)
    nu, nv = P.shape[:2]
    idx = np.arange(nu * nv).reshape(nu, nv)
    if caps[0]:
        cap(md, idx[0][::-1], tile, plane=(0, 2))  # blades sit near theta=0: caps span x-z
    if caps[1]:
        cap(md, idx[-1], tile, plane=(0, 2))
    return md


def clustered(n, lo=0.0, hi=1.0, power=1.0):
    """Span stations clustered toward both ends (root fillet and tip)."""
    u = 0.5 * (1 - np.cos(np.pi * np.linspace(0, 1, n)))
    u = (1 - power) * np.linspace(0, 1, n) + power * u
    return lo + (hi - lo) * u


def deg(a):
    return math.radians(a)
