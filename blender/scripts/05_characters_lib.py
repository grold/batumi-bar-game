"""Sculpted stylized humanoid builder v2 — outward normals guaranteed, continuous limbs, crisp facial UV projection, clean accessories, Blender 5.3.1 safe."""

from __future__ import annotations

import math
import random
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler


def _link(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def _loft_tube(name, profiles, segs=22, cap_bottom=True, cap_top=True, mat=None, col=None, uv_scale=(1.0, 1.0), smooth=True, outward_axis="xy"):
    """Build a smooth closed mesh by lofting elliptical/shaped rings around a centerline.
    Each profile is (cx, cy, cz, rx, ry[, power_sq]).
    Guarantees strictly outward normals!
    """
    bm = bmesh.new()
    rings = []
    cum_t = []
    total_len = 0.0
    pts = [Vector((p[0], p[1], p[2])) for p in profiles]
    dists = [0.0]
    for i in range(1, len(pts)):
        total_len += (pts[i] - pts[i - 1]).length
        dists.append(total_len)
    total_len = max(1e-5, total_len)

    for idx, p in enumerate(profiles):
        cx, cy, cz, rx, ry = p[0], p[1], p[2], p[3], p[4]
        pw = p[5] if len(p) > 5 else 1.0
        ring = []
        for s in range(segs):
            # Start at +Y (back seam) so -Y (front) sits at u=0.5
            a = math.pi * 0.5 + s * (2.0 * math.pi / segs)
            ca, sa = math.cos(a), math.sin(a)
            if pw != 1.0:
                ca = math.copysign(abs(ca) ** pw, ca)
                sa = math.copysign(abs(sa) ** pw, sa)
            ring.append(bm.verts.new((cx + ca * rx, cy + sa * ry, cz)))
        rings.append(ring)
        cum_t.append(dists[idx] / total_len)

    uv_layer = bm.loops.layers.uv.verify()
    for ri in range(len(rings) - 1):
        ra, rb = rings[ri], rings[ri + 1]
        va, vb = cum_t[ri], cum_t[ri + 1]
        c_mid = 0.5 * (pts[ri] + pts[ri + 1])
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((ra[s], ra[sn], rb[sn], rb[s]))
            f.normal_update()
            rad = f.calc_center_median() - c_mid
            if f.normal.dot(Vector((rad.x, rad.y, 0.0))) < 0.0:
                f.normal_flip()
            u0 = s / segs
            u1 = (s + 1) / segs
            for loop, uv in zip(f.loops, [(u0, va), (u1, va), (u1, vb), (u0, vb)]):
                loop[uv_layer].uv = (uv[0] * uv_scale[0], uv[1] * uv_scale[1])

    if cap_bottom:
        f = bm.faces.new(list(reversed(rings[0])))
        f.normal_update()
        if f.normal.z > 0.0:
            f.normal_flip()
        for loop in f.loops:
            loop[uv_layer].uv = (0.5, 0.05)
    if cap_top:
        f = bm.faces.new(rings[-1])
        f.normal_update()
        if f.normal.z < 0.0:
            f.normal_flip()
        for loop in f.loops:
            loop[uv_layer].uv = (0.5, 0.95)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        for poly in mesh.polygons:
            poly.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    if mat:
        obj.data.materials.append(mat)
    if col:
        _link(obj, col)
    return obj


def _make_polyline_tube(name, points_and_radii, segs=16, mat=None, col=None, cap_start=True, cap_end=True):
    """Loft ONE continuous smooth tube along a 3D polyline using parallel-transport frames.
    Eliminates shoulder-ball pads and elbow/knee ring seams!
    Each item is (Vector, radius_x, radius_y).
    """
    pts = [Vector(p[0]) for p in points_and_radii]
    n = len(pts)
    tangents = []
    for i in range(n):
        if i == 0:
            t = pts[1] - pts[0]
        elif i == n - 1:
            t = pts[-1] - pts[-2]
        else:
            t = (pts[i + 1] - pts[i]).normalized() + (pts[i] - pts[i - 1]).normalized()
        tangents.append(t.normalized())

    # Initial frame: keep x-axis roughly world +X (or -Y if tangent parallel to X)
    ref = Vector((0.0, -1.0, 0.0)) if abs(tangents[0].dot(Vector((1.0, 0.0, 0.0)))) > 0.85 else Vector((1.0, 0.0, 0.0))
    u_vec = (ref - tangents[0] * ref.dot(tangents[0])).normalized()
    v_vec = tangents[0].cross(u_vec).normalized()

    bm = bmesh.new()
    rings = []
    cum = [0.0]
    for i in range(1, n):
        cum.append(cum[-1] + (pts[i] - pts[i - 1]).length)
    tot = max(1e-5, cum[-1])

    for i in range(n):
        if i > 0:
            # Parallel transport previous frame onto new tangent
            u_vec = u_vec - tangents[i] * u_vec.dot(tangents[i])
            if u_vec.length < 1e-4:
                u_vec = Vector((1.0, 0.0, 0.0))
            u_vec.normalize()
            v_vec = tangents[i].cross(u_vec).normalized()
        _, rx, ry = points_and_radii[i]
        ring = []
        for s in range(segs):
            a = s * (2.0 * math.pi / segs)
            offset = u_vec * (math.cos(a) * rx) + v_vec * (math.sin(a) * ry)
            ring.append(bm.verts.new(pts[i] + offset))
        rings.append(ring)

    uv_layer = bm.loops.layers.uv.verify()
    for ri in range(n - 1):
        ra, rb = rings[ri], rings[ri + 1]
        c_mid = 0.5 * (pts[ri] + pts[ri + 1])
        va, vb = cum[ri] / tot, cum[ri + 1] / tot
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((ra[s], ra[sn], rb[sn], rb[s]))
            f.normal_update()
            if f.normal.dot(f.calc_center_median() - c_mid) < 0.0:
                f.normal_flip()
            u0, u1 = s / segs, (s + 1) / segs
            for loop, uv in zip(f.loops, [(u0, va), (u1, va), (u1, vb), (u0, vb)]):
                loop[uv_layer].uv = uv

    if cap_start:
        f = bm.faces.new(list(reversed(rings[0])))
        f.normal_update()
        if f.normal.dot(pts[0] - pts[1]) < 0.0:
            f.normal_flip()
        for loop in f.loops:
            loop[uv_layer].uv = (0.5, 0.02)
    if cap_end:
        f = bm.faces.new(rings[-1])
        f.normal_update()
        if f.normal.dot(pts[-1] - pts[-2]) < 0.0:
            f.normal_flip()
        for loop in f.loops:
            loop[uv_layer].uv = (0.5, 0.98)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for poly in mesh.polygons:
        poly.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    if mat:
        obj.data.materials.append(mat)
    if col:
        _link(obj, col)
    return obj


def _make_sphere_part(name, center, radii, segs=18, rings=12, mat=None, col=None, rot=(0.0, 0.0, 0.0), flatten_bottom_z=None):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    rx, ry, rz = radii
    rot_m = Euler(rot, "XYZ").to_matrix().to_4x4()
    mat_m = Matrix.Translation(Vector(center)) @ rot_m @ Matrix.Diagonal((rx, ry, rz, 1.0))
    bmesh.ops.transform(bm, matrix=mat_m, verts=bm.verts)
    if flatten_bottom_z is not None:
        for v in bm.verts:
            if v.co.z < flatten_bottom_z:
                v.co.z = flatten_bottom_z
    c_vec = Vector(center)
    for f in bm.faces:
        f.normal_update()
        if f.normal.dot(f.calc_center_median() - c_vec) < 0.0:
            f.normal_flip()
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_layer].uv = ((co.x - center[0]) / max(rx * 2, 1e-4) + 0.5, (co.z - center[2]) / max(rz * 2, 1e-4) + 0.5)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for poly in mesh.polygons:
        poly.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    if mat:
        obj.data.materials.append(mat)
    if col:
        _link(obj, col)
    return obj


