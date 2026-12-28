#!/usr/bin/env python3
"""Rebuild Boris, Igor, Alexey, Lena with anatomical stylized bases, clean up Grold,
bake smooth ray-traced vertex AO (COLOR_0), assign macro cloth-fold PBR maps,
author distinct personality Idle/Talk/Walk clips, export GLBs, and render close-ups.

Preserves:
- All armature names, world placements, rotations, and 19-bone / Rigify DEF hierarchies
- DrinkSocket, Hand.L/R, Head, DEF-spine.006 bone names
- Grounding (minZ == 0.0) and glTF +Z forward (-Y in Blender)
- Idle / Talk / Walk NLA tracks
- Recognizable friend likenesses (face_igor.png, face_alexey.png, Grold head sculpt)
  and shirt graphics (hoodie_alexey.png, lena_pinta_tee.png, Grold graphic tee)
"""

from __future__ import annotations

import math
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

WORKSPACE = Path(__file__).resolve().parent.parent.parent
BLENDER_DIR = WORKSPACE / "blender"
TEX_DIR = BLENDER_DIR / "textures"
MODELS_DIR = WORKSPACE / "game" / "public" / "models"
RENDERS_DIR = BLENDER_DIR / "renders"
BLEND_PATH = BLENDER_DIR / "bar_game.blend"
RENDERS_DIR.mkdir(parents=True, exist_ok=True)


# -------------------- Image / PBR Material Helpers --------------------

_IMG_CACHE: dict[tuple[str, str], bpy.types.Image] = {}


def _load_tex(filename: str, colorspace: str = "sRGB") -> bpy.types.Image:
    key = (filename, colorspace)
    if key in _IMG_CACHE and _IMG_CACHE[key].name in bpy.data.images:
        return _IMG_CACHE[key]
    path = TEX_DIR / filename
    if not path.exists():
        raise FileNotFoundError(f"Missing texture: {path}")
    img = bpy.data.images.load(str(path), check_existing=False)
    img.name = f"v2_{path.stem}"
    img.colorspace_settings.name = colorspace
    img.pack()
    _IMG_CACHE[key] = img
    return img


def _find_packed_img(name: str) -> bpy.types.Image | None:
    im = bpy.data.images.get(name)
    if im is not None:
        return im
    stem = Path(name).stem
    for cand in bpy.data.images:
        if cand.name == stem or Path(cand.filepath).name == name:
            return cand
    return None


def _ensure_principled(mat: bpy.types.Material):
    mat.use_nodes = True
    nt = mat.node_tree
    out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None)
    if out is None:
        out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return nt, bsdf, out


def _add_uv_scale(nt, scale_xy: tuple[float, float], tag: str):
    node_name = f"_v2_map_{tag}"
    mp = nt.nodes.get(node_name)
    if mp is None:
        tc = nt.nodes.get("_v2_tc") or nt.nodes.new("ShaderNodeTexCoord")
        tc.name = "_v2_tc"
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.name = node_name
        nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])
    mp.inputs["Scale"].default_value = (scale_xy[0], scale_xy[1], 1.0)
    return mp.outputs["Vector"]


def _wire_ao_preview(mat: bpy.types.Material, attr_name: str = "Color") -> None:
    """Wire Vertex Color AO into Base Color via Multiply so Blender renders match Three.js COLOR_0."""
    nt, bsdf, _ = _ensure_principled(mat)
    if nt.nodes.get("_v2_ao_mix") is not None:
        return
    base_in = bsdf.inputs["Base Color"]
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.name = "_v2_ao_vc"
    vc.layer_name = attr_name
    mix = nt.nodes.new("ShaderNodeMix")
    mix.name = "_v2_ao_mix"
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs["Factor"].default_value = 0.88
    if base_in.is_linked:
        src_socket = base_in.links[0].from_socket
        nt.links.remove(base_in.links[0])
        nt.links.new(src_socket, mix.inputs["A"])
    else:
        mix.inputs["A"].default_value = tuple(base_in.default_value)
    nt.links.new(vc.outputs["Color"], mix.inputs["B"])
    nt.links.new(mix.outputs["Result"], base_in)


