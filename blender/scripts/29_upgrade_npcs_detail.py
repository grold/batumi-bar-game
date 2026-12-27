"""Upgrade all 5 NPCs in bar_game.blend for Issue #9 (model, PBR texture & draw-call detail).

Works both standalone (`blender --background bar_game.blend --python ...`) and via
`blender/send.py` (reusing pre-injected WORKSPACE/BLENDER_DIR when present).

Preserves armature names, bone hierarchies (incl. DrinkSocket), grounding (minZ == 0),
glTF +Z forward facing, bar placements, and Idle/Talk/Walk NLA tracks.
"""

from __future__ import annotations

import math
from pathlib import Path

import bpy
import bmesh
from mathutils import Euler, Matrix, Vector
from PIL import Image

if "WORKSPACE" not in globals():
    WORKSPACE = Path(__file__).resolve().parent.parent.parent
if "BLENDER_DIR" not in globals():
    BLENDER_DIR = WORKSPACE / "blender"

TEX_DIR = BLENDER_DIR / "textures"
MODELS_DIR = WORKSPACE / "game" / "public" / "models"
RENDERS_DIR = BLENDER_DIR / "renders"
BLEND_PATH = BLENDER_DIR / "bar_game.blend"
RENDERS_DIR.mkdir(parents=True, exist_ok=True)


# -------------------- Image / PBR Material Helpers --------------------

_IMG_CACHE: dict[tuple[str, str], bpy.types.Image] = {}


def _load_img(filename: str, colorspace: str = "sRGB") -> bpy.types.Image:
    key = (filename, colorspace)
    cached = _IMG_CACHE.get(key)
    if cached is not None and cached.name in bpy.data.images:
        return cached
    path = TEX_DIR / filename
    if not path.exists():
        raise FileNotFoundError(f"Missing texture: {path}")
    img = bpy.data.images.load(str(path), check_existing=False)
    img.name = f"npc_tex_{path.stem}"
    img.colorspace_settings.name = colorspace
    img.pack()
    _IMG_CACHE[key] = img
    return img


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


def _add_tiled_uv(nt, scale_xy: tuple[float, float], node_tag: str):
    tag = f"_npc_map_{node_tag}"
    existing = nt.nodes.get(tag)
    if existing:
        existing.inputs["Scale"].default_value = (scale_xy[0], scale_xy[1], 1.0)
        return existing.outputs["Vector"]
    tc = nt.nodes.get("_npc_tc") or nt.nodes.new("ShaderNodeTexCoord")
    tc.name = "_npc_tc"
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.name = tag
    mp.vector_type = "POINT"
    mp.inputs["Scale"].default_value = (scale_xy[0], scale_xy[1], 1.0)
    nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])
    return mp.outputs["Vector"]


def _attach_pbr_maps(
    mat: bpy.types.Material | None,
    *,
    normal_file: str | None = None,
    normal_strength: float = 0.45,
    normal_scale: tuple[float, float] = (5.0, 5.0),
    orm_file: str | None = None,
    orm_scale: tuple[float, float] = (5.0, 5.0),
    specular: float | None = None,
    sheen: float | None = None,
) -> None:
    if mat is None:
        return
    nt, bsdf, _ = _ensure_principled(mat)
    if specular is not None and "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular
    if sheen is not None and "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen

    if normal_file:
        nm_node = nt.nodes.get("_npc_normal_map")
        tex_node = nt.nodes.get("_npc_normal_tex")
        if tex_node is None:
            tex_node = nt.nodes.new("ShaderNodeTexImage")
            tex_node.name = "_npc_normal_tex"
        tex_node.image = _load_img(normal_file, "Non-Color")
        tex_node.extension = "REPEAT"
        vec_out = _add_tiled_uv(nt, normal_scale, "nrm")
        nt.links.new(vec_out, tex_node.inputs["Vector"])
        if nm_node is None:
            nm_node = nt.nodes.new("ShaderNodeNormalMap")
            nm_node.name = "_npc_normal_map"
        nm_node.inputs["Strength"].default_value = normal_strength
        nt.links.new(tex_node.outputs["Color"], nm_node.inputs["Color"])
        nt.links.new(nm_node.outputs["Normal"], bsdf.inputs["Normal"])

    if orm_file:
        orm_tex = nt.nodes.get("_npc_orm_tex")
        sep = nt.nodes.get("_npc_orm_sep")
        if orm_tex is None:
            orm_tex = nt.nodes.new("ShaderNodeTexImage")
            orm_tex.name = "_npc_orm_tex"
        orm_tex.image = _load_img(orm_file, "Non-Color")
        orm_tex.extension = "REPEAT"
        vec_out = _add_tiled_uv(nt, orm_scale, "orm")
        nt.links.new(vec_out, orm_tex.inputs["Vector"])
        if sep is None:
            sep = nt.nodes.new("ShaderNodeSeparateColor")
            sep.name = "_npc_orm_sep"
        nt.links.new(orm_tex.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])


def _set_albedo_tex(
    mat: bpy.types.Material,
    filename: str,
    *,
    scale_xy: tuple[float, float] = (1.0, 1.0),
    extension: str = "REPEAT",
    roughness: float = 0.78,
    metallic: float = 0.0,
    specular: float = 0.22,
    sheen: float = 0.12,
) -> bpy.types.Material:
    nt, bsdf, _ = _ensure_principled(mat)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen
    tex = nt.nodes.get("_npc_albedo_tex")
    if tex is None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.name = "_npc_albedo_tex"
    tex.image = _load_img(filename, "sRGB")
    tex.extension = extension
    if scale_xy != (1.0, 1.0):
        vec_out = _add_tiled_uv(nt, scale_xy, "alb")
        nt.links.new(vec_out, tex.inputs["Vector"])
    else:
        tc = nt.nodes.get("_npc_tc") or nt.nodes.new("ShaderNodeTexCoord")
        tc.name = "_npc_tc"
        nt.links.new(tc.outputs["UV"], tex.inputs["Vector"])
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def _make_mat(name: str, rgba=None, *, roughness=0.65, metallic=0.0, specular=0.35, coat=0.0, sheen=0.0):
    old = bpy.data.materials.get(name)
    if old:
        bpy.data.materials.remove(old, do_unlink=True)
    m = bpy.data.materials.new(name)
    _, bsdf, _ = _ensure_principled(m)
    if rgba is not None:
        bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular
    if coat > 0.0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if sheen > 0.0 and "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen
    return m


# -------------------- Clean Geometry Builders (Single UVMap, Outward Normals) --------------------


def _finalize_mesh(name: str, bm: bmesh.types.BMesh, mat, col, arm_obj, weights: dict[str, float]):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    uv_layer = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.verify()
    if uv_layer.name != "UVMap":
        uv_layer.name = "UVMap"
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    if mesh.uv_layers and mesh.uv_layers[0].name != "UVMap":
        mesh.uv_layers[0].name = "UVMap"

    obj = bpy.data.objects.new(name, mesh)
    if mat is not None:
        obj.data.materials.append(mat)
    col.objects.link(obj)
    obj.parent = arm_obj
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm_obj
    all_idx = list(range(len(mesh.vertices)))
    for bname, w in weights.items():
        if w <= 1e-4 or bname not in arm_obj.data.bones:
            continue
        vg = obj.vertex_groups.get(bname) or obj.vertex_groups.new(name=bname)
        vg.add(all_idx, float(w), "REPLACE")
    return obj