def build_sculpted_head(name, head_center, head_scale, mat_skin, mat_face=None, face_landmarks=None, col=None):
    """Parametric sculpted head facing -Y (glTF +Z) with STRICTLY OUTWARD normals guaranteed!"""
    cx, cy, cz = head_center
    sx, sy, sz = head_scale
    u_segs = 40
    v_rings = 30
    c_vec = Vector((cx, cy, cz))

    bm = bmesh.new()
    verts_grid = []
    for vi in range(v_rings + 1):
        v = vi / v_rings
        phi = -math.pi * 0.495 + v * math.pi * 0.99  # avoid zero-area pole singularity!
        cp = math.cos(phi)
        sp = math.sin(phi)
        row = []
        for ui in range(u_segs):
            theta = math.pi * 0.5 + ui * (2.0 * math.pi / u_segs)
            ct = math.cos(theta)
            st = math.sin(theta)  # -1 at front (-Y), +1 at back (+Y)

            x = ct * cp * 0.088 * sx
            y = st * cp * 0.104 * sy
            z = sp * 0.118 * sz

            if sp < -0.15:
                jaw_t = min(1.0, (-sp - 0.15) / 0.85)
                x *= (1.0 - 0.21 * jaw_t * jaw_t)
                if st < 0.0:
                    y *= (1.0 - 0.10 * jaw_t)
                else:
                    y *= (1.0 - 0.38 * jaw_t)

            if sp > 0.25:
                cr_t = (sp - 0.25) / 0.75
                x *= (1.0 + 0.04 * math.sin(cr_t * math.pi))
                y *= (1.0 + 0.05 * math.sin(cr_t * math.pi))

            # Slightly rounder, less pointy crown; gentle natural temple width
            if sp > 0.65:
                dome_k = (sp - 0.65) / 0.35
                z -= 0.010 * sz * (dome_k * dome_k)

            if st < -0.15:
                front_w = (-st - 0.15) / 0.85
                ang_abs = abs(ct)
                y += 0.008 * sy * front_w * (1.0 - ang_abs * 0.5)
                cheek = math.exp(-((sp + 0.05) / 0.18) ** 2) * math.exp(-((ang_abs - 0.48) / 0.26) ** 2)
                y -= 0.006 * sy * cheek * front_w
                eye_sock = math.exp(-((sp - 0.16) / 0.10) ** 2) * math.exp(-((ang_abs - 0.34) / 0.18) ** 2)
                y += 0.005 * sy * eye_sock * front_w
                brow = math.exp(-((sp - 0.28) / 0.08) ** 2) * math.exp(-(ang_abs / 0.65) ** 2)
                y -= 0.005 * sy * brow * front_w
                if -0.26 < sp < 0.24:
                    np = math.exp(-((sp + 0.08) / 0.14) ** 2)
                    if sp > -0.04:
                        np *= max(0.35, 1.0 - (sp + 0.04) * 1.4)
                    y -= 0.016 * sy * np * math.exp(-(ang_abs / 0.16) ** 2) * front_w
                chin = math.exp(-((sp + 0.62) / 0.18) ** 2) * math.exp(-(ang_abs / 0.32) ** 2)
                y -= 0.008 * sy * chin * front_w
                mouth_m = math.exp(-((sp + 0.36) / 0.12) ** 2) * math.exp(-(ang_abs / 0.38) ** 2)
                y -= 0.004 * sy * mouth_m * front_w

            row.append(bm.verts.new((cx + x, cy + y, cz + z)))
        verts_grid.append(row)

    uv_layer = bm.loops.layers.uv.verify()
    lm = face_landmarks or {}
    eye_uv_v = float(lm.get("eye_v", 0.5577))
    mouth_uv_v = float(lm.get("mouth_v", 0.3232))
    left_eye_u = float(lm.get("left_eye_u", 0.3966))
    right_eye_u = float(lm.get("right_eye_u", 0.6034))
    eye_half_u = 0.5 * abs(right_eye_u - left_eye_u)
    head_eye_z = cz + 0.015 * sz
    head_mouth_z = cz - 0.044 * sz
    # Relax vertical stretch slightly so photo oval face proportions read naturally!
    k_v = ((eye_uv_v - mouth_uv_v) / max(1e-4, head_eye_z - head_mouth_z)) * 0.84
    k_u = (eye_half_u / max(1e-4, 0.036 * sx)) * 0.96

    for vi in range(v_rings):
        for ui in range(u_segs):
            un = (ui + 1) % u_segs
            f = bm.faces.new((verts_grid[vi][ui], verts_grid[vi][un], verts_grid[vi + 1][un], verts_grid[vi + 1][ui]))
            f.normal_update()
            # GUARANTEE STRICTLY OUTWARD NORMAL!
            if f.normal.dot(f.calc_center_median() - c_vec) < 0.0:
                f.normal_flip()

            avg_y = sum(v.co.y for v in f.verts) * 0.25 - cy
            avg_z = sum(v.co.z for v in f.verts) * 0.25 - cz
            avg_x = abs(sum(v.co.x for v in f.verts) * 0.25 - cx)
            use_face = (mat_face is not None) and (avg_y < -0.008 * sy) and (avg_x < 0.082 * sx) and (-0.118 * sz < avg_z < 0.114 * sz)
            f.material_index = 1 if use_face else 0
            for loop in f.loops:
                co = loop.vert.co
                if use_face:
                    u = 0.5 + (co.x - cx) * k_u
                    v = eye_uv_v + (co.z - head_eye_z) * k_v
                    loop[uv_layer].uv = (max(0.02, min(0.98, u)), max(0.02, min(0.98, v)))
                else:
                    loop[uv_layer].uv = (0.12, 0.12)

    # Cap tiny bottom & top rings cleanly outward
    f_bot = bm.faces.new(list(reversed(verts_grid[0])))
    f_bot.normal_update()
    if f_bot.normal.z > 0.0:
        f_bot.normal_flip()
    f_top = bm.faces.new(verts_grid[-1])
    f_top.normal_update()
    if f_top.normal.z < 0.0:
        f_top.normal_flip()

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for poly in mesh.polygons:
        poly.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat_skin)
    if mat_face is not None:
        obj.data.materials.append(mat_face)
    if col:
        _link(obj, col)
    return obj


def build_ears(prefix, head_center, head_scale, mat_skin, col):
    cx, cy, cz = head_center
    sx, sy, sz = head_scale
    return [
        _make_sphere_part(
            f"{prefix}_Ear_{side}",
            (cx + sign * 0.088 * sx, cy + 0.010 * sy, cz + 0.004 * sz),
            (0.014 * sx, 0.021 * sy, 0.030 * sz),
            segs=12, rings=10, mat=mat_skin, col=col,
            rot=(0.14, -sign * 0.16, sign * 0.22),
        )
        for side, sign in (("L", 1.0), ("R", -1.0))
    ]


