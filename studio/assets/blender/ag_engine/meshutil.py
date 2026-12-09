"""Geometry toolkit: numpy mesh data with per-corner UVs, revolves, fillets.

Every part is generated as MeshData (quads + optional n-gons, corner UVs in
physical metres divided by the material's tile size), then converted to a
Blender mesh. Closed solids get outward normals (glTF renders single-sided).
"""
from __future__ import annotations

import math

import bmesh
import bpy
import numpy as np

TAU = 2.0 * math.pi


class MeshData:
    def __init__(self, V, quads=None, quv=None, polys=None, puv=None):
        self.V = np.asarray(V, dtype=np.float64).reshape(-1, 3)
        self.quads = np.zeros((0, 4), np.int64) if quads is None else np.asarray(quads, np.int64)
        self.quv = np.zeros((0, 4, 2)) if quv is None else np.asarray(quv, np.float64)
        self.polys = list(polys or [])
        self.puv = list(puv or [])

    def transformed(self, M):
        M = np.asarray(M, dtype=np.float64)
        V = self.V @ M[:3, :3].T + M[:3, 3]
        return MeshData(V, self.quads, self.quv, self.polys, self.puv)

    @staticmethod
    def concat(parts):
        parts = [p for p in parts if p is not None and len(p.V)]
        V, Q, QU, P, PU, off = [], [], [], [], [], 0
        for p in parts:
            V.append(p.V)
            Q.append(p.quads + off)
            QU.append(p.quv)
            P.extend(poly + off for poly in p.polys)
            PU.extend(p.puv)
            off += len(p.V)
        return MeshData(np.concatenate(V), np.concatenate(Q), np.concatenate(QU), P, PU)


# --- transforms ---------------------------------------------------------------
def rot_x(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[1, 0, 0, 0], [0, c, -s, 0], [0, s, c, 0], [0, 0, 0, 1]], float)


def translate(x=0.0, y=0.0, z=0.0):
    M = np.eye(4)
    M[:3, 3] = (x, y, z)
    return M


def frame(origin, xdir, ydir):
    """4x4 matrix whose local X/Y axes map to xdir/ydir (orthonormalised), Z = X x Y."""
    x = np.asarray(xdir, float); x /= np.linalg.norm(x)
    y = np.asarray(ydir, float); y = y - x * np.dot(x, y); y /= np.linalg.norm(y)
    z = np.cross(x, y)
    M = np.eye(4)
    M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = x, y, z, origin
    return M


def ring(md: MeshData, count: int, phase: float = 0.0, skip=None):
    """Copies of md rotated about the engine axis (+X)."""
    parts = []
    for k in range(count):
        a = phase + TAU * k / count
        if skip and skip(a):
            continue
        parts.append(md.transformed(rot_x(a)))
    return MeshData.concat(parts)


# --- grids --------------------------------------------------------------------
def cumlen(P, axis, closed=False):
    """Mean cumulative arc length of grid lines along an axis (for UVs)."""
    P = np.asarray(P)
    d = np.linalg.norm(np.diff(P, axis=axis), axis=-1)
    d = d.mean(axis=1 - axis) if P.ndim == 3 else d
    s = np.concatenate([[0.0], np.cumsum(d)])
    if closed:
        first = np.take(P, 0, axis=axis)
        last = np.take(P, -1, axis=axis)
        s = np.concatenate([s, [s[-1] + np.linalg.norm(first - last, axis=-1).mean()]])
    return s


def grid(P, close_u=False, close_v=False, U=None, V=None, tile=0.1):
    """Quad grid over P[nu, nv, 3]. U/V are corner coordinates in metres
    (lengths nu(+1) and nv(+1) when closed); they are divided by tile."""
    P = np.asarray(P, float)
    nu, nv = P.shape[:2]
    if U is None:
        U = cumlen(P, 0, close_u)
    if V is None:
        V = cumlen(P, 1, close_v)
    U = np.asarray(U) / tile
    V = np.asarray(V) / tile
    idx = np.arange(nu * nv).reshape(nu, nv)
    I, J = np.meshgrid(np.arange(nu - 1 + close_u), np.arange(nv - 1 + close_v), indexing="ij")
    I1, J1 = (I + 1) % nu, (J + 1) % nv
    quads = np.stack([idx[I, J], idx[I1, J], idx[I1, J1], idx[I, J1]], -1).reshape(-1, 4)
    ua, ub, va, vb = U[I], U[I + 1], V[J], V[J + 1]
    quv = np.stack([np.stack([ua, va], -1), np.stack([ub, va], -1),
                    np.stack([ub, vb], -1), np.stack([ua, vb], -1)], -2).reshape(-1, 4, 2)
    return MeshData(P.reshape(-1, 3), quads, quv)