def _make_tube(name, pts_radii, segs, mat, col, arm_obj, weights, cap=True, uv_scale=(1.0, 1.0)):
    pts = [Vector(p[0]) for p in pts_radii]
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

    bm = bmesh.new()
    rings = []
    cum = [0.0]
    for i in range(1, n):
        cum.append(cum[-1] + (pts[i] - pts[i - 1]).length)
    tot = max(cum[-1], 1e-5)

    for i in range(n):
        if i > 0:
            u = u - tangs[i] * u.dot(tangs[i])
            if u.length < 1e-4:
                u = Vector((0.0, 0.0, 1.0)) if abs(tangs[i].x) > 0.85 else Vector((1.0, 0.0, 0.0))
            u.normalize()
            v = tangs[i].cross(u).normalized()
        _, rx, ry = pts_radii[i]
        ring = [
            bm.verts.new(pts[i] + u * (math.cos(s * math.tau / segs) * rx) + v * (math.sin(s * math.tau / segs) * ry))
            for s in range(segs)
        ]
        rings.append(ring)

    uv = bm.loops.layers.uv.new("UVMap")
    for ri in range(n - 1):
        ra, rb = rings[ri], rings[ri + 1]
        va, vb = cum[ri] / tot * uv_scale[1], cum[ri + 1] / tot * uv_scale[1]
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((ra[s], ra[sn], rb[sn], rb[s]))
            u0, u1 = s / segs * uv_scale[0], (s + 1) / segs * uv_scale[0]
            for lp, coord in zip(f.loops, ((u0, va), (u1, va), (u1, vb), (u0, vb))):
                lp[uv].uv = coord
    if cap:
        f0 = bm.faces.new(list(reversed(rings[0])))
        for lp in f0.loops:
            lp[uv].uv = (0.5, 0.05)
        f1 = bm.faces.new(rings[-1])
        for lp in f1.loops:
            lp[uv].uv = (0.5, 0.95)
    return _finalize_mesh(name, bm, mat, col, arm_obj, weights)


def _make_ring(name, center, rx, ry, tube_r_x, tube_r_z, segs, mat, col, arm_obj, weights, rot=(0.0, 0.0, 0.0), z_wave=0.0):
    cx, cy, cz = center
    rot_m = Euler(rot, "XYZ").to_matrix()
    pts = []
    for s in range(segs + 1):
        a = s * math.tau / segs
        p = Vector((math.cos(a) * rx, math.sin(a) * ry, math.cos(a) * z_wave))
        pts.append((Vector((cx, cy, cz)) + rot_m @ p, tube_r_x, tube_r_z))
    # Close seamlessly without duplicate cap overlap
    bm = bmesh.new()
    rings = []
    ring_segs = 8
    for s in range(segs):
        a = s * math.tau / segs
        radial = rot_m @ Vector((math.cos(a), math.sin(a), 0.0))
        up = rot_m @ Vector((0.0, 0.0, 1.0))
        c = Vector((cx, cy, cz)) + rot_m @ Vector((math.cos(a) * rx, math.sin(a) * ry, math.cos(a) * z_wave))
        rings.append([
            bm.verts.new(c + radial * (math.cos(k * math.tau / ring_segs) * tube_r_x) + up * (math.sin(k * math.tau / ring_segs) * tube_r_z))
            for k in range(ring_segs)
        ])
    uv = bm.loops.layers.uv.new("UVMap")
    for s in range(segs):
        sn = (s + 1) % segs
        ra, rb = rings[s], rings[sn]
        u0, u1 = s / segs * 2.0, (s + 1) / segs * 2.0
        for k in range(ring_segs):
            kn = (k + 1) % ring_segs
            f = bm.faces.new((ra[k], ra[kn], rb[kn], rb[k]))
            v0, v1 = k / ring_segs, (k + 1) / ring_segs
            for lp, coord in zip(f.loops, ((u0, v0), (u0, v1), (u1, v1), (u1, v0))):
                lp[uv].uv = coord
    return _finalize_mesh(name, bm, mat, col, arm_obj, weights)


def _make_box(name, center, size, mat, col, arm_obj, weights, rot=(0.0, 0.0, 0.0), bevel=0.002):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    sx, sy, sz = size
    rot_m = Euler(rot, "XYZ").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Diagonal((sx, sy, sz, 1.0)), verts=bm.verts)
    if bevel > 0.0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bevel, min(sx, sy, sz) * 0.35), segments=1, affect="EDGES", clamp_overlap=True)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector(center)) @ rot_m, verts=bm.verts)
    uv = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        n = f.normal
        for lp in f.loops:
            co = lp.vert.co
            if abs(n.y) >= abs(n.x) and abs(n.y) >= abs(n.z):
                lp[uv].uv = ((co.x - center[0]) / max(sx, 1e-4) + 0.5, (co.z - center[2]) / max(sz, 1e-4) + 0.5)
            elif abs(n.x) >= abs(n.z):
                lp[uv].uv = ((co.y - center[1]) / max(sy, 1e-4) + 0.5, (co.z - center[2]) / max(sz, 1e-4) + 0.5)
            else:
                lp[uv].uv = ((co.x - center[0]) / max(sx, 1e-4) + 0.5, (co.y - center[1]) / max(sy, 1e-4) + 0.5)
    return _finalize_mesh(name, bm, mat, col, arm_obj, weights)


def _make_disc(name, center, rx, rz, thickness, mat, col, arm_obj, weights, segs=20, rot=(0.0, 0.0, 0.0)):
    """Flat medallion facing -Y (glTF +Z) with clean front circular UV [0..1]."""
    bm = bmesh.new()
    front = []
    back = []
    rot_m = Euler(rot, "XYZ").to_matrix()
    c_vec = Vector(center)
    for s in range(segs):
        a = s * math.tau / segs
        x, z = math.cos(a) * rx, math.sin(a) * rz
        front.append(bm.verts.new(c_vec + rot_m @ Vector((x, -thickness * 0.5, z))))
        back.append(bm.verts.new(c_vec + rot_m @ Vector((x, thickness * 0.5, z))))
    uv = bm.loops.layers.uv.new("UVMap")
    ff = bm.faces.new(front)
    for lp in ff.loops:
        local = rot_m.inverted() @ (lp.vert.co - c_vec)
        lp[uv].uv = (local.x / (2.0 * rx) + 0.5, local.z / (2.0 * rz) + 0.5)
    fb = bm.faces.new(list(reversed(back)))
    for lp in fb.loops:
        lp[uv].uv = (0.5, 0.5)
    for s in range(segs):
        sn = (s + 1) % segs
        f = bm.faces.new((front[s], back[s], back[sn], front[sn]))
        for lp in f.loops:
            lp[uv].uv = (0.1, 0.5)
    return _finalize_mesh(name, bm, mat, col, arm_obj, weights)


def _make_curved_band(name, center_z, height, rx, ry, ang_start_deg, ang_end_deg, thickness, mat, col, arm_obj, weights, segs=18, y_off=0.0):
    """Curved wrap-around patch (pocket, placket, apron, belt) centered around front (-Y)."""
    bm = bmesh.new()
    outer_b, outer_t, inner_b, inner_t = [], [], [], []
    hz0, hz1 = center_z - height * 0.5, center_z + height * 0.5
    for i in range(segs + 1):
        t = i / segs
        ang = math.radians(ang_start_deg + (ang_end_deg - ang_start_deg) * t) - math.pi * 0.5  # 0 deg = front (-Y)
        ca, sa = math.cos(ang), math.sin(ang)
        outer_b.append(bm.verts.new((ca * (rx + thickness), sa * (ry + thickness) + y_off, hz0)))
        outer_t.append(bm.verts.new((ca * (rx + thickness), sa * (ry + thickness) + y_off, hz1)))
        inner_b.append(bm.verts.new((ca * rx, sa * ry + y_off, hz0)))
        inner_t.append(bm.verts.new((ca * rx, sa * ry + y_off, hz1)))
    uv = bm.loops.layers.uv.new("UVMap")
    for i in range(segs):
        u0, u1 = i / segs, (i + 1) / segs
        f_out = bm.faces.new((outer_b[i], outer_b[i + 1], outer_t[i + 1], outer_t[i]))
        for lp, c in zip(f_out.loops, ((u0, 0.0), (u1, 0.0), (u1, 1.0), (u0, 1.0))):
            lp[uv].uv = c
        f_in = bm.faces.new((inner_b[i + 1], inner_b[i], inner_t[i], inner_t[i + 1]))
        for lp, c in zip(f_in.loops, ((u1, 0.0), (u0, 0.0), (u0, 1.0), (u1, 1.0))):
            lp[uv].uv = c
        bm.faces.new((outer_t[i], outer_t[i + 1], inner_t[i + 1], inner_t[i]))
        bm.faces.new((inner_b[i], inner_b[i + 1], outer_b[i + 1], outer_b[i]))
    bm.faces.new((inner_b[0], outer_b[0], outer_t[0], inner_t[0]))
    bm.faces.new((outer_b[-1], inner_b[-1], inner_t[-1], outer_t[-1]))
    return _finalize_mesh(name, bm, mat, col, arm_obj, weights)