def build_stylized_face_features(prefix, head_center, head_scale, mat_white, mat_iris, mat_brow, mat_mouth, col):
    """Clean expressive eyes, brows, and friendly smile for NPCs."""
    cx, cy, cz = head_center
    sx, sy, sz = head_scale
    parts = []
    for side, sign in (("L", 1.0), ("R", -1.0)):
        ex = cx + sign * 0.033 * sx
        ey = cy - 0.088 * sy
        ez = cz + 0.018 * sz
        parts.append(_make_sphere_part(f"{prefix}_EyeW_{side}", (ex, ey, ez), (0.014 * sx, 0.010 * sy, 0.011 * sz), segs=12, rings=8, mat=mat_white, col=col))
        parts.append(_make_sphere_part(f"{prefix}_Iris_{side}", (ex, ey - 0.007 * sy, ez), (0.0075 * sx, 0.006 * sy, 0.0075 * sz), segs=10, rings=8, mat=mat_iris, col=col))
        # Subtle curved eyebrow sitting cleanly on the brow ridge
        parts.append(_make_sphere_part(
            f"{prefix}_Brow_{side}",
            (ex, ey - 0.004 * sy, ez + 0.022 * sz),
            (0.019 * sx, 0.007 * sy, 0.0045 * sz),
            segs=10, rings=6, mat=mat_brow, col=col,
            rot=(0.0, sign * 0.10, -sign * 0.18),
        ))
    # Friendly subtle smile curve!
    mouth_pts = [
        (Vector((cx - 0.024 * sx, cy - 0.084 * sy, cz - 0.038 * sz)), 0.0038, 0.0038),
        (Vector((cx - 0.012 * sx, cy - 0.091 * sy, cz - 0.043 * sz)), 0.0045, 0.0042),
        (Vector((cx + 0.000 * sx, cy - 0.093 * sy, cz - 0.044 * sz)), 0.0045, 0.0042),
        (Vector((cx + 0.012 * sx, cy - 0.091 * sy, cz - 0.043 * sz)), 0.0045, 0.0042),
        (Vector((cx + 0.024 * sx, cy - 0.084 * sy, cz - 0.038 * sz)), 0.0038, 0.0038),
    ]
    parts.append(_make_polyline_tube(f"{prefix}_Mouth", mouth_pts, segs=8, mat=mat_mouth, col=col))
    return parts


def build_hair_cap(prefix, head_center, head_scale, mat_hair, col, style="player_bangs"):
    """Outward-normal hair cap + naturally positioned choppy bangs or NPC hairstyles."""
    cx, cy, cz = head_center
    sx, sy, sz = head_scale
    c_vec = Vector((cx, cy + 0.006 * sy, cz))
    parts = []

    if style == "bald":
        dome = _make_sphere_part(
            f"{prefix}_HairBuzz",
            (cx, cy + 0.012 * sy, cz + 0.046 * sz),
            (0.088 * sx, 0.101 * sy, 0.080 * sz),
            segs=24, rings=14, mat=mat_hair, col=col,
        )
        return [dome]

    bm = bmesh.new()
    u_segs, v_rings = 32, 18
    grid = []
    for vi in range(v_rings + 1):
        t = vi / v_rings  # 0 rim, 1 zenith crown
        phi = -0.16 + t * (math.pi * 0.495 - (-0.16))  # strictly stops at zenith pi/2 (NO foldback bald spot!)
        cp, sp = math.cos(phi), math.sin(phi)
        row = []
        for ui in range(u_segs):
            a = ui * (2.0 * math.pi / u_segs)
            ca, sa = math.cos(a), math.sin(a)  # sa<0 front, sa>0 back
            # Strictly OUTSIDE cranium on every single axis (back, sides, crown!)
            rx = 0.097 * sx
            ry = 0.116 * sy
            rz = 0.120 * sz
            # Round crown slightly so zero egg-point!
            if sp > 0.65:
                dk = (sp - 0.65) / 0.35
                rz -= 0.008 * sz * (dk * dk)
            z_drop = 0.0
            if sa > 0.02:
                z_drop = -0.064 * sz * (1.0 - t) * ((sa - 0.02) / 0.98)
            elif sa < -0.12:
                front_k = (-sa - 0.12) / 0.88
                z_drop = (0.064 * sz if style == "player_bangs" else 0.056 * sz) * (1.0 - t) * front_k
            else:
                z_drop = 0.008 * sz * (1.0 - t)
            if style == "bob" and sa > -0.25:
                z_drop -= 0.095 * sz * (1.0 - t) * (1.0 if sa > 0.1 else 0.78)
            row.append(bm.verts.new((cx + ca * cp * rx, cy + sa * cp * ry + 0.006 * sy, cz + 0.004 * sz + sp * rz + z_drop)))
        grid.append(row)

    uv_layer = bm.loops.layers.uv.verify()
    for vi in range(v_rings):
        for ui in range(u_segs):
            un = (ui + 1) % u_segs
            f = bm.faces.new((grid[vi][ui], grid[vi][un], grid[vi + 1][un], grid[vi + 1][ui]))
            f.normal_update()
            if f.normal.dot(f.calc_center_median() - c_vec) < 0.0:
                f.normal_flip()
            for loop in f.loops:
                loop[uv_layer].uv = (ui / u_segs, vi / v_rings)
    # Close crown cap cleanly!
    f_top = bm.faces.new(grid[-1])
    f_top.normal_update()
    if f_top.normal.z < 0.0:
        f_top.normal_flip()
    for loop in f_top.loops:
        loop[uv_layer].uv = (0.5, 0.98)

    mesh = bpy.data.meshes.new(f"{prefix}_HairCap")
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    cap = bpy.data.objects.new(f"{prefix}_HairCap", mesh)
    cap.data.materials.append(mat_hair)
    _link(cap, col)
    parts.append(cap)

    if style == "player_bangs":
        # Visible separated wispy choppy straight bangs strictly OUTSIDE forehead & hair rim!
        rng = random.Random(17)
        for bi in range(15):
            frac = (bi / 14.0) * 2.0 - 1.0
            ang = -math.pi * 0.5 + frac * math.radians(48.0)
            ca, sa = math.cos(ang), math.sin(ang)
            top_x = cx + ca * 0.093 * sx
            top_y = cy + sa * 0.111 * sy
            top_z = cz + 0.088 * sz - 0.014 * sz * (frac * frac)
            length = rng.uniform(0.032, 0.052) * sz * (1.0 - 0.20 * frac * frac)
            tip_x = cx + ca * 0.094 * sx + rng.uniform(-0.004, 0.004)
            tip_y = cy + sa * 0.109 * sy - 0.002 * sy
            tip_z = top_z - length
            strand = _make_polyline_tube(
                f"{prefix}_Bang_{bi}",
                [
                    (Vector((top_x, top_y, top_z)), 0.0056 * sx, 0.0036 * sy),
                    (Vector(((top_x + tip_x) * 0.5, (top_y + tip_y) * 0.5 - 0.002, (top_z + tip_z) * 0.5)), 0.0046 * sx, 0.0028 * sy),
                    (Vector((tip_x, tip_y, tip_z)), 0.0014 * sx, 0.0014 * sy),
                ],
                segs=6, mat=mat_hair, col=col,
            )
            parts.append(strand)
    elif style == "tousled":
        rng = random.Random(21)
        for bi in range(10):
            frac = (bi / 9.0) * 2.0 - 1.0
            parts.append(_make_sphere_part(
                f"{prefix}_Tuft_{bi}",
                (cx + frac * 0.056 * sx, cy - 0.025 * sy + abs(frac) * 0.020 * sy, cz + 0.106 * sz + rng.uniform(-0.004, 0.005)),
                (0.022 * sx, 0.034 * sy, 0.020 * sz),
                segs=10, rings=8, mat=mat_hair, col=col, rot=(0.25, frac * 0.25, frac * 0.15),
            ))
    elif style == "beanie":
        parts.append(_make_sphere_part(
            f"{prefix}_BeanieBody",
            (cx, cy + 0.010 * sy, cz + 0.068 * sz),
            (0.097 * sx, 0.111 * sy, 0.088 * sz),
            segs=24, rings=14, mat=mat_hair, col=col,
        ))
        # Subtle ribbed brim cuff around forehead
        brim_pts = []
        for s in range(25):
            a = s * (2.0 * math.pi / 24.0)
            brim_pts.append((Vector((cx + math.cos(a) * 0.095 * sx, cy + math.sin(a) * 0.107 * sy + 0.008 * sy, cz + 0.056 * sz + (0.012 if math.sin(a) < 0 else -0.012) * sz)), 0.014, 0.020))
        parts.append(_make_polyline_tube(f"{prefix}_BeanieCuff", brim_pts, segs=8, mat=mat_hair, col=col, cap_start=False, cap_end=False))
    elif style == "bob":
        # Sleek draped side curtains tucked softly against jawline
        for side, sign in (("L", 1.0), ("R", -1.0)):
            bob_pts = [
                (Vector((cx + sign * 0.080 * sx, cy + 0.022 * sy, cz + 0.052 * sz)), 0.018 * sx, 0.038 * sy),
                (Vector((cx + sign * 0.086 * sx, cy + 0.024 * sy, cz - 0.012 * sz)), 0.019 * sx, 0.042 * sy),
                (Vector((cx + sign * 0.078 * sx, cy + 0.018 * sy, cz - 0.082 * sz)), 0.015 * sx, 0.034 * sy),
            ]
            parts.append(_make_polyline_tube(f"{prefix}_BobCurtain_{side}", bob_pts, segs=10, mat=mat_hair, col=col))
    return parts