def _make_pbr_mat(
    name: str,
    *,
    rgba=(0.5, 0.5, 0.5, 1.0),
    albedo_file: str | None = None,
    albedo_img: bpy.types.Image | None = None,
    albedo_scale: tuple[float, float] = (1.0, 1.0),
    albedo_ext: str = "REPEAT",
    normal_file: str | None = None,
    normal_strength: float = 0.90,
    normal_scale: tuple[float, float] = (2.0, 2.0),
    orm_file: str | None = None,
    orm_scale: tuple[float, float] = (2.0, 2.0),
    roughness: float = 0.72,
    metallic: float = 0.0,
    specular: float = 0.32,
    sheen: float = 0.0,
    coat: float = 0.0,
    alpha: float = 1.0,
) -> bpy.types.Material:
    old = bpy.data.materials.get(name)
    if old:
        bpy.data.materials.remove(old, do_unlink=True)
    m = bpy.data.materials.new(name)
    nt, bsdf, _ = _ensure_principled(m)
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular
    if sheen > 0.0 and "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen
    if coat > 0.0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if alpha < 0.999:
        bsdf.inputs["Alpha"].default_value = alpha
        if hasattr(m, "surface_render_method"):
            m.surface_render_method = "BLENDED"
        if hasattr(m, "blend_method"):
            m.blend_method = "BLEND"

    img = albedo_img or (_load_tex(albedo_file, "sRGB") if albedo_file else None)
    if img is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        tex.extension = albedo_ext
        if albedo_scale != (1.0, 1.0):
            nt.links.new(_add_uv_scale(nt, albedo_scale, "alb"), tex.inputs["Vector"])
        else:
            tc = nt.nodes.get("_v2_tc") or nt.nodes.new("ShaderNodeTexCoord")
            tc.name = "_v2_tc"
            nt.links.new(tc.outputs["UV"], tex.inputs["Vector"])
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])

    if normal_file:
        ntex = nt.nodes.new("ShaderNodeTexImage")
        ntex.image = _load_tex(normal_file, "Non-Color")
        ntex.extension = "REPEAT"
        nt.links.new(_add_uv_scale(nt, normal_scale, "nrm"), ntex.inputs["Vector"])
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = normal_strength
        nt.links.new(ntex.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])

    if orm_file:
        otex = nt.nodes.new("ShaderNodeTexImage")
        otex.image = _load_tex(orm_file, "Non-Color")
        otex.extension = "REPEAT"
        nt.links.new(_add_uv_scale(nt, orm_scale, "orm"), otex.inputs["Vector"])
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(otex.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    return m


# -------------------- Organic Geometry & Skinning Helpers --------------------


def _smoothstep(edge0: float, edge1: float, x: float) -> float:
    if abs(edge1 - edge0) < 1e-6:
        return 1.0 if x >= edge1 else 0.0
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def _bind_weights_fn(obj: bpy.types.Object, arm_obj: bpy.types.Object, weight_fn) -> None:
    obj.parent = arm_obj
    mod = obj.modifiers.get("Armature") or obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm_obj
    valid = {b.name for b in arm_obj.data.bones}
    mesh = obj.data
    for vg in list(obj.vertex_groups):
        obj.vertex_groups.remove(vg)
    groups: dict[str, bpy.types.VertexGroup] = {}
    for v in mesh.vertices:
        wmap = weight_fn(v.co)
        total = sum(w for k, w in wmap.items() if k in valid and w > 1e-4)
        if total <= 1e-5:
            continue
        for k, w in wmap.items():
            if k not in valid or w <= 1e-4:
                continue
            vg = groups.get(k)
            if vg is None:
                vg = obj.vertex_groups.new(name=k)
                groups[k] = vg
            vg.add([v.index], float(w / total), "REPLACE")


def _finalize_bm(
    name: str,
    bm: bmesh.types.BMesh,
    mat: bpy.types.Material,
    col: bpy.types.Collection,
    arm_obj: bpy.types.Object,
    weight_fn,
    *,
    solidify: float = 0.0,
    recalc_normals: bool = True,
) -> bpy.types.Object:
    if recalc_normals:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    uv = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")
    if uv.name != "UVMap":
        uv.name = "UVMap"
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    if mesh.uv_layers and mesh.uv_layers[0].name != "UVMap":
        mesh.uv_layers[0].name = "UVMap"
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    col.objects.link(obj)
    if solidify > 0.0:
        sol = obj.modifiers.new("Solidify", "SOLIDIFY")
        sol.thickness = solidify
        sol.offset = 0.0
        sol.use_even_offset = True
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        bpy.ops.object.modifier_apply(modifier=sol.name)
        obj.select_set(False)
    _bind_weights_fn(obj, arm_obj, weight_fn)
    return obj


def _make_loft(
    name: str,
    rings_spec: list[dict],
    segs: int,
    mat: bpy.types.Material,
    col: bpy.types.Collection,
    arm_obj: bpy.types.Object,
    weight_fn,
    *,
    cap_bottom: bool = False,
    cap_top: bool = False,
    uv_scale: tuple[float, float] = (1.0, 1.0),
    solidify: float = 0.0,
    fold_amp: float = 0.0,
    fold_freq: float = 3.0,
    fold_seed: float = 0.0,
    open_front_fn=None,
) -> bpy.types.Object:
    """Build smooth superelliptical anatomical loft along Z with optional chest/back shaping & folds."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    rings = []
    n_rings = len(rings_spec)
    z_min = rings_spec[0]["z"]
    z_max = rings_spec[-1]["z"]
    z_span = max(z_max - z_min, 1e-4)

    for ri, sp in enumerate(rings_spec):
        z = sp["z"]
        cx, cy = sp.get("cx", 0.0), sp.get("cy", 0.0)
        rx, ry = sp["rx"], sp["ry"]
        sq = sp.get("sq", 0.90)  # < 1 makes chest/shoulders gently squared
        front_bulge = sp.get("front", 0.0)  # positive swells forward (-Y)
        back_bulge = sp.get("back", 0.0)  # positive swells back (+Y)
        side_bulge = sp.get("side", 0.0)  # deltoid/hip emphasis
        v_norm = (z - z_min) / z_span

        ring = []
        for s in range(segs):
            a = s * math.tau / segs
            ca, sa = math.cos(a), math.sin(a)
            # Superellipse rounding
            px = math.copysign(abs(ca) ** sq, ca) * rx
            py = math.copysign(abs(sa) ** sq, sa) * ry
            # Front/back anatomical curves (-Y is front!)
            if sa < 0.0:
                py += front_bulge * ((-sa) ** 1.6) * (0.45 + 0.55 * math.sin(abs(ca) * math.pi))
            else:
                py += back_bulge * (sa ** 1.5)
                # Subtle spine valley on back
                py -= 0.004 * abs(sa) ** 6 * (1.0 if sp.get("spine_groove") else 0.0)
            px += math.copysign(side_bulge * (abs(ca) ** 2.4), ca)
            # Organic macro cloth fold ripple
            if fold_amp > 0.0:
                rib = math.sin(v_norm * math.pi * fold_freq + a * 3.0 + fold_seed) * 0.6
                rib += math.sin(v_norm * math.pi * (fold_freq * 1.8) - a * 5.0 + fold_seed * 1.7) * 0.4
                scale_f = 1.0 + fold_amp * rib * math.sin(v_norm * math.pi)
                px *= scale_f
                py *= scale_f
            ring.append(bm.verts.new((cx + px, cy + py, z)))
        rings.append((ring, v_norm))

    for ri in range(n_rings - 1):
        r0, v0 = rings[ri]
        r1, v1 = rings[ri + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            verts = (r0[s], r0[sn], r1[sn], r1[s])
            if open_front_fn is not None:
                center = sum((vt.co for vt in verts), Vector()) / 4.0
                if open_front_fn(center):
                    continue
            f = bm.faces.new(verts)
            u0 = (s / segs) * uv_scale[0]
            u1 = ((s + 1) / segs) * uv_scale[0]
            for lp, uv_pt in zip(
                f.loops,
                ((u0, v0 * uv_scale[1]), (u1, v0 * uv_scale[1]), (u1, v1 * uv_scale[1]), (u0, v1 * uv_scale[1])),
            ):
                lp[uv].uv = uv_pt

    if cap_bottom and open_front_fn is None:
        cb = bm.verts.new((rings_spec[0].get("cx", 0.0), rings_spec[0].get("cy", 0.0), z_min))
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((rings[0][0][sn], rings[0][0][s], cb))
            for lp in f.loops:
                lp[uv].uv = (0.5, 0.0)
    if cap_top and open_front_fn is None:
        ct = bm.verts.new((rings_spec[-1].get("cx", 0.0), rings_spec[-1].get("cy", 0.0), z_max))
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((rings[-1][0][s], rings[-1][0][sn], ct))
            for lp in f.loops:
                lp[uv].uv = (0.5, 1.0)

    return _finalize_bm(name, bm, mat, col, arm_obj, weight_fn, solidify=solidify)


def _make_limb_tube(
    name: str,
    pts_spec: list[tuple[Vector, float, float]],
    segs: int,
    mat: bpy.types.Material,
    col: bpy.types.Collection,
    arm_obj: bpy.types.Object,
    weight_fn,
    *,
    cap_start: bool = True,
    cap_end: bool = True,
    uv_scale: tuple[float, float] = (1.0, 1.0),
    fold_amp: float = 0.0,
    solidify: float = 0.0,
    deform_fn=None,
) -> bpy.types.Object:
    pts = [p[0] for p in pts_spec]
    n = len(pts)
    tangs = []
    for i in range(n):
        if i == 0:
            t = pts[1] - pts[0]
        elif i == n - 1:
            t = pts[-1] - pts[-2]
        else:
            t = (pts[i + 1] - pts[i]).normalized() + (pts[i] - pts[i - 1]).normalized()
        tangs.append(t.normalized())

    ref = Vector((0.0, -1.0, 0.0)) if abs(tangs[0].x) > 0.85 else Vector((1.0, 0.0, 0.0))
    u = (ref - tangs[0] * ref.dot(tangs[0])).normalized()
    v = tangs[0].cross(u).normalized()

    cum = [0.0]
    for i in range(1, n):
        cum.append(cum[-1] + (pts[i] - pts[i - 1]).length)
    tot = max(cum[-1], 1e-5)

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    rings = []
    for i in range(n):
        if i > 0:
            u = u - tangs[i] * u.dot(tangs[i])
            if u.length < 1e-4:
                u = Vector((0.0, 0.0, 1.0)) if abs(tangs[i].x) > 0.85 else Vector((1.0, 0.0, 0.0))
            u.normalize()
            v = tangs[i].cross(u).normalized()
        _, rx, ry = pts_spec[i]
        t_norm = cum[i] / tot
        ring = []
        for s in range(segs):
            a = s * math.tau / segs
            f_mod = 1.0
            if fold_amp > 0.0:
                f_mod += fold_amp * math.sin(t_norm * math.pi * 6.0 + a * 2.0) * math.sin(t_norm * math.pi)
            pos = pts[i] + u * (math.cos(a) * rx * f_mod) + v * (math.sin(a) * ry * f_mod)
            if deform_fn is not None:
                pos = deform_fn(pos, t_norm)
            ring.append(bm.verts.new(pos))
        rings.append((ring, t_norm))

    for i in range(n - 1):
        r0, v0 = rings[i]
        r1, v1 = rings[i + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            u0 = (s / segs) * uv_scale[0]
            u1 = ((s + 1) / segs) * uv_scale[0]
            for lp, uv_pt in zip(
                f.loops,
                ((u0, v0 * uv_scale[1]), (u1, v0 * uv_scale[1]), (u1, v1 * uv_scale[1]), (u0, v1 * uv_scale[1])),
            ):
                lp[uv].uv = uv_pt

    if cap_start:
        cs = bm.verts.new(pts[0])
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((rings[0][0][sn], rings[0][0][s], cs))
            for lp in f.loops:
                lp[uv].uv = (0.5, 0.0)
    if cap_end:
        ce = bm.verts.new(pts[-1])
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((rings[-1][0][s], rings[-1][0][sn], ce))
            for lp in f.loops:
                lp[uv].uv = (0.5, 1.0)

    return _finalize_bm(name, bm, mat, col, arm_obj, weight_fn, solidify=solidify)


def _sleeve_slope_fn(sh: Vector, sgn: float, top_offset: float = 0.032):
    """Smoothly taper top edge of sleeves below the sloped trapezius/shoulder so zero horns poke up."""
    def fn(pos: Vector, t_norm: float) -> Vector:
        if t_norm < 0.35:
            outward = max(0.0, (pos.x * sgn) - (sh.x * sgn - 0.035))
            max_z = sh.z + top_offset - outward * 0.58
            if pos.z > max_z:
                pos = Vector((pos.x, pos.y, max_z - (pos.z - max_z) * 0.10))
        return pos
    return fn


def _make_articulated_hand(
    name: str,
    arm_obj: bpy.types.Object,
    side: str,
    mat_skin: bpy.types.Material,
    col: bpy.types.Collection,
    scale: float = 1.0,
) -> bpy.types.Object:
    """Articulated stylized 5-finger hand (palm + 4 curled fingers + opposable thumb)."""
    hb = arm_obj.data.bones[f"Hand.{side}"]
    wrist = hb.head_local.copy()
    tip_dir = (hb.tail_local - wrist).normalized()
    sgn = 1.0 if side == "L" else -1.0
    inward = Vector((-sgn, -0.25, 0.0)).normalized()
    fwd = Vector((0.0, -1.0, 0.0))
    palm_n = inward
    across = tip_dir.cross(palm_n).normalized()
    if across.y > 0:
        across = -across  # ensure +across points toward -Y (thumb side / forward)

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    def add_seg_chain(pts_r, segs=8):
        rings = []
        for i, (pt, rx, ry) in enumerate(pts_r):
            if i == 0:
                t = pts_r[1][0] - pt
            elif i == len(pts_r) - 1:
                t = pt - pts_r[i - 1][0]
            else:
                t = (pts_r[i + 1][0] - pts_r[i - 1][0])
            t = t.normalized()
            u = (palm_n - t * palm_n.dot(t))
            if u.length < 1e-4:
                u = across
            u = u.normalized()
            v = t.cross(u).normalized()
            ring = [
                bm.verts.new(pt + u * (math.cos(s * math.tau / segs) * rx) + v * (math.sin(s * math.tau / segs) * ry))
                for s in range(segs)
            ]
            rings.append(ring)
        for i in range(len(rings) - 1):
            r0, r1 = rings[i], rings[i + 1]
            for s in range(segs):
                sn = (s + 1) % segs
                f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
                for lp in f.loops:
                    lp[uv].uv = (0.5, 0.5)
        for ring, rev in ((rings[0], True), (rings[-1], False)):
            c = bm.verts.new(sum((vt.co for vt in ring), Vector()) / len(ring))
            for s in range(segs):
                sn = (s + 1) % segs
                f = bm.faces.new((ring[sn], ring[s], c) if rev else (ring[s], ring[sn], c))
                for lp in f.loops:
                    lp[uv].uv = (0.5, 0.5)

    # Palm wedge
    palm_len = 0.068 * scale
    add_seg_chain([
        (wrist - tip_dir * (0.010 * scale), 0.019 * scale, 0.028 * scale),
        (wrist + tip_dir * (palm_len * 0.45), 0.018 * scale, 0.036 * scale),
        (wrist + tip_dir * palm_len, 0.015 * scale, 0.038 * scale),
    ], segs=10)

    # 4 curled fingers (index toward front +across, pinky toward back -across)
    specs = [
        (0.026, 0.056, 0.0086),  # index
        (0.009, 0.062, 0.0089),  # middle
        (-0.009, 0.057, 0.0083),  # ring
        (-0.026, 0.045, 0.0072),  # pinky
    ]
    for off_a, flen, r0 in specs:
        base = wrist + tip_dir * (palm_len * 0.94) + across * (off_a * scale)
        p1 = base + tip_dir * (flen * 0.46 * scale) + inward * (0.007 * scale)
        p2 = p1 + tip_dir * (flen * 0.42 * scale) + inward * (0.017 * scale)
        p3 = p2 + tip_dir * (flen * 0.24 * scale) + inward * (0.016 * scale)
        add_seg_chain([
            (base, r0 * scale, r0 * 1.05 * scale),
            (p1, r0 * 0.90 * scale, r0 * 0.92 * scale),
            (p2, r0 * 0.78 * scale, r0 * 0.78 * scale),
            (p3, r0 * 0.52 * scale, r0 * 0.52 * scale),
        ], segs=7)

    # Opposable thumb angled forward
    tb0 = wrist + tip_dir * (0.022 * scale) + across * (0.028 * scale) + inward * (0.008 * scale)
    tb1 = tb0 + tip_dir * (0.026 * scale) + across * (0.022 * scale) + inward * (0.014 * scale) + fwd * (0.008 * scale)
    tb2 = tb1 + tip_dir * (0.022 * scale) + across * (0.008 * scale) + inward * (0.018 * scale)
    add_seg_chain([
        (tb0, 0.012 * scale, 0.011 * scale),
        (tb1, 0.010 * scale, 0.0095 * scale),
        (tb2, 0.0072 * scale, 0.0072 * scale),
    ], segs=7)

    bname = f"Hand.{side}"
    return _finalize_bm(name, bm, mat_skin, col, arm_obj, lambda co: {bname: 1.0})


def _make_sculpted_shoe(
    name_prefix: str,
    arm_obj: bpy.types.Object,
    side: str,
    mat_upper: bpy.types.Material,
    mat_sole: bpy.types.Material,
    mat_lace: bpy.types.Material,
    col: bpy.types.Collection,
    *,
    is_boot: bool = False,
    sole_h: float = 0.028,
    width_scale: float = 1.0,
) -> list[bpy.types.Object]:
    fb = arm_obj.data.bones[f"Foot.{side}"]
    ankle = fb.head_local
    fx = ankle.x
    heel_y = ankle.y + 0.048
    toe_y = ankle.y - 0.195 * (1.06 if is_boot else 1.0)
    mid_y = (heel_y + toe_y) * 0.5
    flen = heel_y - toe_y
    half_w = 0.052 * width_scale
    bname = f"Foot.{side}"
    objs = []

    def shoe_profile(t: float) -> float:
        # Realistic tapered heel -> wide ball -> rounded toe box
        if t < 0.25:
            return 0.68 + 0.22 * math.sin((t / 0.25) * math.pi * 0.5)
        if t < 0.68:
            return 0.90 + 0.14 * math.sin(((t - 0.25) / 0.43) * math.pi)
        return 0.90 * math.sqrt(max(0.0, 1.0 - ((t - 0.68) / 0.32) ** 2))

    # Contoured sole + welt grounded strictly at Z = 0.0!
    bm_s = bmesh.new()
    uv_s = bm_s.loops.layers.uv.new("UVMap")
    segs = 18
    sole_rings = []
    for zi, zval, inset in ((0, 0.0, 0.96), (1, sole_h * 0.45, 1.04), (2, sole_h, 1.0)):
        ring = []
        for s in range(segs):
            a = s * math.tau / segs
            # param along length t in [0..1]
            ny = math.sin(a)
            t = 0.5 - 0.5 * ny
            w = shoe_profile(t) * half_w * inset
            px = fx + math.cos(a) * w
            py = mid_y + ny * flen * 0.5
            # Slight athletic toe rocker
            lift = max(0.0, (t - 0.72) / 0.28) ** 2 * 0.012 if zi == 0 else 0.0
            ring.append(bm_s.verts.new((px, py, zval + lift)))
        sole_rings.append((ring, zi / 2.0))
    for i in range(2):
        r0, v0 = sole_rings[i]
        r1, v1 = sole_rings[i + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm_s.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            for lp in f.loops:
                lp[uv_s].uv = (s / segs, v0)
    # Bottom & top caps
    cb = bm_s.verts.new((fx, mid_y, 0.0))
    ct = bm_s.verts.new((fx, mid_y, sole_h))
    for s in range(segs):
        sn = (s + 1) % segs
        f1 = bm_s.faces.new((sole_rings[0][0][sn], sole_rings[0][0][s], cb))
        f2 = bm_s.faces.new((sole_rings[2][0][s], sole_rings[2][0][sn], ct))
        for lp in (*f1.loops, *f2.loops):
            lp[uv_s].uv = (0.5, 0.5)
    objs.append(_finalize_bm(f"{name_prefix}_Sole_{side}", bm_s, mat_sole, col, arm_obj, lambda co: {bname: 1.0}))

    # Upper vamp + ankle collar + tongue
    bm_u = bmesh.new()
    uv_u = bm_u.loops.layers.uv.new("UVMap")
    top_h = 0.148 if is_boot else 0.098
    up_rings = []
    for zi, frac in enumerate((0.0, 0.30, 0.62, 0.88, 1.0)):
        ring = []
        for s in range(segs):
            a = s * math.tau / segs
            ny = math.sin(a)
            t = 0.5 - 0.5 * ny
            w = shoe_profile(t) * half_w * (0.98 - 0.16 * frac)
            # Slope down cleanly over the instep & toe box
            front_drop = _smoothstep(0.32, 0.92, t)
            max_z_here = top_h * (1.0 - 0.56 * front_drop) if not is_boot else top_h * (1.0 - 0.58 * _smoothstep(0.38, 0.92, t))
            z = sole_h * 0.92 + frac * (max_z_here - sole_h * 0.62)
            py = mid_y + ny * flen * 0.49
            # Pull ankle opening back on upper rings
            if frac > 0.55 and ny < 0.0:
                py += (frac - 0.55) * 0.08 * (-ny)
            px = fx + math.cos(a) * w
            ring.append(bm_u.verts.new((px, py, z)))
        up_rings.append((ring, frac))
    for i in range(len(up_rings) - 1):
        r0, v0 = up_rings[i]
        r1, v1 = up_rings[i + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm_u.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            for lp in f.loops:
                lp[uv_u].uv = (s / segs * 2.0, v0)
    # Close toe dome cap
    ctu = bm_u.verts.new((fx, ankle.y - 0.02, top_h * 0.86))
    for s in range(segs):
        sn = (s + 1) % segs
        f = bm_u.faces.new((up_rings[-1][0][s], up_rings[-1][0][sn], ctu))
        for lp in f.loops:
            lp[uv_u].uv = (0.5, 0.9)
    objs.append(_finalize_bm(f"{name_prefix}_Upper_{side}", bm_u, mat_upper, col, arm_obj, lambda co: {bname: 1.0}))

    # Raised crisp laces across instep
    bm_l = bmesh.new()
    uv_l = bm_l.loops.layers.uv.new("UVMap")
    n_laces = 4 if is_boot else 3
    for li in range(n_laces):
        k = li / max(n_laces - 1, 1)
        ly = ankle.y - 0.040 - k * 0.068
        lz = (0.098 - k * 0.024) if is_boot else (0.082 - k * 0.020)
        lw = (0.026 + k * 0.004) * width_scale
        pts = [
            Vector((fx - lw, ly, lz - 0.004)),
            Vector((fx, ly - 0.004, lz + 0.006)),
            Vector((fx + lw, ly, lz - 0.004)),
        ]
        prev_ring = None
        for p in pts:
            r = [bm_l.verts.new(p + Vector((0.0, math.cos(q * math.tau / 6) * 0.0045, math.sin(q * math.tau / 6) * 0.0032))) for q in range(6)]
            if prev_ring:
                for q in range(6):
                    qn = (q + 1) % 6
                    f = bm_l.faces.new((prev_ring[q], prev_ring[qn], r[qn], r[q]))
                    for lp in f.loops:
                        lp[uv_l].uv = (0.5, 0.5)
            prev_ring = r
    objs.append(_finalize_bm(f"{name_prefix}_Laces_{side}", bm_l, mat_lace, col, arm_obj, lambda co: {bname: 1.0}))
    return objs


def _make_anatomical_head(
    name: str,
    arm_obj: bpy.types.Object,
    mat_skin: bpy.types.Material,
    col: bpy.types.Collection,
    *,
    mat_face_photo: bpy.types.Material | None = None,
    face_uv_box: tuple[float, float, float, float] = (0.50, 0.48, 0.40, 0.46),
    head_rx: float = 0.094,
    head_ry: float = 0.106,
    head_rz: float = 0.122,
    jaw_strength: float = 1.0,
    female: bool = False,
) -> tuple[list[bpy.types.Object], dict]:
    """Build sculpted anatomical head with brow, eye sockets, nose, lips, jawline, chin, neck, and 3D ears."""
    nb = arm_obj.data.bones["Neck"]
    hb = arm_obj.data.bones["Head"]
    neck_base = nb.head_local.z - 0.045
    head_cz = hb.head_local.z + (hb.tail_local.z - hb.head_local.z) * 0.51
    head_cy = -0.006
    head_cx = 0.0

    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=40, v_segments=28, radius=1.0)
    uv = bm.loops.layers.uv.new("UVMap")

    # Deform unit sphere into refined human cranium + sculpted facial features
    for v in bm.verts:
        nx, ny, nz = v.co.x, v.co.y, v.co.z
        x = nx * head_rx
        y = ny * head_ry
        z = nz * head_rz

        # Taper lower face into realistic jawline & chin (front is -Y!)
        if nz < 0.0:
            t_low = -nz
            jaw_taper = (1.0 - (0.36 if female else 0.25) * (t_low ** 1.4))
            x *= jaw_taper
            if not female and ny < 0.1 and -0.78 < nz < -0.22:
                x *= 1.0 + 0.09 * jaw_strength * math.sin(((-nz - 0.22) / 0.56) * math.pi)
            if ny < 0.0:
                y *= 1.0 - 0.14 * (t_low ** 1.6)
                chin = math.exp(-((nx / 0.34) ** 2 + ((nz + 0.86) / 0.22) ** 2))
                y -= (0.012 if female else (0.008 if mat_face_photo else 0.016)) * chin
            else:
                y *= 1.0 - 0.38 * (t_low ** 1.1)

        if ny > 0.0 and nz > -0.2:
            y += 0.014 * (ny ** 1.5) * math.cos(nz * 1.1)

        if abs(nx) > 0.5 and 0.05 < nz < 0.5:
            x *= 0.96
        if ny < -0.15 and mat_face_photo is None:
            cheek = math.exp(-(((abs(nx) - 0.50) / 0.26) ** 2 + ((nz + 0.12) / 0.24) ** 2))
            y -= 0.008 * cheek
            x += math.copysign(0.004 * cheek, nx)
            brow = math.exp(-((nx / 0.65) ** 2 + ((nz - 0.25) / 0.12) ** 2))
            y -= (0.005 if female else 0.010) * brow
            eye_d = math.exp(-(((abs(nx) - 0.33) / 0.17) ** 2 + ((nz - 0.06) / 0.12) ** 2))
            y += 0.013 * eye_d
            nose_bridge = math.exp(-((nx / 0.12) ** 2 + ((nz + 0.04) / 0.21) ** 2))
            nose_tip = math.exp(-((nx / 0.13) ** 2 + ((nz + 0.23) / 0.10) ** 2))
            nostrils = math.exp(-(((abs(nx) - 0.11) / 0.065) ** 2 + ((nz + 0.27) / 0.06) ** 2))
            y -= (0.016 if female else 0.022) * nose_bridge + (0.013 if female else 0.018) * nose_tip + 0.005 * nostrils
            mound = math.exp(-((nx / 0.34) ** 2 + ((nz + 0.49) / 0.18) ** 2))
            y -= 0.008 * mound
            lip_u = math.exp(-((nx / 0.22) ** 2 + ((nz + 0.44) / 0.045) ** 2))
            lip_l = math.exp(-((nx / 0.19) ** 2 + ((nz + 0.54) / 0.05) ** 2))
            lip_line = math.exp(-((nx / 0.25) ** 2 + ((nz + 0.49) / 0.022) ** 2))
            y -= (0.006 * lip_u + 0.0065 * lip_l - 0.004 * lip_line)
        elif ny < -0.15 and mat_face_photo is not None:
            # Gentle subtle nose/brow relief only so photo-projected likeness stays undistorted!
            nose_soft = math.exp(-((nx / 0.16) ** 2 + ((nz + 0.14) / 0.20) ** 2))
            y -= 0.006 * nose_soft

        v.co = Vector((head_cx + x, head_cy + y, head_cz + z))

    # UV unwrap: photo-face front mask vs smooth skin wrap
    objs = []
    if mat_face_photo is not None:
        # Mark front face region to use photo texture mapped precisely to detected feature bounds
        u_ctr, v_ctr, u_span, v_span = face_uv_box
        bm.faces.ensure_lookup_table()
        for f in bm.faces:
            c = f.calc_center_median()
            rx_n = (c.x - head_cx) / (head_rx * 0.96)
            rz_n = (c.z - head_cz) / (head_rz * 0.96)
            is_front = c.y < (head_cy - 0.004) and (rx_n * rx_n + (rz_n + 0.04) ** 2) < 0.98
            f.material_index = 1 if is_front else 0
            for lp in f.loops:
                co = lp.vert.co
                if is_front:
                    u = u_ctr + ((co.x - head_cx) / (head_rx * 1.90)) * u_span
                    vv = v_ctr + ((co.z - head_cz) / (head_rz * 1.85)) * v_span
                    lp[uv].uv = (max(0.01, min(0.99, u)), max(0.01, min(0.99, vv)))
                else:
                    ang = math.atan2(co.y - head_cy, co.x - head_cx)
                    lp[uv].uv = (0.5 + ang / math.tau, 0.5 + (co.z - head_cz) / (head_rz * 2.1))
    else:
        for f in bm.faces:
            for lp in f.loops:
                co = lp.vert.co
                ang = math.atan2(co.y - head_cy, co.x - head_cx)
                lp[uv].uv = (0.5 + ang / math.tau, 0.5 + (co.z - head_cz) / (head_rz * 2.1))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(f"{name}_Head")
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    head_obj = bpy.data.objects.new(f"{name}_Head", mesh)
    head_obj.data.materials.append(mat_skin)
    if mat_face_photo is not None:
        head_obj.data.materials.append(mat_face_photo)
    col.objects.link(head_obj)
    _bind_weights_fn(head_obj, arm_obj, lambda co: {"Head": 1.0})
    objs.append(head_obj)

    # Sculpted neck blending organically into collarbone & jaw underside
    neck_r = head_rx * (0.48 if female else 0.58)
    objs.append(_make_loft(
        f"{name}_Neck",
        [
            {"z": neck_base, "rx": neck_r * 1.48, "ry": neck_r * 1.24, "cy": 0.010},
            {"z": neck_base + 0.045, "rx": neck_r * 1.12, "ry": neck_r * 1.04, "cy": 0.005},
            {"z": nb.tail_local.z + 0.015, "rx": neck_r * 0.96, "ry": neck_r * 0.98, "cy": 0.002},
            {"z": head_cz - head_rz * 0.48, "rx": neck_r * 0.98, "ry": neck_r * 1.00, "cy": -0.002},
        ],
        18, mat_skin, col, arm_obj,
        lambda co: {"Chest": 1.0 - _smoothstep(neck_base, nb.head_local.z + 0.03, co.z), "Neck": _smoothstep(neck_base, nb.head_local.z + 0.03, co.z) * (1.0 - _smoothstep(nb.tail_local.z - 0.01, nb.tail_local.z + 0.03, co.z)), "Head": _smoothstep(nb.tail_local.z - 0.01, nb.tail_local.z + 0.03, co.z)},
    ))

    # Sculpted 3D ears (outer helix rim + inner bowl)
    for sgn, side in ((1.0, "L"), (-1.0, "R")):
        bm_e = bmesh.new()
        bmesh.ops.create_uvsphere(bm_e, u_segments=12, v_segments=10, radius=1.0)
        uv_e = bm_e.loops.layers.uv.new("UVMap")
        ear_x = sgn * head_rx * 0.98
        ear_y = head_cy + 0.010
        ear_z = head_cz + head_rz * 0.01
        for v in bm_e.verts:
            ex = v.co.x * 0.014 * sgn
            ey = v.co.y * 0.020
            ez = v.co.z * 0.031
            # Flare outer ear edge slightly backward
            if ex * sgn > 0:
                ey += 0.005 * (v.co.z + 0.5)
            v.co = Vector((ear_x + ex, ear_y + ey, ear_z + ez))
        for f in bm_e.faces:
            for lp in f.loops:
                lp[uv_e].uv = (0.5, 0.5)
        objs.append(_finalize_bm(f"{name}_Ear_{side}", bm_e, mat_skin, col, arm_obj, lambda co: {"Head": 1.0}))

    info = {
        "cx": head_cx, "cy": head_cy, "cz": head_cz,
        "rx": head_rx, "ry": head_ry, "rz": head_rz,
        "eye_z": head_cz + head_rz * 0.075,
        "eye_x": head_rx * 0.34,
        "eye_y": head_cy - head_ry * 0.85,
        "mouth_z": head_cz - head_rz * 0.49,
        "mouth_y": head_cy - head_ry * 0.83,
    }
    return objs, info


def _make_stylized_eyes_brows(
    name: str,
    arm_obj: bpy.types.Object,
    info: dict,
    mat_iris: bpy.types.Material,
    mat_brow: bpy.types.Material,
    mat_lash: bpy.types.Material | None,
    mat_lip: bpy.types.Material,
    col: bpy.types.Collection,
    *,
    female: bool = False,
) -> list[bpy.types.Object]:
    objs = []
    # Eyeballs oriented so UV center looks straight forward (-Y)
    for sgn, side in ((1.0, "L"), (-1.0, "R")):
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=12, radius=0.0145 if female else 0.0135)
        uv = bm.loops.layers.uv.new("UVMap")
        cx, cy, cz = sgn * info["eye_x"], info["eye_y"] + 0.004, info["eye_z"]
        for f in bm.faces:
            for lp in f.loops:
                lx, ly, lz = lp.vert.co.x, lp.vert.co.y, lp.vert.co.z
                # Planar iris projection on front (-Y) hemisphere
                u = 0.5 + lx / (0.0165 if female else 0.0155)
                v = 0.5 + lz / (0.0165 if female else 0.0155)
                lp[uv].uv = (max(0.01, min(0.99, u)), max(0.01, min(0.99, v))) if ly < 0.0 else (0.05, 0.05)
        for v in bm.verts:
            v.co += Vector((cx, cy, cz))
        objs.append(_finalize_bm(f"{name}_Eye_{side}", bm, mat_iris, col, arm_obj, lambda co: {"Head": 1.0}))

        # Curved upper eyelash arch
        if mat_lash is not None:
            pts = []
            for k in range(7):
                t = k / 6.0 - 0.5
                pts.append((
                    Vector((cx + t * 0.028 * (1.05 if female else 0.95), cy - 0.011 + abs(t) * 0.008, cz + 0.009 - t * t * 0.018)),
                    0.0028 if female else 0.0020,
                    0.0022 if female else 0.0018,
                ))
            objs.append(_make_limb_tube(f"{name}_Lash_{side}", pts, 6, mat_lash, col, arm_obj, lambda co: {"Head": 1.0}))

        # Sculpted eyebrow arch
        bpts = []
        for k in range(6):
            t = k / 5.0
            bx = sgn * (info["eye_x"] - 0.016 + t * 0.036)
            bz = info["eye_z"] + (0.025 if female else 0.022) + math.sin(t * math.pi) * (0.0055 if female else 0.002)
            by = info["eye_y"] - 0.010 + (t ** 1.8) * 0.016
            r = (0.0038 - 0.0018 * t) if female else (0.0052 - 0.0016 * t)
            bpts.append((Vector((bx, by, bz)), r, r * 0.72))
        objs.append(_make_limb_tube(f"{name}_Brow_{side}", bpts, 6, mat_brow, col, arm_obj, lambda co: {"Head": 1.0}))

    # Subtle sculpted lip tint strip following smile curve (pushed cleanly outside skin!)
    lpts = []
    for k in range(7):
        t = k / 6.0 - 0.5
        mw = 0.022 if female else 0.024
        smile = 0.0045 if female else 0.0025
        lpts.append((
            Vector((t * mw * 2.0, info["mouth_y"] - 0.0145 + t * t * 0.016, info["mouth_z"] + t * t * smile * 3.0)),
            0.0052 if female else 0.0048,
            0.0045,
        ))
    objs.append(_make_limb_tube(f"{name}_Lips", lpts, 8, mat_lip, col, arm_obj, lambda co: {"Head": 1.0}))
    return objs


def _make_layered_hair(
    name: str,
    arm_obj: bpy.types.Object,
    info: dict,
    mat_hair: bpy.types.Material,
    col: bpy.types.Collection,
    *,
    style: str = "swept_short",  # swept_short | buzz_fade | ponytail
    mat_scrunchie: bpy.types.Material | None = None,
) -> list[bpy.types.Object]:
    """Build snug hair cap PLUS overlapping tapered hair locks so silhouette reads like real hair."""
    objs = []
    cx, cy, cz = info["cx"], info["cy"], info["cz"]
    rx, ry, rz = info["rx"], info["ry"], info["rz"]

    # Base snug hair cap (covers cranium/back/sides cleanly, leaves face open!)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=18, radius=1.0)
    uv = bm.loops.layers.uv.new("UVMap")
    to_del = []
    for f in bm.faces:
        c = f.calc_center_median()
        if style == "buzz_fade":
            cut = (c.y < -0.10 and c.z < 0.36 + 0.14 * (c.x * c.x)) or (c.z < -0.22 and c.y < 0.16) or (c.z < -0.45)
        elif style == "ponytail":
            cut = (c.y < -0.08 and c.z < 0.38) or (c.z < -0.35 and c.y < 0.22) or (c.z < -0.58)
        else:  # swept_short — higher curved hairline exposing forehead/brows cleanly!
            cut = (c.y < -0.02 and c.z < 0.48 - 0.14 * abs(c.x)) or (c.z < -0.20 and c.y < 0.18) or (c.z < -0.52)
        if cut:
            to_del.append(f)
    bmesh.ops.delete(bm, geom=to_del, context="FACES")

    scale_cap = 1.045 if style == "buzz_fade" else 1.085
    for v in bm.verts:
        vx = v.co.x * rx * scale_cap
        vy = v.co.y * ry * scale_cap + 0.008
        vz = v.co.z * rz * scale_cap + 0.006
        if style == "swept_short" and v.co.z > 0.3:
            vz += 0.012 * (v.co.z - 0.3)
        v.co = Vector((cx + vx, cy + vy, cz + vz))
    for f in bm.faces:
        for lp in f.loops:
            ang = math.atan2(lp.vert.co.y - cy, lp.vert.co.x - cx)
            lp[uv].uv = (0.5 + ang / math.tau * 2.0, 0.5 + (lp.vert.co.z - cz) / (rz * 2.0))
    objs.append(_finalize_bm(f"{name}_HairCap", bm, mat_hair, col, arm_obj, lambda co: {"Head": 1.0}, solidify=0.005))

    if style == "buzz_fade":
        return objs

    # Overlapping sculpted hair locks sweeping across crown & temples!
    if style == "swept_short":
        lock_specs = [
            # (start_deg, sweep_x, length, width, lift)
            (-0.55, 0.025, 0.13, 0.022, 0.022),
            (-0.30, 0.022, 0.145, 0.024, 0.028),
            (-0.08, 0.028, 0.15, 0.025, 0.032),
            (0.14, 0.026, 0.145, 0.024, 0.030),
            (0.36, 0.022, 0.135, 0.023, 0.025),
            (0.58, 0.018, 0.12, 0.021, 0.018),
            # Side & temple locks framing face
            (-0.88, -0.006, 0.105, 0.018, 0.010),
            (0.88, 0.006, 0.105, 0.018, 0.010),
            (-0.74, -0.010, 0.115, 0.020, 0.014),
            (0.74, 0.010, 0.115, 0.020, 0.014),
        ]
        for idx, (ang, swx, length, w, lift) in enumerate(lock_specs):
            p0 = Vector((cx + math.sin(ang) * rx * 0.72, cy - math.cos(ang) * ry * 0.65, cz + rz * 0.62))
            p1 = Vector((cx + math.sin(ang) * rx * 0.78 + swx * 0.35, cy - math.cos(ang) * ry * 0.32 + 0.018, cz + rz * 0.96 + lift))
            p2 = Vector((cx + math.sin(ang) * rx * 0.66 + swx * 0.80, cy + 0.055 + length * 0.18, cz + rz * 0.86 + lift * 0.45))
            p3 = Vector((cx + math.sin(ang) * rx * 0.56 + swx, cy + 0.095 + length * 0.25, cz + rz * 0.45))
            objs.append(_make_limb_tube(
                f"{name}_HairLock_{idx}",
                [(p0, w * 0.65, w * 0.42), (p1, w, w * 0.62), (p2, w * 0.88, w * 0.54), (p3, w * 0.42, w * 0.28)],
                7, mat_hair, col, arm_obj, lambda co: {"Head": 1.0}, uv_scale=(1.0, 2.0),
            ))
        # Subtle back nape hair volume
        for idx, ax in enumerate((-0.055, -0.028, 0.0, 0.028, 0.055)):
            p0 = Vector((cx + ax, cy + ry * 0.84, cz + rz * 0.42))
            p1 = Vector((cx + ax * 1.05, cy + ry * 0.94, cz + rz * 0.08))
            p2 = Vector((cx + ax * 0.88, cy + ry * 0.76, cz - rz * 0.28))
            objs.append(_make_limb_tube(
                f"{name}_Nape_{idx}",
                [(p0, 0.022, 0.014), (p1, 0.020, 0.012), (p2, 0.010, 0.008)],
                6, mat_hair, col, arm_obj, lambda co: {"Head": 1.0},
            ))
    elif style == "ponytail":
        # Soft side-swept bangs framing Lena's forehead + full layered ponytail!
        for idx, (s, off) in enumerate([(-1.0, 0.0), (-0.55, 0.015), (-0.15, 0.02), (0.25, 0.016), (0.65, 0.010), (1.0, 0.0)]):
            bx = cx + s * rx * 0.66
            p0 = Vector((cx + s * rx * 0.24, cy - 0.015, cz + rz * 0.98))
            p1 = Vector((bx * 0.72 + off, cy - ry * 0.72, cz + rz * 0.78))
            p2 = Vector((bx * 1.06, cy - ry * 0.70, cz + rz * (0.34 if abs(s) > 0.7 else 0.48)))
            objs.append(_make_limb_tube(
                f"{name}_Bang_{idx}",
                [(p0, 0.022, 0.012), (p1, 0.024, 0.012), (p2, 0.011, 0.007)],
                7, mat_hair, col, arm_obj, lambda co: {"Head": 1.0}, uv_scale=(1.0, 1.8),
            ))
        tie_pt = Vector((cx, cy + ry * 0.98, cz + rz * 0.36))
        if mat_scrunchie is not None:
            bm_sc = bmesh.new()
            bmesh.ops.create_circle(bm_sc, cap_ends=False, radius=0.026, segments=16)
            uv_sc = bm_sc.loops.layers.uv.new("UVMap")
            # Build torus band
            bm_t = bmesh.new()
            uv_t = bm_t.loops.layers.uv.new("UVMap")
            rings = []
            for i in range(16):
                a = i * math.tau / 16
                c = tie_pt + Vector((math.cos(a) * 0.026, 0.0, math.sin(a) * 0.026))
                nrm = Vector((math.cos(a), 0.0, math.sin(a)))
                r = [bm_t.verts.new(c + nrm * (math.cos(q * math.tau / 8) * 0.011) + Vector((0, math.sin(q * math.tau / 8) * 0.013, 0))) for q in range(8)]
                rings.append(r)
            for i in range(16):
                inext = (i + 1) % 16
                for q in range(8):
                    qn = (q + 1) % 8
                    f = bm_t.faces.new((rings[i][q], rings[inext][q], rings[inext][qn], rings[i][qn]))
                    for lp in f.loops:
                        lp[uv_t].uv = (i / 16.0, q / 8.0)
            bm_sc.free()
            objs.append(_finalize_bm(f"{name}_Scrunchie", bm_t, mat_scrunchie, col, arm_obj, lambda co: {"Head": 1.0}))
        # Layered cascading ponytail locks
        tail_locks = [
            (0.0, 0.04, 0.036, 0.25),
            (-0.022, 0.025, 0.025, 0.23),
            (0.022, 0.025, 0.025, 0.23),
            (-0.016, 0.055, 0.024, 0.27),
            (0.016, 0.055, 0.024, 0.27),
            (0.0, 0.015, 0.022, 0.21),
        ]
        for idx, (ox, oy, w, drop) in enumerate(tail_locks):
            p0 = tie_pt + Vector((ox * 0.4, 0.0, 0.0))
            p1 = tie_pt + Vector((ox * 1.1, oy + 0.052, -0.02))
            p2 = tie_pt + Vector((ox * 1.35, oy + 0.088, -drop * 0.50))
            p3 = tie_pt + Vector((ox * 1.10, oy + 0.072, -drop))
            objs.append(_make_limb_tube(
                f"{name}_Tail_{idx}",
                [(p0, w * 0.58, w * 0.55), (p1, w, w * 0.85), (p2, w * 0.84, w * 0.70), (p3, w * 0.24, w * 0.22)],
                8, mat_hair, col, arm_obj, lambda co: {"Head": 1.0}, uv_scale=(1.0, 2.2),
            ))
    return objs


def _torso_weight_fn(arm_obj: bpy.types.Object):
    hz = arm_obj.data.bones["Hips"].head_local.z
    sz = arm_obj.data.bones["Spine"].head_local.z
    cz = arm_obj.data.bones["Chest"].head_local.z
    nz = arm_obj.data.bones["Neck"].head_local.z

    def wfn(co: Vector):
        z = co.z
        if z < sz:
            t = _smoothstep(hz, sz, z)
            return {"Hips": 1.0 - t * 0.65, "Spine": t * 0.65}
        if z < cz:
            t = _smoothstep(sz, cz, z)
            return {"Spine": 1.0 - t, "Chest": t}
        t = _smoothstep(cz, nz, z)
        return {"Chest": 1.0 - t * 0.12, "Neck": t * 0.12}

    return wfn


def _arm_weight_fn(arm_obj: bpy.types.Object, side: str):
    ua = arm_obj.data.bones[f"UpperArm.{side}"]
    la = arm_obj.data.bones[f"LowerArm.{side}"]
    ha = arm_obj.data.bones[f"Hand.{side}"]
    sh, el, wr = ua.head_local, la.head_local, ha.head_local
    len_u = max((el - sh).length, 1e-4)
    len_l = max((wr - el).length, 1e-4)

    def wfn(co: Vector):
        # Project along UpperArm then LowerArm smoothly around shoulder & elbow!
        tu = (co - sh).dot((el - sh).normalized()) / len_u
        tl = (co - el).dot((wr - el).normalized()) / len_l
        if tu < 0.16:
            k = _smoothstep(-0.18, 0.16, tu)
            return {"Chest": 1.0 - k, f"UpperArm.{side}": k}
        if tu < 0.85:
            return {f"UpperArm.{side}": 1.0}
        if tl < 0.22:
            k = _smoothstep(-0.18, 0.22, tl)
            return {f"UpperArm.{side}": 1.0 - k, f"LowerArm.{side}": k}
        if tl < 0.88:
            return {f"LowerArm.{side}": 1.0}
        k = _smoothstep(0.88, 1.06, tl)
        return {f"LowerArm.{side}": 1.0 - k, f"Hand.{side}": k}

    return wfn


def _leg_weight_fn(arm_obj: bpy.types.Object, side: str):
    th = arm_obj.data.bones[f"Thigh.{side}"].head_local.z
    kn = arm_obj.data.bones[f"Shin.{side}"].head_local.z
    ak = arm_obj.data.bones[f"Foot.{side}"].head_local.z

    def wfn(co: Vector):
        z = co.z
        if z > th - 0.04:
            k = _smoothstep(th - 0.04, th + 0.06, z)
            return {f"Thigh.{side}": 1.0 - k, "Hips": k}
        if z > kn + 0.05:
            return {f"Thigh.{side}": 1.0}
        if z > kn - 0.05:
            k = _smoothstep(kn - 0.05, kn + 0.05, z)
            return {f"Shin.{side}": 1.0 - k, f"Thigh.{side}": k}
        if z > ak + 0.03:
            return {f"Shin.{side}": 1.0}
        k = _smoothstep(ak - 0.02, ak + 0.05, z)
        return {f"Foot.{side}": 1.0 - k, f"Shin.{side}": k}

    return wfn


def _clear_npc_meshes(col: bpy.types.Collection, arm_obj: bpy.types.Object) -> None:
    for obj in list(col.objects):
        if obj == arm_obj or obj.type != "MESH":
            continue
        mesh = obj.data
        bpy.data.objects.remove(obj, do_unlink=True)
        if mesh.users == 0:
            bpy.data.meshes.remove(mesh)


def _consolidate_by_material(col: bpy.types.Collection, arm_obj: bpy.types.Object, prefix: str) -> list[bpy.types.Object]:
    """Merge meshes sharing the exact same single material to drastically cut draw calls."""
    by_mat: dict[str, list[bpy.types.Object]] = {}
    for obj in list(col.objects):
        if obj.type != "MESH" or obj.parent != arm_obj:
            continue
        if len(obj.data.materials) != 1 or obj.data.materials[0] is None:
            continue
        by_mat.setdefault(obj.data.materials[0].name, []).append(obj)

    bpy.ops.object.select_all(action="DESELECT")
    for mat_name, objs in by_mat.items():
        if len(objs) < 2:
            continue
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()
        joined = bpy.context.view_layer.objects.active
        safe = mat_name.replace(".", "_").replace(" ", "_")
        joined.name = f"{prefix}_{safe}"
        joined.select_set(False)
    return [o for o in col.objects if o.type == "MESH"]


# -------------------- Fast Ray-Traced Vertex AO Baker (BVHTree) --------------------


def _bake_vertex_ao(
    col: bpy.types.Collection,
    *,
    distance: float = 0.28,
    n_rays: int = 24,
    face_protect_y: float | None = None,
    face_protect_z: float | None = None,
) -> None:
    """Compute true ray-traced hemisphere Ambient Occlusion across ALL meshes in an NPC
    collection using C++ BVHTree, writing smooth COLOR_0 onto every mesh corner."""
    meshes = [o for o in col.objects if o.type == "MESH"]
    all_verts: list[Vector] = []
    all_polys: list[tuple[int, ...]] = []
    offset = 0
    for o in meshes:
        m = o.data
        for v in m.vertices:
            all_verts.append(v.co.copy())
        for p in m.polygons:
            all_polys.append(tuple(vi + offset for vi in p.vertices))
        offset += len(m.vertices)

    bvh = BVHTree.FromPolygons(all_verts, all_polys, all_triangles=False)

    # Fibonacci hemisphere directions (unit vectors with z >= 0)
    dirs = []
    golden = math.pi * (3.0 - math.sqrt(5.0))
    for i in range(n_rays):
        z = (i + 0.5) / n_rays
        r = math.sqrt(max(0.0, 1.0 - z * z))
        th = golden * i
        dirs.append(Vector((math.cos(th) * r, math.sin(th) * r, z)))

    for o in meshes:
        m = o.data
        if len(m.vertices) == 0:
            continue
        # Remove old color attrs
        while len(m.color_attributes) > 0:
            m.color_attributes.remove(m.color_attributes[0])
        ca = m.color_attributes.new(name="Color", type="BYTE_COLOR", domain="CORNER")
        m.color_attributes.active_color = ca
        m.color_attributes.render_color_index = 0

        v_ao = [1.0] * len(m.vertices)
        for v in m.vertices:
            n = v.normal.normalized()
            if n.length < 1e-4:
                n = Vector((0.0, 0.0, 1.0))
            ref = Vector((0.0, 1.0, 0.0)) if abs(n.x) > 0.8 else Vector((1.0, 0.0, 0.0))
            t1 = n.cross(ref).normalized()
            t2 = n.cross(t1).normalized()
            origin = v.co + n * 0.004
            occ = 0.0
            for d in dirs:
                rd = t1 * d.x + t2 * d.y + n * d.z
                hit_loc, _, _, hit_dist = bvh.ray_cast(origin, rd, distance)
                if hit_loc is not None and hit_dist is not None:
                    # Smooth quadratic falloff — close crevices darken strongly!
                    occ += (1.0 - hit_dist / distance) ** 1.35
            raw_ao = 1.0 - (occ / n_rays) * 1.15
            # Subtle vertical grounding gradient so shoes/lower hem feel anchored
            height_grad = 0.86 + 0.14 * _smoothstep(0.0, 1.35, v.co.z)
            ao = max(0.36, min(1.0, raw_ao * height_grad))
            # Protect front face likeness so photo faces stay warm & inviting
            if face_protect_y is not None and face_protect_z is not None:
                if v.co.y < face_protect_y and v.co.z > face_protect_z:
                    ao = max(ao, 0.84)
            v_ao[v.index] = ao

        for poly in m.polygons:
            for li in poly.loop_indices:
                vi = m.loops[li].vertex_index
                a = v_ao[vi]
                ca.data[li].color = (a, a, a, 1.0)

        for mat in m.materials:
            if mat:
                _wire_ao_preview(mat, "Color")


# -------------------- Character Builders --------------------


def rebuild_boris() -> None:
    col = bpy.data.collections["NPC_Bouncer"]
    arm = bpy.data.objects["Boris_Armature"]
    _clear_npc_meshes(col, arm)
    tw = _torso_weight_fn(arm)

    m_blazer = _make_pbr_mat("mat_boris_blazer_v2", albedo_file="boris_blazer_v2.png", albedo_scale=(2.2, 2.2), normal_file="npc_macro_cloth_normal.png", normal_strength=0.95, normal_scale=(2.4, 2.4), orm_file="npc_macro_cloth_orm.png", orm_scale=(2.4, 2.4), specular=0.28, sheen=0.18)
    m_pants = _make_pbr_mat("mat_boris_pants_v2", albedo_file="boris_pants_v2.png", albedo_scale=(2.0, 2.5), normal_file="npc_macro_cloth_normal.png", normal_strength=0.90, normal_scale=(2.4, 3.0), orm_file="npc_macro_cloth_orm.png", orm_scale=(2.4, 3.0), specular=0.26, sheen=0.14)
    m_shirt = _make_pbr_mat("mat_boris_shirt_v2", albedo_file="boris_shirt_v2.png", albedo_scale=(2.0, 2.0), normal_file="npc_macro_cloth_normal.png", normal_strength=0.65, normal_scale=(3.0, 3.0), orm_file="npc_macro_cloth_orm.png", orm_scale=(3.0, 3.0), specular=0.24)
    m_tie = _make_pbr_mat("mat_boris_tie_v2", rgba=(0.08, 0.11, 0.17, 1.0), roughness=0.38, specular=0.55, sheen=0.25)
    m_skin = _make_pbr_mat("mat_boris_skin_v2", rgba=(0.56, 0.34, 0.24, 1.0), normal_file="npc_skin_normal.png", normal_strength=0.28, normal_scale=(3.0, 3.0), orm_file="npc_skin_rough.png", orm_scale=(3.0, 3.0), specular=0.36)
    m_hair = _make_pbr_mat("mat_boris_hair_v2", albedo_file="npc_hair_dark_espresso.png", normal_file="npc_macro_hair_normal.png", normal_strength=0.95, normal_scale=(2.5, 2.5), orm_file="npc_macro_hair_orm.png", orm_scale=(2.5, 2.5), specular=0.40, sheen=0.22)
    m_iris = _make_pbr_mat("mat_boris_iris_v2", albedo_file="npc_iris_brown.png", albedo_ext="CLIP", roughness=0.08, specular=0.70, coat=0.85)
    m_lip = _make_pbr_mat("mat_boris_lip_v2", rgba=(0.55, 0.34, 0.30, 1.0), roughness=0.45, specular=0.40)
    m_leather = _make_pbr_mat("mat_boris_leather_v2", rgba=(0.07, 0.06, 0.065, 1.0), normal_file="npc_macro_leather_normal.png", normal_strength=0.95, normal_scale=(2.5, 2.5), orm_file="npc_macro_leather_orm.png", orm_scale=(2.5, 2.5), specular=0.60, coat=0.35)
    m_metal = _make_pbr_mat("mat_boris_metal_v2", rgba=(0.82, 0.85, 0.90, 1.0), roughness=0.20, metallic=0.92, specular=0.65)
    m_badge = _make_pbr_mat("mat_boris_badge_v2", albedo_file="boris_badge_v2.png", albedo_ext="CLIP", roughness=0.22, metallic=0.84, specular=0.65)
    m_glass = _make_pbr_mat("mat_boris_shades_v2", rgba=(0.03, 0.04, 0.06, 1.0), roughness=0.06, metallic=0.65, specular=0.90, coat=1.0)
    m_white = _make_pbr_mat("mat_boris_white_v2", rgba=(0.90, 0.90, 0.88, 1.0), roughness=0.62, sheen=0.18)
    m_ear = _make_pbr_mat("mat_boris_earpiece_v2", rgba=(0.84, 0.88, 0.92, 1.0), roughness=0.25, alpha=0.80)

    # Broad athletic torso (inner dress shirt visible in V-opening)
    _make_loft("Boris_Shirt", [
        {"z": 0.96, "rx": 0.168, "ry": 0.122, "sq": 0.88},
        {"z": 1.15, "rx": 0.172, "ry": 0.126, "sq": 0.86},
        {"z": 1.36, "rx": 0.210, "ry": 0.145, "front": 0.018, "sq": 0.84},
        {"z": 1.50, "rx": 0.178, "ry": 0.128, "sq": 0.86},
        {"z": 1.56, "rx": 0.088, "ry": 0.080},
    ], 26, m_shirt, col, arm, tw, fold_amp=0.012, fold_freq=4.0)

    # Crisp silk necktie & dress collar
    _make_limb_tube("Boris_Tie", [
        (Vector((0.0, -0.095, 1.535)), 0.022, 0.014),
        (Vector((0.0, -0.142, 1.445)), 0.018, 0.008),
        (Vector((0.0, -0.160, 1.290)), 0.032, 0.008),
        (Vector((0.0, -0.148, 1.225)), 0.006, 0.005),
    ], 8, m_tie, col, arm, tw)

    # Open tailored wool blazer shell with curved V-opening & real thickness!
    def blazer_open(c: Vector) -> bool:
        if c.y > -0.03:
            return False
        if c.z < 1.21:
            return False
        half_v = 0.012 + (c.z - 1.21) * 0.26
        return abs(c.x) < min(0.115, half_v)

    _make_loft("Boris_Blazer", [
        {"z": 0.84, "rx": 0.205, "ry": 0.152, "back": 0.018, "sq": 0.86},
        {"z": 0.96, "rx": 0.194, "ry": 0.142, "back": 0.014, "sq": 0.86},
        {"z": 1.12, "rx": 0.184, "ry": 0.136, "sq": 0.85},
        {"z": 1.26, "rx": 0.212, "ry": 0.150, "front": 0.022, "back": 0.010, "sq": 0.83},
        {"z": 1.40, "rx": 0.242, "ry": 0.162, "front": 0.024, "back": 0.016, "side": 0.018, "sq": 0.80, "spine_groove": True},
        {"z": 1.50, "rx": 0.228, "ry": 0.148, "side": 0.020, "sq": 0.82},
        {"z": 1.555, "rx": 0.105, "ry": 0.095, "sq": 0.90},
    ], 32, m_blazer, col, arm, tw, solidify=0.012, fold_amp=0.022, fold_freq=4.0, open_front_fn=blazer_open)

    # Continuous curved notched lapels wrapping around neck collar down to button stance
    for sgn, side in ((1.0, "L"), (-1.0, "R")):
        lpts = [
            (Vector((sgn * 0.020, -0.164, 1.215)), 0.024, 0.010),
            (Vector((sgn * 0.068, -0.172, 1.335)), 0.036, 0.012),
            (Vector((sgn * 0.098, -0.166, 1.450)), 0.040, 0.013),
            (Vector((sgn * 0.096, -0.095, 1.538)), 0.032, 0.012),
            (Vector((sgn * 0.045, 0.088, 1.558)), 0.028, 0.012),
        ]
        _make_limb_tube(f"Boris_Lapel_{side}", lpts, 8, m_blazer, col, arm, tw)

        # Curved hip pocket flap
        _make_limb_tube(f"Boris_PocketFlap_{side}", [
            (Vector((sgn * 0.068, -0.150, 0.975)), 0.008, 0.020),
            (Vector((sgn * 0.125, -0.142, 0.975)), 0.008, 0.020),
            (Vector((sgn * 0.162, -0.118, 0.978)), 0.008, 0.019),
        ], 6, m_blazer, col, arm, tw)

    # Pocket square + embossed PINTA star badge + 2 buttons
    _make_limb_tube("Boris_PocketSq", [
        (Vector((-0.115, -0.174, 1.392)), 0.007, 0.012),
        (Vector((-0.072, -0.178, 1.398)), 0.007, 0.013),
    ], 6, m_white, col, arm, tw)
    bm_bdg = bmesh.new()
    bmesh.ops.create_cone(bm_bdg, cap_ends=True, segments=20, radius1=0.028, radius2=0.026, depth=0.009)
    bmesh.ops.rotate(bm_bdg, verts=bm_bdg.verts, matrix=Euler((math.pi * 0.5, 0.0, 0.0)).to_matrix())
    bmesh.ops.translate(bm_bdg, verts=bm_bdg.verts, vec=Vector((0.105, -0.176, 1.385)))
    uv_b = bm_bdg.loops.layers.uv.new("UVMap")
    for f in bm_bdg.faces:
        for lp in f.loops:
            lp[uv_b].uv = (0.5 + (lp.vert.co.x - 0.105) / 0.056, 0.5 + (lp.vert.co.z - 1.385) / 0.056)
    _finalize_bm("Boris_Badge", bm_bdg, m_badge, col, arm, tw)
    for bz in (1.185, 1.075):
        bm_btn = bmesh.new()
        bmesh.ops.create_uvsphere(bm_btn, u_segments=10, v_segments=8, radius=0.011)
        bmesh.ops.scale(bm_btn, verts=bm_btn.verts, vec=Vector((1.0, 0.45, 1.0)))
        bmesh.ops.translate(bm_btn, verts=bm_btn.verts, vec=Vector((0.0, -0.156 if bz > 1.1 else -0.152, bz)))
        _finalize_bm(f"Boris_Btn_{int(bz*100)}", bm_btn, m_metal, col, arm, tw)

    # Belt + buckle
    _make_loft("Boris_Belt", [
        {"z": 0.935, "rx": 0.184, "ry": 0.132, "sq": 0.88},
        {"z": 0.972, "rx": 0.184, "ry": 0.132, "sq": 0.88},
    ], 24, m_leather, col, arm, lambda co: {"Hips": 1.0}, solidify=0.006)
    bm_bk = bmesh.new()
    bmesh.ops.create_cube(bm_bk, size=1.0)
    bmesh.ops.scale(bm_bk, verts=bm_bk.verts, vec=Vector((0.052, 0.018, 0.040)))
    bmesh.ops.translate(bm_bk, verts=bm_bk.verts, vec=Vector((0.0, -0.144, 0.954)))
    _finalize_bm("Boris_Buckle", bm_bk, m_metal, col, arm, lambda co: {"Hips": 1.0})

    # Smooth continuous pelvis + tapered wool slacks with knee/calf drape
    _make_loft("Boris_Pelvis", [
        {"z": 0.80, "rx": 0.175, "ry": 0.128, "back": 0.016, "sq": 0.88},
        {"z": 0.94, "rx": 0.182, "ry": 0.132, "back": 0.018, "sq": 0.88},
        {"z": 1.02, "rx": 0.178, "ry": 0.128, "sq": 0.88},
    ], 26, m_pants, col, arm, lambda co: {"Hips": 1.0}, fold_amp=0.018, fold_freq=3.0)
    for side in ("L", "R"):
        lw = _leg_weight_fn(arm, side)
        th = arm.data.bones[f"Thigh.{side}"].head_local
        kn = arm.data.bones[f"Shin.{side}"].head_local
        ak = arm.data.bones[f"Foot.{side}"].head_local
        _make_limb_tube(f"Boris_Leg_{side}", [
            (th + Vector((0, 0, 0.04)), 0.098, 0.106),
            (th.lerp(kn, 0.45), 0.090, 0.094),
            (kn + Vector((0, -0.004, 0)), 0.072, 0.074),
            (kn.lerp(ak, 0.35) + Vector((0, 0.012, 0)), 0.074, 0.080),
            (ak + Vector((0, 0, 0.03)), 0.056, 0.058),
        ], 18, m_pants, col, arm, lw, fold_amp=0.025, uv_scale=(1.6, 2.6))
        _make_sculpted_shoe("Boris_Boot", arm, side, m_leather, m_leather, m_metal, col, is_boot=True, sole_h=0.032, width_scale=1.10)

    # Rounded jacket sleeves tucked inside deltoids + subtle white cuff + watch + 5-finger hands
    for sgn, side in ((1.0, "L"), (-1.0, "R")):
        aw = _arm_weight_fn(arm, side)
        sh = arm.data.bones[f"UpperArm.{side}"].head_local
        el = arm.data.bones[f"LowerArm.{side}"].head_local
        wr = arm.data.bones[f"Hand.{side}"].head_local
        _make_limb_tube(f"Boris_Sleeve_{side}", [
            (sh + Vector((-sgn * 0.032, 0.0, -0.008)), 0.072, 0.074),
            (sh + Vector((sgn * 0.015, 0.0, -0.018)), 0.068, 0.070),
            (sh.lerp(el, 0.55), 0.062, 0.064),
            (el, 0.056, 0.058),
            (el.lerp(wr, 0.52), 0.050, 0.052),
            (wr + Vector((0, 0, 0.016)), 0.044, 0.043),
        ], 16, m_blazer, col, arm, aw, fold_amp=0.024, uv_scale=(1.5, 2.4), deform_fn=_sleeve_slope_fn(sh, sgn, 0.028))
        # Crisp tucked shirt cuff ring
        _make_limb_tube(f"Boris_Cuff_{side}", [
            (wr + Vector((0, 0, 0.022)), 0.038, 0.036),
            (wr + Vector((0, 0, 0.004)), 0.037, 0.035),
        ], 14, m_white, col, arm, lambda co, s=side: {f"LowerArm.{s}": 0.65, f"Hand.{s}": 0.35})
        _make_articulated_hand(f"Boris_Hand_{side}", arm, side, m_skin, col, scale=1.08)
    # Silver wristwatch on left wrist
    wr_l = arm.data.bones["Hand.L"].head_local
    _make_limb_tube("Boris_Watch", [
        (wr_l + Vector((0, 0, 0.022)), 0.041, 0.040),
        (wr_l + Vector((0, 0, 0.008)), 0.041, 0.040),
    ], 14, m_metal, col, arm, lambda co: {"LowerArm.L": 1.0})

    # Sculpted head, buzz hair, thick jawline beard, aviators & earpiece
    _, hinfo = _make_anatomical_head("Boris", arm, m_skin, col, head_rx=0.098, head_ry=0.110, head_rz=0.128, jaw_strength=1.45)
    _make_stylized_eyes_brows("Boris", arm, hinfo, m_iris, m_hair, None, m_lip, col, female=False)
    _make_layered_hair("Boris", arm, hinfo, m_hair, col, style="buzz_fade")

    # Sculpted voluminous beard wrapping jawline + mustache
    cx, cy, cz = hinfo["cx"], hinfo["cy"], hinfo["cz"]
    rx, ry, rz = hinfo["rx"], hinfo["ry"], hinfo["rz"]
    beard_pts = [
        (Vector((rx * 0.88, cy - 0.005, cz - rz * 0.14)), 0.017, 0.018),
        (Vector((rx * 0.72, cy - ry * 0.66, cz - rz * 0.56)), 0.023, 0.022),
        (Vector((rx * 0.34, cy - ry * 0.88, cz - rz * 0.80)), 0.026, 0.024),
        (Vector((0.0, cy - ry * 0.94, cz - rz * 0.86)), 0.028, 0.024),
        (Vector((-rx * 0.34, cy - ry * 0.88, cz - rz * 0.80)), 0.026, 0.024),
        (Vector((-rx * 0.72, cy - ry * 0.66, cz - rz * 0.56)), 0.023, 0.022),
        (Vector((-rx * 0.88, cy - 0.005, cz - rz * 0.14)), 0.017, 0.018),
    ]
    _make_limb_tube("Boris_Beard", beard_pts, 10, m_hair, col, arm, lambda co: {"Head": 1.0})
    _make_limb_tube("Boris_Mustache", [
        (Vector((-0.032, cy - ry * 0.86, cz - rz * 0.42)), 0.008, 0.007),
        (Vector((0.0, cy - ry * 0.96, cz - rz * 0.37)), 0.011, 0.009),
        (Vector((0.032, cy - ry * 0.86, cz - rz * 0.42)), 0.008, 0.007),
    ], 8, m_hair, col, arm, lambda co: {"Head": 1.0})

    # Refined aviator sunglasses (contoured lenses, bridge, double brow bar, thin temples)
    ez = hinfo["eye_z"]
    ey = hinfo["eye_y"] - 0.022
    for sgn, side in ((1.0, "L"), (-1.0, "R")):
        bm_s = bmesh.new()
        bmesh.ops.create_uvsphere(bm_s, u_segments=16, v_segments=12, radius=1.0)
        bmesh.ops.scale(bm_s, verts=bm_s.verts, vec=Vector((0.036, 0.008, 0.027)))
        bmesh.ops.rotate(bm_s, verts=bm_s.verts, matrix=Euler((0.0, sgn * 0.06, -sgn * 0.16)).to_matrix())
        bmesh.ops.translate(bm_s, verts=bm_s.verts, vec=Vector((sgn * 0.037, ey, ez)))
        _finalize_bm(f"Boris_Lens_{side}", bm_s, m_glass, col, arm, lambda co: {"Head": 1.0})
        _make_limb_tube(f"Boris_Temple_{side}", [
            (Vector((sgn * 0.066, ey + 0.004, ez + 0.009)), 0.0032, 0.0038),
            (Vector((sgn * (rx + 0.006), cy + 0.005, ez + 0.006)), 0.0032, 0.0038),
            (Vector((sgn * (rx + 0.006), cy + 0.042, ez - 0.012)), 0.0028, 0.0032),
        ], 6, m_metal, col, arm, lambda co: {"Head": 1.0})
    _make_limb_tube("Boris_Bridge", [
        (Vector((-0.016, ey - 0.002, ez + 0.018)), 0.003, 0.003),
        (Vector((0.016, ey - 0.002, ez + 0.018)), 0.003, 0.003),
    ], 6, m_metal, col, arm, lambda co: {"Head": 1.0})
    # Coiled security earpiece
    epts = [(Vector((rx * 0.96 + 0.008 * math.sin(k * 1.4), cy + 0.038 + 0.007 * math.cos(k * 1.4), cz - 0.015 - k * 0.018)), 0.0036, 0.0036) for k in range(11)]
    _make_limb_tube("Boris_Earpiece", epts, 6, m_ear, col, arm, lambda co: {"Head": 1.0} if co.z > 1.59 else {"Chest": 1.0})

    _bake_vertex_ao(col, distance=0.30, n_rays=24)
    _consolidate_by_material(col, arm, "Boris")


def rebuild_igor() -> None:
    col = bpy.data.collections["NPC_Regular"]
    arm = bpy.data.objects["Igor_Armature"]
    _clear_npc_meshes(col, arm)
    tw = _torso_weight_fn(arm)

    face_img = _find_packed_img("face_igor.png")
    m_tee = _make_pbr_mat("mat_igor_tee_v2", albedo_file="igor_tee_v2.png", albedo_scale=(2.0, 2.0), normal_file="npc_macro_cloth_normal.png", normal_strength=0.95, normal_scale=(2.4, 2.4), orm_file="npc_macro_cloth_orm.png", orm_scale=(2.4, 2.4), specular=0.22, sheen=0.24)
    m_jeans = _make_pbr_mat("mat_igor_jeans_v2", albedo_file="npc_denim_slate.png", albedo_scale=(1.8, 2.2), normal_file="npc_macro_denim_normal.png", normal_strength=1.0, normal_scale=(2.2, 2.8), orm_file="npc_macro_denim_orm.png", orm_scale=(2.2, 2.8), specular=0.22, sheen=0.16)
    m_skin = _make_pbr_mat("mat_igor_skin_v2", rgba=(0.677, 0.278, 0.207, 1.0), normal_file="npc_skin_normal.png", normal_strength=0.20, normal_scale=(3.0, 3.0), orm_file="npc_skin_rough.png", orm_scale=(3.0, 3.0), specular=0.32)
    m_face = _make_pbr_mat("mat_igor_face_v2", albedo_img=face_img, albedo_ext="CLIP", normal_file="npc_skin_normal.png", normal_strength=0.16, normal_scale=(3.0, 3.0), orm_file="npc_skin_rough.png", orm_scale=(3.0, 3.0), specular=0.30) if face_img else m_skin
    m_hair = _make_pbr_mat("mat_igor_hair_v2", albedo_file="npc_hair_warm_brown.png", normal_file="npc_macro_hair_normal.png", normal_strength=1.0, normal_scale=(2.4, 2.4), orm_file="npc_macro_hair_orm.png", orm_scale=(2.4, 2.4), specular=0.38, sheen=0.24)
    m_shoe = _make_pbr_mat("mat_igor_shoe_v2", rgba=(0.30, 0.36, 0.25, 1.0), normal_file="npc_macro_leather_normal.png", normal_strength=0.80, normal_scale=(2.5, 2.5), orm_file="npc_macro_cloth_orm.png", orm_scale=(2.5, 2.5), specular=0.30)
    m_sole = _make_pbr_mat("mat_igor_sole_v2", rgba=(0.88, 0.86, 0.80, 1.0), roughness=0.68, specular=0.28)
    m_belt = _make_pbr_mat("mat_igor_belt_v2", rgba=(0.16, 0.11, 0.08, 1.0), normal_file="npc_macro_leather_normal.png", normal_strength=0.85, normal_scale=(3.0, 1.5), orm_file="npc_macro_leather_orm.png", orm_scale=(3.0, 1.5), specular=0.52)
    m_metal = _make_pbr_mat("mat_igor_metal_v2", rgba=(0.80, 0.82, 0.86, 1.0), roughness=0.24, metallic=0.88)

    # Relaxed organic knit tee torso with ribbed collar & draped waist hem
    _make_loft("Igor_Tee", [
        {"z": 0.90, "rx": 0.166, "ry": 0.122, "back": 0.010, "sq": 0.89},
        {"z": 1.05, "rx": 0.160, "ry": 0.118, "sq": 0.88},
        {"z": 1.24, "rx": 0.184, "ry": 0.130, "front": 0.018, "sq": 0.86},
        {"z": 1.38, "rx": 0.198, "ry": 0.134, "front": 0.016, "back": 0.012, "side": 0.016, "sq": 0.82, "spine_groove": True},
        {"z": 1.445, "rx": 0.125, "ry": 0.104, "sq": 0.92},
        {"z": 1.468, "rx": 0.078, "ry": 0.076, "sq": 0.96},
    ], 28, m_tee, col, arm, tw, solidify=0.008, fold_amp=0.024, fold_freq=4.5)

    # Snug ribbed crew collar hugging neck
    _make_loft("Igor_Collar", [
        {"z": 1.448, "rx": 0.072, "ry": 0.072},
        {"z": 1.472, "rx": 0.068, "ry": 0.068},
    ], 22, m_tee, col, arm, lambda co: {"Chest": 0.65, "Neck": 0.35}, solidify=0.007)

    # Left chest pocket
    _make_limb_tube("Igor_Pocket", [
        (Vector((0.060, -0.140, 1.255)), 0.006, 0.028),
        (Vector((0.116, -0.126, 1.255)), 0.006, 0.028),
    ], 6, m_tee, col, arm, tw)

    # Belt + buckle
    _make_loft("Igor_Belt", [
        {"z": 0.875, "rx": 0.160, "ry": 0.118, "sq": 0.89},
        {"z": 0.910, "rx": 0.160, "ry": 0.118, "sq": 0.89},
    ], 24, m_belt, col, arm, lambda co: {"Hips": 1.0}, solidify=0.006)
    bm_bk = bmesh.new()
    bmesh.ops.create_cube(bm_bk, size=1.0)
    bmesh.ops.scale(bm_bk, verts=bm_bk.verts, vec=Vector((0.044, 0.016, 0.036)))
    bmesh.ops.translate(bm_bk, verts=bm_bk.verts, vec=Vector((0.0, -0.130, 0.892)))
    _finalize_bm("Igor_Buckle", bm_bk, m_metal, col, arm, lambda co: {"Hips": 1.0})

    # Smooth pelvis + indigo-slate denim jeans with knee/calf folds
    _make_loft("Igor_Pelvis", [
        {"z": 0.76, "rx": 0.154, "ry": 0.112, "back": 0.014, "sq": 0.89},
        {"z": 0.88, "rx": 0.156, "ry": 0.113, "back": 0.014, "sq": 0.89},
        {"z": 0.94, "rx": 0.152, "ry": 0.108, "sq": 0.89},
    ], 24, m_jeans, col, arm, lambda co: {"Hips": 1.0}, fold_amp=0.016, fold_freq=3.0)
    for side in ("L", "R"):
        lw = _leg_weight_fn(arm, side)
        th = arm.data.bones[f"Thigh.{side}"].head_local
        kn = arm.data.bones[f"Shin.{side}"].head_local
        ak = arm.data.bones[f"Foot.{side}"].head_local
        _make_limb_tube(f"Igor_Leg_{side}", [
            (th + Vector((0, 0, 0.03)), 0.088, 0.094),
            (th.lerp(kn, 0.45), 0.080, 0.084),
            (kn + Vector((0, -0.004, 0)), 0.064, 0.066),
            (kn.lerp(ak, 0.35) + Vector((0, 0.010, 0)), 0.066, 0.072),
            (ak + Vector((0, 0, 0.03)), 0.050, 0.052),
        ], 18, m_jeans, col, arm, lw, fold_amp=0.028, uv_scale=(1.6, 2.4))
        _make_sculpted_shoe("Igor_Shoe", arm, side, m_shoe, m_sole, m_sole, col, sole_h=0.028, width_scale=1.02)

    # Smooth short sleeves + muscular tapered arms + watch + 5-finger hands
    for sgn, side in ((1.0, "L"), (-1.0, "R")):
        aw = _arm_weight_fn(arm, side)
        sh = arm.data.bones[f"UpperArm.{side}"].head_local
        el = arm.data.bones[f"LowerArm.{side}"].head_local
        wr = arm.data.bones[f"Hand.{side}"].head_local
        mid_u = sh.lerp(el, 0.48)
        _make_limb_tube(f"Igor_Sleeve_{side}", [
            (sh + Vector((-sgn * 0.028, 0.0, -0.012)), 0.064, 0.066),
            (sh + Vector((sgn * 0.012, 0.0, -0.018)), 0.060, 0.062),
            (mid_u, 0.056, 0.058),
        ], 16, m_tee, col, arm, aw, solidify=0.005, fold_amp=0.018, deform_fn=_sleeve_slope_fn(sh, sgn, 0.024))
        _make_limb_tube(f"Igor_Arm_{side}", [
            (sh.lerp(el, 0.25), 0.050, 0.052),
            (mid_u, 0.048, 0.050),
            (el, 0.042, 0.044),
            (el.lerp(wr, 0.35), 0.044, 0.044),
            (wr + Vector((0, 0, 0.008)), 0.031, 0.028),
        ], 14, m_skin, col, arm, aw)
        _make_articulated_hand(f"Igor_Hand_{side}", arm, side, m_skin, col, scale=1.0)
    wr_r = arm.data.bones["Hand.R"].head_local
    _make_limb_tube("Igor_Watch", [
        (wr_r + Vector((0, 0, 0.026)), 0.035, 0.032),
        (wr_r + Vector((0, 0, 0.014)), 0.035, 0.032),
    ], 14, m_belt, col, arm, lambda co: {"LowerArm.R": 1.0})

    # Anatomical head keeping recognizable face_igor.png + real layered hair locks!
    _, hinfo = _make_anatomical_head("Igor", arm, m_skin, col, mat_face_photo=m_face, face_uv_box=(0.498, 0.498, 0.54, 0.62), head_rx=0.094, head_ry=0.106, head_rz=0.122)
    _make_layered_hair("Igor", arm, hinfo, m_hair, col, style="swept_short")

    _bake_vertex_ao(col, distance=0.28, n_rays=24, face_protect_y=-0.02, face_protect_z=1.52)
    _consolidate_by_material(col, arm, "Igor")


def rebuild_alexey() -> None:
    col = bpy.data.collections["NPC_Buddy"]
    arm = bpy.data.objects["Alexey_Armature"]
    _clear_npc_meshes(col, arm)
    tw = _torso_weight_fn(arm)

    face_img = _find_packed_img("face_alexey.png")
    camo_img = _find_packed_img("camo_alexey.png")
    hood_img = _find_packed_img("hoodie_alexey.png")
    m_camo = _make_pbr_mat("mat_alexey_camo_v2", albedo_img=camo_img, albedo_scale=(2.0, 2.0), normal_file="npc_macro_cloth_normal.png", normal_strength=0.95, normal_scale=(2.4, 2.4), orm_file="npc_macro_cloth_orm.png", orm_scale=(2.4, 2.4), specular=0.22, sheen=0.18)
    m_hood_front = _make_pbr_mat("mat_alexey_hood_front_v2", albedo_img=hood_img, albedo_ext="CLIP", normal_file="npc_macro_cloth_normal.png", normal_strength=0.55, normal_scale=(3.0, 3.0), orm_file="npc_macro_cloth_orm.png", orm_scale=(3.0, 3.0), specular=0.18, sheen=0.26)
    m_hood_grey = _make_pbr_mat("mat_alexey_hood_grey_v2", rgba=(0.223, 0.207, 0.168, 1.0), normal_file="npc_macro_cloth_normal.png", normal_strength=0.72, normal_scale=(2.6, 2.6), orm_file="npc_macro_cloth_orm.png", orm_scale=(2.6, 2.6), specular=0.18, sheen=0.26)
    m_trim = _make_pbr_mat("mat_alexey_trim_v2", rgba=(0.24, 0.27, 0.20, 1.0), normal_file="npc_macro_denim_normal.png", normal_strength=0.85, normal_scale=(3.0, 3.0), roughness=0.78)
    m_skin = _make_pbr_mat("mat_alexey_skin_v2", rgba=(0.558, 0.291, 0.203, 1.0), normal_file="npc_skin_normal.png", normal_strength=0.20, normal_scale=(3.0, 3.0), orm_file="npc_skin_rough.png", orm_scale=(3.0, 3.0), specular=0.32)
    m_face = _make_pbr_mat("mat_alexey_face_v2", albedo_img=face_img, albedo_ext="CLIP", normal_file="npc_skin_normal.png", normal_strength=0.16, normal_scale=(3.0, 3.0), orm_file="npc_skin_rough.png", orm_scale=(3.0, 3.0), specular=0.30) if face_img else m_skin
    m_hair = _make_pbr_mat("mat_alexey_hair_v2", albedo_file="npc_hair_warm_brown.png", normal_file="npc_macro_hair_normal.png", normal_strength=1.0, normal_scale=(2.4, 2.4), orm_file="npc_macro_hair_orm.png", orm_scale=(2.4, 2.4), specular=0.38, sheen=0.24)
    m_shoe = _make_pbr_mat("mat_alexey_shoe_v2", rgba=(0.18, 0.24, 0.36, 1.0), normal_file="npc_macro_leather_normal.png", normal_strength=0.82, normal_scale=(2.5, 2.5), orm_file="npc_macro_leather_orm.png", orm_scale=(2.5, 2.5), specular=0.36)
    m_sole = _make_pbr_mat("mat_alexey_sole_v2", rgba=(0.90, 0.90, 0.88, 1.0), roughness=0.66)
    m_metal = _make_pbr_mat("mat_alexey_metal_v2", rgba=(0.76, 0.74, 0.66, 1.0), roughness=0.26, metallic=0.86)

    # Inner hoodie torso keeping SANTA CRUZ / O'NEILL graphic cleanly centered & unoccluded!
    hd = _make_loft("Alexey_Hoodie", [
        {"z": 0.91, "rx": 0.166, "ry": 0.122, "sq": 0.89},
        {"z": 1.10, "rx": 0.168, "ry": 0.125, "front": 0.014, "sq": 0.87},
        {"z": 1.30, "rx": 0.184, "ry": 0.132, "front": 0.018, "sq": 0.86},
        {"z": 1.44, "rx": 0.145, "ry": 0.114, "sq": 0.90},
    ], 28, m_hood_grey, col, arm, tw, fold_amp=0.018, fold_freq=3.5)
    # Assign front hoodie graphic cleanly using planar chest UV projection
    hd.data.materials.append(m_hood_front)
    uv_l = hd.data.uv_layers["UVMap"].data
    for poly in hd.data.polygons:
        c = poly.center
        if c.y < -0.04 and abs(c.x) < 0.11 and 0.90 < c.z < 1.42:
            poly.material_index = 1
            for li in poly.loop_indices:
                co = hd.data.vertices[hd.data.loops[li].vertex_index].co
                u = 0.5 + co.x / 0.34  # stays strictly inside grey center strip of hoodie_alexey.png!
                v = (co.z - 0.90) / 0.52
                uv_l[li].uv = (max(0.28, min(0.72, u)), max(0.02, min(0.98, v)))

    # Draped hoodie collar/hood resting naturally behind neck + drawstrings with metal aglets
    _make_limb_tube("Alexey_HoodDrape", [
        (Vector((-0.095, -0.030, 1.455)), 0.032, 0.026),
        (Vector((-0.088, 0.068, 1.472)), 0.044, 0.032),
        (Vector((0.0, 0.112, 1.455)), 0.052, 0.036),
        (Vector((0.088, 0.068, 1.472)), 0.044, 0.032),
        (Vector((0.095, -0.030, 1.455)), 0.032, 0.026),
    ], 10, m_hood_grey, col, arm, lambda co: {"Chest": 0.78, "Neck": 0.22})
    for sgn, side in ((1.0, "L"), (-1.0, "R")):
        _make_limb_tube(f"Alexey_String_{side}", [
            (Vector((sgn * 0.052, -0.108, 1.425)), 0.0045, 0.0045),
            (Vector((sgn * 0.056, -0.152, 1.320)), 0.0042, 0.0042),
            (Vector((sgn * 0.054, -0.148, 1.240)), 0.0040, 0.0040),
        ], 6, m_sole, col, arm, tw)

    # Open digital-camo field jacket curving continuously around sides/back (clear of hoodie logo!)
    def camo_open(c: Vector) -> bool:
        return c.y < -0.045 and abs(c.x) < 0.095 and c.z > 0.90

    _make_loft("Alexey_CamoJacket", [
        {"z": 0.87, "rx": 0.188, "ry": 0.138, "back": 0.014, "sq": 0.87},
        {"z": 1.06, "rx": 0.186, "ry": 0.136, "sq": 0.86},
        {"z": 1.26, "rx": 0.204, "ry": 0.145, "front": 0.020, "back": 0.012, "sq": 0.84},
        {"z": 1.39, "rx": 0.214, "ry": 0.148, "side": 0.016, "sq": 0.82, "spine_groove": True},
        {"z": 1.455, "rx": 0.142, "ry": 0.114, "sq": 0.88},
    ], 32, m_camo, col, arm, tw, solidify=0.012, fold_amp=0.026, fold_freq=4.5, uv_scale=(1.8, 1.4), open_front_fn=camo_open)

    # Folded jacket edge trims + brass zipper track hugging opening edges
    for sgn, side in ((1.0, "L"), (-1.0, "R")):
        _make_limb_tube(f"Alexey_ZipEdge_{side}", [
            (Vector((sgn * 0.100, -0.118, 0.890)), 0.008, 0.008),
            (Vector((sgn * 0.102, -0.128, 1.150)), 0.008, 0.008),
            (Vector((sgn * 0.100, -0.126, 1.360)), 0.008, 0.008),
            (Vector((sgn * 0.088, -0.095, 1.445)), 0.008, 0.008),
        ], 6, m_metal if side == "L" else m_trim, col, arm, tw)
        # Compact curved chest flap pocket on outer jacket edge (clear of lettering!)
        _make_limb_tube(f"Alexey_ChestPkt_{side}", [
            (Vector((sgn * 0.112, -0.128, 1.285)), 0.008, 0.016),
            (Vector((sgn * 0.156, -0.106, 1.285)), 0.008, 0.016),
        ], 6, m_trim, col, arm, tw)

    # Smooth camo pelvis + cargo pants with curved thigh pockets & ankle cuffs
    _make_loft("Alexey_Pelvis", [
        {"z": 0.76, "rx": 0.160, "ry": 0.118, "back": 0.016, "sq": 0.89},
        {"z": 0.90, "rx": 0.166, "ry": 0.122, "back": 0.016, "sq": 0.89},
    ], 24, m_camo, col, arm, lambda co: {"Hips": 1.0}, fold_amp=0.022, fold_freq=3.0)
    for sgn, side in ((1.0, "L"), (-1.0, "R")):
        lw = _leg_weight_fn(arm, side)
        th = arm.data.bones[f"Thigh.{side}"].head_local
        kn = arm.data.bones[f"Shin.{side}"].head_local
        ak = arm.data.bones[f"Foot.{side}"].head_local
        _make_limb_tube(f"Alexey_Leg_{side}", [
            (th + Vector((0, 0, 0.03)), 0.092, 0.098),
            (th.lerp(kn, 0.45), 0.084, 0.088),
            (kn + Vector((0, -0.004, 0)), 0.068, 0.072),
            (kn.lerp(ak, 0.35) + Vector((0, 0.010, 0)), 0.069, 0.075),
            (ak + Vector((0, 0, 0.03)), 0.052, 0.054),
        ], 18, m_camo, col, arm, lw, fold_amp=0.032, uv_scale=(1.6, 2.2))
        # Curved thigh cargo pocket
        bm_cp = bmesh.new()
        bmesh.ops.create_cube(bm_cp, size=1.0)
        bmesh.ops.scale(bm_cp, verts=bm_cp.verts, vec=Vector((0.030, 0.098, 0.135)))
        bmesh.ops.bevel(bm_cp, geom=bm_cp.edges[:], offset=0.005, segments=2, affect="EDGES", clamp_overlap=True)
        bmesh.ops.translate(bm_cp, verts=bm_cp.verts, vec=Vector((sgn * 0.172, 0.0, 0.68)))
        _finalize_bm(f"Alexey_Cargo_{side}", bm_cp, m_camo, col, arm, lambda co, s=side: {f"Thigh.{s}": 1.0})
        _make_sculpted_shoe("Alexey_Shoe", arm, side, m_shoe, m_sole, m_sole, col, sole_h=0.028, width_scale=1.04)

    # Camo sleeves + ribbed cuffs + 5-finger hands
    for sgn, side in ((1.0, "L"), (-1.0, "R")):
        aw = _arm_weight_fn(arm, side)
        sh = arm.data.bones[f"UpperArm.{side}"].head_local
        el = arm.data.bones[f"LowerArm.{side}"].head_local
        wr = arm.data.bones[f"Hand.{side}"].head_local
        _make_limb_tube(f"Alexey_Sleeve_{side}", [
            (sh + Vector((-sgn * 0.028, 0.0, -0.012)), 0.066, 0.068),
            (sh + Vector((sgn * 0.014, 0.0, -0.018)), 0.062, 0.064),
            (sh.lerp(el, 0.55), 0.058, 0.060),
            (el, 0.054, 0.056),
            (el.lerp(wr, 0.55), 0.049, 0.051),
            (wr + Vector((0, 0, 0.022)), 0.043, 0.043),
        ], 16, m_camo, col, arm, aw, fold_amp=0.026, uv_scale=(1.4, 2.2), deform_fn=_sleeve_slope_fn(sh, sgn, 0.024))
        _make_limb_tube(f"Alexey_Cuff_{side}", [
            (wr + Vector((0, 0, 0.030)), 0.042, 0.042),
            (wr + Vector((0, 0, 0.008)), 0.040, 0.040),
        ], 14, m_trim, col, arm, lambda co, s=side: {f"LowerArm.{s}": 0.85, f"Hand.{s}": 0.15})
        _make_articulated_hand(f"Alexey_Hand_{side}", arm, side, m_skin, col, scale=1.0)

    _, hinfo = _make_anatomical_head("Alexey", arm, m_skin, col, mat_face_photo=m_face, face_uv_box=(0.508, 0.512, 0.50, 0.64), head_rx=0.094, head_ry=0.106, head_rz=0.122)
    _make_layered_hair("Alexey", arm, hinfo, m_hair, col, style="swept_short")

    _bake_vertex_ao(col, distance=0.28, n_rays=24, face_protect_y=-0.02, face_protect_z=1.52)
    _consolidate_by_material(col, arm, "Alexey")


def rebuild_lena() -> None:
    col = bpy.data.collections["NPC_Jukebox"]
    arm = bpy.data.objects["Lena_Armature"]
    _clear_npc_meshes(col, arm)
    tw = _torso_weight_fn(arm)

    tee_img = _find_packed_img("lena_pinta_tee.png")
    m_tee = _make_pbr_mat("mat_lena_tee_v2", albedo_file="lena_tee_fabric.png", albedo_scale=(2.0, 2.0), normal_file="npc_macro_cloth_normal.png", normal_strength=0.68, normal_scale=(2.5, 2.5), orm_file="npc_macro_cloth_orm.png", orm_scale=(2.5, 2.5), specular=0.18, sheen=0.22)
    m_tee_front = _make_pbr_mat("mat_lena_tee_front_v2", albedo_img=tee_img, albedo_ext="CLIP", normal_file="npc_macro_cloth_normal.png", normal_strength=0.35, normal_scale=(2.5, 2.5), orm_file="npc_macro_cloth_orm.png", orm_scale=(2.5, 2.5), specular=0.16, sheen=0.22)
    m_orange = _make_pbr_mat("mat_lena_orange_v2", albedo_file="lena_shorts_albedo.png", albedo_scale=(2.0, 2.0), normal_file="npc_macro_cloth_normal.png", normal_strength=0.72, normal_scale=(2.5, 2.5), orm_file="npc_macro_cloth_orm.png", orm_scale=(2.5, 2.5), specular=0.22, sheen=0.18)
    m_apron = _make_pbr_mat("mat_lena_apron_v2", albedo_file="lena_apron_v2.png", normal_file="npc_macro_cloth_normal.png", normal_strength=0.88, normal_scale=(1.8, 1.8), orm_file="npc_macro_cloth_orm.png", orm_scale=(1.8, 1.8), specular=0.24, sheen=0.20)
    m_skin = _make_pbr_mat("mat_lena_skin_v2", rgba=(0.74, 0.50, 0.40, 1.0), normal_file="npc_skin_normal.png", normal_strength=0.18, normal_scale=(3.0, 3.0), orm_file="npc_skin_rough.png", orm_scale=(3.0, 3.0), specular=0.32)
    m_hair = _make_pbr_mat("mat_lena_hair_v2", albedo_file="npc_hair_chestnut.png", normal_file="npc_macro_hair_normal.png", normal_strength=1.0, normal_scale=(2.4, 2.4), orm_file="npc_macro_hair_orm.png", orm_scale=(2.4, 2.4), specular=0.45, sheen=0.30)
    m_iris = _make_pbr_mat("mat_lena_iris_v2", albedo_file="npc_iris_green.png", albedo_ext="CLIP", roughness=0.06, specular=0.75, coat=0.90)
    m_lash = _make_pbr_mat("mat_lena_lash_v2", rgba=(0.08, 0.05, 0.04, 1.0), roughness=0.55)
    m_lip = _make_pbr_mat("mat_lena_lip_v2", rgba=(0.82, 0.36, 0.34, 1.0), roughness=0.30, specular=0.55, coat=0.35)
    m_white = _make_pbr_mat("mat_lena_white_v2", rgba=(0.96, 0.95, 0.93, 1.0), normal_file="npc_macro_cloth_normal.png", normal_strength=0.55, normal_scale=(3.0, 3.0), roughness=0.68)
    m_gum = _make_pbr_mat("mat_lena_gum_v2", rgba=(0.76, 0.48, 0.24, 1.0), normal_file="npc_macro_leather_normal.png", normal_strength=0.55, normal_scale=(3.0, 3.0), roughness=0.58)
    m_gold = _make_pbr_mat("mat_lena_gold_v2", rgba=(0.92, 0.74, 0.30, 1.0), roughness=0.22, metallic=0.92)

    # Proportional feminine torso with sculpted waist, bust curve & PINTA graphic front!
    tee = _make_loft("Lena_Tee", [
        {"z": 0.92, "rx": 0.132, "ry": 0.098, "sq": 0.92},
        {"z": 1.01, "rx": 0.118, "ry": 0.088, "sq": 0.94},
        {"z": 1.16, "rx": 0.134, "ry": 0.104, "front": 0.022, "sq": 0.91},
        {"z": 1.24, "rx": 0.146, "ry": 0.112, "front": 0.036, "sq": 0.90},
        {"z": 1.32, "rx": 0.158, "ry": 0.106, "front": 0.016, "side": 0.014, "sq": 0.88},
        {"z": 1.385, "rx": 0.072, "ry": 0.068, "sq": 0.96},
    ], 30, m_tee, col, arm, tw, solidify=0.006, fold_amp=0.018, fold_freq=4.0)
    if tee_img:
        tee.data.materials.append(m_tee_front)
        uv_l = tee.data.uv_layers["UVMap"].data
        for poly in tee.data.polygons:
            c = poly.center
            if c.y < -0.04 and abs(c.x) < 0.125 and 1.12 < c.z < 1.33:
                poly.material_index = 1
                for li in poly.loop_indices:
                    co = tee.data.vertices[tee.data.loops[li].vertex_index].co
                    u = 0.5 + co.x / 0.25
                    v = 0.5 + (co.z - 1.23) / 0.23
                    uv_l[li].uv = (max(0.02, min(0.98, u)), max(0.02, min(0.98, v)))

    # Orange ringer crew collar
    _make_loft("Lena_Collar", [
        {"z": 1.372, "rx": 0.066, "ry": 0.064},
        {"z": 1.396, "rx": 0.062, "ry": 0.060},
    ], 22, m_orange, col, arm, lambda co: {"Chest": 0.65, "Neck": 0.35}, solidify=0.006)

    # Tailored orange retro athletic shorts + white hem piping
    _make_loft("Lena_Shorts", [
        {"z": 0.72, "rx": 0.148, "ry": 0.114, "back": 0.022, "sq": 0.94},
        {"z": 0.84, "rx": 0.156, "ry": 0.120, "back": 0.026, "sq": 0.94},
        {"z": 0.93, "rx": 0.138, "ry": 0.102, "sq": 0.94},
    ], 28, m_orange, col, arm, lambda co: {"Hips": 1.0}, solidify=0.006, fold_amp=0.016)
    _make_loft("Lena_ShortsTrim", [
        {"z": 0.708, "rx": 0.152, "ry": 0.118, "back": 0.022, "sq": 0.94},
        {"z": 0.726, "rx": 0.152, "ry": 0.118, "back": 0.022, "sq": 0.94},
    ], 28, m_white, col, arm, lambda co: {"Hips": 1.0}, solidify=0.005)

    # Snugly draped navy canvas waitress half-apron with clean clearance outside orange shorts!
    def apron_keep(c: Vector) -> bool:
        return c.y > 0.048 and abs(c.x) < 0.088

    _make_loft("Lena_Apron", [
        {"z": 0.66, "rx": 0.172, "ry": 0.136, "front": 0.014, "sq": 0.94},
        {"z": 0.78, "rx": 0.176, "ry": 0.140, "front": 0.014, "sq": 0.94},
        {"z": 0.90, "rx": 0.158, "ry": 0.122, "sq": 0.94},
    ], 32, m_apron, col, arm, lambda co: {"Hips": 1.0}, solidify=0.007, fold_amp=0.014, fold_freq=2.0, open_front_fn=apron_keep)
    # Waistband + back bow ties
    _make_loft("Lena_ApronBand", [
        {"z": 0.892, "rx": 0.156, "ry": 0.120, "sq": 0.94},
        {"z": 0.916, "rx": 0.156, "ry": 0.120, "sq": 0.94},
    ], 28, m_apron, col, arm, lambda co: {"Hips": 1.0}, solidify=0.006)
    for sgn, side in ((1.0, "L"), (-1.0, "R")):
        _make_limb_tube(f"Lena_BowLoop_{side}", [
            (Vector((0.0, 0.136, 0.904)), 0.010, 0.012),
            (Vector((sgn * 0.055, 0.168, 0.915)), 0.018, 0.010),
            (Vector((sgn * 0.045, 0.158, 0.878)), 0.015, 0.009),
            (Vector((0.0, 0.136, 0.896)), 0.010, 0.010),
        ], 7, m_apron, col, arm, lambda co: {"Hips": 1.0})
        _make_limb_tube(f"Lena_BowTail_{side}", [
            (Vector((sgn * 0.010, 0.140, 0.892)), 0.010, 0.005),
            (Vector((sgn * 0.032, 0.154, 0.785)), 0.012, 0.004),
        ], 6, m_apron, col, arm, lambda co: {"Hips": 1.0})
    # Front apron pocket + brass order pen (crisp tailored rectangle!)
    bm_pk = bmesh.new()
    bmesh.ops.create_cube(bm_pk, size=1.0)
    bmesh.ops.scale(bm_pk, verts=bm_pk.verts, vec=Vector((0.082, 0.016, 0.092)))
    bmesh.ops.bevel(bm_pk, geom=bm_pk.edges[:], offset=0.004, segments=2, affect="EDGES", clamp_overlap=True)
    bmesh.ops.translate(bm_pk, verts=bm_pk.verts, vec=Vector((0.044, -0.154, 0.790)))
    _finalize_bm("Lena_ApronPocket", bm_pk, m_apron, col, arm, lambda co: {"Hips": 1.0})
    _make_limb_tube("Lena_Pen", [
        (Vector((0.068, -0.158, 0.792)), 0.0045, 0.0045),
        (Vector((0.072, -0.160, 0.862)), 0.0042, 0.0042),
    ], 6, m_gold, col, arm, lambda co: {"Hips": 1.0})

    # Toned natural legs + ribbed white/orange striped socks + platform retro sneakers
    for side in ("L", "R"):
        lw = _leg_weight_fn(arm, side)
        th = arm.data.bones[f"Thigh.{side}"].head_local
        kn = arm.data.bones[f"Shin.{side}"].head_local
        ak = arm.data.bones[f"Foot.{side}"].head_local
        _make_limb_tube(f"Lena_Leg_{side}", [
            (th + Vector((0, 0, 0.04)), 0.076, 0.082),
            (th.lerp(kn, 0.50), 0.064, 0.068),
            (kn + Vector((0, -0.005, 0)), 0.049, 0.051),
            (kn.lerp(ak, 0.36) + Vector((0, 0.010, 0)), 0.051, 0.057),
            (ak + Vector((0, 0, 0.02)), 0.036, 0.038),
        ], 16, m_skin, col, arm, lw)
        # Ribbed crew sock + 2 orange stripes
        sock_top = kn.lerp(ak, 0.58)
        _make_limb_tube(f"Lena_Sock_{side}", [
            (sock_top, 0.049, 0.052),
            (ak + Vector((0, 0, 0.015)), 0.040, 0.042),
        ], 16, m_white, col, arm, lambda co, s=side: {f"Shin.{s}": 1.0}, solidify=0.004)
        for st_f in (0.12, 0.25):
            st_z = sock_top.lerp(ak, st_f)
            _make_limb_tube(f"Lena_SockStripe_{side}_{int(st_f*100)}", [
                (st_z + Vector((0, 0, 0.006)), 0.051, 0.054),
                (st_z - Vector((0, 0, 0.006)), 0.050, 0.053),
            ], 16, m_orange, col, arm, lambda co, s=side: {f"Shin.{s}": 1.0})
        _make_sculpted_shoe("Lena_Shoe", arm, side, m_white, m_gum, m_orange, col, sole_h=0.030, width_scale=0.92)

    # Snug tee sleeves + orange cuffs + graceful tapered arms + wristband + 5-finger hands
    for sgn, side in ((1.0, "L"), (-1.0, "R")):
        aw = _arm_weight_fn(arm, side)
        sh = arm.data.bones[f"UpperArm.{side}"].head_local
        el = arm.data.bones[f"LowerArm.{side}"].head_local
        wr = arm.data.bones[f"Hand.{side}"].head_local
        cuff_pt = sh.lerp(el, 0.42)
        cuff_end = sh.lerp(el, 0.48)
        _make_limb_tube(f"Lena_Sleeve_{side}", [
            (sh + Vector((-sgn * 0.022, 0.0, -0.010)), 0.052, 0.054),
            (sh + Vector((sgn * 0.008, 0.0, -0.016)), 0.048, 0.050),
            (cuff_pt, 0.046, 0.048),
        ], 14, m_tee, col, arm, aw, solidify=0.005, deform_fn=_sleeve_slope_fn(sh, sgn, 0.022))
        _make_limb_tube(f"Lena_Cuff_{side}", [
            (cuff_pt, 0.050, 0.052),
            (cuff_end, 0.049, 0.051),
        ], 14, m_orange, col, arm, aw)
        _make_limb_tube(f"Lena_Arm_{side}", [
            (sh.lerp(el, 0.25), 0.040, 0.042),
            (cuff_pt, 0.038, 0.040),
            (el, 0.034, 0.035),
            (el.lerp(wr, 0.38), 0.035, 0.035),
            (wr + Vector((0, 0, 0.006)), 0.026, 0.024),
        ], 14, m_skin, col, arm, aw)
        _make_articulated_hand(f"Lena_Hand_{side}", arm, side, m_skin, col, scale=0.88)
    wr_l = arm.data.bones["Hand.L"].head_local
    _make_limb_tube("Lena_Wristband", [
        (wr_l + Vector((0, 0, 0.028)), 0.030, 0.028),
        (wr_l + Vector((0, 0, 0.010)), 0.030, 0.028),
    ], 14, m_orange, col, arm, lambda co: {"LowerArm.L": 1.0})

    # Sculpted expressive head + green irises + lashes + lips + layered ponytail + gold hoops!
    _, hinfo = _make_anatomical_head("Lena", arm, m_skin, col, head_rx=0.088, head_ry=0.100, head_rz=0.118, female=True)
    _make_stylized_eyes_brows("Lena", arm, hinfo, m_iris, m_hair, m_lash, m_lip, col, female=True)
    _make_layered_hair("Lena", arm, hinfo, m_hair, col, style="ponytail", mat_scrunchie=m_orange)
    for sgn, side in ((1.0, "L"), (-1.0, "R")):
        ec = Vector((sgn * hinfo["rx"] * 1.04, hinfo["cy"] + 0.008, hinfo["cz"] - 0.034))
        bm_hp = bmesh.new()
        rings = []
        for i in range(12):
            a = i * math.tau / 12
            p = ec + Vector((0.0, math.cos(a) * 0.013, math.sin(a) * 0.013))
            n = Vector((0.0, math.cos(a), math.sin(a)))
            rings.append([bm_hp.verts.new(p + n * (math.cos(q * math.tau / 6) * 0.0022) + Vector((math.sin(q * math.tau / 6) * 0.0022, 0, 0))) for q in range(6)])
        for i in range(12):
            inext = (i + 1) % 12
            for q in range(6):
                qn = (q + 1) % 6
                bm_hp.faces.new((rings[i][q], rings[inext][q], rings[inext][qn], rings[i][qn]))
        _finalize_bm(f"Lena_Earring_{side}", bm_hp, m_gold, col, arm, lambda co: {"Head": 1.0})

    _bake_vertex_ao(col, distance=0.26, n_rays=24, face_protect_y=-0.02, face_protect_z=1.45)
    _consolidate_by_material(col, arm, "Lena")


def polish_grold() -> None:
    """Fix Grold's visible glitches while keeping his sculpted face/hair/graphic tee & DEF rig."""
    col = bpy.data.collections["NPC_Bartender"]
    arm = bpy.data.objects["Grold_Armature"]

    # 1-3. One-time geometry cleanup guarded so repeated rebuilds never re-deform Grold
    if not arm.get("_v2_grold_polished"):
        collar = bpy.data.objects.get("Casual_TShirtCollar")
        if collar and collar.type == "MESH":
            for v in collar.data.vertices:
                r = math.hypot(v.co.x, v.co.y)
                if r > 0.062:
                    k = 0.062 / r
                    v.co.x = v.co.x * (0.28 + 0.72 * k)
                    v.co.y = v.co.y * (0.28 + 0.72 * k)
                v.co.z = 1.448 + (v.co.z - 1.44) * 0.55
            collar.data.update()

        # 2. Taper boxy pelvis hips cleanly underneath tee hem (no square corners poking out!)
        pelvis = bpy.data.objects.get("Casual_PantsPelvis")
        if pelvis and pelvis.type == "MESH":
            for v in pelvis.data.vertices:
                if v.co.z > 0.90:
                    t = _smoothstep(0.90, 1.00, v.co.z)
                    v.co.x *= 1.0 - 0.14 * t
                    v.co.y *= 1.0 - 0.12 * t
                if abs(v.co.x) > 0.155:
                    v.co.x = math.copysign(0.155 + (abs(v.co.x) - 0.155) * 0.45, v.co.x)
            pelvis.data.update()

        # 3. Blend upper-arm tops cleanly inside draped shirt sleeves (eliminate hard cut clipping!)
        for side in ("L", "R"):
            sgn = 1.0 if side == "L" else -1.0
            arm_m = bpy.data.objects.get(f"Casual_ArmHand_{side}")
            slv_m = bpy.data.objects.get(f"Casual_TShirtSleeve_{side}")
            cuf_m = bpy.data.objects.get(f"Grold_D_SleeveCuff_{side}")
            if slv_m and slv_m.type == "MESH":
                for v in slv_m.data.vertices:
                    # Gently round & widen sleeve mouth slightly over upper arm
                    if v.co.z < 1.34 and abs(v.co.x) > 0.22:
                        cx = sgn * 0.275
                        cy = 0.015
                        dx, dy = v.co.x - cx, v.co.y - cy
                        v.co.x = cx + dx * 1.12
                        v.co.y = cy + dy * 1.12
                slv_m.data.update()
            if cuf_m and cuf_m.type == "MESH":
                bpy.data.objects.remove(cuf_m, do_unlink=True)
            if arm_m and arm_m.type == "MESH":
                for v in arm_m.data.vertices:
                    if v.co.z > 1.24:
                        t = _smoothstep(1.24, 1.33, v.co.z)
                        # Tuck upper rim gently inward along sleeve centerline
                        cx = sgn * (0.272 - 0.045 * t)
                        cy = 0.018
                        v.co.x = v.co.x + (cx - v.co.x) * 0.32 * t
                        v.co.y = v.co.y + (cy - v.co.y) * 0.32 * t
                arm_m.data.update()
        arm["_v2_grold_polished"] = True

    # 4. Lift Grold's dark pants into readable washed slate-indigo denim with macro folds
    pants_mat = bpy.data.materials.get("Mat_CharcoalPants")
    if pants_mat:
        nt, bsdf, _ = _ensure_principled(pants_mat)
        for lk in list(bsdf.inputs["Base Color"].links):
            nt.links.remove(lk)
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = _load_tex("npc_denim_slate.png", "sRGB")
        tex.extension = "REPEAT"
        nt.links.new(_add_uv_scale(nt, (2.2, 2.8), "denim"), tex.inputs["Vector"])
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        ntex = nt.nodes.new("ShaderNodeTexImage")
        ntex.image = _load_tex("npc_macro_denim_normal.png", "Non-Color")
        nt.links.new(_add_uv_scale(nt, (2.4, 2.8), "denim_n"), ntex.inputs["Vector"])
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = 0.90
        nt.links.new(ntex.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])

    # 5. Add clean macro cloth-fold normal to tee & subtle leather grain to shoes
    tee_mat = bpy.data.materials.get("Mat_OliveGraphicTee")
    if tee_mat:
        nt, bsdf, _ = _ensure_principled(tee_mat)
        ntex = nt.nodes.get("_v2_grold_tee_n") or nt.nodes.new("ShaderNodeTexImage")
        ntex.name = "_v2_grold_tee_n"
        ntex.image = _load_tex("npc_macro_cloth_normal.png", "Non-Color")
        nt.links.new(_add_uv_scale(nt, (2.6, 2.6), "tee_n"), ntex.inputs["Vector"])
        nm = nt.nodes.get("_v2_grold_tee_nm") or nt.nodes.new("ShaderNodeNormalMap")
        nm.name = "_v2_grold_tee_nm"
        nm.inputs["Strength"].default_value = 0.65
        nt.links.new(ntex.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])

    # 6. Add stitched belt + silver buckle around Grold's waist
    for old_b in ("Grold_V2_Belt", "Grold_V2_Buckle"):
        ob = bpy.data.objects.get(old_b)
        if ob:
            bpy.data.objects.remove(ob, do_unlink=True)
    m_belt = _make_pbr_mat("mat_grold_belt_v2", rgba=(0.15, 0.10, 0.075, 1.0), normal_file="npc_macro_leather_normal.png", normal_strength=0.80, normal_scale=(3.0, 1.5), orm_file="npc_macro_leather_orm.png", orm_scale=(3.0, 1.5))
    m_silv = _make_pbr_mat("mat_grold_silver_v2", rgba=(0.82, 0.84, 0.88, 1.0), roughness=0.22, metallic=0.90)
    _make_loft("Grold_V2_Belt", [
        {"z": 0.922, "rx": 0.160, "ry": 0.118, "sq": 0.89},
        {"z": 0.955, "rx": 0.160, "ry": 0.118, "sq": 0.89},
    ], 24, m_belt, col, arm, lambda co: {"DEF-spine": 1.0}, solidify=0.006)
    bm_bk = bmesh.new()
    bmesh.ops.create_cube(bm_bk, size=1.0)
    bmesh.ops.scale(bm_bk, verts=bm_bk.verts, vec=Vector((0.044, 0.016, 0.036)))
    bmesh.ops.translate(bm_bk, verts=bm_bk.verts, vec=Vector((0.0, -0.132, 0.938)))
    _finalize_bm("Grold_V2_Buckle", bm_bk, m_silv, col, arm, lambda co: {"DEF-spine": 1.0})

    # Bake smooth vertex AO (protecting Grold's sculpted face likeness)
    _bake_vertex_ao(col, distance=0.26, n_rays=20, face_protect_y=-0.01, face_protect_z=1.55)


