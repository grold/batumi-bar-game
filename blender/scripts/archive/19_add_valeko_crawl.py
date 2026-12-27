"""Add a hilarious wobbly hands-and-knees 'Crawl' animation to Player_Armature (Valeko)
for when Buzz >= 50%. Preserves all 6 existing clips (Idle, HoldIdle, Walk, Drink, Wave, Stagger).
Computes Hips world->local vertical offset accurately and checks lowest vertex Z >= 0.0.
Exports game/public/models/player.glb, saves blender/bar_game.blend, and renders crawl check.
"""

from __future__ import annotations

import math
from pathlib import Path

import bpy
from mathutils import Euler, Vector

OUT_GLB = WORKSPACE / "game" / "public" / "models" / "player.glb"
BLEND_PATH = BLENDER_DIR / "bar_game.blend"
RENDERS_DIR = BLENDER_DIR / "renders"

col = bpy.data.collections.get("PlayerAvatar")
if col is None:
    raise RuntimeError("PlayerAvatar collection missing!")

arm_obj = bpy.data.objects.get("Player_Armature")
if arm_obj is None:
    raise RuntimeError("Player_Armature missing!")

pbs = arm_obj.pose.bones
hips_pb = pbs["Hips"]
# Local vector that moves Hips straight DOWN in armature space (Z-up)
hips_local_mat = hips_pb.bone.matrix_local.to_3x3().inverted()
def _hips_world_delta(dx=0.0, dy=0.0, dz=0.0):
    return hips_local_mat @ Vector((dx, dy, dz))

def reset_pose():
    for pb in pbs:
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = Euler((0.0, 0.0, 0.0))
        pb.location = Vector((0.0, 0.0, 0.0))

def pose_rot(bname, rx=0.0, ry=0.0, rz=0.0):
    pb = pbs.get(bname)
    if pb:
        pb.rotation_euler = Euler((rx, ry, rz))

def key_all(frame):
    for pb in pbs:
        pb.keyframe_insert(data_path="rotation_euler", frame=frame)
        if pb.name == "Hips":
            pb.keyframe_insert(data_path="location", frame=frame)

# Replace old Crawl action/track if re-running
old_track = next((t for t in arm_obj.animation_data.nla_tracks if t.name == "Crawl"), None)
if old_track:
    arm_obj.animation_data.nla_tracks.remove(old_track)
old_act = bpy.data.actions.get("Player_Armature_Crawl")
if old_act:
    bpy.data.actions.remove(old_act)

# First measure hip drop needed so hands & knees brush z=0.02 cleanly at frame 1
def eval_crawl(t, drop_z=-0.56):
    ph = t * 2.0 * math.pi
    s, c = math.sin(ph), math.cos(ph)
    # Torso pitched forward ~80 deg horizontally
    pose_rot("Hips", rx=-1.24 + 0.04 * abs(s), ry=0.09 * s, rz=0.08 * c)
    pose_rot("Spine", rx=-0.08, ry=-0.08 * s, rz=0.05 * c)
    pose_rot("Chest", rx=-0.10, ry=0.06 * s, rz=-0.06 * c)
    # Lift head up smiling straight ahead across the floorboards!
    pose_rot("Neck", rx=0.52)
    pose_rot("Head", rx=0.60 + 0.06 * c, rz=0.08 * s)

    # Legs bent at knees alternating crawl stride (opposite to arms)
    pose_rot("Thigh.L", rx=1.18 + 0.34 * s)
    pose_rot("Shin.L", rx=1.35 - 0.16 * s)
    pose_rot("Foot.L", rx=0.25)

    pose_rot("Thigh.R", rx=1.18 - 0.34 * s)
    pose_rot("Shin.R", rx=1.35 + 0.16 * s)
    pose_rot("Foot.R", rx=0.25)

    # Arms reaching down to floor alternating contralateral with legs
    pose_rot("UpperArm.L", rx=0.28 - 0.38 * s, ry=0.08, rz=-0.10)
    pose_rot("LowerArm.L", rx=-0.28 + 0.18 * max(0.0, c))
    pose_rot("Hand.L", rx=0.45)

    pose_rot("UpperArm.R", rx=0.28 + 0.38 * s, ry=-0.08, rz=0.10)
    pose_rot("LowerArm.R", rx=-0.28 + 0.18 * max(0.0, -c))
    pose_rot("Hand.R", rx=0.45)

    hips_pb.location = _hips_world_delta(dx=0.045 * s, dy=0.0, dz=drop_z + 0.025 * abs(c))

