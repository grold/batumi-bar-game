"""Fix imported Mikhail 'grold' bartender: remove stray Icosphere, unlink bogus greyscale
*_bump -> Normal Map nodes causing black speckles, lower arms naturally in Idle/Talk,
re-export npc_bartender.glb, save bar_game.blend, and re-render verification shots.
"""

from __future__ import annotations

import math
from pathlib import Path

import bpy
from mathutils import Euler, Vector

OUT_GLB = WORKSPACE / "game" / "public" / "models" / "npc_bartender.glb"
BLEND_PATH = BLENDER_DIR / "bar_game.blend"
RENDERS_DIR = BLENDER_DIR / "renders"
BARTENDER_POS = Vector((-0.5, 4.15, 0.0))

col = bpy.data.collections.get("NPC_Bartender")
if col is None:
    raise RuntimeError("NPC_Bartender collection missing!")

# 1. Remove stray Icosphere (custom bone shape helper leaked from GLB import)
removed = []
for obj in list(col.objects):
    if obj.name.startswith("Icosphere"):
        removed.append(obj.name)
        bpy.data.objects.remove(obj, do_unlink=True)

# 2. Remove bogus Normal Map links on all materials inside NPC_Bartender
#    (avatar_casual.glb wired greyscale *_bump textures into Normal Map at strength 1.0!)
fixed_mats = []
seen_mats = set()
for obj in col.objects:
    if obj.type != "MESH":
        continue
    for slot in obj.material_slots:
        mat = slot.material
        if not mat or mat in seen_mats or not mat.use_nodes:
            continue
        seen_mats.add(mat)
        nt = mat.node_tree
        bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not bsdf:
            continue
        # Remove any link into BSDF Normal coming from a Normal Map fed by *_bump (or any greyscale image)
        normal_in = bsdf.inputs.get("Normal")
        if normal_in and normal_in.is_linked:
            for link in list(normal_in.links):
                fn = link.from_node
                nt.links.remove(link)
                fixed_mats.append(f"{mat.name}: unlinked {fn.name} -> Normal")
        # Also remove any stray roughness/metallic noise if head roughness looks too shiny/rough
        if "head" in mat.name.lower() or "skin" in mat.name.lower():
            if "Specular IOR Level" in bsdf.inputs:
                bsdf.inputs["Specular IOR Level"].default_value = 0.28
            rough_in = bsdf.inputs.get("Roughness")
            if rough_in and rough_in.is_linked:
                for link in list(rough_in.links):
                    nt.links.remove(link)
                rough_in.default_value = 0.62
                fixed_mats.append(f"{mat.name}: set smooth skin roughness=0.62")

rig = bpy.data.objects.get("Grold_Armature")
if rig is None:
    raise RuntimeError("Grold_Armature missing!")

# 3. Inspect upper arm bone vectors to pull arms naturally downward next to torso
def _find_bone(*names):
    for n in names:
        if n in rig.pose.bones:
            return rig.pose.bones[n]
    return None

b_spine = _find_bone("DEF-spine.001", "DEF-spine")
b_chest = _find_bone("DEF-spine.002", "DEF-spine.001")
b_head = _find_bone("DEF-spine.006", "DEF-spine.005")
b_uarm_l = _find_bone("DEF-upper_arm.L")
b_uarm_r = _find_bone("DEF-upper_arm.R")
b_farm_l = _find_bone("DEF-forearm.L")
b_farm_r = _find_bone("DEF-forearm.R")

all_anim_bones = [b for b in [b_spine, b_chest, b_head, b_uarm_l, b_uarm_r, b_farm_l, b_farm_r] if b]
for b in rig.pose.bones:
    b.rotation_mode = "XYZ"
    b.rotation_euler = Euler((0.0, 0.0, 0.0))

# Rebuild clean Idle and Talk actions with relaxed arms resting calmly down
for tr in list(rig.animation_data.nla_tracks):
    rig.animation_data.nla_tracks.remove(tr)
for old_act_name in ("Grold_Idle", "Grold_Talk"):
    old = bpy.data.actions.get(old_act_name)
    if old:
        bpy.data.actions.remove(old)

# In this Rigify rig (export Y-up -> local -Y forward), rest A-pose arms angle out slightly.
# Test small Z/X roll gently: keep upper arm mostly vertical, slight natural elbow bend.
# Note: Rigify upper arm tail points down-outward (+X/-X); check rest head/tail to compute sign.
arm_info = {}
for label, b in (("L", b_uarm_l), ("R", b_uarm_r)):
    if b:
        vec = b.bone.tail_local - b.bone.head_local
        arm_info[label] = (round(vec.x, 3), round(vec.y, 3), round(vec.z, 3))

def _clear_pose():
    for b in all_anim_bones:
        b.rotation_euler = Euler((0.0, 0.0, 0.0))

def _key(frame):
    for b in all_anim_bones:
        b.keyframe_insert(data_path="rotation_euler", frame=frame)

