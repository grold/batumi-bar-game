"""Phase 2C: Rebuild polished characters (v2 outward normals!), reload cleaned face_player.png, polish beer glass transparency & booth divider slit, update bar_layout.json, export all GLBs, render ALL checks, frame live viewport INSIDE bar!"""

import json
import math
import importlib.util
from pathlib import Path

SCRIPTS_DIR = WORKSPACE / "blender" / "scripts"
spec_c = importlib.util.spec_from_file_location("common_bar", SCRIPTS_DIR / "01_common.py")
C = importlib.util.module_from_spec(spec_c)
spec_c.loader.exec_module(C)

spec_h = importlib.util.spec_from_file_location("chars_lib_v2", SCRIPTS_DIR / "05_characters_lib.py")
H = importlib.util.module_from_spec(spec_h)
spec_h.loader.exec_module(H)

import bpy
from mathutils import Vector, Euler

TEX = WORKSPACE / "assets" / "textures"
MODELS_DIR = WORKSPACE / "game" / "public" / "models"
RENDERS = WORKSPACE / "blender" / "renders"
RENDERS.mkdir(parents=True, exist_ok=True)

manifest = json.loads((WORKSPACE / "assets" / "textures_manifest.json").read_text(encoding="utf-8"))
landmarks = manifest["face_landmarks"]

def hex_to_lin(hx):
    hx = hx.lstrip("#")
    srgb = [int(hx[i:i+2], 16) / 255.0 for i in (0, 2, 4)]
    def c(v):
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return (c(srgb[0]), c(srgb[1]), c(srgb[2]), 1.0)