def _clear_old_upgrades(col, prefix: str) -> None:
    for obj in list(col.objects):
        if obj.name.startswith(prefix):
            data = obj.data
            bpy.data.objects.remove(obj, do_unlink=True)
            if data and data.users == 0 and isinstance(data, bpy.types.Mesh):
                bpy.data.meshes.remove(data)


def _reset_arm_rest(arm_obj):
    orig_loc = arm_obj.location.copy()
    orig_rot = arm_obj.rotation_euler.copy()
    orig_mutes = [(t.name, t.mute) for t in arm_obj.animation_data.nla_tracks]
    arm_obj.animation_data.action = None
    for tr in arm_obj.animation_data.nla_tracks:
        tr.mute = True
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = Euler((0.0, 0.0, 0.0))
        pb.location = Vector((0.0, 0.0, 0.0))
    arm_obj.location = Vector((0.0, 0.0, 0.0))
    arm_obj.rotation_euler = Euler((0.0, 0.0, 0.0))
    bpy.context.view_layer.update()
    return orig_loc, orig_rot, orig_mutes


def _restore_arm(arm_obj, orig_loc, orig_rot, orig_mutes):
    for tname, muted in orig_mutes:
        tr = arm_obj.animation_data.nla_tracks.get(tname)
        if tr:
            tr.mute = muted
    arm_obj.location = orig_loc
    arm_obj.rotation_euler = orig_rot
    bpy.context.view_layer.update()


def _consolidate_single_mat_meshes(col, arm_obj, skip_names: set[str] | None = None) -> int:
    """Safely join single-material skinned meshes sharing the same material inside a collection."""
    skip = skip_names or set()
    groups: dict[str, list[bpy.types.Object]] = {}
    for o in list(col.objects):
        if o.type != "MESH" or o.name in skip or o.parent != arm_obj:
            continue
        if len(o.data.materials) != 1 or o.data.materials[0] is None:
            continue
        mat = o.data.materials[0]
        # Ensure single unified UVMap name so join merges UV channels properly
        if not o.data.uv_layers:
            uv = o.data.uv_layers.new(name="UVMap")
            for loop in o.data.loops:
                uv.data[loop.index].uv = (0.5, 0.5)
        elif o.data.uv_layers[0].name != "UVMap":
            o.data.uv_layers[0].name = "UVMap"
        o.hide_set(False)
        o.hide_viewport = False
        groups.setdefault(mat.name, []).append(o)

    joined_count = 0
    for mat_name, objs in groups.items():
        if len(objs) < 2:
            continue
        # Keep the first object's name readable
        objs.sort(key=lambda x: x.name)
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()
        objs[0].name = f"{col.name}_Merged_{mat_name}"
        joined_count += len(objs) - 1
    return joined_count


# -------------------- 1) Boris (Bouncer -> npc_bouncer.glb) --------------------


