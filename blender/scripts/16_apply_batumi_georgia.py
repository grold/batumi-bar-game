"""Apply Batumi, Georgia symbolics live in Blender:
- Reload & repack updated neon_pinta.png, menu_board.png, tv_screen.png, coaster_pinta.png
- Add proud Georgian Five-Crosses Flag (brass rod + gentle fabric wave) on North wall left of backbar
- Replace Brick Pillar poster with framed Borjgali medallion plaque (+ second Borjgali on North wall right of backbar)
- Populate all 3 West booth poster frames with poster_batumi_ali.png, poster_khachapuri.png, poster_wine_beer.png
- Replace flat East window twilight planes with panoramic batumi_window.png (Black Sea, Alphabet Tower, Ferris Wheel!)
- Re-export bar_interior.glb + beer_flight.glb, save bar_game.blend, render verification views + keep live viewport framed inside bar!
"""

import math
import importlib.util
from pathlib import Path

SCRIPTS_DIR = WORKSPACE / "blender" / "scripts"
spec_c = importlib.util.spec_from_file_location("common_bar", SCRIPTS_DIR / "01_common.py")
C = importlib.util.module_from_spec(spec_c)
spec_c.loader.exec_module(C)

import bpy
import bmesh
from mathutils import Vector, Euler

TEX = WORKSPACE / "assets" / "textures"
MODELS_DIR = WORKSPACE / "game" / "public" / "models"
RENDERS = WORKSPACE / "blender" / "renders"

# Force-remove cached images for updated textures so Blender loads fresh Georgian versions!
updated_names = (
    "neon_pinta.png", "menu_board.png", "tv_screen.png", "coaster_pinta.png",
    "georgian_flag.png", "borjgali_emblem.png", "batumi_window.png",
    "poster_batumi_ali.png", "poster_khachapuri.png", "poster_wine_beer.png",
)
for img in list(bpy.data.images):
    if any(img.name.startswith(n.replace(".png", "")) for n in updated_names):
        bpy.data.images.remove(img)

# Reload updated bar/beer textures cleanly
wired = {
    "neon_pinta": C.wire_image_texture("mat_neon_pinta", TEX / "neon_pinta.png", roughness=0.25, emission_uses_image=True, emission_strength=3.4, extension="CLIP"),
    "menu_board": C.wire_image_texture("mat_menu_board", TEX / "menu_board.png", roughness=0.75, emission_uses_image=True, emission_strength=1.05, extension="CLIP"),
    "tv_screen": C.wire_image_texture("mat_tv_screen", TEX / "tv_screen.png", roughness=0.16, emission_uses_image=True, emission_strength=2.6, extension="CLIP"),
    "coaster_pinta": C.wire_image_texture("mat_coaster_pinta", TEX / "coaster_pinta.png", roughness=0.78, extension="CLIP"),
}

bar_col = C.ensure_collection("BarInterior")
m_brass = bpy.data.materials.get("mat_brass")
m_wood_dark = bpy.data.materials.get("mat_wood_dark")

# New Georgian materials
m_flag = C.make_mat("mat_georgian_flag", (0.95, 0.94, 0.92), roughness=0.82, sheen=0.35, double_sided=True)
wired["georgian_flag"] = C.wire_image_texture("mat_georgian_flag", TEX / "georgian_flag.png", roughness=0.82, extension="CLIP")

m_borjgali = C.make_mat("mat_borjgali", (0.45, 0.25, 0.12), roughness=0.45, coat=0.28)
wired["borjgali_emblem"] = C.wire_image_texture("mat_borjgali", TEX / "borjgali_emblem.png", roughness=0.42, emission_uses_image=True, emission_strength=0.35, extension="CLIP")

m_batumi_win = C.make_mat("mat_batumi_window", (0.04, 0.16, 0.42), roughness=0.25)
wired["batumi_window"] = C.wire_image_texture("mat_batumi_window", TEX / "batumi_window.png", roughness=0.2, emission_uses_image=True, emission_strength=2.4, extension="CLIP")

poster_mats = []
for key, fname in [
    ("poster_batumi_ali", "poster_batumi_ali.png"),
    ("poster_khachapuri", "poster_khachapuri.png"),
    ("poster_wine_beer", "poster_wine_beer.png"),
]:
    pm = C.make_mat(f"mat_{key}", (0.5, 0.4, 0.3), roughness=0.58)
    wired[key] = C.wire_image_texture(f"mat_{key}", TEX / fname, roughness=0.58, emission_uses_image=True, emission_strength=0.22, extension="CLIP")
    poster_mats.append(pm)

# Clear any previous Georgian objects to keep script idempotent
for o in list(bar_col.objects):
    if any(o.name.startswith(p) for p in ("GeorgiaFlag_", "BorjgaliWall_", "BatumiSkyline", "PillarBorjgali_", "WestPoster_Tex_")):
        bpy.data.objects.remove(o, do_unlink=True)

