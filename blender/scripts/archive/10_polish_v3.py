"""Phase 2D Final Polish (v3): compact human necks, fuller HairCap covering cranium completely, rich sandy-brown hair, deep twilight indigo windows, clean GLB re-exports, fast beauty renders + live interior viewport."""

import json
import math
import importlib.util
from pathlib import Path

SCRIPTS_DIR = WORKSPACE / "blender" / "scripts"
spec_c = importlib.util.spec_from_file_location("common_bar", SCRIPTS_DIR / "01_common.py")
C = importlib.util.module_from_spec(spec_c)
spec_c.loader.exec_module(C)

spec_h = importlib.util.spec_from_file_location("chars_lib_v3", SCRIPTS_DIR / "05_characters_lib.py")
H = importlib.util.module_from_spec(spec_h)
spec_h.loader.exec_module(H)

import bpy
from mathutils import Vector, Euler

TEX = WORKSPACE / "assets" / "textures"
MODELS_DIR = WORKSPACE / "game" / "public" / "models"
RENDERS = WORKSPACE / "blender" / "renders"

manifest = json.loads((WORKSPACE / "assets" / "textures_manifest.json").read_text(encoding="utf-8"))
landmarks = manifest["face_landmarks"]

def hex_to_lin(hx):
    hx = hx.lstrip("#")
    srgb = [int(hx[i:i+2], 16) / 255.0 for i in (0, 2, 4)]
    def c(v):
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return (c(srgb[0]), c(srgb[1]), c(srgb[2]), 1.0)