def upgrade_boris():
    col = bpy.data.collections["NPC_Bouncer"]
    arm = bpy.data.objects["Boris_Armature"]
    ol, orot, omutes = _reset_arm_rest(arm)
    _clear_old_upgrades(col, "Boris_D_")
    _clear_old_upgrades(col, "NPC_Bouncer_Merged_")

    # Upgrade existing Boris materials to textured PBR
    m_blazer = bpy.data.materials["mat_boris_blazer"]
    _set_albedo_tex(m_blazer, "boris_blazer_albedo.png", scale_xy=(1.5, 1.5), roughness=0.72, specular=0.28, sheen=0.22)
    _attach_pbr_maps(m_blazer, normal_file="npc_fabric_twill_normal.png", normal_strength=0.55, normal_scale=(5.0, 5.0), orm_file="npc_fabric_rough.png", orm_scale=(5.0, 5.0))

    m_pants = bpy.data.materials["mat_pants_black"]
    _set_albedo_tex(m_pants, "boris_pants_albedo.png", scale_xy=(2.0, 2.0), roughness=0.80, specular=0.20, sheen=0.14)
    _attach_pbr_maps(m_pants, normal_file="npc_fabric_twill_normal.png", normal_strength=0.45, normal_scale=(6.0, 6.0), orm_file="npc_fabric_rough.png", orm_scale=(6.0, 6.0))

    m_boot = bpy.data.materials["mat_boot_black"]
    _set_albedo_tex(m_boot, "boris_boot_albedo.png", scale_xy=(2.0, 2.0), roughness=0.45, specular=0.48)
    _attach_pbr_maps(m_boot, normal_file="npc_leather_normal.png", normal_strength=0.60, normal_scale=(4.0, 4.0), orm_file="npc_leather_rough.png", orm_scale=(4.0, 4.0))

    m_skin = bpy.data.materials["mat_skin_tan"]
    _attach_pbr_maps(m_skin, normal_file="npc_skin_normal.png", normal_strength=0.22, normal_scale=(5.0, 5.0), orm_file="npc_skin_rough.png", orm_scale=(5.0, 5.0), specular=0.35)

    m_beard = _make_mat("mat_boris_beard_pbr", roughness=0.78, specular=0.20, sheen=0.25)
    _set_albedo_tex(m_beard, "boris_beard_albedo.png", scale_xy=(2.5, 2.5), roughness=0.78, sheen=0.25)
    _attach_pbr_maps(m_beard, normal_file="npc_hair_normal.png", normal_strength=0.75, normal_scale=(4.0, 4.0))
    for nm in ("Boris_Beard", "Boris_HairBuzz", "Boris_Brow_L", "Boris_Brow_R"):
        o = bpy.data.objects.get(nm)
        if o:
            o.data.materials.clear()
            o.data.materials.append(m_beard)

    m_shirt = _make_mat("mat_boris_shirt", roughness=0.74, specular=0.22, sheen=0.18)
    _set_albedo_tex(m_shirt, "boris_shirt_albedo.png", scale_xy=(2.0, 2.0), roughness=0.74, sheen=0.18)
    _attach_pbr_maps(m_shirt, normal_file="npc_fabric_twill_normal.png", normal_strength=0.40, normal_scale=(6.0, 6.0))

    m_belt = _make_mat("mat_npc_belt", roughness=0.42, specular=0.50)
    _set_albedo_tex(m_belt, "npc_belt_leather.png", scale_xy=(4.0, 1.0), roughness=0.42, specular=0.50)
    _attach_pbr_maps(m_belt, normal_file="npc_leather_normal.png", normal_strength=0.50, normal_scale=(6.0, 2.0), orm_file="npc_leather_rough.png", orm_scale=(6.0, 2.0))

    m_badge = _make_mat("mat_boris_badge_emblem", roughness=0.26, metallic=0.82, specular=0.65)
    _set_albedo_tex(m_badge, "boris_badge_albedo.png", extension="CLIP", roughness=0.26, metallic=0.82, specular=0.65)

    m_metal = _make_mat("mat_boris_gunmetal", (0.20, 0.22, 0.26, 1.0), roughness=0.28, metallic=0.90)
    m_silver = bpy.data.materials.get("mat_badge_silver") or _make_mat("mat_badge_silver", (0.82, 0.84, 0.88, 1.0), roughness=0.22, metallic=0.96)
    m_pocket_sq = _make_mat("mat_boris_pocketsq", (0.92, 0.90, 0.85, 1.0), roughness=0.82, sheen=0.25)
    m_cuff = _make_mat("mat_boris_cuff", (0.84, 0.86, 0.90, 1.0), roughness=0.76, sheen=0.18)
    m_glass = bpy.data.materials["mat_sunglasses"]
    m_wire = _make_mat("mat_boris_earpiece", (0.78, 0.82, 0.86, 1.0), roughness=0.25, metallic=0.35, coat=0.6)

    # Open dress-shirt V-panel + collar peeking inside blazer front (-Y)
    _make_curved_band("Boris_D_ShirtV", 1.44, 0.24, 0.046, 0.136, -34, 34, 0.007, m_shirt, col, arm, {"Chest": 1.0})
    _make_ring("Boris_D_ShirtCollar", (0.0, 0.004, 1.548), 0.080, 0.072, 0.012, 0.016, 22, m_shirt, col, arm, {"Chest": 0.65, "Neck": 0.35}, z_wave=-0.012)

    # Tailored notched blazer lapels (L & R) framing the shirt V-panel
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        _make_tube(
            f"Boris_D_Lapel_{side}",
            [
                (Vector((sgn * 0.074, 0.010, 1.545)), 0.018, 0.012),
                (Vector((sgn * 0.086, -0.095, 1.480)), 0.022, 0.012),
                (Vector((sgn * 0.056, -0.144, 1.365)), 0.023, 0.011),
                (Vector((sgn * 0.018, -0.146, 1.245)), 0.017, 0.010),
            ],
            segs=10, mat=m_blazer, col=col, arm_obj=arm, weights={"Chest": 0.90, "Spine": 0.10},
        )
        # Hip flap pocket
        _make_box(f"Boris_D_Pocket_{side}", (sgn * 0.118, -0.138, 1.075), (0.078, 0.014, 0.026), m_blazer, col, arm, {"Spine": 0.70, "Hips": 0.30}, rot=(0.0, 0.0, sgn * 0.16))
        # Blazer cuff shirt peek tucked snugly at wrists
        _make_ring(f"Boris_D_Cuff_{side}", (sgn * 0.314, -0.018, 0.946), 0.038, 0.038, 0.0045, 0.012, 14, m_cuff, col, arm, {f"LowerArm.{side}": 0.8, f"Hand.{side}": 0.2})

    # 3 gunmetal blazer buttons down the front closure
    for i, bz in enumerate((1.215, 1.135, 1.055)):
        _make_disc(f"Boris_D_Btn_{i}", (0.0, -0.146, bz), 0.010, 0.010, 0.006, m_metal, col, arm, {"Spine": 0.65, "Chest": 0.35}, segs=12)

    # Crisp breast pocket welt + white folded pocket square (right chest, opposite badge)
    _make_box("Boris_D_ChestWelt", (-0.104, -0.141, 1.380), (0.068, 0.012, 0.016), m_blazer, col, arm, {"Chest": 1.0}, rot=(0.0, 0.0, -0.18))
    _make_box("Boris_D_PocketSq", (-0.106, -0.143, 1.396), (0.044, 0.007, 0.022), m_pocket_sq, col, arm, {"Chest": 1.0}, rot=(0.0, 0.12, -0.18))

    # Replace flat Boris_Badge sphere with crisp embossed PINTA security badge medallion + silver rim
    old_badge = bpy.data.objects.get("Boris_Badge")
    if old_badge:
        bpy.data.objects.remove(old_badge, do_unlink=True)
    _make_disc("Boris_D_BadgeRim", (0.110, -0.142, 1.392), 0.026, 0.029, 0.005, m_silver, col, arm, {"Chest": 1.0}, segs=20, rot=(0.0, 0.0, 0.20))
    _make_disc("Boris_D_BadgeFace", (0.110, -0.146, 1.392), 0.022, 0.025, 0.004, m_badge, col, arm, {"Chest": 1.0}, segs=20, rot=(0.0, 0.0, 0.20))

    # Stitched leather belt + silver buckle around waist (snug along blazer hem)
    _make_ring("Boris_D_Belt", (0.0, 0.0, 0.968), 0.180, 0.130, 0.008, 0.018, 26, m_belt, col, arm, {"Hips": 0.75, "Spine": 0.25})
    _make_box("Boris_D_Buckle", (0.0, -0.140, 0.968), (0.040, 0.010, 0.030), m_silver, col, arm, {"Hips": 0.75, "Spine": 0.25})

    # Sculpted wristwatch on left wrist (flashlight is in right hand!)
    _make_ring("Boris_D_WatchBand", (0.314, -0.018, 0.972), 0.040, 0.040, 0.0045, 0.009, 14, m_belt, col, arm, {"LowerArm.L": 1.0})
    _make_box("Boris_D_WatchFace", (0.350, -0.036, 0.972), (0.010, 0.024, 0.022), m_silver, col, arm, {"LowerArm.L": 1.0}, rot=(0.0, 0.0, -0.6))

    # Detailed aviator/bouncer sunglasses (bridge + dual frames + temple arms to ears)
    _make_box("Boris_D_GlassBridge", (0.0, -0.117, 1.751), (0.024, 0.006, 0.005), m_silver, col, arm, {"Head": 1.0})
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        _make_disc(f"Boris_D_Lens_{side}", (sgn * 0.040, -0.113, 1.748), 0.026, 0.017, 0.007, m_glass, col, arm, {"Head": 1.0}, segs=16, rot=(0.0, 0.0, sgn * 0.22))
        _make_tube(
            f"Boris_D_Temple_{side}",
            [
                (Vector((sgn * 0.068, -0.098, 1.750)), 0.004, 0.004),
                (Vector((sgn * 0.092, -0.040, 1.748)), 0.0035, 0.0035),
                (Vector((sgn * 0.096, 0.018, 1.742)), 0.0035, 0.0035),
            ],
            segs=6, mat=m_silver, col=col, arm_obj=arm, weights={"Head": 1.0},
        )

    # Clear coiled security earpiece behind right ear running into collar
    _make_disc("Boris_D_EarBud", (-0.094, -0.006, 1.728), 0.009, 0.009, 0.012, m_wire, col, arm, {"Head": 1.0}, segs=10, rot=(0.0, math.pi * 0.5, 0.0))
    ear_pts = []
    for k in range(11):
        t = k / 10.0
        ang = t * math.tau * 3.0
        ear_pts.append((Vector((-0.092 + t * 0.022 + math.sin(ang) * 0.005, 0.022 + math.cos(ang) * 0.005 + t * 0.015, 1.722 - t * 0.175)), 0.0028, 0.0028))
    _make_tube("Boris_D_EarCoil", ear_pts, segs=6, mat=m_wire, col=col, arm_obj=arm, weights={"Head": 0.5, "Neck": 0.5})

    # Boot welt rims & lace bars (strictly above z=0.016 so minZ stays 0.0!)
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        bx = sgn * 0.1007
        _make_ring(f"Boris_D_BootWelt_{side}", (bx, -0.048, 0.032), 0.052, 0.122, 0.006, 0.006, 18, m_belt, col, arm, {f"Foot.{side}": 1.0})
        for li, (ly, lz) in enumerate(((-0.088, 0.084), (-0.068, 0.092), (-0.048, 0.095))):
            _make_box(f"Boris_D_BootLace_{side}_{li}", (bx, ly, lz), (0.048, 0.009, 0.007), m_metal, col, arm, {f"Foot.{side}": 1.0})

    # Subtle blazer shoulder-hem / jacket collar lip along back of neck
    _make_ring("Boris_D_JacketRim", (0.0, 0.0, 0.946), 0.188, 0.134, 0.007, 0.010, 24, m_blazer, col, arm, {"Hips": 0.8, "Spine": 0.2})

    _consolidate_single_mat_meshes(col, arm, skip_names={"Boris_D_BadgeFace"})
    _restore_arm(arm, ol, orot, omutes)


# -------------------- 2) Igor (Regular -> npc_regular.glb) --------------------