# -------------------- Distinct Personality Animations --------------------


def _set_rot_keys(arm_obj: bpy.types.Object, action_name: str, frame_count: int, pose_fn) -> None:
    if arm_obj.animation_data is None:
        arm_obj.animation_data_create()
    old = bpy.data.actions.get(action_name)
    if old:
        bpy.data.actions.remove(old)
    act = bpy.data.actions.new(action_name)
    arm_obj.animation_data.action = act

    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.location = (0.0, 0.0, 0.0)

    for f in range(0, frame_count + 1, 2):
        t = (f / frame_count) * math.tau
        pose_map = pose_fn(t)
        for pb in arm_obj.pose.bones:
            rx, ry, rz = pose_map.get(pb.name, (0.0, 0.0, 0.0))
            pb.rotation_euler = (rx, ry, rz)
            pb.keyframe_insert(data_path="rotation_euler", frame=f)
            if pb.name == "Hips" and "_hips_z" in pose_map:
                pb.location = (0.0, pose_map["_hips_z"], 0.0)
                pb.keyframe_insert(data_path="location", frame=f)

    # Replace NLA strip on matching track name
    track_name = action_name.split("_")[-1]
    track = next((tr for tr in arm_obj.animation_data.nla_tracks if tr.name == track_name), None)
    if track is None:
        track = arm_obj.animation_data.nla_tracks.new()
        track.name = track_name
    for st in list(track.strips):
        track.strips.remove(st)
    strip = track.strips.new(action_name, 0, act)
    strip.action_frame_start = 0
    strip.action_frame_end = frame_count
    track.mute = False
    arm_obj.animation_data.action = None


