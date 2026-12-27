"""Shared helpers for Blender 5.3.1 bar game scene construction."""

from __future__ import annotations

import math
from pathlib import Path
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler


def ensure_collection(name: str, parent=None):
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
        if parent is None:
            bpy.context.scene.collection.children.link(col)
        else:
            parent.children.link(col)
    return col


def clear_collection(name: str):
    col = bpy.data.collections.get(name)
    if col is None:
        return
    for obj in list(col.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for child in list(col.children):
        clear_collection(child.name)
        bpy.data.collections.remove(child)


def link_to_collection(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def set_viewport(location, distance, euler_xyz, header_text=None):
    for win in bpy.context.window_manager.windows:
        for area in win.screen.areas:
            if area.type == "VIEW_3D":
                space = area.spaces.active
                space.shading.type = "MATERIAL"
                space.shading.use_scene_lights = True
                space.shading.use_scene_world = False
                rv3d = space.region_3d
                if rv3d:
                    rv3d.view_location = Vector(location)
                    rv3d.view_distance = distance
                    rv3d.view_rotation = Euler(euler_xyz, "XYZ").to_quaternion()
                    rv3d.view_perspective = "PERSP"
                if header_text:
                    area.header_text_set(header_text)
                area.tag_redraw()


def make_mat(
    name: str,
    color=(0.5, 0.5, 0.5, 1.0),
    metallic=0.0,
    roughness=0.5,
    emission=None,
    emission_strength=0.0,
    alpha=1.0,
    coat=0.0,
    coat_roughness=0.1,
    specular=0.5,
    transmission=0.0,
    ior=1.45,
    sheen=0.0,
    double_sided=False,
):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = not double_sided
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (400, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (0, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    if len(color) == 3:
        color = (color[0], color[1], color[2], 1.0)
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["IOR"].default_value = ior
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if "Coat Roughness" in bsdf.inputs:
        bsdf.inputs["Coat Roughness"].default_value = coat_roughness
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen
    if "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = transmission
    if emission is not None and emission_strength > 0.0:
        if len(emission) == 3:
            emission = (emission[0], emission[1], emission[2], 1.0)
        bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "BLENDED"
        if hasattr(mat, "blend_method"):
            try:
                mat.blend_method = "BLEND"
            except Exception:
                pass
    return mat


def wire_image_texture(
    mat_name: str,
    image_path: Path,
    *,
    colorspace="sRGB",
    roughness=None,
    metallic=None,
    emission_strength=0.0,
    emission_uses_image=False,
    alpha_from_image=False,
    mapping_scale=(1.0, 1.0, 1.0),
    mapping_loc=(0.0, 0.0, 0.0),
    extension="REPEAT",
    coat=None,
):
    mat = bpy.data.materials.get(mat_name)
    if mat is None or not Path(image_path).exists():
        return False
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        return False

    # Remove previously wired image/mapping nodes to stay idempotent
    for n in list(nt.nodes):
        if n.name.startswith("TEX_WIRE_"):
            nt.nodes.remove(n)

    img = bpy.data.images.load(str(image_path), check_existing=True)
    img.reload()
    try:
        img.colorspace_settings.name = colorspace
    except Exception:
        pass
    try:
        img.pack()
    except Exception:
        pass

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    tex_coord.name = "TEX_WIRE_COORD"
    tex_coord.location = (-780, 0)

    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.name = "TEX_WIRE_MAP"
    mapping.location = (-580, 0)
    mapping.inputs["Scale"].default_value = mapping_scale
    mapping.inputs["Location"].default_value = mapping_loc

    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.name = "TEX_WIRE_IMG"
    tex.location = (-320, 0)
    tex.image = img
    tex.extension = extension

    nt.links.new(tex_coord.outputs["UV"], mapping.inputs["Vector"])
    nt.links.new(mapping.outputs["Vector"], tex.inputs["Vector"])
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])

    if alpha_from_image:
        nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "BLENDED"
        if hasattr(mat, "blend_method"):
            try:
                mat.blend_method = "BLEND"
            except Exception:
                pass

    if roughness is not None:
        bsdf.inputs["Roughness"].default_value = roughness
    if metallic is not None:
        bsdf.inputs["Metallic"].default_value = metallic
    if coat is not None and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat

    if emission_uses_image:
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    return True


def box_project_uv(bm: bmesh.types.BMesh, scale_u=1.0, scale_v=1.0, offset=(0.0, 0.0)):
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x, co.y
            elif ax >= ay and ax >= az:
                u, v = co.y, co.z
            else:
                u, v = co.x, co.z
            loop[uv_layer].uv = (u * scale_u + offset[0], v * scale_v + offset[1])


def make_box(name, size, location, mat, col, rot=(0.0, 0.0, 0.0), uv_scale=1.0, bevel=0.0):
    bm = bmesh.new()
    sx, sy, sz = size
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((sx, sy, sz, 1.0)))
    if bevel > 0.0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel,
            segments=2,
            affect="EDGES",
            clamp_overlap=True,
        )
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    box_project_uv(bm, scale_u=uv_scale, scale_v=uv_scale)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if bevel > 0.0:
        for p in mesh.polygons:
            p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(location)
    obj.rotation_euler = Euler(rot, "XYZ")
    if mat:
        obj.data.materials.append(mat)
    link_to_collection(obj, col)
    return obj