def upgrade_igor():
    col = bpy.data.collections["NPC_Regular"]
    arm = bpy.data.objects["Igor_Armature"]
    ol, orot, omutes = _reset_arm_rest(arm)
    _clear_old_upgrades(col, "Igor_D_")
    _clear_old_upgrades(col, "NPC_Regular_Merged_")

    m_tee = bpy.data.materials["Mat_IgorBlackTee"]
    _set_albedo_tex(m_tee, "igor_tee_albedo.png", scale_xy=(1.0, 1.0), roughness=0.84, specular=0.18, sheen=0.24)
    _attach_pbr_maps(m_tee, normal_file="npc_knit_normal.png", normal_strength=0.48, normal_scale=(5.0, 5.0), orm_file="npc_fabric_rough.png", orm_scale=(5.0, 5.0))

    m_jeans = bpy.data.materials["Mat_IgorBlackJeans"]
    _attach_pbr_maps(m_jeans, normal_file="npc_fabric_twill_normal.png", normal_strength=0.52, normal_scale=(5.0, 5.0), orm_file="npc_fabric_rough.png", orm_scale=(5.0, 5.0), specular=0.20, sheen=0.15)

    m_hair = bpy.data.materials["Mat_IgorHair"]
    _attach_pbr_maps(m_hair, normal_file="npc_hair_normal.png", normal_strength=0.55, normal_scale=(3.0, 3.0))

    m_skin = bpy.data.materials["Mat_IgorSkin"]
    _attach_pbr_maps(m_skin, normal_file="npc_skin_normal.png", normal_strength=0.20, normal_scale=(4.0, 4.0), orm_file="npc_skin_rough.png", orm_scale=(4.0, 4.0), specular=0.32)

    m_face = bpy.data.materials["Mat_IgorFace"]
    _attach_pbr_maps(m_face, normal_file="npc_skin_normal.png", normal_strength=0.14, normal_scale=(3.0, 3.0), orm_file="npc_skin_rough.png", orm_scale=(3.0, 3.0), specular=0.28)

    m_shoe = bpy.data.materials["Mat_IgorOliveShoe"]
    _attach_pbr_maps(m_shoe, normal_file="npc_leather_normal.png", normal_strength=0.52, normal_scale=(4.0, 4.0), orm_file="npc_leather_rough.png", orm_scale=(4.0, 4.0), specular=0.40)

    m_belt = _make_mat("mat_igor_belt", roughness=0.45, specular=0.45)
    _set_albedo_tex(m_belt, "npc_belt_leather.png", scale_xy=(4.0, 1.0), roughness=0.45)
    _attach_pbr_maps(m_belt, normal_file="npc_leather_normal.png", normal_strength=0.48, normal_scale=(6.0, 2.0))
    m_silver = _make_mat("mat_igor_silver", (0.80, 0.82, 0.86, 1.0), roughness=0.24, metallic=0.94)
    m_laces = _make_mat("mat_igor_laces", (0.86, 0.84, 0.78, 1.0), roughness=0.84, sheen=0.15)
    m_rib = _make_mat("mat_igor_tee_rib", (0.024, 0.026, 0.030, 1.0), roughness=0.88, sheen=0.26)
    _attach_pbr_maps(m_rib, normal_file="npc_knit_normal.png", normal_strength=0.55, normal_scale=(8.0, 3.0))

    # Crew-neck ribbed collar ring & bottom hem welt
    _make_ring("Igor_D_Collar", (0.0, 0.004, 1.460), 0.088, 0.078, 0.010, 0.012, 24, m_rib, col, arm, {"Chest": 0.7, "Neck": 0.3}, z_wave=-0.010)
    _make_ring("Igor_D_Hem", (0.0, 0.0, 0.892), 0.180, 0.128, 0.006, 0.008, 26, m_rib, col, arm, {"Hips": 0.8, "Spine": 0.2})

    # Left chest pocket with top stitch lip
    _make_box("Igor_D_Pocket", (0.088, -0.122, 1.280), (0.066, 0.008, 0.074), m_rib, col, arm, {"Chest": 1.0}, rot=(0.0, 0.0, 0.16))
    _make_box("Igor_D_PocketLip", (0.088, -0.125, 1.317), (0.068, 0.007, 0.009), m_tee, col, arm, {"Chest": 1.0}, rot=(0.0, 0.0, 0.16))

    # Rolled short-sleeve cuff bands seated on exact tee sleeve hem (z=1.2613) + leather watch on RIGHT wrist
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        _make_ring(
            f"Igor_D_SleeveCuff_{side}",
            (sgn * 0.186, 0.0065, 1.262),
            0.052, 0.056, 0.006, 0.010, 18, m_rib, col, arm,
            {f"UpperArm.{side}": 0.90, f"LowerArm.{side}": 0.10},
            rot=(0.0, -sgn * 0.24, 0.0),
        )
    _make_ring("Igor_D_WatchBand", (-0.264, -0.018, 0.905), 0.036, 0.036, 0.004, 0.008, 14, m_belt, col, arm, {"LowerArm.R": 1.0}, rot=(0.0, 0.14, 0.0))
    _make_box("Igor_D_WatchFace", (-0.296, -0.032, 0.905), (0.010, 0.020, 0.020), m_silver, col, arm, {"LowerArm.R": 1.0}, rot=(0.0, 0.14, 0.5))

    # Leather belt peeking at waist + silver buckle + jean back pockets
    _make_ring("Igor_D_Belt", (0.0, 0.0, 0.880), 0.172, 0.122, 0.008, 0.016, 24, m_belt, col, arm, {"Hips": 1.0})
    _make_box("Igor_D_Buckle", (0.0, -0.132, 0.880), (0.038, 0.009, 0.028), m_silver, col, arm, {"Hips": 1.0})
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        _make_box(f"Igor_D_BackPocket_{side}", (sgn * 0.072, 0.098, 0.835), (0.072, 0.010, 0.082), m_jeans, col, arm, {"Hips": 0.9, f"Thigh.{side}": 0.1}, rot=(0.0, 0.0, -sgn * 0.12))
        sx = sgn * 0.0931
        for li, (ly, lz) in enumerate(((-0.082, 0.086), (-0.062, 0.093), (-0.044, 0.096))):
            _make_box(f"Igor_D_Lace_{side}_{li}", (sx, ly, lz), (0.044, 0.008, 0.006), m_laces, col, arm, {f"Foot.{side}": 1.0})

    _consolidate_single_mat_meshes(col, arm, skip_names={"Igor_Head", "Igor_HairCap"})
    _restore_arm(arm, ol, orot, omutes)


# -------------------- 3) Alexey (Buddy -> npc_buddy.glb) --------------------