def author_personality_clips() -> None:
    # Boris — authoritative broad bouncer stance (arms slightly bent ready, slow head scan)
    boris = bpy.data.objects["Boris_Armature"]
    _set_rot_keys(boris, "Boris_Armature_Idle", 96, lambda t: {
        "_hips_z": 0.004 * math.sin(t * 2.0),
        "Spine": (0.02 * math.sin(t), 0.0, 0.02 * math.sin(t)),
        "Chest": (0.03 + 0.022 * math.sin(t * 2.0), 0.0, -0.02 * math.sin(t)),
        "Head": (-0.02, 0.14 * math.sin(t), 0.02 * math.cos(t)),
        "UpperArm.L": (0.14, 0.0, -0.18 - 0.02 * math.sin(t)),
        "LowerArm.L": (-0.52 + 0.04 * math.sin(t * 2.0), 0.0, 0.25),
        "UpperArm.R": (0.14, 0.0, 0.18 + 0.02 * math.sin(t)),
        "LowerArm.R": (-0.52 + 0.04 * math.sin(t * 2.0), 0.0, -0.25),
        "Thigh.L": (-0.03, 0.0, -0.04),
        "Thigh.R": (-0.03, 0.0, 0.04),
    })
    _set_rot_keys(boris, "Boris_Armature_Talk", 64, lambda t: {
        "Chest": (0.04 + 0.02 * math.sin(t * 2.0), 0.0, 0.04 * math.sin(t)),
        "Head": (0.06 * math.sin(t * 2.0), 0.12 * math.sin(t), 0.0),
        "UpperArm.L": (-0.18 + 0.08 * math.sin(t), 0.0, -0.15),
        "LowerArm.L": (-0.75 + 0.18 * math.sin(t * 2.0), 0.0, 0.18),
        "UpperArm.R": (-0.28 + 0.10 * math.cos(t), 0.0, 0.14),
        "LowerArm.R": (-0.82 + 0.20 * math.cos(t * 2.0), 0.0, -0.12),
    })
    _set_rot_keys(boris, "Boris_Armature_Walk", 32, lambda t: {
        "_hips_z": 0.018 * abs(math.sin(t)),
        "Spine": (0.04, 0.0, 0.05 * math.sin(t)),
        "Chest": (0.03, 0.0, -0.06 * math.sin(t)),
        "UpperArm.L": (0.34 * math.sin(t), 0.0, -0.08),
        "LowerArm.L": (-0.36 - 0.16 * max(0.0, math.sin(t)), 0.0, 0.0),
        "UpperArm.R": (-0.34 * math.sin(t), 0.0, 0.08),
        "LowerArm.R": (-0.36 - 0.16 * max(0.0, -math.sin(t)), 0.0, 0.0),
        "Thigh.L": (-0.42 * math.sin(t), 0.0, 0.0),
        "Shin.L": (0.50 * max(0.0, math.sin(t + 0.6)), 0.0, 0.0),
        "Thigh.R": (0.42 * math.sin(t), 0.0, 0.0),
        "Shin.R": (0.50 * max(0.0, -math.sin(t + 0.6)), 0.0, 0.0),
    })

    # Igor — relaxed asymmetric bar-regular sway (bent elbows, subtle weight shift)
    igor = bpy.data.objects["Igor_Armature"]
    _set_rot_keys(igor, "Igor_Idle", 96, lambda t: {
        "_hips_z": 0.005 * math.sin(t * 2.0),
        "Hips": (0.0, 0.0, 0.03 * math.sin(t)),
        "Spine": (0.025 + 0.02 * math.sin(t * 2.0), 0.0, -0.04 * math.sin(t)),
        "Chest": (0.02 + 0.02 * math.sin(t * 2.0), 0.0, 0.03 * math.cos(t)),
        "Head": (0.03 * math.sin(t), 0.09 * math.sin(t), 0.03 * math.sin(t)),
        "UpperArm.L": (0.06, 0.0, -0.10),
        "LowerArm.L": (-0.34 + 0.05 * math.sin(t), 0.0, 0.10),
        "UpperArm.R": (-0.12 + 0.04 * math.sin(t), 0.0, 0.14),
        "LowerArm.R": (-0.58 + 0.06 * math.cos(t), 0.0, -0.12),
    })
    _set_rot_keys(igor, "Igor_Talk", 64, lambda t: {
        "Chest": (0.04 + 0.02 * math.sin(t * 2.0), 0.0, 0.04 * math.sin(t)),
        "Head": (0.07 * math.sin(t * 2.0), 0.10 * math.cos(t), 0.02 * math.sin(t)),
        "UpperArm.L": (-0.22 + 0.10 * math.sin(t), 0.0, -0.12),
        "LowerArm.L": (-0.72 + 0.22 * math.sin(t * 2.0), 0.0, 0.10),
        "UpperArm.R": (-0.30 + 0.12 * math.cos(t), 0.0, 0.14),
        "LowerArm.R": (-0.78 + 0.20 * math.cos(t * 2.0), 0.0, -0.10),
    })
    _set_rot_keys(igor, "Igor_Armature_Walk", 32, lambda t: {
        "_hips_z": 0.016 * abs(math.sin(t)),
        "Spine": (0.03, 0.0, 0.04 * math.sin(t)),
        "Chest": (0.02, 0.0, -0.05 * math.sin(t)),
        "UpperArm.L": (0.36 * math.sin(t), 0.0, -0.07),
        "LowerArm.L": (-0.32 - 0.15 * max(0.0, math.sin(t)), 0.0, 0.0),
        "UpperArm.R": (-0.36 * math.sin(t), 0.0, 0.07),
        "LowerArm.R": (-0.32 - 0.15 * max(0.0, -math.sin(t)), 0.0, 0.0),
        "Thigh.L": (-0.42 * math.sin(t), 0.0, 0.0),
        "Shin.L": (0.48 * max(0.0, math.sin(t + 0.6)), 0.0, 0.0),
        "Thigh.R": (0.42 * math.sin(t), 0.0, 0.0),
        "Shin.R": (0.48 * max(0.0, -math.sin(t + 0.6)), 0.0, 0.0),
    })

    # Alexey — upbeat friendly Booth #2 buddy stance
    alexey = bpy.data.objects["Alexey_Armature"]
    _set_rot_keys(alexey, "Alexey_Idle", 96, lambda t: {
        "_hips_z": 0.005 * math.sin(t * 2.0),
        "Spine": (0.02 * math.sin(t * 2.0), 0.0, 0.035 * math.sin(t)),
        "Chest": (0.025 + 0.02 * math.sin(t * 2.0), 0.0, -0.03 * math.sin(t)),
        "Head": (0.04 * math.sin(t * 2.0), 0.10 * math.sin(t), -0.03 * math.cos(t)),
        "UpperArm.L": (-0.08 + 0.04 * math.sin(t), 0.0, -0.14),
        "LowerArm.L": (-0.48 + 0.06 * math.sin(t * 2.0), 0.0, 0.14),
        "UpperArm.R": (0.04 + 0.04 * math.cos(t), 0.0, 0.12),
        "LowerArm.R": (-0.38 + 0.06 * math.cos(t * 2.0), 0.0, -0.10),
    })
    _set_rot_keys(alexey, "Alexey_Talk", 64, lambda t: {
        "Chest": (0.03 + 0.025 * math.sin(t * 2.0), 0.0, 0.05 * math.sin(t)),
        "Head": (0.08 * math.sin(t * 2.0), 0.12 * math.sin(t), 0.03 * math.cos(t)),
        "UpperArm.L": (-0.30 + 0.12 * math.sin(t), 0.0, -0.14),
        "LowerArm.L": (-0.82 + 0.22 * math.sin(t * 2.0), 0.0, 0.14),
        "UpperArm.R": (-0.20 + 0.10 * math.cos(t), 0.0, 0.12),
        "LowerArm.R": (-0.70 + 0.18 * math.cos(t * 2.0), 0.0, -0.12),
    })
    _set_rot_keys(alexey, "Alexey_Walk", 32, lambda t: {
        "_hips_z": 0.017 * abs(math.sin(t)),
        "Spine": (0.03, 0.0, 0.045 * math.sin(t)),
        "Chest": (0.02, 0.0, -0.055 * math.sin(t)),
        "UpperArm.L": (0.38 * math.sin(t), 0.0, -0.07),
        "LowerArm.L": (-0.34 - 0.16 * max(0.0, math.sin(t)), 0.0, 0.0),
        "UpperArm.R": (-0.38 * math.sin(t), 0.0, 0.07),
        "LowerArm.R": (-0.34 - 0.16 * max(0.0, -math.sin(t)), 0.0, 0.0),
        "Thigh.L": (-0.42 * math.sin(t), 0.0, 0.0),
        "Shin.L": (0.48 * max(0.0, math.sin(t + 0.6)), 0.0, 0.0),
        "Thigh.R": (0.42 * math.sin(t), 0.0, 0.0),
        "Shin.R": (0.48 * max(0.0, -math.sin(t + 0.6)), 0.0, 0.0),
    })

    # Lena — lively upbeat waitress/hostess groove (hip sway, playful head tilt, expressive hands)
    lena = bpy.data.objects["Lena_Armature"]
    _set_rot_keys(lena, "Lena_Armature_Idle", 96, lambda t: {
        "_hips_z": 0.008 * math.sin(t * 2.0),
        "Hips": (0.0, 0.0, 0.05 * math.sin(t)),
        "Spine": (0.02, 0.0, -0.045 * math.sin(t)),
        "Chest": (0.025 + 0.02 * math.sin(t * 2.0), 0.0, 0.04 * math.sin(t)),
        "Head": (0.03 * math.sin(t * 2.0), 0.08 * math.sin(t), 0.05 * math.sin(t)),
        "UpperArm.L": (-0.12 + 0.04 * math.sin(t), 0.0, -0.15),
        "LowerArm.L": (-0.62 + 0.08 * math.sin(t * 2.0), 0.0, 0.22),
        "UpperArm.R": (-0.08 + 0.04 * math.cos(t), 0.0, 0.14),
        "LowerArm.R": (-0.52 + 0.08 * math.cos(t * 2.0), 0.0, -0.18),
    })
    _set_rot_keys(lena, "Lena_Armature_Talk", 64, lambda t: {
        "Hips": (0.0, 0.0, 0.045 * math.sin(t)),
        "Chest": (0.03 + 0.02 * math.sin(t * 2.0), 0.0, 0.05 * math.sin(t)),
        "Head": (0.06 * math.sin(t * 2.0), 0.12 * math.sin(t), 0.06 * math.cos(t)),
        "UpperArm.L": (-0.32 + 0.12 * math.sin(t), 0.0, -0.16),
        "LowerArm.L": (-0.90 + 0.22 * math.sin(t * 2.0), 0.0, 0.20),
        "UpperArm.R": (-0.28 + 0.12 * math.cos(t), 0.0, 0.16),
        "LowerArm.R": (-0.84 + 0.22 * math.cos(t * 2.0), 0.0, -0.18),
    })
    _set_rot_keys(lena, "Lena_Armature_Walk", 32, lambda t: {
        "_hips_z": 0.015 * abs(math.sin(t)),
        "Hips": (0.0, 0.0, 0.065 * math.sin(t)),
        "Spine": (0.02, 0.0, -0.05 * math.sin(t)),
        "Chest": (0.02, 0.0, -0.06 * math.sin(t)),
        "UpperArm.L": (0.32 * math.sin(t), 0.0, -0.09),
        "LowerArm.L": (-0.42 - 0.12 * max(0.0, math.sin(t)), 0.0, 0.0),
        "UpperArm.R": (-0.32 * math.sin(t), 0.0, 0.09),
        "LowerArm.R": (-0.42 - 0.12 * max(0.0, -math.sin(t)), 0.0, 0.0),
        "Thigh.L": (-0.38 * math.sin(t), 0.0, 0.0),
        "Shin.L": (0.46 * max(0.0, math.sin(t + 0.6)), 0.0, 0.0),
        "Thigh.R": (0.38 * math.sin(t), 0.0, 0.0),
        "Shin.R": (0.46 * max(0.0, -math.sin(t + 0.6)), 0.0, 0.0),
    })