# 1) Proud Georgian Five-Crosses Flag on North Wall left of backbar (x=-5.75, y=5.42, z=2.52)
fx, fy, fz = -5.75, 5.41, 2.50
fw, fh = 1.62, 1.01
# Brass curtain rod & finials
C.make_cyl("GeorgiaFlag_Rod", 0.018, 0.018, fw + 0.24, (fx, fy - 0.03, fz + fh * 0.5 + 0.04), m_brass, bar_col, rot=(0.0, math.pi * 0.5, 0.0), segments=14)
for side, sx in (("L", fx - fw * 0.5 - 0.14), ("R", fx + fw * 0.5 + 0.14)):
    bm_f = bmesh.new()
    bmesh.ops.create_uvsphere(bm_f, u_segments=12, v_segments=8, radius=0.032)
    mf = bpy.data.meshes.new(f"GeorgiaFlag_Finial_{side}")
    bm_f.to_mesh(mf); bm_f.free()
    fo = bpy.data.objects.new(f"GeorgiaFlag_Finial_{side}", mf)
    fo.location = Vector((sx, fy - 0.03, fz + fh * 0.5 + 0.04))
    fo.data.materials.append(m_brass)
    C.link_to_collection(fo, bar_col)
# Gently rippling cloth banner mesh facing -Y with upright [0,1]x[0,1] UVs!
bm_fl = bmesh.new()
nx, nz = 20, 12
grid = []
for iz in range(nz + 1):
    vf = iz / nz
    row = []
    for ix in range(nx + 1):
        uf = ix / nx
        px = fx + (uf - 0.5) * fw
        pz = fz + (vf - 0.5) * fh
        # Gentle vertical drape ripples (stronger toward bottom edge!)
        ripple = math.sin(uf * math.pi * 5.0) * 0.022 * (1.0 - vf * 0.65)
        py = fy - 0.025 + ripple
        row.append(bm_fl.verts.new((px, py, pz)))
    grid.append(row)
uv_l = bm_fl.loops.layers.uv.verify()
for iz in range(nz):
    for ix in range(nx):
        f = bm_fl.faces.new((grid[iz][ix], grid[iz][ix + 1], grid[iz + 1][ix + 1], grid[iz + 1][ix]))
        f.normal_update()
        if f.normal.y > 0.0:
            f.normal_flip()
        u0, u1 = ix / nx, (ix + 1) / nx
        v0, v1 = iz / nz, (iz + 1) / nz
        for loop, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
            loop[uv_l].uv = uv
fl_mesh = bpy.data.meshes.new("GeorgiaFlag_Cloth")
bm_fl.to_mesh(fl_mesh); bm_fl.free()
for p in fl_mesh.polygons: p.use_smooth = True
fl_obj = bpy.data.objects.new("GeorgiaFlag_Cloth", fl_mesh)
fl_obj.data.materials.append(m_flag)
C.link_to_collection(fl_obj, bar_col)

# 2) Second framed Borjgali emblem on North Wall right of backbar (above Lena!)
C.make_box("BorjgaliWall_Frame", (0.64, 0.05, 0.64), (4.42, 5.44, 2.52), m_wood_dark, bar_col, bevel=0.01)
C.make_box("BorjgaliWall_BrassTrim", (0.58, 0.04, 0.58), (4.42, 5.425, 2.52), m_brass, bar_col)
C.make_uv_panel("BorjgaliWall_Art", 0.54, 0.54, (4.42, 5.405, 2.52), m_borjgali, bar_col, thickness=0.014)

# 3) Replace Brick Pillar poster below TV with framed Borjgali medallion plaque facing -X!
old_pp_art = bpy.data.objects.get("PillarPoster_Art")
if old_pp_art: bpy.data.objects.remove(old_pp_art, do_unlink=True)
old_pp_fr = bpy.data.objects.get("PillarPoster_Frame")
if old_pp_fr:
    old_pp_fr.dimensions = Vector((0.045, 0.58, 0.58))
C.make_box("PillarBorjgali_BrassTrim", (0.036, 0.52, 0.52), (3.448, 0.0, 1.62), m_brass, bar_col)
C.make_uv_panel("PillarBorjgali_Art", 0.48, 0.48, (3.432, 0.0, 1.62), m_borjgali, bar_col, rot=(0.0, 0.0, -math.pi * 0.5), thickness=0.014)

# 4) Populate 3 West Booth Wall poster frames with Ali & Nino, Adjarian Khachapuri, Qvevri posters (facing +X!)
for pi, py in enumerate((0.5, -1.8, -4.0)):
    old_wa = bpy.data.objects.get(f"WestPoster_Art_{pi}")
    if old_wa: bpy.data.objects.remove(old_wa, do_unlink=True)
    C.make_uv_panel(f"WestPoster_Tex_{pi}", 0.58, 0.78, (-6.902, py, 2.24), poster_mats[pi], bar_col, rot=(0.0, 0.0, math.pi * 0.5), thickness=0.012)