def upgrade_alexey():
    col = bpy.data.collections["NPC_Buddy"]
    arm = bpy.data.objects["Alexey_Armature"]
    ol, orot, omutes = _reset_arm_rest(arm)
    _clear_old_upgrades(col, "Alexey_D_")
    _clear_old_upgrades(col, "NPC_Buddy_Merged_")

    m_camo = bpy.data.materials["Mat_AlexeyCamo"]
    _attach_pbr_maps(m_camo, normal_file="npc_fabric_twill_normal.png", normal_strength=0.58, normal_scale=(5.0, 5.0), orm_file="npc_fabric_rough.png", orm_scale=(5.0, 5.0), specular=0.18, sheen=0.18)

    m_hood_f = bpy.data.materials["Mat_AlexeyHoodFront"]
    _attach_pbr_maps(m_hood_f, normal_file="npc_knit_normal.png", normal_strength=0.40, normal_scale=(6.0, 6.0), orm_file="npc_fabric_rough.png", orm_scale=(6.0, 6.0), specular=0.16, sheen=0.26)

    m_hood_g = bpy.data.materials["Mat_AlexeyHoodGrey"]
    _attach_pbr_maps(m_hood_g, normal_file="npc_knit_normal.png", normal_strength=0.50, normal_scale=(5.0, 5.0), orm_file="npc_fabric_rough.png", orm_scale=(5.0, 5.0), specular=0.16, sheen=0.26)

    m_hair = bpy.data.materials["Mat_AlexeyHair"]
    _attach_pbr_maps(m_hair, normal_file="npc_hair_normal.png", normal_strength=0.55, normal_scale=(3.0, 3.0))

    m_skin = bpy.data.materials["Mat_AlexeySkin"]
    _attach_pbr_maps(m_skin, normal_file="npc_skin_normal.png", normal_strength=0.20, normal_scale=(4.0, 4.0), orm_file="npc_skin_rough.png", orm_scale=(4.0, 4.0), specular=0.32)

    m_face = bpy.data.materials["Mat_AlexeyFace"]
    _attach_pbr_maps(m_face, normal_file="npc_skin_normal.png", normal_strength=0.14, normal_scale=(3.0, 3.0), orm_file="npc_skin_rough.png", orm_scale=(3.0, 3.0), specular=0.28)

    m_shoe = bpy.data.materials["Mat_AlexeyNavyShoe"]
    _attach_pbr_maps(m_shoe, normal_file="npc_leather_normal.png", normal_strength=0.52, normal_scale=(4.0, 4.0), orm_file="npc_leather_rough.png", orm_scale=(4.0, 4.0), specular=0.38)

    m_metal = _make_mat("mat_alexey_gunmetal", (0.28, 0.30, 0.34, 1.0), roughness=0.30, metallic=0.88)
    m_laces = _make_mat("mat_alexey_laces", (0.86, 0.87, 0.89, 1.0), roughness=0.82, sheen=0.15)
    m_trim = _make_mat("mat_alexey_trim", (0.042, 0.050, 0.032, 1.0), roughness=0.80, sheen=0.20)
    _attach_pbr_maps(m_trim, normal_file="npc_fabric_twill_normal.png", normal_strength=0.55, normal_scale=(6.0, 6.0))

    # 3D open camo fishing-jacket plackets framing Alexey_TorsoFront so hoodie print reads cleanly!
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        _make_tube(
            f"Alexey_D_Placket_{side}",
            [
                (Vector((sgn * 0.104, -0.096, 1.422)), 0.020, 0.013),
                (Vector((sgn * 0.102, -0.125, 1.320)), 0.020, 0.012),
                (Vector((sgn * 0.098, -0.129, 1.180)), 0.020, 0.012),
                (Vector((sgn * 0.095, -0.126, 1.030)), 0.020, 0.012),
                (Vector((sgn * 0.098, -0.124, 0.905)), 0.020, 0.012),
            ],
            segs=10, mat=m_camo, col=col, arm_obj=arm, weights={"Chest": 0.55, "Spine": 0.35, "Hips": 0.10},
        )
        # Zipper teeth strip along inside edge of each placket
        _make_tube(
            f"Alexey_D_Zipper_{side}",
            [
                (Vector((sgn * 0.087, -0.102, 1.410)), 0.004, 0.004),
                (Vector((sgn * 0.085, -0.129, 1.290)), 0.004, 0.004),
                (Vector((sgn * 0.080, -0.132, 1.100)), 0.004, 0.004),
                (Vector((sgn * 0.082, -0.127, 0.915)), 0.004, 0.004),
            ],
            segs=6, mat=m_metal, col=col, arm_obj=arm, weights={"Chest": 0.55, "Spine": 0.35, "Hips": 0.10},
        )
        # Stand collar wing flanking hoodie collar
        _make_box(f"Alexey_D_CollarWing_{side}", (sgn * 0.106, -0.056, 1.448), (0.044, 0.082, 0.048), m_camo, col, arm, {"Chest": 0.85, "Neck": 0.15}, rot=(0.12, -sgn * 0.25, sgn * 0.45))
        # Buttoned chest utility pocket
        _make_box(f"Alexey_D_ChestPocket_{side}", (sgn * 0.138, -0.118, 1.272), (0.060, 0.015, 0.066), m_camo, col, arm, {"Chest": 1.0}, rot=(0.0, 0.0, sgn * 0.28))
        _make_box(f"Alexey_D_ChestFlap_{side}", (sgn * 0.140, -0.125, 1.298), (0.064, 0.011, 0.020), m_trim, col, arm, {"Chest": 1.0}, rot=(0.0, 0.0, sgn * 0.28))
        _make_disc(f"Alexey_D_ChestSnap_{side}", (sgn * 0.142, -0.133, 1.296), 0.0055, 0.0055, 0.004, m_metal, col, arm, {"Chest": 1.0}, segs=8, rot=(0.0, 0.0, sgn * 0.28))
        # Lower hip flap pocket
        _make_box(f"Alexey_D_HipPocket_{side}", (sgn * 0.130, -0.117, 1.028), (0.062, 0.014, 0.022), m_trim, col, arm, {"Spine": 0.7, "Hips": 0.3}, rot=(0.0, 0.0, sgn * 0.26))
        # Wrist cuff strap snugly hugging wrist
        _make_ring(f"Alexey_D_Cuff_{side}", (sgn * 0.264, -0.018, 0.892), 0.037, 0.037, 0.0055, 0.011, 14, m_trim, col, arm, {f"LowerArm.{side}": 0.85, f"Hand.{side}": 0.15})
        # Cargo thigh pocket on outer leg
        _make_box(f"Alexey_D_Cargo_{side}", (sgn * 0.168, -0.006, 0.655), (0.028, 0.104, 0.126), m_camo, col, arm, {f"Thigh.{side}": 1.0})
        _make_box(f"Alexey_D_CargoFlap_{side}", (sgn * 0.178, -0.006, 0.708), (0.016, 0.108, 0.028), m_trim, col, arm, {f"Thigh.{side}": 1.0})
        # Sneaker lace bars
        sx = sgn * 0.0931
        for li, (ly, lz) in enumerate(((-0.082, 0.086), (-0.062, 0.093), (-0.044, 0.096))):
            _make_box(f"Alexey_D_Lace_{side}_{li}", (sx, ly, lz), (0.044, 0.008, 0.006), m_laces, col, arm, {f"Foot.{side}": 1.0})

    # Silver zipper pull on right placket + jacket bottom hem welt
    _make_box("Alexey_D_ZipPull", (-0.082, -0.135, 1.245), (0.008, 0.006, 0.020), m_metal, col, arm, {"Chest": 1.0})
    _make_ring("Alexey_D_Hem", (0.0, 0.0, 0.892), 0.180, 0.126, 0.006, 0.009, 26, m_trim, col, arm, {"Hips": 0.8, "Spine": 0.2})

    _consolidate_single_mat_meshes(col, arm, skip_names={"Alexey_Head", "Alexey_TorsoFront", "Alexey_HairCap"})
    _restore_arm(arm, ol, orot, omutes)


# -------------------- 4) Lena (Hostess -> npc_jukebox.glb) --------------------


