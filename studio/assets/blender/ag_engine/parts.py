"""Small mechanical parts: fasteners, linkages, tubes, extrusions, bolt rings."""
from __future__ import annotations

import math

import numpy as np

from .meshutil import MeshData, TAU, cap, fillet, frame, grid, revolve

# Columns are the images of X, Y, Z: X -> +Z, Y -> +Y, Z -> -X (right-handed).
AXIS_X_TO_Z = np.array([[0, 0, -1, 0], [0, 1, 0, 0], [1, 0, 0, 0], [0, 0, 0, 1]], float)


def about_z(md: MeshData) -> MeshData:
    """Parts revolved about +X, re-oriented so their axis is +Z."""
    return md.transformed(AXIS_X_TO_Z)


def hex_bolt(af=0.012, h=0.0075, washer=True, stud=0.004, tile=0.02):
    """Hex head (chamfered top) on a washer, axis +Z, seated at z = 0."""
    parts = []
    z0 = 0.0
    if washer:
        rw = af * 0.95
        # Sub-millimetre edge break: one chamfer segment reads identically at every framing.
        prof = fillet([(0.0, af * 0.30), (0.0, rw), (af * 0.14, rw), (af * 0.14, af * 0.30)], af * 0.03, 1)
        parts.append(about_z(revolve(prof, 20, tile=tile)))
        z0 = af * 0.14
    R = af / math.sqrt(3)
    ang = np.radians(30 + 60 * np.arange(6))
    hexr = np.stack([np.cos(ang), np.sin(ang)], -1)
    rings = [(R * 1.0, z0), (R * 1.0, z0 + h * 0.78), (R * 0.80, z0 + h)]
    V = np.concatenate([np.column_stack([hexr * rr, np.full(6, zz)]) for rr, zz in rings])
    quads = [[i * 6 + k, i * 6 + (k + 1) % 6, (i + 1) * 6 + (k + 1) % 6, (i + 1) * 6 + k]
             for i in range(2) for k in range(6)]
    quv = np.array([[[k, i], [k + 1, i], [k + 1, i + 1], [k, i + 1]] for i in range(2) for k in range(6)], float) * 0.1
    head = MeshData(V, quads, quv)
    cap(head, np.arange(12, 18), tile, plane=(0, 1))
    cap(head, np.arange(0, 6)[::-1], tile, plane=(0, 1))
    parts.append(head)
    if stud:  # threaded end standing proud of the nut face
        prof = fillet([(z0 + h, 0.0), (z0 + h, stud), (z0 + h + stud * 1.2, stud), (z0 + h + stud * 1.4, 0.0)], stud * 0.3, 1, closed=False)
        parts.append(about_z(revolve(prof, 12, closed=False, tile=tile)))
    return MeshData.concat(parts)


def socket_screw(d=0.009, h=0.0035, tile=0.02):
    """Countersunk-style socket screw head: domed disc with a recessed socket."""
    r = d / 2
    prof = [(0.0, 0.0), (0.0, r), (h * 0.55, r * 0.92), (h * 0.85, r * 0.70), (h * 0.85, r * 0.42),
            (h * 0.35, r * 0.40), (h * 0.35, 0.0)]
    return about_z(revolve(fillet(prof, r * 0.12, 2, closed=False), 24, closed=False, tile=tile))


def stadium(length, width, n=8):
    rr = width / 2
    a = np.linspace(-math.pi / 2, math.pi / 2, n)
    right = np.column_stack([length / 2 - rr + rr * np.cos(a), rr * np.sin(a)])
    left = np.column_stack([-(length / 2 - rr) - rr * np.cos(a), -rr * np.sin(a)])
    return np.concatenate([right, left])


