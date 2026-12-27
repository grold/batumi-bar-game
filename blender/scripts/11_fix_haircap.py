"""Quick surgical HairCap + bangs fix (zero bald spot from behind, visible wispy bangs in front!) + re-export GLBs + quick visual check."""

import json
import math
import importlib.util
from pathlib import Path

SCRIPTS_DIR = WORKSPACE / "blender" / "scripts"
spec_c = importlib.util.spec_from_file_location("common_bar", SCRIPTS_DIR / "01_common.py")
C = importlib.util.module_from_spec(spec_c)
spec_c.loader.exec_module(C)

spec_h = importlib.util.spec_from_file_location("chars_lib_v4", SCRIPTS_DIR / "05_characters_lib.py")
H = importlib.util.module_from_spec(spec_h)
spec_h.loader.exec_module(H)

import bpy
from mathutils import Vector, Euler

MODELS_DIR = WORKSPACE / "game" / "public" / "models"
RENDERS = WORKSPACE / "blender" / "renders"

def replace_hair(col_name, prefix, glb_name, mat_hair, style, head_scale=(1.0, 1.0, 1.0), hs=1.0, scene_pos=(0,0,0), scene_rot_z=0.0):
    col = bpy.data.collections[col_name]
    arm = next(o for o in col.all_objects if o.type == "ARMATURE")
    # Temporarily zero arm for clean origin export
    arm.location = Vector((0.0, 0.0, 0.0))
    arm.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
    bpy.context.view_layer.update()

    # Remove old hair/bang/beanie/tuft/bob objects
    kill_tags = ("_HairCap", "_Bang_", "_Tuft_", "_BeanieBody", "_BeanieCuff", "_BobCurtain_", "_HairBuzz")
    for o in list(col.all_objects):
        if o.type == "MESH" and any(tag in o.name for tag in kill_tags):
            bpy.data.objects.remove(o, do_unlink=True)

    hc = (0.0, -0.008, 1.618 * hs)
    w_head = lambda _co: {"Head": 1.0}
    for hp in H.build_hair_cap(prefix, hc, head_scale, mat_hair, col, style=style):
        H.assign_part_weights(hp, arm, w_head)

    bpy.ops.object.select_all(action="DESELECT")
    objs = list(col.all_objects)
    for o in objs:
        o.hide_set(False); o.hide_viewport = False; o.select_set(True)
    bpy.context.view_layer.objects.active = arm
    out_p = MODELS_DIR / glb_name
    bpy.ops.export_scene.gltf(
        filepath=str(out_p), export_format="GLB", use_selection=True,
        export_yup=True, export_apply=False, export_materials="EXPORT",
        export_image_format="AUTO", export_texcoords=True, export_normals=True,
        export_skins=True, export_animations=True, export_animation_mode="NLA_TRACKS",
        export_nla_strips=True, export_force_sampling=True,
    )
    arm.location = Vector(scene_pos)
    arm.rotation_euler = Euler((0.0, 0.0, scene_rot_z), "XYZ")
    return {"file": glb_name, "bytes": out_p.stat().st_size}

specs = [
    ("PlayerAvatar", "Player", "player.glb", bpy.data.materials["mat_hair_player"], "player_bangs", (1.02, 1.0, 1.02), 1.0, (0.0, -1.5, 0.0), math.pi),
    ("NPC_Bartender", "Viktor", "npc_bartender.glb", bpy.data.materials["mat_hair_dark"], "tousled", (1.0, 1.0, 1.0), 1.04, (-0.5, 4.15, 0.0), 0.0),
    ("NPC_Regular", "Dima", "npc_regular.glb", bpy.data.materials["mat_beanie_char"], "beanie", (1.0, 1.0, 1.0), 0.99, (-2.2, 1.32, 0.0), math.pi),
    ("NPC_Buddy", "Max", "npc_buddy.glb", bpy.data.materials["mat_hair_auburn"], "tousled", (1.0, 1.0, 1.0), 1.01, (-4.4, -1.8, 0.0), -math.pi * 0.25),
    ("NPC_Jukebox", "Lena", "npc_jukebox.glb", bpy.data.materials["mat_hair_dark"], "bob", (0.94, 0.94, 0.96), 0.95, (4.7, 3.8, 0.0), -math.pi * 0.30),
]
exports = [replace_hair(*s) for s in specs]

# Quick verification render of avatar_closeup.png and bar_overview.png (no bald patch!)
scene = bpy.context.scene
scene.eevee.taa_render_samples = 24
p_col = bpy.data.collections["PlayerAvatar"]
p_arm = next(o for o in p_col.all_objects if o.type == "ARMATURE")
bar_col = bpy.data.collections["BarInterior"]
lights_col = bpy.data.collections["BarLights"]

# 1) Bar overview showing back of player's head + full cast!
scene.render.resolution_x, scene.render.resolution_y = 1280, 720
scene.camera = bpy.data.objects["Cam_BarOverview"]
scene.render.filepath = str(RENDERS / "bar_overview.png")
bpy.ops.render.render(write_still=True)

# 2) Player closeup at origin
orig_pos, orig_rot = p_arm.location.copy(), p_arm.rotation_euler.copy()
p_arm.location = Vector((0.0, 0.0, 0.0))
p_arm.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
bar_col.hide_render = True
lights_col.hide_render = True
for cname in ("NPC_Bartender", "NPC_Regular", "NPC_Buddy", "NPC_Jukebox", "NPC_Bouncer"):
    bpy.data.collections[cname].hide_render = True

ld = bpy.data.lights.new("_CK", type="AREA"); ld.energy = 145.0; ld.color = (1.0, 0.93, 0.85); ld.size = 1.6
lo = bpy.data.objects.new("_CK", ld); lo.location = Vector((-1.2, -2.4, 2.2))
lo.rotation_euler = (Vector((0.0, 0.0, 1.48)) - lo.location).to_track_quat("-Z", "Y").to_euler()
C.link_to_collection(lo, scene.collection)

ld2 = bpy.data.lights.new("_CF", type="AREA"); ld2.energy = 70.0; ld2.color = (0.76, 0.88, 1.0); ld2.size = 1.6
lo2 = bpy.data.objects.new("_CF", ld2); lo2.location = Vector((1.4, -1.8, 1.8))
lo2.rotation_euler = (Vector((0.0, 0.0, 1.48)) - lo2.location).to_track_quat("-Z", "Y").to_euler()
C.link_to_collection(lo2, scene.collection)

scene.render.resolution_x, scene.render.resolution_y = 900, 900
scene.camera = bpy.data.objects["Cam_AvatarCloseup"]
scene.render.filepath = str(RENDERS / "avatar_closeup.png")
bpy.ops.render.render(write_still=True)

# Restore scene
bpy.data.objects.remove(lo, do_unlink=True)
bpy.data.objects.remove(lo2, do_unlink=True)
p_arm.location = orig_pos; p_arm.rotation_euler = orig_rot
bar_col.hide_render = False
lights_col.hide_render = False
for cname in ("NPC_Bartender", "NPC_Regular", "NPC_Buddy", "NPC_Jukebox", "NPC_Bouncer"):
    bpy.data.collections[cname].hide_render = False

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
            area.header_text_set("Pinta Bar FINAL — All 12 GLBs Exported & Live!")
            area.tag_redraw()

bpy.ops.wm.save_as_mainfile(filepath=str(WORKSPACE / "blender" / "bar_game.blend"))
RESULT = {"exports": exports}