def upgrade_lena():
    col = bpy.data.collections["NPC_Jukebox"]
    arm = bpy.data.objects["Lena_Armature"]
    ol, orot, omutes = _reset_arm_rest(arm)
    _clear_old_upgrades(col, "Lena_D_")
    _clear_old_upgrades(col, "NPC_Jukebox_Merged_")

    # Upgrade Lena materials with fabric/knit/hair/skin PBR detail maps
    m_tee = bpy.data.materials["mat_lena_tee_cream"]
    _set_albedo_tex(m_tee, "lena_tee_fabric.png", scale_xy=(2.0, 2.0), roughness=0.82, specular=0.18, sheen=0.22)
    _attach_pbr_maps(m_tee, normal_file="npc_knit_normal.png", normal_strength=0.40, normal_scale=(5.0, 5.0), orm_file="npc_fabric_rough.png", orm_scale=(5.0, 5.0))

    m_tee_front = bpy.data.materials["mat_lena_tee_front"]
    _attach_pbr_maps(m_tee_front, normal_file="npc_knit_normal.png", normal_strength=0.22, normal_scale=(4.0, 4.0), orm_file="npc_fabric_rough.png", orm_scale=(4.0, 4.0), specular=0.16, sheen=0.20)

    m_orange = bpy.data.materials["mat_lena_orange"]
    _set_albedo_tex(m_orange, "lena_shorts_albedo.png", scale_xy=(2.0, 2.0), roughness=0.78, specular=0.22, sheen=0.20)
    _attach_pbr_maps(m_orange, normal_file="npc_fabric_twill_normal.png", normal_strength=0.42, normal_scale=(6.0, 6.0), orm_file="npc_fabric_rough.png", orm_scale=(6.0, 6.0))

    m_white = bpy.data.materials["mat_lena_white"]
    _set_albedo_tex(m_white, "lena_sock_albedo.png", scale_xy=(2.0, 2.0), roughness=0.78, specular=0.22, sheen=0.18)
    _attach_pbr_maps(m_white, normal_file="npc_knit_normal.png", normal_strength=0.38, normal_scale=(5.0, 5.0), orm_file="npc_fabric_rough.png", orm_scale=(5.0, 5.0))

    m_hair = bpy.data.materials["mat_lena_hair_chestnut"]
    _attach_pbr_maps(m_hair, normal_file="npc_hair_normal.png", normal_strength=0.55, normal_scale=(3.0, 3.0), specular=0.35, sheen=0.30)

    m_skin = bpy.data.materials["mat_skin_fair"]
    _attach_pbr_maps(m_skin, normal_file="npc_skin_normal.png", normal_strength=0.16, normal_scale=(4.0, 4.0), orm_file="npc_skin_rough.png", orm_scale=(4.0, 4.0), specular=0.32)

    m_gum = bpy.data.materials["mat_lena_gum_sole"]
    _attach_pbr_maps(m_gum, normal_file="npc_leather_normal.png", normal_strength=0.40, normal_scale=(4.0, 4.0), orm_file="npc_leather_rough.png", orm_scale=(4.0, 4.0))

    m_apron = _make_mat("mat_lena_apron", roughness=0.80, specular=0.18, sheen=0.24)
    _set_albedo_tex(m_apron, "lena_apron_albedo.png", scale_xy=(1.0, 1.0), extension="CLIP", roughness=0.80, sheen=0.24)
    _attach_pbr_maps(m_apron, normal_file="npc_fabric_twill_normal.png", normal_strength=0.48, normal_scale=(5.0, 5.0), orm_file="npc_fabric_rough.png", orm_scale=(5.0, 5.0))

    m_gold = _make_mat("mat_lena_gold", (0.90, 0.72, 0.34, 1.0), roughness=0.22, metallic=0.94)
    m_lash = _make_mat("mat_lena_lash", (0.12, 0.08, 0.06, 1.0), roughness=0.65)
    m_lace = _make_mat("mat_lena_lace", (0.94, 0.92, 0.88, 1.0), roughness=0.82)

    # Retro navy waitress half-apron hugging front of shorts (leaves sporty silhouette & shorts sides/legs visible!)
    _make_curved_band("Lena_D_Apron", 0.790, 0.166, 0.150, 0.110, -56, 56, 0.008, m_apron, col, arm, {"Hips": 0.90, "Spine": 0.10}, segs=20, y_off=-0.003)
    # Apron waist sash hugging waist snugly + cute back bow!
    _make_ring("Lena_D_ApronSash", (0.0, 0.0, 0.876), 0.145, 0.106, 0.007, 0.014, 26, m_apron, col, arm, {"Hips": 0.85, "Spine": 0.15})
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        _make_box(f"Lena_D_BowLoop_{side}", (sgn * 0.040, 0.124, 0.874), (0.058, 0.020, 0.034), m_apron, col, arm, {"Hips": 0.85, "Spine": 0.15}, rot=(0.0, -sgn * 0.25, -sgn * 0.20), bevel=0.007)
        _make_box(f"Lena_D_BowTail_{side}", (sgn * 0.024, 0.124, 0.832), (0.022, 0.009, 0.068), m_apron, col, arm, {"Hips": 0.85, "Spine": 0.15}, rot=(0.12, sgn * 0.22, 0.0), bevel=0.004)
    # Front server pocket + tiny brass order pen peeking out!
    _make_box("Lena_D_ApronPocket", (0.050, -0.114, 0.790), (0.068, 0.009, 0.066), m_apron, col, arm, {"Hips": 0.95, "Spine": 0.05}, rot=(0.0, 0.0, 0.22))
    _make_tube(
        "Lena_D_Pen",
        [(Vector((0.064, -0.118, 0.812)), 0.0036, 0.0036), (Vector((0.070, -0.119, 0.852)), 0.0036, 0.0036)],
        segs=8, mat=m_gold, col=col, arm_obj=arm, weights={"Hips": 0.95, "Spine": 0.05},
    )

    # Tiny gold hoop earrings + orange sporty wristband on LEFT wrist (tray is in right hand!)
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        _make_ring(f"Lena_D_Hoop_{side}", (sgn * 0.088, -0.002, 1.508), 0.009, 0.009, 0.0025, 0.0025, 12, m_gold, col, arm, {"Head": 1.0}, rot=(0.0, math.pi * 0.5, 0.0))
        # Subtle curved upper eyelash arc hugging upper lid
        _make_tube(
            f"Lena_D_Lash_{side}",
            [
                (Vector((sgn * 0.019, -0.100, 1.560)), 0.0022, 0.0020),
                (Vector((sgn * 0.031, -0.103, 1.564)), 0.0028, 0.0024),
                (Vector((sgn * 0.044, -0.097, 1.560)), 0.0022, 0.0020),
            ],
            segs=6, mat=m_lash, col=col, arm_obj=arm, weights={"Head": 1.0},
        )
        # Sneaker lace bars
        sx = sgn * 0.0874
        for li, (ly, lz) in enumerate(((-0.080, 0.080), (-0.060, 0.087), (-0.042, 0.090))):
            _make_box(f"Lena_D_Lace_{side}_{li}", (sx, ly, lz), (0.040, 0.007, 0.005), m_lace, col, arm, {f"Foot.{side}": 1.0})

    _make_ring("Lena_D_Wristband", (0.228, -0.018, 0.858), 0.026, 0.026, 0.004, 0.010, 14, m_orange, col, arm, {"LowerArm.L": 1.0})

    # Consolidate Lena's 53+ tiny single-material parts into ~13 clean draw calls!
    joined = _consolidate_single_mat_meshes(col, arm, skip_names={"Lena_Hostess_TeeLogo", "Lena_Head"})
    print(f"[Lena] Joined {joined} redundant single-material meshes")
    _restore_arm(arm, ol, orot, omutes)


# -------------------- 5) Mikhail 'grold' (Bartender -> npc_bartender.glb) --------------------


def upgrade_grold():
    col = bpy.data.collections["NPC_Bartender"]
    arm = bpy.data.objects["Grold_Armature"]
    ol, orot, omutes = _reset_arm_rest(arm)
    _clear_old_upgrades(col, "Grold_D_")

    # Add subtle PBR normal/roughness maps so Mikhail matches the rest of the cast under pub lights
    for mn, strength, nscale in (
        ("Mat_OliveGraphicTee", 0.34, (6.0, 6.0)),
        ("Mat_OliveRib", 0.45, (7.0, 7.0)),
        ("Mat_CharcoalPants", 0.42, (6.0, 6.0)),
    ):
        _attach_pbr_maps(
            bpy.data.materials.get(mn),
            normal_file="npc_fabric_twill_normal.png",
            normal_strength=strength,
            normal_scale=nscale,
            orm_file="npc_fabric_rough.png",
            orm_scale=nscale,
            specular=0.18,
            sheen=0.20,
        )

    for mn, strength in (("Mat_BodySkin", 0.18), ("Mat_HeadSkin", 0.14)):
        _attach_pbr_maps(
            bpy.data.materials.get(mn),
            normal_file="npc_skin_normal.png",
            normal_strength=strength,
            normal_scale=(5.0, 5.0),
            orm_file="npc_skin_rough.png",
            orm_scale=(5.0, 5.0),
            specular=0.30,
        )

    _attach_pbr_maps(bpy.data.materials.get("Mat_SneakerUpper"), normal_file="npc_leather_normal.png", normal_strength=0.45, normal_scale=(4.0, 4.0), orm_file="npc_leather_rough.png", orm_scale=(4.0, 4.0))
    _attach_pbr_maps(bpy.data.materials.get("Mat_Hair.001"), normal_file="npc_hair_normal.png", normal_strength=0.40, normal_scale=(4.0, 4.0))

    m_rib = bpy.data.materials.get("Mat_OliveRib") or _make_mat("mat_grold_rib", (0.42, 0.38, 0.28, 1.0), roughness=0.84, sheen=0.20)
    m_belt = _make_mat("mat_grold_belt", roughness=0.44, specular=0.45)
    _set_albedo_tex(m_belt, "npc_belt_leather.png", scale_xy=(4.0, 1.0), roughness=0.44)
    _attach_pbr_maps(m_belt, normal_file="npc_leather_normal.png", normal_strength=0.45, normal_scale=(6.0, 2.0))
    m_silver = _make_mat("mat_grold_silver", (0.82, 0.84, 0.88, 1.0), roughness=0.22, metallic=0.94)

    # Smooth sleeve cuff rims aligned perpendicularly to exact upper-arm bone direction
    for side in ("L", "R"):
        sl_obj = bpy.data.objects.get(f"Casual_TShirtSleeve_{side}")
        b_up = arm.data.bones.get(f"DEF-upper_arm.{side}")
        b_up1 = arm.data.bones.get(f"DEF-upper_arm.{side}.001")
        if sl_obj and b_up and b_up1:
            d = (b_up1.tail_local - b_up.head_local).normalized()
            vs = [sl_obj.matrix_world @ v.co for v in sl_obj.data.vertices]
            mxp = max(v.dot(d) for v in vs)
            rim = [v for v in vs if v.dot(d) > mxp - 0.025]
            if rim:
                cx = sum(v.x for v in rim) / len(rim)
                cy = sum(v.y for v in rim) / len(rim)
                cz = sum(v.z for v in rim) / len(rim)
                rot_e = d.to_track_quat("Z", "Y").to_euler("XYZ")
                _make_ring(
                    f"Grold_D_SleeveCuff_{side}",
                    (cx, cy, cz),
                    0.047, 0.047, 0.0065, 0.009, 18, m_rib, col, arm,
                    {f"DEF-upper_arm.{side}": 0.5, f"DEF-upper_arm.{side}.001": 0.5},
                    rot=(rot_e.x, rot_e.y, rot_e.z),
                )

    # Bartender leather wristwatch on RIGHT wrist aligned to exact DEF-forearm.R.001 axis
    b_fa = arm.data.bones["DEF-forearm.R.001"]
    fa_d = (b_fa.tail_local - b_fa.head_local).normalized()
    fa_rot = fa_d.to_track_quat("Z", "Y").to_euler("XYZ")
    watch_c = b_fa.head_local.lerp(b_fa.tail_local, 0.78)
    _make_ring("Grold_D_WatchBand", tuple(watch_c), 0.029, 0.029, 0.004, 0.008, 14, m_belt, col, arm, {"DEF-forearm.R.001": 1.0}, rot=(fa_rot.x, fa_rot.y, fa_rot.z))
    watch_face_pos = watch_c + Vector((-0.028, -0.012, 0.008))
    _make_box("Grold_D_WatchFace", tuple(watch_face_pos), (0.009, 0.020, 0.020), m_silver, col, arm, {"DEF-forearm.R.001": 1.0}, rot=(fa_rot.x, fa_rot.y, fa_rot.z))

    _restore_arm(arm, ol, orot, omutes)