def build_front_print_overlay(name, chest_profiles, mat_front, col, segs_u=16):
    """Curved front-torso shell offset cleanly forward with exact upright [0,1]x[0,1] UVs."""
    bm = bmesh.new()
    z0 = chest_profiles[0][2]
    z1 = chest_profiles[-1][2]
    dz = max(1e-4, z1 - z0)
    rows = []
    vs = []
    for cx, cy, cz, rx, ry, pw in chest_profiles:
        row = []
        for si in range(segs_u + 1):
            frac = si / segs_u
            ang = -math.pi * 0.5 + (frac - 0.5) * (2.0 * math.radians(64.0))
            ca, sa = math.cos(ang), math.sin(ang)
            ca = math.copysign(abs(ca) ** pw, ca)
            sa = math.copysign(abs(sa) ** pw, sa)
            row.append(bm.verts.new((cx + ca * (rx + 0.005), cy + sa * (ry + 0.006), cz)))
        rows.append(row)
        vs.append((cz - z0) / dz)

    uv_layer = bm.loops.layers.uv.verify()
    for ri in range(len(rows) - 1):
        ra, rb = rows[ri], rows[ri + 1]
        va, vb = vs[ri], vs[ri + 1]
        for si in range(segs_u):
            f = bm.faces.new((ra[si], ra[si + 1], rb[si + 1], rb[si]))
            f.normal_update()
            if f.normal.y > 0.0:
                f.normal_flip()
            u0 = si / segs_u
            u1 = (si + 1) / segs_u
            for loop, uv in zip(f.loops, [(u0, va), (u1, va), (u1, vb), (u0, vb)]):
                loop[uv_layer].uv = uv
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat_front)
    _link(obj, col)
    return obj


def build_armature(name, joints, col):
    arm_data = bpy.data.armatures.new(name)
    arm_obj = bpy.data.objects.new(name, arm_data)
    _link(arm_obj, col)
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def add_bone(bname, head, tail, parent_name=None, connect=False):
        b = eb.new(bname)
        b.head = Vector(head)
        b.tail = Vector(tail)
        b.roll = 0.0
        if parent_name:
            b.parent = eb[parent_name]
            b.use_connect = connect
        return b

    add_bone("Root", (0.0, 0.0, 0.0), (0.0, 0.0, 0.24))
    add_bone("Hips", joints["hips"], joints["spine"], "Root", False)
    add_bone("Spine", joints["spine"], joints["chest"], "Hips", True)
    add_bone("Chest", joints["chest"], joints["neck"], "Spine", True)
    add_bone("Neck", joints["neck"], joints["head_base"], "Chest", True)
    add_bone("Head", joints["head_base"], joints["head_top"], "Neck", True)

    for s in ("L", "R"):
        add_bone(f"UpperArm.{s}", joints[f"sh_{s}"], joints[f"el_{s}"], "Chest", False)
        add_bone(f"LowerArm.{s}", joints[f"el_{s}"], joints[f"wr_{s}"], f"UpperArm.{s}", True)
        add_bone(f"Hand.{s}", joints[f"wr_{s}"], joints[f"ha_{s}"], f"LowerArm.{s}", True)
        add_bone(f"Thigh.{s}", joints[f"hip_{s}"], joints[f"kn_{s}"], "Hips", False)
        add_bone(f"Shin.{s}", joints[f"kn_{s}"], joints[f"an_{s}"], f"Thigh.{s}", True)
        add_bone(f"Foot.{s}", joints[f"an_{s}"], joints[f"to_{s}"], f"Shin.{s}", True)

    wr_r = Vector(joints["wr_R"])
    ha_r = Vector(joints["ha_R"])
    sock_pos = wr_r.lerp(ha_r, 0.65) + Vector((0.0, -0.025, 0.0))
    add_bone("DrinkSocket", sock_pos, sock_pos + Vector((0.0, 0.0, 0.06)), "Hand.R", False)

    bpy.ops.object.mode_set(mode="OBJECT")
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"
    return arm_obj


def assign_part_weights(obj, arm_obj, weight_fn):
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm_obj
    obj.parent = arm_obj
    groups = {}
    for v in obj.data.vertices:
        wdict = weight_fn(v.co)
        total = sum(wdict.values())
        if total <= 1e-6:
            continue
        for bname, w in wdict.items():
            if w <= 1e-4:
                continue
            if bname not in groups:
                groups[bname] = obj.vertex_groups.new(name=bname)
            groups[bname].add([v.index], w / total, "REPLACE")


def _smoothstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / max(1e-5, b - a)))
    return t * t * (3.0 - 2.0 * t)


def make_torso_weight_fn(joints):
    z_hips, z_spine, z_chest, z_neck = joints["hips"][2], joints["spine"][2], joints["chest"][2], joints["neck"][2]
    def fn(co):
        z = co.z
        if z < z_spine:
            t = _smoothstep(z_hips - 0.04, z_spine + 0.06, z)
            return {"Hips": 1.0 - t, "Spine": t}
        elif z < z_chest:
            t = _smoothstep(z_spine - 0.04, z_chest + 0.06, z)
            return {"Spine": 1.0 - t, "Chest": t}
        elif z < z_neck:
            return {"Chest": 1.0}
        t = _smoothstep(z_neck - 0.02, z_neck + 0.06, z)
        return {"Chest": 1.0 - t, "Neck": t}
    return fn