# Deepen east twilight window sky to match photo's rich cobalt-indigo evening!
for mname, col_rgb, strength in [
    ("mat_twilight_window", (0.015, 0.14, 0.56, 1.0), 2.1),
    ("mat_twilight_upper", (0.025, 0.24, 0.72, 1.0), 2.5),
]:
    mt = bpy.data.materials.get(mname)
    if mt and mt.use_nodes:
        bsdf = next((n for n in mt.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf:
            bsdf.inputs["Base Color"].default_value = col_rgb
            bsdf.inputs["Emission Color"].default_value = col_rgb
            bsdf.inputs["Emission Strength"].default_value = strength

# Re-export updated bar_interior.glb (deeper cobalt windows!)
bar_col = bpy.data.collections["BarInterior"]
bar_col.hide_viewport = False
bar_col.hide_render = False
bpy.ops.object.select_all(action="DESELECT")
objs = list(bar_col.all_objects)
for o in objs:
    o.hide_set(False); o.hide_viewport = False; o.select_set(True)
bpy.context.view_layer.objects.active = objs[0]
bpy.ops.export_scene.gltf(
    filepath=str(MODELS_DIR / "bar_interior.glb"), export_format="GLB",
    use_selection=True, export_yup=True, export_apply=True, export_materials="EXPORT",
    export_image_format="AUTO", export_texcoords=True, export_normals=True, export_animations=False,
)

# Deeper rich sandy-brown hair tone for Player (so it clearly contrasts fair skin under bright pub lights!)
m_hair_player = C.make_mat("mat_hair_player", (0.14, 0.088, 0.048), roughness=0.62, sheen=0.22)
m_skin_player = bpy.data.materials["mat_skin_player"]
m_face_player = bpy.data.materials["mat_face_player"]
m_hoodie_yellow = bpy.data.materials["mat_hoodie_yellow"]
m_hoodie_front = bpy.data.materials["mat_hoodie_player"]
m_denim_dark = bpy.data.materials["mat_denim_dark"]

m_eye_white = bpy.data.materials["mat_eye_white"]
m_eye_dark = bpy.data.materials["mat_eye_dark"]
m_eye_blue = bpy.data.materials["mat_eye_blue"]
m_eye_green = bpy.data.materials["mat_eye_green"]
m_mouth = bpy.data.materials["mat_npc_mouth"]
m_sole_white = bpy.data.materials["mat_shoe_sole"]
m_boot_black = bpy.data.materials["mat_boot_black"]
m_shoe_navy = bpy.data.materials["mat_shoe_navy"]
m_shoe_brown = bpy.data.materials["mat_shoe_brown"]

m_skin_warm = bpy.data.materials["mat_skin_warm"]
m_skin_fair = bpy.data.materials["mat_skin_fair"]
m_skin_tan = bpy.data.materials["mat_skin_tan"]
m_hair_dark = bpy.data.materials["mat_hair_dark"]
m_hair_brown = bpy.data.materials["mat_hair_brown"]
m_hair_auburn = bpy.data.materials["mat_hair_auburn"]
m_beanie_char = bpy.data.materials["mat_beanie_char"]
m_viktor_shirt = bpy.data.materials["mat_viktor_shirt"]
m_viktor_apron = bpy.data.materials["mat_viktor_apron"]
m_towel = bpy.data.materials["mat_towel_white"]
m_dima_flannel = bpy.data.materials["mat_dima_flannel"]
m_max_sweater = bpy.data.materials["mat_max_sweater"]
m_lena_jacket = bpy.data.materials["mat_lena_jacket"]
m_hp_black = bpy.data.materials["mat_hp_black"]
m_boris_blazer = bpy.data.materials["mat_boris_blazer"]
m_sunglasses = bpy.data.materials["mat_sunglasses"]
m_badge = bpy.data.materials["mat_badge_silver"]
m_pants_khaki = bpy.data.materials["mat_pants_khaki"]
m_pants_black = bpy.data.materials["mat_pants_black"]

char_specs = [
    {
        "col": "PlayerAvatar", "glb": "player.glb", "name": "Player",
        "scene_pos": (0.0, -1.5, 0.0), "scene_rot_z": math.pi,
        "height_scale": 1.0, "shoulder_w": 1.02, "torso_w": 1.02, "waist_w": 0.98,
        "head_scale": (1.02, 1.0, 1.02),
        "mat_skin": m_skin_player, "mat_face": m_face_player, "mat_hair": m_hair_player,
        "mat_top": m_hoodie_yellow, "mat_top_front": m_hoodie_front,
        "mat_pants": m_denim_dark, "mat_shoe": m_shoe_navy, "mat_sole": m_sole_white,
        "is_hoodie": True, "hair_style": "player_bangs",
        "clips": ["Idle", "HoldIdle", "Walk", "Drink", "Wave", "Stagger"],
    },
    {
        "col": "NPC_Bartender", "glb": "npc_bartender.glb", "name": "Viktor",
        "scene_pos": (-0.5, 4.15, 0.0), "scene_rot_z": 0.0,
        "height_scale": 1.04, "shoulder_w": 1.10, "torso_w": 1.08, "waist_w": 1.04,
        "mat_skin": m_skin_warm, "mat_hair": m_hair_dark, "mat_mouth": m_mouth,
        "mat_eye_white": m_eye_white, "mat_eye_iris": m_eye_dark,
        "mat_top": m_viktor_shirt, "mat_pants": m_pants_black,
        "mat_shoe": m_boot_black, "mat_sole": m_boot_black,
        "rolled_sleeves": True, "hair_style": "tousled",
        "accessories": [{"kind": "apron", "mat": m_viktor_apron}, {"kind": "beard", "mat": m_hair_dark}, {"kind": "towel", "mat": m_towel}],
        "clips": ["Idle", "Talk"],
    },
    {
        "col": "NPC_Regular", "glb": "npc_regular.glb", "name": "Dima",
        "scene_pos": (-2.2, 1.32, 0.0), "scene_rot_z": math.pi,
        "height_scale": 0.99, "shoulder_w": 1.03, "torso_w": 1.08, "waist_w": 1.06,
        "mat_skin": m_skin_fair, "mat_hair": m_beanie_char, "mat_mouth": m_mouth,
        "mat_eye_white": m_eye_white, "mat_eye_iris": m_eye_blue,
        "mat_top": m_dima_flannel, "mat_pants": m_denim_dark,
        "mat_shoe": m_shoe_brown, "mat_sole": m_sole_white,
        "hair_style": "beanie",
        "accessories": [{"kind": "beard", "mat": m_hair_brown}],
        "clips": ["Idle", "Talk"],
    },
    {
        "col": "NPC_Buddy", "glb": "npc_buddy.glb", "name": "Max",
        "scene_pos": (-4.4, -1.8, 0.0), "scene_rot_z": -math.pi * 0.25,
        "height_scale": 1.01, "shoulder_w": 1.02, "torso_w": 1.0, "waist_w": 0.98,
        "mat_skin": m_skin_fair, "mat_hair": m_hair_auburn, "mat_mouth": m_mouth,
        "mat_eye_white": m_eye_white, "mat_eye_iris": m_eye_green,
        "mat_top": m_max_sweater, "mat_pants": m_pants_khaki,
        "mat_shoe": m_shoe_brown, "mat_sole": m_sole_white,
        "hair_style": "tousled",
        "clips": ["Idle", "Talk"],
    },
    {
        "col": "NPC_Jukebox", "glb": "npc_jukebox.glb", "name": "Lena",
        "scene_pos": (4.7, 3.8, 0.0), "scene_rot_z": -math.pi * 0.30,
        "height_scale": 0.95, "shoulder_w": 0.88, "torso_w": 0.86, "waist_w": 0.92,
        "head_scale": (0.94, 0.94, 0.96),
        "mat_skin": m_skin_fair, "mat_hair": m_hair_dark, "mat_mouth": m_mouth,
        "mat_eye_white": m_eye_white, "mat_eye_iris": m_eye_green,
        "mat_top": m_lena_jacket, "mat_pants": m_denim_dark,
        "mat_shoe": m_boot_black, "mat_sole": m_sole_white,
        "hair_style": "bob",
        "accessories": [{"kind": "headphones", "mat": m_hp_black}],
        "clips": ["Idle", "Talk"],
    },
    {
        "col": "NPC_Bouncer", "glb": "npc_bouncer.glb", "name": "Boris",
        "scene_pos": (1.2, -4.4, 0.0), "scene_rot_z": math.pi * 0.94,
        "height_scale": 1.07, "shoulder_w": 1.22, "torso_w": 1.16, "waist_w": 1.06,
        "head_scale": (1.06, 1.04, 1.04),
        "mat_skin": m_skin_tan, "mat_hair": m_hair_dark, "mat_mouth": m_mouth,
        "mat_eye_white": m_eye_white, "mat_eye_iris": m_eye_dark,
        "mat_top": m_boris_blazer, "mat_pants": m_pants_black,
        "mat_shoe": m_boot_black, "mat_sole": m_boot_black,
        "hair_style": "bald",
        "accessories": [{"kind": "sunglasses", "mat": m_sunglasses}, {"kind": "beard", "mat": m_hair_dark}, {"kind": "badge", "mat": m_badge}],
        "clips": ["Idle", "Talk", "Walk"],
    },
]

built_arms = {}
char_exports = []
for sp in char_specs:
    C.clear_collection(sp["col"])
    col = C.ensure_collection(sp["col"])
    arm = H.build_character(sp, col, face_landmarks=landmarks if sp["name"] == "Player" else None)
    built_arms[sp["name"]] = (arm, sp, col)
    arm.location = Vector((0.0, 0.0, 0.0))
    arm.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
    bpy.context.view_layer.update()

    bpy.ops.object.select_all(action="DESELECT")
    objs = list(col.all_objects)
    for o in objs:
        o.hide_set(False); o.hide_viewport = False; o.select_set(True)
    bpy.context.view_layer.objects.active = arm
    out_p = MODELS_DIR / sp["glb"]
    bpy.ops.export_scene.gltf(
        filepath=str(out_p), export_format="GLB", use_selection=True,
        export_yup=True, export_apply=False, export_materials="EXPORT",
        export_image_format="AUTO", export_texcoords=True, export_normals=True,
        export_skins=True, export_animations=True, export_animation_mode="NLA_TRACKS",
        export_nla_strips=True, export_force_sampling=True,
    )
    char_exports.append({"file": sp["glb"], "bytes": out_p.stat().st_size, "clips": [t.name for t in arm.animation_data.nla_tracks]})

# Fast crisp beauty renders (24 samples)
scene = bpy.context.scene
scene.eevee.taa_render_samples = 24
lights_col = bpy.data.collections["BarLights"]
bar_col.hide_render = True
lights_col.hide_render = True
for nm, (_, _, c) in built_arms.items():
    c.hide_render = (nm != "Player")

def add_sl(name, loc, energy, color, size):
    old = bpy.data.objects.get(name)
    if old: bpy.data.objects.remove(old, do_unlink=True)
    ld = bpy.data.lights.new(name, type="AREA")
    ld.energy, ld.color, ld.size = energy, color, size
    lo = bpy.data.objects.new(name, ld)
    lo.location = Vector(loc)
    lo.rotation_euler = (Vector((0.0, 0.0, 1.38)) - lo.location).to_track_quat("-Z", "Y").to_euler()
    C.link_to_collection(lo, scene.collection)
    return lo

lk = add_sl("_SK", (-1.3, -2.5, 2.2), 145.0, (1.0, 0.93, 0.85), 1.6)
lf = add_sl("_SF", (1.6, -1.9, 1.7), 70.0, (0.76, 0.88, 1.0), 1.8)
lr = add_sl("_SR", (0.5, 2.2, 2.3), 95.0, (0.85, 0.92, 1.0), 1.4)

p_arm = built_arms["Player"][0]
for tr in p_arm.animation_data.nla_tracks:
    tr.mute = (tr.name != "HoldIdle")
scene.frame_set(15)

scene.render.resolution_x, scene.render.resolution_y = 800, 1000
scene.camera = bpy.data.objects["Cam_AvatarFront"]
scene.render.filepath = str(RENDERS / "avatar_front.png")
bpy.ops.render.render(write_still=True)

scene.camera = bpy.data.objects["Cam_Avatar3Q"]
scene.render.filepath = str(RENDERS / "avatar_3q.png")
bpy.ops.render.render(write_still=True)

scene.render.resolution_x, scene.render.resolution_y = 900, 900
cam_cu = bpy.data.objects["Cam_AvatarCloseup"]
cam_cu.location = Vector((-0.12, -1.16, 1.54))
cam_cu.rotation_euler = (Vector((0.0, -0.02, 1.50)) - cam_cu.location).to_track_quat("-Z", "Y").to_euler()
scene.camera = cam_cu
scene.render.filepath = str(RENDERS / "avatar_closeup.png")
bpy.ops.render.render(write_still=True)

# Lineup
for tr in p_arm.animation_data.nla_tracks:
    tr.mute = (tr.name != "Idle")
scene.frame_set(1)
for i, nm in enumerate(["Player", "Viktor", "Dima", "Max", "Lena", "Boris"]):
    arm, _, c = built_arms[nm]
    c.hide_render = False
    arm.location = Vector((-2.3 + i * 0.92, 0.0, 0.0))
    arm.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
scene.render.resolution_x, scene.render.resolution_y = 1440, 720
scene.camera = bpy.data.objects["Cam_Lineup"]
scene.render.filepath = str(RENDERS / "npcs_lineup.png")
bpy.ops.render.render(write_still=True)

for lt in (lk, lf, lr):
    bpy.data.objects.remove(lt, do_unlink=True)

# Restore full dressed bar scene!
bar_col.hide_render = False
lights_col.hide_render = False
for nm, (arm, sp, c) in built_arms.items():
    arm.location = Vector(sp["scene_pos"])
    arm.rotation_euler = Euler((0.0, 0.0, sp["scene_rot_z"]), "XYZ")
    for tr in arm.animation_data.nla_tracks:
        tr.mute = (tr.name != "Idle")
scene.frame_set(1)

scene.render.resolution_x, scene.render.resolution_y = 1280, 720
cam_ov = bpy.data.objects["Cam_BarOverview"]
scene.camera = cam_ov
scene.render.filepath = str(RENDERS / "bar_overview.png")
bpy.ops.render.render(write_still=True)

scene.camera = bpy.data.objects["Cam_BarEast"]
scene.render.filepath = str(RENDERS / "bar_windows_jukebox.png")
bpy.ops.render.render(write_still=True)

# Keep live 3D Viewport in Camera View inside the bar room!
scene.camera = cam_ov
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
            area.header_text_set("Pinta Bar v3 LIVE — Ready to Play!")
            area.tag_redraw()

bpy.ops.wm.save_as_mainfile(filepath=str(WORKSPACE / "blender" / "bar_game.blend"))
RESULT = {"char_exports": char_exports, "bar_interior_bytes": (MODELS_DIR / "bar_interior.glb").stat().st_size}