# -------- 1) Bar & Beer Glass Visual Polish --------
# Make beer glass crystal clear instead of milky white!
m_bg = bpy.data.materials.get("mat_beer_glass")
if m_bg and m_bg.use_nodes:
    bsdf = next((n for n in m_bg.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (0.95, 0.98, 1.0, 1.0)
        bsdf.inputs["Alpha"].default_value = 0.14
        bsdf.inputs["Roughness"].default_value = 0.04

m_stout = bpy.data.materials.get("mat_beer_stout")
if m_stout and m_stout.use_nodes:
    bsdf = next((n for n in m_stout.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (0.025, 0.008, 0.004, 1.0)
        bsdf.inputs["Emission Strength"].default_value = 0.08
        bsdf.inputs["Roughness"].default_value = 0.10

# Close tiny slit between booth divider panel & arched rail
for o in bpy.data.objects:
    if o.name.startswith("BoothDiv_") and o.name.endswith("_Panel"):
        o.scale.z = 1.11
        o.location.z = 0.655

# Reduce bright overhead beam sheen
m_pd = bpy.data.materials.get("mat_wood_dark")
if m_pd and m_pd.use_nodes:
    bsdf = next((n for n in m_pd.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf:
        bsdf.inputs["Roughness"].default_value = 0.68
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = 0.06

# Position hero stout slightly behind/right of flight board so coaster is unobstructed!
hero_stout = bpy.data.objects.get("HeroTableStout")
if hero_stout:
    hero_stout.location = Vector((-5.50, -1.36, 0.76))

# Re-export polished BarInterior + Beer props GLBs
def export_static_col(cname, fname):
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
        filepath=str(out_p), export_format="GLB", use_selection=True,
        export_yup=True, export_apply=True, export_materials="EXPORT",
        export_image_format="AUTO", export_texcoords=True, export_normals=True,
        export_animations=False,
    )
    col.hide_viewport = was_vp
    col.hide_render = was_r
    return {"file": fname, "bytes": out_p.stat().st_size}

static_exports = [
    export_static_col("BarInterior", "bar_interior.glb"),
    export_static_col("BeerStout", "beer_stout.glb"),
    export_static_col("BeerAmber", "beer_amber.glb"),
    export_static_col("BeerWheat", "beer_wheat.glb"),
    export_static_col("BeerLager", "beer_lager.glb"),
    export_static_col("BeerFlight", "beer_flight.glb"),
]

# -------- 2) Freshly reload cleaned face_player.png (#7) & other character textures --------
for img in list(bpy.data.images):
    if img.name.startswith("face_player"):
        bpy.data.images.remove(img)

m_eye_white = C.make_mat("mat_eye_white", (0.94, 0.94, 0.92), roughness=0.18, coat=0.6)
m_eye_dark = C.make_mat("mat_eye_dark", (0.08, 0.06, 0.05), roughness=0.12, coat=0.9)
m_eye_blue = C.make_mat("mat_eye_blue", (0.12, 0.24, 0.36), roughness=0.12, coat=0.9)
m_eye_green = C.make_mat("mat_eye_green", (0.12, 0.28, 0.16), roughness=0.12, coat=0.9)
m_mouth = C.make_mat("mat_npc_mouth", (0.34, 0.14, 0.12), roughness=0.55)
m_sole_white = C.make_mat("mat_shoe_sole", (0.86, 0.85, 0.80), roughness=0.65)
m_boot_black = C.make_mat("mat_boot_black", (0.045, 0.045, 0.052), roughness=0.42, coat=0.25)
m_shoe_navy = C.make_mat("mat_shoe_navy", (0.09, 0.12, 0.19), roughness=0.58)
m_shoe_brown = C.make_mat("mat_shoe_brown", (0.19, 0.10, 0.055), roughness=0.48, coat=0.18)

m_skin_player = C.make_mat("mat_skin_player", hex_to_lin(manifest["palette"]["skin"]), roughness=0.54, sheen=0.10)
C.wire_image_texture("mat_skin_player", TEX / "skin_player.png", roughness=0.54)

m_face_player = C.make_mat("mat_face_player", hex_to_lin(manifest["palette"]["skin"]), roughness=0.50, sheen=0.08)
C.wire_image_texture("mat_face_player", TEX / "face_player.png", roughness=0.50, extension="EXTEND")

m_hair_player = C.make_mat("mat_hair_player", hex_to_lin(manifest["palette"]["hair"]), roughness=0.60, sheen=0.25)
m_hoodie_yellow = C.make_mat("mat_hoodie_yellow", hex_to_lin(manifest["palette"]["hoodie_yellow"]), roughness=0.84, sheen=0.35)
C.wire_image_texture("mat_hoodie_yellow", TEX / "hoodie_yellow.png", roughness=0.84)
m_hoodie_front = C.make_mat("mat_hoodie_player", hex_to_lin(manifest["palette"]["hoodie_yellow"]), roughness=0.82, sheen=0.32)
C.wire_image_texture("mat_hoodie_player", TEX / "hoodie_player.png", roughness=0.82, extension="EXTEND")
m_denim_dark = C.make_mat("mat_denim_dark", hex_to_lin(manifest["palette"]["jeans"]), roughness=0.82, sheen=0.18)
C.wire_image_texture("mat_denim_dark", TEX / "denim_dark.png", roughness=0.82)

m_skin_warm = C.make_mat("mat_skin_warm", (0.70, 0.44, 0.30), roughness=0.54)
m_skin_fair = C.make_mat("mat_skin_fair", (0.78, 0.56, 0.44), roughness=0.52)
m_skin_tan = C.make_mat("mat_skin_tan", (0.58, 0.34, 0.22), roughness=0.56)
m_hair_dark = C.make_mat("mat_hair_dark", (0.06, 0.045, 0.035), roughness=0.58, sheen=0.25)
m_hair_brown = C.make_mat("mat_hair_brown", (0.18, 0.10, 0.05), roughness=0.60, sheen=0.25)
m_hair_auburn = C.make_mat("mat_hair_auburn", (0.28, 0.12, 0.05), roughness=0.58, sheen=0.28)
m_beanie_char = C.make_mat("mat_beanie_char", (0.12, 0.13, 0.15), roughness=0.90, sheen=0.3)
m_viktor_shirt = C.make_mat("mat_viktor_shirt", (0.16, 0.17, 0.19), roughness=0.78)
m_viktor_apron = C.make_mat("mat_viktor_apron", (0.075, 0.065, 0.058), roughness=0.84, sheen=0.2)
m_towel = C.make_mat("mat_towel_white", (0.88, 0.85, 0.78), roughness=0.92)
m_dima_flannel = C.make_mat("mat_dima_flannel", (0.18, 0.26, 0.14), roughness=0.84, sheen=0.25)
m_max_sweater = C.make_mat("mat_max_sweater", (0.36, 0.065, 0.095), roughness=0.88, sheen=0.35)
m_lena_jacket = C.make_mat("mat_lena_jacket", (0.08, 0.32, 0.38), roughness=0.72, sheen=0.2)
m_hp_black = C.make_mat("mat_hp_black", (0.05, 0.055, 0.065), metallic=0.4, roughness=0.32)
m_boris_blazer = C.make_mat("mat_boris_blazer", (0.04, 0.042, 0.05), roughness=0.68, sheen=0.15)
m_sunglasses = C.make_mat("mat_sunglasses", (0.015, 0.018, 0.025), metallic=0.85, roughness=0.08, coat=1.0)
m_badge = C.make_mat("mat_badge_silver", (0.82, 0.84, 0.88), metallic=0.96, roughness=0.22)
m_pants_khaki = C.make_mat("mat_pants_khaki", (0.28, 0.22, 0.15), roughness=0.85)
m_pants_black = C.make_mat("mat_pants_black", (0.05, 0.052, 0.06), roughness=0.80)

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
        "accessories": [
            {"kind": "apron", "mat": m_viktor_apron},
            {"kind": "beard", "mat": m_hair_dark},
            {"kind": "towel", "mat": m_towel},
        ],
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
        "accessories": [
            {"kind": "sunglasses", "mat": m_sunglasses},
            {"kind": "beard", "mat": m_hair_dark},
            {"kind": "badge", "mat": m_badge},
        ],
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
        o.hide_set(False)
        o.hide_viewport = False
        o.select_set(True)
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

# Sync Dima position in bar_layout.json
layout_path = WORKSPACE / "game" / "public" / "bar_layout.json"
layout = json.loads(layout_path.read_text(encoding="utf-8"))
for n in layout["npcs"]:
    if n["id"] == "npc_regular":
        n["pos"] = C.bl_to_three_pt((-2.2, 1.32, 0.0))
        n["seated"] = False
for it in layout["interactables"]:
    if it["id"] == "npc_regular":
        it["pos"] = C.bl_to_three_pt((-2.2, 1.32, 0.0))
layout_path.write_text(json.dumps(layout, indent=2), encoding="utf-8")

# Quick normal sanity check on Player_Head!
ph = bpy.data.objects["Player_Head"]
front_ys = [round(p.normal.y, 2) for p in ph.data.polygons if p.center.y < -0.05 and abs(p.center.x) < 0.04 and abs(p.center.z - 1.65) < 0.05]

# -------- 3) Re-render ALL Verification Shots! --------
scene = bpy.context.scene
scene.render.engine = "BLENDER_EEVEE"
scene.eevee.taa_render_samples = 48
scene.render.image_settings.file_format = "PNG"

def ensure_cam(name, loc, target, lens=35.0):
    cam = bpy.data.objects.get(name)
    if cam is None:
        cd = bpy.data.cameras.new(name)
        cam = bpy.data.objects.new(name, cd)
        C.link_to_collection(cam, scene.collection)
    cam.data.lens = lens
    cam.location = Vector(loc)
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
    return cam

def add_studio_light(name, loc, energy, color, size):
    old = bpy.data.objects.get(name)
    if old:
        bpy.data.objects.remove(old, do_unlink=True)
    ld = bpy.data.lights.new(name, type="AREA")
    ld.energy, ld.color, ld.size = energy, color, size
    lo = bpy.data.objects.new(name, ld)
    lo.location = Vector(loc)
    lo.rotation_euler = (Vector((0.0, 0.0, 1.38)) - lo.location).to_track_quat("-Z", "Y").to_euler()
    C.link_to_collection(lo, scene.collection)
    return lo

bar_col = bpy.data.collections["BarInterior"]
lights_col = bpy.data.collections["BarLights"]
bar_col.hide_render = True
lights_col.hide_render = True
for nm, (_, _, c) in built_arms.items():
    c.hide_render = (nm != "Player")

l_key = add_studio_light("_StudioKey", (-1.3, -2.5, 2.2), 145.0, (1.0, 0.93, 0.85), 1.6)
l_fill = add_studio_light("_StudioFill", (1.6, -1.9, 1.7), 70.0, (0.76, 0.88, 1.0), 1.8)
l_rim = add_studio_light("_StudioRim", (0.5, 2.2, 2.3), 95.0, (0.85, 0.92, 1.0), 1.4)

p_arm = built_arms["Player"][0]
for tr in p_arm.animation_data.nla_tracks:
    tr.mute = (tr.name != "HoldIdle")
scene.frame_set(15)

scene.render.resolution_x, scene.render.resolution_y = 800, 1000
scene.camera = ensure_cam("Cam_AvatarFront", (0.0, -2.85, 1.06), (0.0, 0.0, 0.96), lens=45.0)
scene.render.filepath = str(RENDERS / "avatar_front.png")
bpy.ops.render.render(write_still=True)

scene.camera = ensure_cam("Cam_Avatar3Q", (-1.85, -2.35, 1.24), (0.0, 0.0, 0.98), lens=45.0)
scene.render.filepath = str(RENDERS / "avatar_3q.png")
bpy.ops.render.render(write_still=True)

scene.render.resolution_x, scene.render.resolution_y = 900, 900
scene.camera = ensure_cam("Cam_AvatarCloseup", (-0.14, -1.18, 1.56), (0.0, -0.02, 1.54), lens=55.0)
scene.render.filepath = str(RENDERS / "avatar_closeup.png")
bpy.ops.render.render(write_still=True)

# Lineup of all 6 characters
for tr in p_arm.animation_data.nla_tracks:
    tr.mute = (tr.name != "Idle")
scene.frame_set(1)
for i, nm in enumerate(["Player", "Viktor", "Dima", "Max", "Lena", "Boris"]):
    arm, _, c = built_arms[nm]
    c.hide_render = False
    arm.location = Vector((-2.3 + i * 0.92, 0.0, 0.0))
    arm.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
scene.render.resolution_x, scene.render.resolution_y = 1440, 720
scene.camera = ensure_cam("Cam_Lineup", (0.0, -5.6, 1.22), (0.0, 0.0, 1.02), lens=38.0)
scene.render.filepath = str(RENDERS / "npcs_lineup.png")
bpy.ops.render.render(write_still=True)

for lt in (l_key, l_fill, l_rim):
    bpy.data.objects.remove(lt, do_unlink=True)

# Full dressed bar scene renders
bar_col.hide_render = False
lights_col.hide_render = False
for nm, (arm, sp, c) in built_arms.items():
    arm.location = Vector(sp["scene_pos"])
    arm.rotation_euler = Euler((0.0, 0.0, sp["scene_rot_z"]), "XYZ")
    for tr in arm.animation_data.nla_tracks:
        tr.mute = (tr.name != "Idle")
scene.frame_set(1)

scene.render.resolution_x, scene.render.resolution_y = 1280, 720
cam_ov = ensure_cam("Cam_BarOverview", (1.6, -4.3, 2.28), (-0.8, 2.0, 1.22), lens=24.0)
scene.camera = cam_ov
scene.render.filepath = str(RENDERS / "bar_overview.png")
bpy.ops.render.render(write_still=True)

scene.camera = ensure_cam("Cam_BarHero", (-3.85, -0.55, 1.48), (-5.50, -1.78, 0.86), lens=36.0)
scene.render.filepath = str(RENDERS / "bar_hero.png")
bpy.ops.render.render(write_still=True)

# Extra angle showing East twilight windows, Brick Pillar + TV, and Jukebox + Lena + Boris!
scene.camera = ensure_cam("Cam_BarEast", (-2.6, -2.5, 1.95), (4.8, 1.6, 1.42), lens=22.0)
scene.render.filepath = str(RENDERS / "bar_windows_jukebox.png")
bpy.ops.render.render(write_still=True)

# Reset active camera to Cam_BarOverview AND put live 3D Viewport in CAMERA mode STRICTLY INSIDE THE BAR!
scene.camera = cam_ov
for win in bpy.context.window_manager.windows:
    for area in win.screen.areas:
        if area.type == "VIEW_3D":
            space = area.spaces.active
            space.shading.type = "MATERIAL"
            space.shading.use_scene_lights = True
            space.shading.use_scene_world = False
            space.overlay.show_overlays = False
            rv3d = space.region_3d
            if rv3d:
                rv3d.view_perspective = "CAMERA"
            area.header_text_set("Pinta Bar LIVE — Player & 5 NPCs dressed, all GLBs exported!")
            area.tag_redraw()

bpy.ops.wm.save_as_mainfile(filepath=str(WORKSPACE / "blender" / "bar_game.blend"))

RESULT = {
    "player_head_front_norm_y_sample": front_ys[:6],
    "static_exports": static_exports,
    "char_exports": char_exports,
}