def extrude(poly, depth, tile=0.05):
    """Prism from a CCW 2D polygon, z in [0, depth], with end caps."""
    poly = np.asarray(poly, float)
    k = len(poly)
    P = np.stack([np.column_stack([poly, np.zeros(k)]), np.column_stack([poly, np.full(k, depth)])])
    md = grid(P, close_u=False, close_v=True, tile=tile)
    idx = np.arange(2 * k).reshape(2, k)
    cap(md, idx[0][::-1], tile, plane=(0, 1))
    cap(md, idx[1], tile, plane=(0, 1))
    return md


def tube(path, radius, seg=16, tile=0.05, caps=True):
    """Sweep a circle along a 3D polyline using parallel-transport frames."""
    path = np.asarray(path, float)
    T = np.gradient(path, axis=0)
    T /= np.linalg.norm(T, axis=1)[:, None]
    ref = np.array([0.0, 0.0, 1.0]) if abs(T[0][2]) < 0.9 else np.array([0.0, 1.0, 0.0])
    N = np.cross(T[0], ref); N /= np.linalg.norm(N)
    rings = []
    a = TAU * np.arange(seg) / seg
    for i in range(len(path)):
        if i:
            N = N - T[i] * np.dot(N, T[i]); N /= np.linalg.norm(N)
        B = np.cross(T[i], N)
        rings.append(path[i] + radius * (np.cos(a)[:, None] * N + np.sin(a)[:, None] * B))
    P = np.stack(rings)
    md = grid(P, close_u=False, close_v=True, tile=tile)
    if caps:
        idx = np.arange(P.shape[0] * seg).reshape(-1, seg)
        cap(md, idx[0][::-1], tile, plane=(0, 1))
        cap(md, idx[-1], tile, plane=(0, 1))
    return md


def smooth_path(points, radius, seg=6):
    """Round the corners of a 3D polyline (for bent tubes)."""
    pts = np.asarray(points, float)
    out = [pts[0]]
    for i in range(1, len(pts) - 1):
        p0, p1, p2 = pts[i - 1], pts[i], pts[i + 1]
        v0, v1 = p0 - p1, p2 - p1
        l0, l1 = np.linalg.norm(v0), np.linalg.norm(v1)
        d = min(radius, 0.45 * l0, 0.45 * l1)
        a, b = p1 + v0 / l0 * d, p1 + v1 / l1 * d
        for t in np.linspace(0, 1, seg):
            out.append((1 - t) ** 2 * a + 2 * (1 - t) * t * p1 + t ** 2 * b)
    out.append(pts[-1])
    # resample evenly so the sweep has no tiny segments
    out = np.array(out)
    seglen = np.linalg.norm(np.diff(out, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seglen)])
    n = max(8, int(s[-1] / (radius * 0.8)))
    ss = np.linspace(0, s[-1], n)
    return np.column_stack([np.interp(ss, s, out[:, k]) for k in range(3)])


def place(md, origin, normal, tangent):
    """Map a +Z-up part so +Z follows normal and +X follows tangent."""
    n = np.asarray(normal, float); n /= np.linalg.norm(n)
    t = np.asarray(tangent, float); t = t - n * np.dot(n, t); t /= np.linalg.norm(t)
    return md.transformed(frame(origin, t, np.cross(n, t)))


def bolt_ring(md_z, count, x, r, facing, phase=0.0, skip=None):
    """Place a +Z-up fastener around the axis. facing: 'fwd', 'aft' or 'radial'."""
    parts = []
    for k in range(count):
        a = phase + TAU * k / count
        if skip and skip(a):
            continue
        radial = np.array([0.0, math.cos(a), math.sin(a)])
        tang = np.array([0.0, -math.sin(a), math.cos(a)])
        origin = np.array([x, 0.0, 0.0]) + r * radial
        normal = {"fwd": (1.0, 0.0, 0.0), "aft": (-1.0, 0.0, 0.0), "radial": radial}[facing]
        parts.append(place(md_z, origin, normal, tang if facing == "radial" else radial))
    return MeshData.concat(parts)