# 5) Replace flat East twilight boxes + bokeh cubes with panoramic Batumi evening skyline!
for o in list(bar_col.objects):
    if o.name.startswith("Window_Twilight") or o.name.startswith("Window_Bokeh"):
        bpy.data.objects.remove(o, do_unlink=True)

# Facing -X into room (rot_z = -pi/2 -> local -Y faces -X, u=0 at +Y North left, u=1 at -Y South right!)
C.make_uv_panel("BatumiSkyline_Panel", 9.30, 2.50, (7.28, 0.0, 2.22), m_batumi_win, bar_col, rot=(0.0, 0.0, -math.pi * 0.5), thickness=0.02)

# Keep ambient cool blue window fill lights slightly richer for Black Sea evening contrast!
for i in range(3):
    lt = bpy.data.objects.get(f"TwilightWinLight_{i}")
    if lt and lt.type == "LIGHT":
        lt.data.energy = 135.0
        lt.data.color = (0.24, 0.54, 1.0)

# Re-export bar_interior.glb & beer_flight.glb (with updated Batumi coaster!)
def export_col(cname, fname):
    col = bpy.data.collections[cname]
    was_vp, was_r = col.hide_viewport, col.hide_render
    col.hide_viewport = False; col.hide_render = False
    bpy.ops.object.select_all(action="DESELECT")
    objs = list(col.all_objects)
    for o in objs:
        o.hide_set(False); o.hide_viewport = False; o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    out_p = MODELS_DIR / fname
    bpy.ops.export_scene.gltf(
        filepath=str(out_p), export_format="GLB", use_selection=True,
        export_yup=True, export_apply=True, export_materials="EXPORT",
        export_image_format="AUTO", export_texcoords=True, export_normals=True,
        export_animations=False,
    )
    col.hide_viewport = was_vp; col.hide_render = was_r
    return {"file": fname, "bytes": out_p.stat().st_size}

exports = [
    export_col("BarInterior", "bar_interior.glb"),
    export_col("BeerFlight", "beer_flight.glb"),
]

# Render verification shots!
scene = bpy.context.scene
scene.eevee.taa_render_samples = 28
scene.render.resolution_x, scene.render.resolution_y = 1280, 720

# 1) Main overview (Georgian flag, neon ПИНТА | ბათუმი, menu board ₾ prices, Mikhail 'grold', Igor, Valeko!)
scene.camera = bpy.data.objects["Cam_BarOverview"]
scene.render.filepath = str(RENDERS / "bar_overview.png")
bpy.ops.render.render(write_still=True)

# 2) East windows (Batumi skyline: Alphabet Tower, Ferris Wheel, Black Sea!) + Borjgali on pillar + Dinamo Batumi TV!
scene.camera = bpy.data.objects["Cam_BarEast"]
scene.render.filepath = str(RENDERS / "bar_windows_jukebox.png")
bpy.ops.render.render(write_still=True)

# 3) Booth wall & Georgian Flag shot!
def ensure_cam(name, loc, target, lens=22.0):
    cam = bpy.data.objects.get(name)
    if cam is None:
        cd = bpy.data.cameras.new(name)
        cam = bpy.data.objects.new(name, cd)
        scene.collection.objects.link(cam)
    cam.data.lens = lens
    cam.location = Vector(loc)
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
    return cam

cam_w = ensure_cam("Cam_GeorgiaBooths", (-1.0, -3.6, 2.05), (-6.8, -0.5, 1.95), lens=21.0)
scene.camera = cam_w
scene.render.filepath = str(RENDERS / "bar_georgia_booths.png")
bpy.ops.render.render(write_still=True)

# 4) Updated Hero Flight Board + Batumi Coaster shot!
scene.camera = bpy.data.objects["Cam_BarHero"]
scene.render.filepath = str(RENDERS / "bar_hero.png")
bpy.ops.render.render(write_still=True)

# Restore Cam_BarOverview in live 3D Viewport!
scene.camera = bpy.data.objects["Cam_BarOverview"]
for win in bpy.context.window_manager.windows:
    for area in win.screen.areas:
        if area.type == "VIEW_3D":
            space = area.spaces.active
            space.shading.type = "MATERIAL"
            space.shading.use_scene_lights = True
            space.shading.use_scene_world = False
            space.overlay.show_overlays = False
            if space.region_3d:
                space.region_3d.view_perspective = "CAMERA"
            area.header_text_set("Pinta Bar — Batumi, Georgia LIVE!")
            area.tag_redraw()

bpy.ops.wm.save_as_mainfile(filepath=str(WORKSPACE / "blender" / "bar_game.blend"))
RESULT = {"wired": wired, "exports": exports}