# -------------------- Export + Verification Renders --------------------


def export_npc(col_name: str, arm_name: str, out_filename: str) -> dict:
    col = bpy.data.collections[col_name]
    arm = bpy.data.objects[arm_name]
    ol, orot, omutes = _reset_arm_rest(arm)

    bpy.ops.object.select_all(action="DESELECT")
    objs = []
    for o in col.objects:
        if o.type in ("MESH", "ARMATURE"):
            o.hide_set(False)
            o.hide_viewport = False
            o.select_set(True)
            objs.append(o)
    bpy.context.view_layer.objects.active = arm

    out_path = MODELS_DIR / out_filename
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_texcoords=True,
        export_normals=True,
        export_skins=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips=True,
        export_force_sampling=True,
    )
    min_z = min(v.co.z for o in objs if o.type == "MESH" for v in o.data.vertices)
    max_z = max(v.co.z for o in objs if o.type == "MESH" for v in o.data.vertices)
    mesh_count = sum(1 for o in objs if o.type == "MESH")
    _restore_arm(arm, ol, orot, omutes)
    return {
        "file": out_filename,
        "bytes": out_path.stat().st_size,
        "meshes": mesh_count,
        "min_z": round(min_z, 5),
        "max_z": round(max_z, 5),
    }


def render_verification_shots() -> None:
    scene = bpy.context.scene
    orig_cam = scene.camera
    orig_res = (scene.render.resolution_x, scene.render.resolution_y)
    orig_samples = scene.eevee.taa_render_samples
    scene.eevee.taa_render_samples = 24

    def _sl(nm, loc, target, en, rgb, sz):
        ld = bpy.data.lights.new(nm, type="AREA")
        ld.energy, ld.color, ld.size = en, rgb, sz
        lo = bpy.data.objects.new(nm, ld)
        lo.location = Vector(loc)
        lo.rotation_euler = (Vector(target) - lo.location).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(lo)
        return lo

    cd = bpy.data.cameras.new("_DetailVerifyCam")
    cd.lens = 42.0
    co = bpy.data.objects.new("_DetailVerifyCam", cd)
    scene.collection.objects.link(co)
    scene.camera = co

    casts = [
        ("NPC_Bouncer", "Boris_Armature", "boris_detail_closeup.png", 1.85),
        ("NPC_Regular", "Igor_Armature", "igor_detail_closeup.png", 1.75),
        ("NPC_Buddy", "Alexey_Armature", "alexey_detail_closeup.png", 1.75),
        ("NPC_Jukebox", "Lena_Armature", "lena_detail_closeup.png", 1.66),
        ("NPC_Bartender", "Grold_Armature", "grold_detail_closeup.png", 1.78),
    ]

    all_cols = list(bpy.data.collections.items())
    orig_hide = {nm: c.hide_render for nm, c in all_cols}
    panels = []

    for cname, aname, out_name, h in casts:
        for nm, c in all_cols:
            c.hide_render = (nm != cname)
        arm = bpy.data.objects[aname]
        ol, orot, omutes = _reset_arm_rest(arm)
        l1 = _sl("_DK", (-1.3, -2.5, 2.2), (0, 0, h * 0.56), 160.0, (1.0, 0.94, 0.88), 1.6)
        l2 = _sl("_DF", (1.6, -1.9, 1.6), (0, 0, h * 0.56), 85.0, (0.82, 0.90, 1.0), 1.8)
        l3 = _sl("_DR", (0.4, 2.4, 2.2), (0, 0, h * 0.56), 120.0, (1.0, 0.92, 0.82), 1.6)

        scene.render.resolution_x, scene.render.resolution_y = 540, 760
        sub_paths = []
        for tag, cl, ct in (
            ("full", (-0.35, -2.55, h * 0.54), (0.0, 0.0, h * 0.51)),
            ("upper", (0.28, -1.25, h * 0.78), (0.0, 0.0, h * 0.72)),
        ):
            co.location = Vector(cl)
            co.rotation_euler = (Vector(ct) - co.location).to_track_quat("-Z", "Y").to_euler()
            p = RENDERS_DIR / f"_dv_{cname}_{tag}.png"
            scene.render.filepath = str(p)
            bpy.ops.render.render(write_still=True)
            sub_paths.append(p)

        comp = Image.new("RGB", (1080, 760), (24, 26, 36))
        for i, p in enumerate(sub_paths):
            comp.paste(Image.open(p).convert("RGB"), (i * 540, 0))
            if i == 0:
                panels.append(Image.open(p).convert("RGB").resize((420, 591)))
            p.unlink()
        comp.save(RENDERS_DIR / out_name)

        for lt in (l1, l2, l3):
            bpy.data.objects.remove(lt, do_unlink=True)
        _restore_arm(arm, ol, orot, omutes)

    # Combined 5-NPC lineup
    lineup = Image.new("RGB", (420 * len(panels), 591), (24, 26, 36))
    for i, im in enumerate(panels):
        lineup.paste(im, (i * 420, 0))
    lineup.save(RENDERS_DIR / "npcs_detail_lineup.png")

    for nm, c in all_cols:
        c.hide_render = orig_hide[nm]
    bpy.data.objects.remove(co, do_unlink=True)
    bpy.data.cameras.remove(cd)
    if orig_cam:
        scene.camera = orig_cam
    scene.render.resolution_x, scene.render.resolution_y = orig_res
    scene.eevee.taa_render_samples = orig_samples


def main() -> None:
    upgrade_boris()
    upgrade_igor()
    upgrade_alexey()
    upgrade_lena()
    upgrade_grold()

    exports = [
        export_npc("NPC_Bouncer", "Boris_Armature", "npc_bouncer.glb"),
        export_npc("NPC_Regular", "Igor_Armature", "npc_regular.glb"),
        export_npc("NPC_Buddy", "Alexey_Armature", "npc_buddy.glb"),
        export_npc("NPC_Jukebox", "Lena_Armature", "npc_jukebox.glb"),
        export_npc("NPC_Bartender", "Grold_Armature", "npc_bartender.glb"),
    ]
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_PATH))
    render_verification_shots()

    print("===NPC_UPGRADE_RESULTS===")
    for row in exports:
        print(row)
    print("===END_NPC_UPGRADE_RESULTS===")


if __name__ == "__main__":
    main()