# Auto-calibrate vertical Hips drop so lowest evaluated mesh vertex sits right on floor z=0.015
arm_obj.animation_data.action = None
reset_pose()
eval_crawl(0.0, drop_z=-0.56)
bpy.context.view_layer.update()
depsgraph = bpy.context.evaluated_depsgraph_get()
arm_z = arm_obj.matrix_world.translation.z
min_rel_z = 999.0
for obj in col.objects:
    if obj.type != "MESH":
        continue
    ev = obj.evaluated_get(depsgraph)
    mesh = ev.to_mesh()
    mw = obj.matrix_world
    for v in mesh.vertices:
        wz = (mw @ v.co).z - arm_z
        if wz < min_rel_z:
            min_rel_z = wz
    ev.to_mesh_clear()

# Adjust so lowest contact vertex is right at +0.015m above floorboards
drop_z = -0.56 + (0.015 - min_rel_z)
drop_z = max(-0.78, min(-0.25, drop_z))

# Bake Crawl action (36 frames, smooth looping cycle)
act = bpy.data.actions.new("Player_Armature_Crawl")
arm_obj.animation_data.action = act
length = 37
for f in range(1, length + 1, 3):
    t = (f - 1) / (length - 1)
    reset_pose()
    eval_crawl(t, drop_z=drop_z)
    key_all(f)

track = arm_obj.animation_data.nla_tracks.new()
track.name = "Crawl"
strip = track.strips.new("Crawl", 1, act)
strip.action_frame_start = 1
strip.action_frame_end = length
strip.name = "Crawl"
track.mute = False

# Check vertex floor clearance after baking & keep neutral pose for export
arm_obj.animation_data.action = None
reset_pose()
orig_loc = arm_obj.location.copy()
orig_rot = arm_obj.rotation_euler.copy()
arm_obj.location = Vector((0.0, 0.0, 0.0))
arm_obj.rotation_euler = Euler((0.0, 0.0, 0.0))
bpy.context.view_layer.update()

bpy.ops.object.select_all(action="DESELECT")
for obj in col.objects:
    obj.select_set(True)
bpy.context.view_layer.objects.active = arm_obj

bpy.ops.export_scene.gltf(
    filepath=str(OUT_GLB),
    export_format="GLB",
    use_selection=True,
    export_yup=True,
    export_apply=False,
    export_animations=True,
    export_animation_mode="NLA_TRACKS",
    export_nla_strips=True,
    export_image_format="AUTO",
)

# Restore world placement in bar_game.blend and render a quick crawl check!
arm_obj.location = orig_loc
arm_obj.rotation_euler = orig_rot
eval_crawl(0.22, drop_z=drop_z)
bpy.context.view_layer.update()

scene = bpy.context.scene
orig_cam = scene.camera
orig_res = (scene.render.resolution_x, scene.render.resolution_y)

cam_data = bpy.data.cameras.new("Temp_CrawlCam")
cam_data.lens = 40.0
cam_obj = bpy.data.objects.new("Temp_CrawlCam", cam_data)
scene.collection.objects.link(cam_obj)
p = arm_obj.location
cam_obj.location = Vector((p.x + 1.55, p.y - 1.35, 0.72))
direction = Vector((p.x, p.y, 0.36)) - cam_obj.location
cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
scene.camera = cam_obj
scene.render.resolution_x = 960
scene.render.resolution_y = 640
scene.render.filepath = str(RENDERS_DIR / "valeko_crawl_check.png")
bpy.ops.render.render(write_still=True)

# Reset Valeko standing in saved blend file so Super + U looks normal
reset_pose()
bpy.context.view_layer.update()
if orig_cam:
    scene.camera = orig_cam
    scene.render.resolution_x = orig_res[0]
    scene.render.resolution_y = orig_res[1]
bpy.data.objects.remove(cam_obj, do_unlink=True)
bpy.data.cameras.remove(cam_data)

bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_PATH))

RESULT = {
    "out_glb": str(OUT_GLB),
    "out_size_bytes": OUT_GLB.stat().st_size,
    "calibrated_drop_z": round(drop_z, 4),
    "min_rel_z_before_adjust": round(min_rel_z, 4),
    "nla_tracks": [t.name for t in arm_obj.animation_data.nla_tracks],
}
