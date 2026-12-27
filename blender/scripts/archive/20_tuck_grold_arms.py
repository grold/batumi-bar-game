"""Tuck Mikhail 'grold' upper arms downward along his sides (inverted Z sign from step 18)."""

from __future__ import annotations

import math
import bpy
from mathutils import Euler, Vector

OUT_GLB = WORKSPACE / "game" / "public" / "models" / "npc_bartender.glb"
BLEND_PATH = BLENDER_DIR / "bar_game.blend"
RENDERS_DIR = BLENDER_DIR / "renders"
BARTENDER_POS = Vector((-0.5, 4.15, 0.0))

rig = bpy.data.objects.get("Grold_Armature")
col = bpy.data.collections.get("NPC_Bartender")
if not rig or not col:
    raise RuntimeError("Missing Grold_Armature / NPC_Bartender")

def _fb(*names):
    for n in names:
        if n in rig.pose.bones:
            return rig.pose.bones[n]
    return None

b_spine = _fb("DEF-spine.001", "DEF-spine")
b_chest = _fb("DEF-spine.002", "DEF-spine.001")
b_head = _fb("DEF-spine.006", "DEF-spine.005")
b_uarm_l = _fb("DEF-upper_arm.L")
b_uarm_r = _fb("DEF-upper_arm.R")
b_farm_l = _fb("DEF-forearm.L")
b_farm_r = _fb("DEF-forearm.R")
bones = [b for b in [b_spine, b_chest, b_head, b_uarm_l, b_uarm_r, b_farm_l, b_farm_r] if b]

for tr in list(rig.animation_data.nla_tracks):
    rig.animation_data.nla_tracks.remove(tr)
for nm in ("Grold_Idle", "Grold_Talk"):
    a = bpy.data.actions.get(nm)
    if a:
        bpy.data.actions.remove(a)

# Use bone world-axis quaternion check: push upper arms gently INWARD toward torso (opposite of step 18)
def _reset():
    for b in rig.pose.bones:
        b.rotation_mode = "XYZ"
        b.rotation_euler = Euler((0.0, 0.0, 0.0))

def _key(f):
    for b in bones:
        b.keyframe_insert(data_path="rotation_euler", frame=f)

# Notice in step 18 L=(0,0,+0.16) flared OUTWARD, so test L=(0,0,-0.22) and verify tail X gets closer to 0!
_reset()
base_lx = (b_uarm_l.bone.tail_local - b_uarm_l.bone.head_local).x
# Try both +/-0.22 Z on L and pick whichever brings tail world X closest to 0 (tucked to torso!)
best_z_sign = -1.0
best_abs_x = 999.0
for sgn in (-1.0, 1.0):
    _reset()
    b_uarm_l.rotation_euler = Euler((0.0, 0.0, 0.22 * sgn))
    bpy.context.view_layer.update()
    vx = abs(b_uarm_l.tail.x - b_uarm_l.head.x)
    if vx < best_abs_x:
        best_abs_x = vx
        best_z_sign = sgn

# Also check which X sign bends arm forward (toward -Y in world) for Talk wave
best_x_sign = -1.0
best_y = 999.0
for sgn in (-1.0, 1.0):
    _reset()
    b_uarm_r.rotation_euler = Euler((0.35 * sgn, 0.0, 0.0))
    bpy.context.view_layer.update()
    vy = b_uarm_r.tail.y - b_uarm_r.head.y
    if vy < best_y:
        best_y = vy
        best_x_sign = sgn

# Idle
act_idle = bpy.data.actions.new("Grold_Idle")
rig.animation_data.action = act_idle
for f in (1, 16, 31, 46, 61):
    t = (f - 1) / 60.0 * math.tau
    _reset()
    if b_spine:
        b_spine.rotation_euler = Euler((math.sin(t) * 0.02, 0.0, math.sin(t * 0.5) * 0.015))
    if b_chest:
        b_chest.rotation_euler = Euler((math.sin(t) * 0.025, 0.0, math.cos(t * 0.5) * 0.02))
    if b_head:
        b_head.rotation_euler = Euler((math.sin(t - 0.5) * 0.03, 0.0, math.sin(t * 0.5 + 0.3) * 0.055))
    if b_uarm_l:
        b_uarm_l.rotation_euler = Euler((0.04 * best_x_sign, 0.0, 0.30 * best_z_sign))
    if b_uarm_r:
        b_uarm_r.rotation_euler = Euler((0.04 * best_x_sign, 0.0, -0.30 * best_z_sign))
    if b_farm_l:
        b_farm_l.rotation_euler = Euler((0.18 * best_x_sign, 0.0, 0.0))
    if b_farm_r:
        b_farm_r.rotation_euler = Euler((0.18 * best_x_sign, 0.0, 0.0))
    _key(f)

# Talk
act_talk = bpy.data.actions.new("Grold_Talk")
rig.animation_data.action = act_talk
for f in (1, 13, 25, 37, 49):
    t = (f - 1) / 48.0 * math.tau
    _reset()
    if b_spine:
        b_spine.rotation_euler = Euler((0.02 + math.sin(t) * 0.025, 0.0, math.sin(t) * 0.025))
    if b_chest:
        b_chest.rotation_euler = Euler((0.02 + math.sin(t * 2) * 0.02, 0.0, -math.sin(t) * 0.03))
    if b_head:
        b_head.rotation_euler = Euler((0.03 + math.sin(t * 2) * 0.06, 0.0, math.cos(t) * 0.07))
    if b_uarm_l:
        b_uarm_l.rotation_euler = Euler((0.12 * best_x_sign, 0.0, 0.28 * best_z_sign))
    if b_uarm_r:
        b_uarm_r.rotation_euler = Euler(((0.38 + math.sin(t) * 0.16) * best_x_sign, 0.0, -0.22 * best_z_sign))
    if b_farm_l:
        b_farm_l.rotation_euler = Euler((0.24 * best_x_sign, 0.0, 0.0))
    if b_farm_r:
        b_farm_r.rotation_euler = Euler(((0.72 + math.sin(t) * 0.22) * best_x_sign, 0.0, 0.0))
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

rig.location = BARTENDER_POS.copy()
bpy.context.scene.frame_set(15)
bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_PATH))

scene = bpy.context.scene
orig_cam = scene.camera
orig_res = (scene.render.resolution_x, scene.render.resolution_y)
cam_data = bpy.data.cameras.new("Temp_GroldCam2")
cam_data.lens = 48.0
cam_obj = bpy.data.objects.new("Temp_GroldCam2", cam_data)
scene.collection.objects.link(cam_obj)
cam_obj.location = Vector((-0.5, 2.05, 1.52))
cam_obj.rotation_euler = (Vector((-0.5, 4.15, 1.48)) - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
scene.camera = cam_obj
scene.render.resolution_x = 960
scene.render.resolution_y = 720
scene.render.filepath = str(RENDERS_DIR / "grold_bartender_closeup.png")
bpy.ops.render.render(write_still=True)
if orig_cam:
    scene.camera = orig_cam
    scene.render.resolution_x = orig_res[0]
    scene.render.resolution_y = orig_res[1]
bpy.data.objects.remove(cam_obj, do_unlink=True)
bpy.data.cameras.remove(cam_data)

RESULT = {
    "best_z_sign": best_z_sign,
    "best_x_sign": best_x_sign,
    "best_abs_x": round(best_abs_x, 3),
    "out_size_bytes": OUT_GLB.stat().st_size,
}