def make_cyl(name, radius_bottom, radius_top, depth, location, mat, col, segments=20, rot=(0.0, 0.0, 0.0), cap=True, smooth=True, uv_scale=1.0):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=cap,
        cap_tris=False,
        segments=segments,
        radius1=radius_bottom,
        radius2=radius_top,
        depth=depth,
    )
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    box_project_uv(bm, scale_u=uv_scale, scale_v=uv_scale)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        for p in mesh.polygons:
            p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(location)
    obj.rotation_euler = Euler(rot, "XYZ")
    if mat:
        obj.data.materials.append(mat)
    link_to_collection(obj, col)
    return obj


def make_uv_panel(name, width, height, location, mat, col, rot=(0.0, 0.0, 0.0), thickness=0.01):
    """Creates a thin box panel whose front face (-Y local normal) carries exact upright [0,1]x[0,1] UVs."""
    bm = bmesh.new()
    hw, hh, ht = width * 0.5, height * 0.5, thickness * 0.5
    # Create vertices for front (-Y) and back (+Y)
    v_flb = bm.verts.new((-hw, -ht, -hh))
    v_frb = bm.verts.new((hw, -ht, -hh))
    v_frt = bm.verts.new((hw, -ht, hh))
    v_flt = bm.verts.new((-hw, -ht, hh))
    v_blb = bm.verts.new((-hw, ht, -hh))
    v_brb = bm.verts.new((hw, ht, -hh))
    v_brt = bm.verts.new((hw, ht, hh))
    v_blt = bm.verts.new((-hw, ht, hh))

    # Front face looking from -Y toward +Y: left is -X, right is +X, bottom is -Z, top is +Z
    f_front = bm.faces.new((v_flb, v_frb, v_frt, v_flt))
    f_back = bm.faces.new((v_brb, v_blb, v_blt, v_brt))
    bm.faces.new((v_blb, v_flb, v_flt, v_blt))
    bm.faces.new((v_frb, v_brb, v_brt, v_frt))
    bm.faces.new((v_blb, v_brb, v_frb, v_flb))
    bm.faces.new((v_flt, v_frt, v_brt, v_blt))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    uv_layer = bm.loops.layers.uv.verify()
    uvs_front = [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]
    for f in bm.faces:
        if f is f_front:
            for loop, uv in zip(f.loops, uvs_front):
                loop[uv_layer].uv = uv
        elif f is f_back:
            for loop, uv in zip(f.loops, uvs_front):
                loop[uv_layer].uv = uv
        else:
            for loop in f.loops:
                loop[uv_layer].uv = (0.02, 0.02)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(location)
    obj.rotation_euler = Euler(rot, "XYZ")
    if mat:
        obj.data.materials.append(mat)
    link_to_collection(obj, col)
    return obj


def world_bbox(obj):
    deps = bpy.context.evaluated_depsgraph_get()
    eo = obj.evaluated_get(deps)
    corners = [eo.matrix_world @ Vector(c) for c in eo.bound_box]
    xs = [c.x for c in corners]
    ys = [c.y for c in corners]
    zs = [c.z for c in corners]
    return (Vector((min(xs), min(ys), min(zs))), Vector((max(xs), max(ys), max(zs))))


def bl_to_three_pt(pt):
    """Blender Z-up -> glTF/Three.js Y-up (export_yup=True): (x, z, -y)."""
    return [round(float(pt[0]), 4), round(float(pt[2]), 4), round(float(-pt[1]), 4)]


def bl_to_three_box(bmin, bmax):
    """Convert Blender axis-aligned bounding box to Three.js AABB."""
    tx0, ty0, tz0 = bl_to_three_pt(bmin)
    tx1, ty1, tz1 = bl_to_three_pt(bmax)
    return {
        "min": [round(min(tx0, tx1), 4), round(min(ty0, ty1), 4), round(min(tz0, tz1), 4)],
        "max": [round(max(tx0, tx1), 4), round(max(ty0, ty1), 4), round(max(tz0, tz1), 4)],
    }