# Idle: calm bartender stance, arms hanging relaxed slightly down and in, gentle breathing
act_idle = bpy.data.actions.new(name="Grold_Idle")
rig.animation_data.action = act_idle
for f in (1, 16, 31, 46, 61):
    t = (f - 1) / 60.0 * math.tau
    _clear_pose()
    if b_spine:
        b_spine.rotation_euler = Euler((math.sin(t) * 0.02, 0.0, math.sin(t * 0.5) * 0.015))
    if b_chest:
        b_chest.rotation_euler = Euler((math.sin(t) * 0.025, 0.0, math.cos(t * 0.5) * 0.02))
    if b_head:
        b_head.rotation_euler = Euler((math.sin(t - 0.5) * 0.03, 0.0, math.sin(t * 0.5 + 0.3) * 0.055))
    # Tuck arms slightly IN toward torso rather than flaring out
    if b_uarm_l:
        b_uarm_l.rotation_euler = Euler((0.02 + math.sin(t) * 0.015, 0.0, 0.16))
    if b_uarm_r:
        b_uarm_r.rotation_euler = Euler((0.02 - math.sin(t) * 0.015, 0.0, -0.16))
    if b_farm_l:
        b_farm_l.rotation_euler = Euler((0.08 + math.sin(t) * 0.02, 0.0, 0.0))
    if b_farm_r:
        b_farm_r.rotation_euler = Euler((0.08 - math.sin(t) * 0.02, 0.0, 0.0))
    _key(f)

# Talk: welcoming head nod & friendly bartender right-hand gesture
act_talk = bpy.data.actions.new(name="Grold_Talk")
rig.animation_data.action = act_talk
for f in (1, 13, 25, 37, 49):
    t = (f - 1) / 48.0 * math.tau
    _clear_pose()
    if b_spine:
        b_spine.rotation_euler = Euler((0.02 + math.sin(t) * 0.025, 0.0, math.sin(t) * 0.03))
    if b_chest:
        b_chest.rotation_euler = Euler((0.02 + math.sin(t * 2) * 0.02, 0.0, -math.sin(t) * 0.035))
    if b_head:
        b_head.rotation_euler = Euler((0.03 + math.sin(t * 2) * 0.065, 0.0, math.cos(t) * 0.075))
    if b_uarm_l:
        b_uarm_l.rotation_euler = Euler((0.08 + math.sin(t) * 0.05, 0.0, 0.15))
    if b_uarm_r:
        b_uarm_r.rotation_euler = Euler((-0.25 + math.sin(t) * 0.12, 0.0, -0.12))
    if b_farm_l:
        b_farm_l.rotation_euler = Euler((0.12, 0.0, 0.0))
    if b_farm_r:
        b_farm_r.rotation_euler = Euler((-0.38 - math.sin(t) * 0.18, 0.0, 0.0))
    _key(f)

rig.animation_data.action = None
for act, clip_name, end_f in ((act_idle, "Idle", 61), (act_talk, "Talk", 49)):
    track = rig.animation_data.nla_tracks.new()
    track.name = clip_name
    strip = track.strips.new(clip_name, 1, act)
    strip.action_frame_start = 1
    strip.action_frame_end = end_f
    strip.name = clip_name
    track.mute = False

# 4. Export npc_bartender.glb at origin (0,0,0)
rig.location = Vector((0.0, 0.0, 0.0))
bpy.context.scene.frame_set(15)
bpy.context.view_layer.update()

bpy.ops.object.select_all(action="DESELECT")
for obj in col.objects:
    obj.select_set(True)
bpy.context.view_layer.objects.active = rig

bpy.ops.export_scene.gltf(
    filepath=str(OUT_GLB),
    export_format="GLB",
    use_selection=True,
    export_yup=True,
    export_apply=False,
    export_animations=True,
    export_animation_mode="NLA_TRACKS",
    export_nla_strips=True,
    export_nla_strips_merged_animation_name="Idle",
    export_image_format="AUTO",
)

# 5. Place Mikhail 'grold' back behind the bar in bar_game.blend and save
rig.location = BARTENDER_POS.copy()
bpy.context.scene.frame_set(15)
bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_PATH))

# 6. Re-render verification shots
scene = bpy.context.scene
orig_cam = scene.camera
orig_res = (scene.render.resolution_x, scene.render.resolution_y)

cam_data = bpy.data.cameras.new("Temp_GroldCam")
cam_data.lens = 48.0
cam_obj = bpy.data.objects.new("Temp_GroldCam", cam_data)
scene.collection.objects.link(cam_obj)
cam_obj.location = Vector((-0.5, 2.05, 1.52))
direction = Vector((-0.5, 4.15, 1.48)) - cam_obj.location
cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
scene.camera = cam_obj
scene.render.resolution_x = 960
scene.render.resolution_y = 720
scene.render.filepath = str(RENDERS_DIR / "grold_bartender_closeup.png")
bpy.ops.render.render(write_still=True)

if orig_cam:
    scene.camera = orig_cam
    scene.render.resolution_x = orig_res[0]
    scene.render.resolution_y = orig_res[1]
    scene.render.filepath = str(RENDERS_DIR / "bar_overview_grold.png")
    bpy.ops.render.render(write_still=True)

bpy.data.objects.remove(cam_obj, do_unlink=True)
bpy.data.cameras.remove(cam_data)

RESULT = {
    "removed": removed,
    "fixed_mats": fixed_mats,
    "arm_info": arm_info,
    "out_size_bytes": OUT_GLB.stat().st_size,
}