def make_arm_weight_fn(side, joints):
    sh, el, wr = Vector(joints[f"sh_{side}"]), Vector(joints[f"el_{side}"]), Vector(joints[f"wr_{side}"])
    u_vec, l_vec = el - sh, wr - el
    def fn(co):
        t_u = (co - sh).dot(u_vec) / max(1e-5, u_vec.length_squared)
        t_l = (co - el).dot(l_vec) / max(1e-5, l_vec.length_squared)
        if t_u < 0.16:
            bl = _smoothstep(-0.12, 0.24, t_u)
            return {"Chest": 1.0 - bl, f"UpperArm.{side}": bl}
        elif t_u < 0.84:
            return {f"UpperArm.{side}": 1.0}
        elif t_l < 0.18:
            bl = _smoothstep(-0.18, 0.22, t_l)
            return {f"UpperArm.{side}": 1.0 - bl, f"LowerArm.{side}": bl}
        elif t_l < 0.86:
            return {f"LowerArm.{side}": 1.0}
        bl = _smoothstep(0.84, 1.06, t_l)
        return {f"LowerArm.{side}": 1.0 - bl, f"Hand.{side}": bl}
    return fn


def make_leg_weight_fn(side, joints):
    z_hip, z_kn, z_an = joints[f"hip_{side}"][2], joints[f"kn_{side}"][2], joints[f"an_{side}"][2]
    def fn(co):
        z = co.z
        if z > z_hip - 0.04:
            bl = _smoothstep(z_hip + 0.06, z_hip - 0.09, z)
            return {"Hips": 1.0 - bl, f"Thigh.{side}": bl}
        elif z > z_kn + 0.06:
            return {f"Thigh.{side}": 1.0}
        elif z > z_kn - 0.06:
            bl = _smoothstep(z_kn + 0.07, z_kn - 0.07, z)
            return {f"Thigh.{side}": 1.0 - bl, f"Shin.{side}": bl}
        elif z > z_an + 0.04:
            return {f"Shin.{side}": 1.0}
        bl = _smoothstep(z_an + 0.06, z_an - 0.03, z)
        return {f"Shin.{side}": 1.0 - bl, f"Foot.{side}": bl}
    return fn


def bake_character_animations(arm_obj, clip_names):
    if arm_obj.animation_data is None:
        arm_obj.animation_data_create()
    for tr in list(arm_obj.animation_data.nla_tracks):
        arm_obj.animation_data.nla_tracks.remove(tr)

    pbs = arm_obj.pose.bones
    def reset_pose():
        for pb in pbs:
            pb.rotation_mode = "XYZ"
            pb.rotation_euler = (0.0, 0.0, 0.0)
            pb.location = (0.0, 0.0, 0.0)

    def key_all(frame):
        for pb in pbs:
            pb.keyframe_insert(data_path="rotation_euler", frame=frame)
            if pb.name == "Hips":
                pb.keyframe_insert(data_path="location", frame=frame)

    def pose_rot(bname, rx=0.0, ry=0.0, rz=0.0):
        pb = pbs.get(bname)
        if pb:
            pb.rotation_euler = (rx, ry, rz)

    def push_clip(clip_name, length, eval_fn):
        act_name = f"{arm_obj.name}_{clip_name}"
        old = bpy.data.actions.get(act_name)
        if old:
            bpy.data.actions.remove(old)
        act = bpy.data.actions.new(act_name)
        arm_obj.animation_data.action = act
        bpy.context.scene.frame_start = 1
        bpy.context.scene.frame_end = length
        step = 3
        frames = list(range(1, length + 1, step))
        if frames[-1] != length:
            frames.append(length)
        for f in frames:
            t = (f - 1) / max(1, length - 1)
            reset_pose()
            eval_fn(t, f)
            key_all(f)
        track = arm_obj.animation_data.nla_tracks.new()
        track.name = clip_name
        strip = track.strips.new(clip_name, 1, act)
        strip.name = clip_name
        arm_obj.animation_data.action = None
        reset_pose()

    def anim_idle(t, _f):
        ph = t * 2.0 * math.pi
        br = math.sin(ph)
        pose_rot("Spine", rx=-0.015 + 0.016 * br, rz=0.02 * math.sin(ph * 0.5))
        pose_rot("Chest", rx=0.018 * br, rz=-0.025 * math.sin(ph))
        pose_rot("Head", rx=0.02 * math.sin(ph + 0.6), rz=0.055 * math.sin(ph * 0.5))
        pose_rot("UpperArm.R", rx=-0.04 + 0.02 * br, ry=-0.04)
        pose_rot("UpperArm.L", rx=-0.03 - 0.02 * br, ry=0.04)
        pose_rot("LowerArm.R", rx=-0.16)
        pose_rot("LowerArm.L", rx=-0.15)
        pbs["Hips"].location = (0.006 * math.sin(ph), 0.0, 0.005 * br)

    def anim_hold_idle(t, _f):
        ph = t * 2.0 * math.pi
        br = math.sin(ph)
        pose_rot("Spine", rx=-0.015 + 0.014 * br)
        pose_rot("Chest", rx=0.018 * br, rz=-0.04)
        pose_rot("Head", rx=0.02 * math.sin(ph + 0.4), rz=0.04 * math.sin(ph * 0.5))
        # Hold beer glass vertically right in front of chest (photo pose!)
        pose_rot("UpperArm.R", rx=-0.42 + 0.02 * br, ry=0.14, rz=0.22)
        pose_rot("LowerArm.R", rx=-1.18 + 0.02 * br, ry=0.35, rz=0.24)
        pose_rot("Hand.R", rx=0.0, ry=-0.40, rz=-1.15)
        pose_rot("UpperArm.L", rx=-0.04, ry=0.05)
        pose_rot("LowerArm.L", rx=-0.16)
        pbs["Hips"].location = (0.005 * math.sin(ph), 0.0, 0.005 * br)

    def anim_walk(t, _f):
        ph = t * 2.0 * math.pi
        s, c = math.sin(ph), math.cos(ph)
        pose_rot("Thigh.L", rx=-0.44 * s)
        pose_rot("Shin.L", rx=max(0.0, 0.58 * s + 0.22 * max(0.0, -c)))
        pose_rot("Foot.L", rx=-0.16 * s)
        pose_rot("Thigh.R", rx=0.44 * s)
        pose_rot("Shin.R", rx=max(0.0, -0.58 * s + 0.22 * max(0.0, c)))
        pose_rot("Foot.R", rx=0.16 * s)
        pose_rot("UpperArm.L", rx=0.40 * s, ry=0.04)
        pose_rot("LowerArm.L", rx=-0.26 - 0.16 * max(0.0, -s))
        pose_rot("UpperArm.R", rx=-0.40 * s, ry=-0.04)
        pose_rot("LowerArm.R", rx=-0.26 - 0.16 * max(0.0, s))
        pose_rot("Hips", rz=0.08 * s, ry=0.04 * c)
        pose_rot("Chest", rx=-0.05, rz=-0.10 * s)
        pose_rot("Head", rx=0.04, rz=0.04 * s)
        pbs["Hips"].location = (0.0, 0.0, 0.028 * abs(c) - 0.014)

    def anim_stagger(t, _f):
        ph = t * 2.0 * math.pi
        s, c, wob = math.sin(ph), math.cos(ph), math.sin(ph * 0.5 + 0.3)
        pose_rot("Thigh.L", rx=-0.38 * s, ry=0.10 * wob)
        pose_rot("Shin.L", rx=max(0.0, 0.52 * s + 0.20))
        pose_rot("Thigh.R", rx=0.40 * s - 0.08, ry=-0.10 * wob)
        pose_rot("Shin.R", rx=max(0.0, -0.55 * s + 0.24))
        pose_rot("Hips", rx=-0.07, ry=0.16 * s, rz=0.15 * c)
        pose_rot("Spine", rx=-0.09, ry=-0.20 * s, rz=0.09 * wob)
        pose_rot("Chest", rx=-0.05, ry=0.16 * c)
        pose_rot("Head", rx=0.13 * s, ry=-0.18 * s, rz=0.16 * wob)
        pose_rot("UpperArm.L", rx=0.40 * c, ry=0.35 + 0.20 * s)
        pose_rot("LowerArm.L", rx=-0.42 - 0.18 * s)
        pose_rot("UpperArm.R", rx=-0.42 + 0.08 * s, ry=0.14, rz=0.22)
        pose_rot("LowerArm.R", rx=-1.14 + 0.10 * c, ry=0.35, rz=0.22)
        pbs["Hips"].location = (0.07 * s, 0.0, 0.028 * abs(c) - 0.032)

    def anim_drink(t, _f):
        if t < 0.28:
            k = _smoothstep(0.0, 0.28, t)
        elif t < 0.68:
            k = 1.0
        else:
            k = 1.0 - _smoothstep(0.68, 1.0, t)
        gulp = math.sin(t * math.pi * 6.0) * 0.035 if 0.30 <= t <= 0.64 else 0.0
        pose_rot("Spine", rx=0.05 * k)
        pose_rot("Chest", rx=0.09 * k, rz=-0.04)
        pose_rot("Head", rx=0.34 * k + gulp, rz=-0.04 * k)
        pose_rot("UpperArm.R", rx=-0.42 - 0.78 * k, ry=0.14 + 0.24 * k, rz=0.22 + 0.10 * k)
        pose_rot("LowerArm.R", rx=-1.18 - 0.56 * k, ry=0.35, rz=0.24)
        pose_rot("Hand.R", rx=0.22 * k, ry=-0.40, rz=-1.15)
        pose_rot("UpperArm.L", rx=-0.05, ry=0.06)
        pose_rot("LowerArm.L", rx=-0.18)

    def anim_wave(t, _f):
        raise_k = _smoothstep(0.0, 0.22, t) if t < 0.8 else (1.0 - _smoothstep(0.8, 1.0, t))
        wave_s = math.sin(t * math.pi * 6.0) * raise_k
        pose_rot("Chest", rx=0.03 * raise_k, rz=0.07 * raise_k)
        pose_rot("Head", rx=-0.03 * raise_k, ry=-0.07 * raise_k, rz=0.09 * raise_k)
        pose_rot("UpperArm.L", rx=-0.40 * raise_k, ry=1.42 * raise_k)
        pose_rot("LowerArm.L", rx=-0.32 * raise_k, ry=0.92 * raise_k + 0.40 * wave_s)
        pose_rot("Hand.L", ry=0.26 * wave_s)
        pose_rot("UpperArm.R", rx=-0.04, ry=-0.04)
        pose_rot("LowerArm.R", rx=-0.18)

    def anim_talk(t, _f):
        ph = t * 2.0 * math.pi
        g, g2 = math.sin(ph), math.sin(ph * 2.0 + 0.5)
        pose_rot("Spine", rx=-0.015 + 0.018 * g)
        pose_rot("Chest", rx=-0.02 + 0.02 * g2, rz=0.05 * g)
        pose_rot("Head", rx=-0.05 * g2 + 0.02, rz=0.08 * g)
        pose_rot("UpperArm.L", rx=-0.34 - 0.14 * g, ry=0.10 + 0.05 * g2)
        pose_rot("LowerArm.L", rx=-0.68 - 0.22 * max(0.0, g))
        pose_rot("UpperArm.R", rx=-0.28 + 0.10 * g, ry=-0.08 - 0.04 * g2)
        pose_rot("LowerArm.R", rx=-0.56 - 0.20 * max(0.0, -g))

    dispatch = {
        "Idle": (60, anim_idle),
        "HoldIdle": (60, anim_hold_idle),
        "Walk": (32, anim_walk),
        "Stagger": (48, anim_stagger),
        "Drink": (54, anim_drink),
        "Wave": (42, anim_wave),
        "Talk": (48, anim_talk),
    }
    for cn in clip_names:
        if cn in dispatch:
            length, fn = dispatch[cn]
            push_clip(cn, length, fn)


