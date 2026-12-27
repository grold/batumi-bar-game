"""Phase 2A: Wire generated textures onto BarInterior & BeerFlight + polish Phase 1 visual details."""

import math
import importlib.util
from pathlib import Path

SCRIPTS_DIR = WORKSPACE / "blender" / "scripts"
spec = importlib.util.spec_from_file_location("common_bar", SCRIPTS_DIR / "01_common.py")
C = importlib.util.module_from_spec(spec)
spec.loader.exec_module(C)

import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

TEX = WORKSPACE / "assets" / "textures"

wired = {
    "wood_floor": C.wire_image_texture("mat_wood_floor", TEX / "wood_floor.png", roughness=0.46, coat=0.22),
    "wood_panel": C.wire_image_texture("mat_wood_panel", TEX / "wood_panel.png", roughness=0.52, coat=0.14),
    "bar_top": C.wire_image_texture("mat_bar_top", TEX / "bar_top.png", roughness=0.24, coat=0.60),
    "brick_wall": C.wire_image_texture("mat_brick_wall", TEX / "brick_wall.png", roughness=0.80),
    "flight_wood": C.wire_image_texture("mat_flight_wood", TEX / "flight_wood.png", roughness=0.56, coat=0.15),
    "coaster_pinta": C.wire_image_texture("mat_coaster_pinta", TEX / "coaster_pinta.png", roughness=0.78, extension="CLIP"),
    "menu_board": C.wire_image_texture("mat_menu_board", TEX / "menu_board.png", roughness=0.75, emission_uses_image=True, emission_strength=0.95, extension="CLIP"),
    "neon_pinta": C.wire_image_texture("mat_neon_pinta", TEX / "neon_pinta.png", roughness=0.25, emission_uses_image=True, emission_strength=3.4, extension="CLIP"),
    "tv_screen": C.wire_image_texture("mat_tv_screen", TEX / "tv_screen.png", roughness=0.16, emission_uses_image=True, emission_strength=2.5, extension="CLIP"),
    "backbar_bottles": C.wire_image_texture("mat_backbar_bottles", TEX / "backbar_bottles.png", roughness=0.32, emission_uses_image=True, emission_strength=0.65, extension="CLIP"),
}

# Warm up booth wood divider height so zero gap shows under arched top rail
for o in bpy.data.objects:
    if o.name.startswith("BoothDiv_") and o.name.endswith("_Panel"):
        o.scale.z = 1.045
        o.location.z = 0.615

# Raise the 2 center bar pendant lamps slightly higher so menu board & neon sign stay super unobstructed
for idx in (1, 2):
    for prefix in ("PendantShade_", "PendantInner_", "PendantBulb_", "PendantSocket_"):
        o = bpy.data.objects.get(f"{prefix}{idx}")
        if o:
            o.location.z += 0.34
    cord = bpy.data.objects.get(f"PendantCord_{idx}")
    if cord:
        cord.scale.z = 0.72
        cord.location.z += 0.17
    lt = bpy.data.objects.get(f"PendantLight_{idx}")
    if lt:
        lt.location.z += 0.34

# Replace segmented stool footrest rings with smooth continuous brass torus rings!
bar_col = C.ensure_collection("BarInterior")
m_brass = bpy.data.materials.get("mat_brass")
ring_prefixes = set()
for o in list(bar_col.objects):
    if "_Ring_" in o.name:
        ring_prefixes.add(o.name.split("_Ring_")[0])
        bpy.data.objects.remove(o, do_unlink=True)

for pref in sorted(ring_prefixes):
    base = bpy.data.objects.get(f"{pref}_Base")
    cush = bpy.data.objects.get(f"{pref}_Cushion")
    if not base or not cush:
        continue
    cx, cy = base.location.x, base.location.y
    rz = cush.location.z * 0.34
    bm = bmesh.new()
    segs_maj, segs_min = 24, 10
    R, r = 0.18, 0.011
    grid = []
    for i in range(segs_maj):
        a = i * (2 * math.pi / segs_maj)
        ca, sa = math.cos(a), math.sin(a)
        row = []
        for j in range(segs_min):
            b = j * (2 * math.pi / segs_min)
            cb, sb = math.cos(b), math.sin(b)
            row.append(bm.verts.new((cx + (R + r * cb) * ca, cy + (R + r * cb) * sa, rz + r * sb)))
        grid.append(row)
    for i in range(segs_maj):
        inext = (i + 1) % segs_maj
        for j in range(segs_min):
            jnext = (j + 1) % segs_min
            bm.faces.new((grid[i][j], grid[inext][j], grid[inext][jnext], grid[i][jnext]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(f"{pref}_BrassRing")
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    ro = bpy.data.objects.new(f"{pref}_BrassRing", mesh)
    if m_brass:
        ro.data.materials.append(m_brass)
    C.link_to_collection(ro, bar_col)

# Tone down Backbar LED strip slightly so bottles silhouette richly
m_led = bpy.data.materials.get("mat_shelf_glow")
if m_led and m_led.use_nodes:
    bsdf = next((n for n in m_led.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf:
        bsdf.inputs["Emission Strength"].default_value = 2.6

# Tune east window twilight emission so it matches photo's luminous twilight blue!
m_tw_lo = bpy.data.materials.get("mat_twilight_window")
if m_tw_lo and m_tw_lo.use_nodes:
    bsdf = next((n for n in m_tw_lo.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf:
        bsdf.inputs["Emission Color"].default_value = (0.04, 0.25, 0.68, 1.0)
        bsdf.inputs["Emission Strength"].default_value = 2.8

m_tw_hi = bpy.data.materials.get("mat_twilight_upper")
if m_tw_hi and m_tw_hi.use_nodes:
    bsdf = next((n for n in m_tw_hi.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf:
        bsdf.inputs["Emission Color"].default_value = (0.05, 0.42, 0.88, 1.0)
        bsdf.inputs["Emission Strength"].default_value = 3.2

# Export updated BarInterior & BeerFlight GLBs with packed textures!
MODELS_DIR = WORKSPACE / "game" / "public" / "models"
def export_col(cname, fname):
    col = bpy.data.collections.get(cname)
    was_vp, was_r = col.hide_viewport, col.hide_render
    col.hide_viewport = False
    col.hide_render = False
    bpy.ops.object.select_all(action="DESELECT")
    objs = list(col.all_objects)
    for o in objs:
        o.hide_set(False)
        o.hide_viewport = False
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    out_p = MODELS_DIR / fname
    bpy.ops.export_scene.gltf(
        filepath=str(out_p),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_texcoords=True,
        export_normals=True,
        export_animations=False,
    )
    col.hide_viewport = was_vp
    col.hide_render = was_r
    return {"file": fname, "bytes": out_p.stat().st_size}

exp = [export_col("BarInterior", "bar_interior.glb"), export_col("BeerFlight", "beer_flight.glb")]
C.set_viewport((0.2, 0.8, 1.3), 9.0, (1.12, 0.0, 0.56), "Textures wired onto Bar Interior — building characters...")
RESULT = {"wired": wired, "exported": exp, "rings_smoothed": len(ring_prefixes)}