# -------------------- Export & Verification Renders --------------------


def export_npc_glb(col_name: str, arm_name: str, out_name: str) -> None:
    col = bpy.data.collections[col_name]
    arm = bpy.data.objects[arm_name]
    saved_loc = arm.location.copy()
    saved_rot = arm.rotation_euler.copy()
    arm.location = (0.0, 0.0, 0.0)
    arm.rotation_euler = (0.0, 0.0, 0.0)
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    for o in col.objects:
        if o.type == "MESH":
            o.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.context.view_layer.update()

    # Verify grounding minZ == 0
    min_z = min((o.matrix_world @ Vector(c)).z for o in col.objects if o.type == "MESH" for c in o.bound_box)
    out_path = MODELS_DIR / out_name
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_vertex_color="ACTIVE",
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips=True,
        export_def_bones=True,
        export_force_sampling=True,
    )
    arm.location = saved_loc
    arm.rotation_euler = saved_rot
    bpy.context.view_layer.update()
    sz_kb = out_path.stat().st_size / 1024.0
    n_meshes = sum(1 for o in col.objects if o.type == "MESH")
    print(f"[export] {out_name}: {sz_kb:.0f} KB, meshes={n_meshes}, min_z={min_z:.4f}")


def render_v2_previews() -> None:
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in {e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items} else "BLENDER_EEVEE"
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX" if "AgX" in {i.identifier for i in bpy.types.ColorManagedViewSettings.bl_rna.properties["view_transform"].enum_items} else "Standard"

    # Temporary studio preview collection so bar interior stays untouched
    tmp_col = bpy.data.collections.new("_V2Preview")
    scene.collection.children.link(tmp_col)
    saved_vis = {}
    for c in bpy.data.collections:
        if c == tmp_col:
            continue
        saved_vis[c.name] = c.hide_render
        c.hide_render = True

    world_bg = scene.world.node_tree.nodes.get("Background") if scene.world and scene.world.use_nodes else None
    saved_bg = tuple(world_bg.inputs[0].default_value) if world_bg else None
    if world_bg:
        world_bg.inputs[0].default_value = (0.045, 0.085, 0.145, 1.0)
        world_bg.inputs[1].default_value = 0.85

    def add_light(ltype, energy, color, loc, rot=(0, 0, 0), size=2.0):
        ld = bpy.data.lights.new("_v2l", ltype)
        ld.energy = energy
        ld.color = color
        if ltype == "AREA":
            ld.size = size
        lo = bpy.data.objects.new("_v2l", ld)
        lo.location = loc
        lo.rotation_euler = rot
        tmp_col.objects.link(lo)

    add_light("AREA", 145, (1.0, 0.90, 0.78), (-2.0, -3.2, 2.5), (0.95, 0.0, -0.58), size=2.4)
    add_light("AREA", 115, (0.62, 0.80, 1.0), (2.4, 1.4, 2.3), (0.85, 0.0, 2.15), size=2.0)
    add_light("AREA", 32, (1.0, 0.96, 0.90), (0.0, -3.0, 1.1), (1.35, 0.0, 0.0), size=3.2)

    cam_d = bpy.data.cameras.new("_v2cam")
    cam_d.lens = 50
    cam_o = bpy.data.objects.new("_v2cam", cam_d)
    tmp_col.objects.link(cam_o)
    saved_cam = scene.camera
    scene.camera = cam_o

    def aim(pos, target):
        cam_o.location = Vector(pos)
        d = Vector(target) - cam_o.location
        cam_o.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()

    specs = [
        ("NPC_Bouncer", "Boris_Armature", "boris_v2_closeup.png", 1.38),
        ("NPC_Regular", "Igor_Armature", "igor_v2_closeup.png", 1.30),
        ("NPC_Buddy", "Alexey_Armature", "alexey_v2_closeup.png", 1.30),
        ("NPC_Jukebox", "Lena_Armature", "lena_v2_closeup.png", 1.24),
        ("NPC_Bartender", "Grold_Armature", "grold_v2_closeup.png", 1.32),
    ]

    # Individual close-ups (front 3/4 waist-up!)
    scene.render.resolution_x = 960
    scene.render.resolution_y = 960
    for cname, aname, fname, tz in specs:
        col = bpy.data.collections[cname]
        arm = bpy.data.objects[aname]
        col.hide_render = False
        sl, sr = arm.location.copy(), arm.rotation_euler.copy()
        arm.location = (0.0, 0.0, 0.0)
        arm.rotation_euler = (0.0, 0.0, 0.0)
        bpy.context.view_layer.update()
        aim((0.46, -1.52, tz + 0.14), (0.0, 0.0, tz))
        scene.render.filepath = str(RENDERS_DIR / fname)
        bpy.ops.render.render(write_still=True)
        arm.location, arm.rotation_euler = sl, sr
        col.hide_render = True

    # Full-body lineup
    saved_arms = []
    for idx, (cname, aname, _, _) in enumerate(specs):
        col = bpy.data.collections[cname]
        arm = bpy.data.objects[aname]
        col.hide_render = False
        saved_arms.append((arm, arm.location.copy(), arm.rotation_euler.copy()))
        arm.location = ((idx - 2) * 0.92, 0.0, 0.0)
        arm.rotation_euler = (0.0, 0.0, 0.0)
    bpy.context.view_layer.update()
    cam_d.lens = 38
    scene.render.resolution_x = 1920
    scene.render.resolution_y = 680
    aim((0.0, -6.10, 1.05), (0.0, 0.0, 0.96))
    scene.render.filepath = str(RENDERS_DIR / "npcs_v2_lineup.png")
    bpy.ops.render.render(write_still=True)

    # Restore scene cleanly
    for arm, sl, sr in saved_arms:
        arm.location, arm.rotation_euler = sl, sr
    scene.camera = saved_cam
    if world_bg and saved_bg:
        world_bg.inputs[0].default_value = saved_bg
    for o in list(tmp_col.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.collections.remove(tmp_col)
    for cname, hid in saved_vis.items():
        if cname in bpy.data.collections:
            bpy.data.collections[cname].hide_render = hid


def main() -> None:
    print("[v2] Rebuilding Boris, Igor, Alexey, Lena + polishing Grold...")
    rebuild_boris()
    rebuild_igor()
    rebuild_alexey()
    rebuild_lena()
    polish_grold()
    print("[v2] Authoring distinct personality Idle/Talk/Walk clips...")
    author_personality_clips()
    print("[v2] Saving bar_game.blend...")
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_PATH))
    print("[v2] Exporting all 5 NPC GLBs...")
    for cname, aname, out in (
        ("NPC_Bouncer", "Boris_Armature", "npc_bouncer.glb"),
        ("NPC_Regular", "Igor_Armature", "npc_regular.glb"),
        ("NPC_Buddy", "Alexey_Armature", "npc_buddy.glb"),
        ("NPC_Jukebox", "Lena_Armature", "npc_jukebox.glb"),
        ("NPC_Bartender", "Grold_Armature", "npc_bartender.glb"),
    ):
        export_npc_glb(cname, aname, out)
    print("[v2] Rendering close-ups & lineup...")
    render_v2_previews()
    print("[v2] DONE!")


if __name__ == "__main__":
    main()