def build_character(spec, col, face_landmarks=None):
    name = spec["name"]
    hs = spec.get("height_scale", 1.0)
    sw = spec.get("shoulder_w", 1.0)
    tw = spec.get("torso_w", 1.0)
    ww = spec.get("waist_w", 1.0)
    h_sc = spec.get("head_scale", (1.0, 1.0, 1.0))

    mat_skin = spec["mat_skin"]
    mat_face = spec.get("mat_face")
    mat_hair = spec["mat_hair"]
    mat_top = spec["mat_top"]
    mat_top_front = spec.get("mat_top_front")
    mat_pants = spec["mat_pants"]
    mat_shoe = spec["mat_shoe"]
    mat_sole = spec["mat_sole"]

    def scz(z):
        return z * hs

    joints = {
        "hips": (0.0, 0.0, scz(0.90)),
        "spine": (0.0, 0.0, scz(1.04)),
        "chest": (0.0, 0.0, scz(1.22)),
        "neck": (0.0, 0.0, scz(1.45)),
        "head_base": (0.0, 0.0, scz(1.505)),
        "head_top": (0.0, 0.0, scz(1.75)),
        "sh_L": (0.172 * sw, 0.008, scz(1.385)),
        "el_L": (0.232 * sw, 0.012, scz(1.125)),
        "wr_L": (0.262 * sw, -0.020, scz(0.880)),
        "ha_L": (0.270 * sw, -0.030, scz(0.775)),
        "sh_R": (-0.172 * sw, 0.008, scz(1.385)),
        "el_R": (-0.232 * sw, 0.012, scz(1.125)),
        "wr_R": (-0.262 * sw, -0.020, scz(0.880)),
        "ha_R": (-0.270 * sw, -0.030, scz(0.775)),
        "hip_L": (0.092 * ww, 0.0, scz(0.90)),
        "kn_L": (0.095 * ww, -0.012, scz(0.49)),
        "an_L": (0.095 * ww, 0.012, scz(0.088)),
        "to_L": (0.095 * ww, -0.14, scz(0.028)),
        "hip_R": (-0.092 * ww, 0.0, scz(0.90)),
        "kn_R": (-0.095 * ww, -0.012, scz(0.49)),
        "an_R": (-0.095 * ww, 0.012, scz(0.088)),
        "to_R": (-0.095 * ww, -0.14, scz(0.028)),
    }

    arm_obj = build_armature(f"{name}_Armature", joints, col)
    w_torso = make_torso_weight_fn(joints)
    w_head = lambda _co: {"Head": 1.0}
    w_neck = lambda co: {"Neck": 1.0 - _smoothstep(scz(1.48), scz(1.54), co.z), "Head": _smoothstep(scz(1.48), scz(1.54), co.z)}

    # --- Head, Ears, Neck, Eyes/Mouth, Hair (compact natural human neck proportion!) ---
    hc = (0.0, -0.008, scz(1.618))
    head = build_sculpted_head(f"{name}_Head", hc, h_sc, mat_skin, mat_face=mat_face, face_landmarks=face_landmarks, col=col)
    assign_part_weights(head, arm_obj, w_head)

    for e in build_ears(name, hc, h_sc, mat_skin, col):
        assign_part_weights(e, arm_obj, w_head)

    neck = _loft_tube(
        f"{name}_Neck",
        [
            (0.0, 0.006, scz(1.41), 0.068 * tw, 0.066, 1.0),
            (0.0, 0.004, scz(1.48), 0.060 * tw, 0.059, 1.0),
            (0.0, 0.000, scz(1.54), 0.059 * tw, 0.058, 1.0),
        ],
        segs=18, mat=mat_skin, col=col,
    )
    assign_part_weights(neck, arm_obj, w_neck)

    if mat_face is None:
        m_mouth = spec.get("mat_mouth", spec["mat_eye_iris"])
        for p in build_stylized_face_features(name, hc, h_sc, spec["mat_eye_white"], spec["mat_eye_iris"], mat_hair, m_mouth, col):
            assign_part_weights(p, arm_obj, w_head)

    for hp in build_hair_cap(name, hc, h_sc, mat_hair, col, style=spec.get("hair_style", "player_bangs")):
        assign_part_weights(hp, arm_obj, w_head)

    # --- Torso (wider cleanly over pelvis to prevent ANY Z-fighting!) ---
    is_hoodie = spec.get("is_hoodie", False)
    torso_profiles = [
        (0.0, 0.000, scz(0.880), 0.184 * ww, 0.128 * tw, 0.90),
        (0.0, 0.000, scz(0.96), 0.174 * ww, 0.119 * tw, 0.90),
        (0.0, -0.004, scz(1.09), 0.162 * ww, 0.114 * tw, 0.88),
        (0.0, -0.006, scz(1.23), 0.178 * tw, 0.122 * tw, 0.88),
        (0.0, -0.004, scz(1.36), 0.194 * sw, 0.118 * tw, 0.92),
        (0.0, 0.004, scz(1.438), 0.148 * sw, 0.098 * tw, 0.96),
        (0.0, 0.006, scz(1.472), 0.092 * tw, 0.076, 1.0),
    ]
    torso = _loft_tube(f"{name}_Torso", torso_profiles, segs=26, mat=mat_top, col=col, uv_scale=(2.0, 1.0))
    assign_part_weights(torso, arm_obj, w_torso)

    if mat_top_front is not None:
        chest_profs = [
            (0.0, 0.000, scz(0.92), 0.174 * ww, 0.119 * tw, 0.88),
            (0.0, -0.004, scz(1.07), 0.162 * ww, 0.114 * tw, 0.86),
            (0.0, -0.006, scz(1.21), 0.176 * tw, 0.122 * tw, 0.84),
            (0.0, -0.004, scz(1.34), 0.192 * sw, 0.120 * tw, 0.82),
            (0.0, 0.002, scz(1.418), 0.170 * sw, 0.104 * tw, 0.84),
        ]
        front = build_front_print_overlay(f"{name}_TorsoFront", chest_profs, mat_top_front, col)
        assign_part_weights(front, arm_obj, w_torso)

    if is_hoodie:
        # Smooth continuous draped hood collar wrapping seamlessly around the neck!
        collar_pts = []
        for s in range(17):
            # -125 deg (front-left) around back (+Y) to +125 deg (front-right)
            ang = math.radians(-125.0 + s * (250.0 / 16.0)) + math.pi * 0.5  # center at +Y
            ca, sa = math.cos(ang), math.sin(ang)
            r_x = 0.106 * tw
            r_y = 0.102 * tw if sa > 0 else 0.088
            z_c = scz(1.448) + (0.015 if sa > 0 else -0.010)
            rad = 0.042 if sa > 0 else 0.024
            collar_pts.append((Vector((ca * r_x, sa * r_y + 0.016, z_c)), rad, rad * 0.78))
        collar = _make_polyline_tube(f"{name}_HoodCollar", collar_pts, segs=12, mat=mat_top, col=col)
        assign_part_weights(collar, arm_obj, lambda _co: {"Chest": 0.90, "Neck": 0.10})
        # Hanging soft hood drawstrings (strictly OUTSIDE chest surface!)
        for side, sign in (("L", 1.0), ("R", -1.0)):
            ds = _make_polyline_tube(
                f"{name}_Drawstring_{side}",
                [
                    (Vector((sign * 0.044, -0.108 * tw, scz(1.432))), 0.0052, 0.0052),
                    (Vector((sign * 0.048, -0.132 * tw, scz(1.335))), 0.0050, 0.0050),
                    (Vector((sign * 0.050, -0.132 * tw, scz(1.240))), 0.0062, 0.0062),
                ],
                segs=8, mat=mat_top, col=col,
            )
            assign_part_weights(ds, arm_obj, lambda _co: {"Chest": 1.0})

    # --- NPC Accessories (sleek & contoured!) ---
    for acc in spec.get("accessories", []):
        kind, amat = acc["kind"], acc["mat"]
        if kind == "apron":
            ap_profs = [
                (0.0, -0.012, scz(0.56), 0.184 * ww, 0.130 * tw, 0.82),
                (0.0, -0.010, scz(0.90), 0.186 * ww, 0.130 * tw, 0.82),
                (0.0, -0.010, scz(1.06), 0.174 * ww, 0.124 * tw, 0.82),
                (0.0, -0.010, scz(1.36), 0.132 * tw, 0.130 * tw, 0.78),
            ]
            ap = build_front_print_overlay(f"{name}_Apron", ap_profs, amat, col)
            assign_part_weights(ap, arm_obj, lambda co: {"Hips": 1.0} if co.z < scz(0.92) else w_torso(co))
        elif kind == "towel":
            tw_pts = [
                (Vector((0.125 * sw, -0.095, scz(1.36))), 0.032, 0.014),
                (Vector((0.125 * sw, 0.005, scz(1.425))), 0.034, 0.014),
                (Vector((0.125 * sw, 0.100, scz(1.34))), 0.032, 0.014),
            ]
            towel = _make_polyline_tube(f"{name}_Towel", tw_pts, segs=10, mat=amat, col=col)
            assign_part_weights(towel, arm_obj, lambda _co: {"Chest": 1.0})
        elif kind == "beard":
            # Sleek contoured jawline beard hugging chin strictly BELOW the mouth!
            bd_pts = [
                (Vector((-0.072 * h_sc[0], -0.032 * h_sc[1], scz(1.588))), 0.012, 0.012),
                (Vector((-0.056 * h_sc[0], -0.074 * h_sc[1], scz(1.550))), 0.018, 0.016),
                (Vector((0.000 * h_sc[0], -0.088 * h_sc[1], scz(1.534))), 0.024, 0.020),
                (Vector((0.056 * h_sc[0], -0.074 * h_sc[1], scz(1.550))), 0.018, 0.016),
                (Vector((0.072 * h_sc[0], -0.032 * h_sc[1], scz(1.588))), 0.012, 0.012),
            ]
            bd = _make_polyline_tube(f"{name}_Beard", bd_pts, segs=10, mat=amat, col=col)
            assign_part_weights(bd, arm_obj, w_head)
        elif kind == "sunglasses":
            # Sleek curved wraparound lenses hugging brow/eyes!
            sg_pts = [
                (Vector((-0.078 * h_sc[0], -0.048 * h_sc[1], scz(1.634))), 0.008, 0.006),
                (Vector((-0.042 * h_sc[0], -0.098 * h_sc[1], scz(1.634))), 0.018, 0.008),
                (Vector((0.000 * h_sc[0], -0.106 * h_sc[1], scz(1.636))), 0.010, 0.006),
                (Vector((0.042 * h_sc[0], -0.098 * h_sc[1], scz(1.634))), 0.018, 0.008),
                (Vector((0.078 * h_sc[0], -0.048 * h_sc[1], scz(1.634))), 0.008, 0.006),
            ]
            sg = _make_polyline_tube(f"{name}_Sunglasses", sg_pts, segs=10, mat=amat, col=col)
            assign_part_weights(sg, arm_obj, w_head)
        elif kind == "headphones":
            # Cozy curved neckband + sleek earcups resting on collarbones
            hp_pts = [
                (Vector((-0.068, -0.055, scz(1.465))), 0.010, 0.010),
                (Vector((-0.076, 0.018, scz(1.472))), 0.010, 0.010),
                (Vector((0.0, 0.068, scz(1.478))), 0.012, 0.010),
                (Vector((0.076, 0.018, scz(1.472))), 0.010, 0.010),
                (Vector((0.068, -0.055, scz(1.465))), 0.010, 0.010),
            ]
            band = _make_polyline_tube(f"{name}_HPBand", hp_pts, segs=8, mat=amat, col=col)
            assign_part_weights(band, arm_obj, lambda _co: {"Chest": 0.75, "Neck": 0.25})
            for side, sign in (("L", 1.0), ("R", -1.0)):
                cup = _make_sphere_part(f"{name}_HPCup_{side}", (sign * 0.074, -0.060, scz(1.452)), (0.024, 0.032, 0.030), segs=14, rings=10, mat=amat, col=col, rot=(0.25, sign * 0.35, 0.0))
                assign_part_weights(cup, arm_obj, lambda _co: {"Chest": 0.75, "Neck": 0.25})
        elif kind == "badge":
            bdg = _make_sphere_part(f"{name}_Badge", (0.095 * tw, -0.122 * tw, scz(1.30)), (0.020, 0.007, 0.020), segs=10, rings=8, mat=amat, col=col)
            assign_part_weights(bdg, arm_obj, lambda _co: {"Chest": 1.0})

    # --- Seamless Continuous Arms (NO bulbous shoulder pads, NO elbow ring seams!) ---
    arm_mat = spec.get("mat_sleeve", mat_top)
    rolled = spec.get("rolled_sleeves", False)
    for side, sign in (("L", 1.0), ("R", -1.0)):
        w_arm = make_arm_weight_fn(side, joints)
        sh = Vector(joints[f"sh_{side}"])
        el = Vector(joints[f"el_{side}"])
        wr = Vector(joints[f"wr_{side}"])
        ha = Vector(joints[f"ha_{side}"])
        anchor = sh + Vector((-sign * 0.045, 0.0, 0.0))
        if rolled:
            # Rolled short sleeve + exposed bare forearm!
            sl = _make_polyline_tube(
                f"{name}_Sleeve_{side}",
                [(anchor, 0.058 * tw, 0.058), (sh, 0.056 * tw, 0.056), (sh.lerp(el, 0.85), 0.050 * tw, 0.050)],
                segs=16, mat=arm_mat, col=col,
            )
            assign_part_weights(sl, arm_obj, w_arm)
            fa = _make_polyline_tube(
                f"{name}_Forearm_{side}",
                [(sh.lerp(el, 0.75), 0.044 * tw, 0.044), (el, 0.042 * tw, 0.042), (wr, 0.032 * tw, 0.032)],
                segs=14, mat=mat_skin, col=col,
            )
            assign_part_weights(fa, arm_obj, w_arm)
        else:
            arm_mesh = _make_polyline_tube(
                f"{name}_Arm_{side}",
                [
                    (anchor, 0.056 * tw, 0.056),
                    (sh, 0.058 * tw, 0.058),
                    (sh.lerp(el, 0.50), 0.053 * tw, 0.053),
                    (el, 0.048 * tw, 0.048),
                    (el.lerp(wr, 0.52), 0.043 * tw, 0.043),
                    (wr.lerp(ha, 0.14), 0.036 * tw, 0.036),
                ],
                segs=16, mat=arm_mat, col=col,
            )
            assign_part_weights(arm_mesh, arm_obj, w_arm)

        # Rounded sculpted hand overlapping wrist seamlessly + thumb
        hand_mid = wr.lerp(ha, 0.44)
        palm = _make_sphere_part(f"{name}_Hand_{side}", hand_mid, (0.032, 0.022, 0.048), segs=12, rings=10, mat=mat_skin, col=col)
        assign_part_weights(palm, arm_obj, lambda _co, s=side: {f"Hand.{s}": 1.0})
        thumb = _make_sphere_part(f"{name}_Thumb_{side}", hand_mid + Vector((-sign * 0.024, -0.015, 0.012)), (0.011, 0.011, 0.024), segs=8, rings=6, mat=mat_skin, col=col, rot=(0.35, -sign * 0.45, 0.0))
        assign_part_weights(thumb, arm_obj, lambda _co, s=side: {f"Hand.{s}": 1.0})

    # --- Pelvis & Seamless Continuous Legs (tucked strictly inside shirt hem — zero Z-fighting!) ---
    pelvis = _loft_tube(
        f"{name}_Pelvis",
        [
            (0.0, 0.0, scz(0.81), 0.148 * ww, 0.098 * tw, 0.90),
            (0.0, 0.0, scz(0.90), 0.146 * ww, 0.096 * tw, 0.90),
        ],
        segs=22, mat=mat_pants, col=col,
    )
    assign_part_weights(pelvis, arm_obj, lambda _co: {"Hips": 1.0})

    for side in ("L", "R"):
        w_leg = make_leg_weight_fn(side, joints)
        hip, kn, an = Vector(joints[f"hip_{side}"]), Vector(joints[f"kn_{side}"]), Vector(joints[f"an_{side}"])
        leg_mesh = _make_polyline_tube(
            f"{name}_Leg_{side}",
            [
                (hip + Vector((0.0, 0.0, 0.03)), 0.084 * ww, 0.086 * tw),
                (hip.lerp(kn, 0.45), 0.074 * ww, 0.076 * tw),
                (kn, 0.060 * ww, 0.062 * tw),
                (kn.lerp(an, 0.45), 0.056 * ww, 0.058 * tw),
                (an, 0.044 * ww, 0.046 * tw),
            ],
            segs=16, mat=mat_pants, col=col,
        )
        assign_part_weights(leg_mesh, arm_obj, w_leg)

        fx = an.x
        sole = _make_sphere_part(f"{name}_Sole_{side}", (fx, -0.052, 0.020), (0.052, 0.128, 0.020), segs=16, rings=8, mat=mat_sole, col=col, flatten_bottom_z=0.0)
        assign_part_weights(sole, arm_obj, lambda _co, s=side: {f"Foot.{s}": 1.0})
        upper = _make_sphere_part(f"{name}_Shoe_{side}", (fx, -0.048, 0.056), (0.048, 0.116, 0.040), segs=16, rings=10, mat=mat_shoe, col=col)
        assign_part_weights(upper, arm_obj, lambda _co, s=side: {f"Foot.{s}": 1.0})

    bake_character_animations(arm_obj, spec["clips"])
    return arm_obj