def cap(md: MeshData, loop_idx, tile=0.1, plane=(1, 2)):
    """Add an n-gon over existing vertex indices (planar UVs from two axes)."""
    loop_idx = np.asarray(loop_idx, np.int64)
    uv = md.V[loop_idx][:, list(plane)] / tile
    md.polys.append(loop_idx)
    md.puv.append(uv)
    return md


# --- profiles -----------------------------------------------------------------
def fillet(points, radius, seg=4, closed=True, radii=None):
    """Round the corners of a 2D polyline with quadratic arcs."""
    pts = np.asarray(points, float)
    n = len(pts)
    out = []
    for i in range(n):
        if not closed and (i == 0 or i == n - 1):
            out.append(pts[i]); continue
        rr = radius if radii is None else radii[i]
        p0, p1, p2 = pts[i - 1], pts[i], pts[(i + 1) % n]
        v0, v1 = p0 - p1, p2 - p1
        l0, l1 = np.linalg.norm(v0), np.linalg.norm(v1)
        if rr <= 0 or l0 < 1e-9 or l1 < 1e-9:
            out.append(p1); continue
        v0, v1 = v0 / l0, v1 / l1
        ang = math.acos(max(-1.0, min(1.0, float(np.dot(v0, v1)))))
        if ang > math.pi - 1e-3:
            out.append(p1); continue
        d = min(rr / math.tan(ang / 2), 0.45 * l0, 0.45 * l1)
        a, b = p1 + v0 * d, p1 + v1 * d
        for t in np.linspace(0, 1, seg + 1):
            out.append((1 - t) ** 2 * a + 2 * (1 - t) * t * p1 + t ** 2 * b)
    return np.array(out)


def revolve(profile, segments, theta0=0.0, theta1=TAU, closed=True, tile=0.1, caps=True):
    """Revolve an (x, r) profile about +X. Partial sweeps get n-gon end caps."""
    prof = np.asarray(profile, float)
    full = abs((theta1 - theta0) - TAU) < 1e-9
    nv = segments if full else segments + 1
    th = theta0 + (theta1 - theta0) * np.arange(nv) / segments
    x, r = prof[:, 0][:, None], prof[:, 1][:, None]
    P = np.stack([np.broadcast_to(x, (len(prof), nv)), r * np.cos(th), r * np.sin(th)], -1)
    rm = float(np.mean(prof[:, 1]))
    thv = theta0 + (theta1 - theta0) * np.arange(nv + (1 if full else 0)) / segments
    md = grid(P, close_u=closed, close_v=full, V=thv * rm, tile=tile)
    if not full and caps and closed:
        n = len(prof)
        idx = np.arange(n * nv).reshape(n, nv)
        cap(md, idx[:, 0][::-1], tile, plane=(0, 1))
        cap(md, idx[:, -1], tile, plane=(0, 1))
    return md


# --- blender conversion -----------------------------------------------------------
def to_mesh(name, md: MeshData, weld=0.0, recalc=True, sharp_deg=40.0, smooth=True):
    faces = md.quads.tolist() + [p.tolist() for p in md.polys]
    me = bpy.data.meshes.new(name)
    me.from_pydata(md.V.tolist(), [], faces)
    uv = np.concatenate([md.quv.reshape(-1, 2)] + [u.reshape(-1, 2) for u in md.puv]) if faces else None
    layer = me.uv_layers.new(name="UVMap")
    if uv is not None and len(uv) == len(me.loops):
        layer.data.foreach_set("uv", uv.astype(np.float32).ravel())
    if weld or recalc:
        bm = bmesh.new()
        bm.from_mesh(me)
        if weld:
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=weld)
        if recalc:
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
    if smooth:
        me.shade_smooth()
        me.set_sharp_from_angle(angle=math.radians(sharp_deg))
    me.validate(clean_customdata=False)
    me.update()
    return me


def new_object(name, me, parent=None, material=None, collection=None):
    ob = bpy.data.objects.new(name, me)
    (collection or bpy.context.scene.collection).objects.link(ob)
    if material is not None:
        me.materials.clear()
        me.materials.append(material)
    ob.parent = parent
    return ob


def empty(name, parent=None, location=(0, 0, 0), collection=None, display="PLAIN_AXES", size=0.1):
    ob = bpy.data.objects.new(name, None)
    ob.empty_display_type = display
    ob.empty_display_size = size
    ob.location = location
    ob.parent = parent
    (collection or bpy.context.scene.collection).objects.link(ob)
    return ob


def part(name, md, parent, material, collection, pivot_x=0.0, **kw):
    """Mesh object authored in engine coordinates, stored relative to its module pivot."""
    md = md.transformed(translate(-pivot_x))
    return new_object(name, to_mesh(name, md, **kw), parent, material, collection)
