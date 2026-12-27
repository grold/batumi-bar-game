"""Flip Shin.L/R and Foot.L/R sign on Valeko's Crawl animation so shins trail BACKWARD
instead of tucking forward toward his hands. Re-calibrate floor height and verify in render!
"""

from __future__ import annotations

import math
import bpy
from mathutils import Euler, Vector

OUT_GLB = WORKSPACE / "game" / "public" / "models" / "player.glb"
BLEND_PATH = BLENDER_DIR / "bar_game.blend"
RENDERS_DIR = BLENDER_DIR / "renders"

col = bpy.data.collections.get("PlayerAvatar")
arm_obj = bpy.data.objects.get("Player_Armature")
pbs = arm_obj.pose.bones
hips_pb = pbs["Hips"]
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

old_track = next((t for t in arm_obj.animation_data.nla_tracks if t.name == "Crawl"), None)
if old_track:
    arm_obj.animation_data.nla_tracks.remove(old_track)
old_act = bpy.data.actions.get("Player_Armature_Crawl")
if old_act:
    bpy.data.actions.remove(old_act)

def eval_crawl(t, drop_z=-0.42):
    ph = t * 2.0 * math.pi
    s, c = math.sin(ph), math.cos(ph)
    # Torso pitched forward horizontally (~74 deg)
    pose_rot("Hips", rx=-1.26 + 0.03 * abs(s), ry=0.06 * s, rz=0.06 * c)
    pose_rot("Spine", rx=-0.06, ry=-0.06 * s, rz=0.04 * c)
    pose_rot("Chest", rx=-0.08, ry=0.05 * s, rz=-0.05 * c)
    # Comfortable head lift looking forward across floorboards
    pose_rot("Neck", rx=0.38)
    pose_rot("Head", rx=0.44 + 0.05 * c, rz=0.06 * s)

    # Legs: Thigh straight down; SHIN NEGATIVE bends BACKWARD behind knees!
    pose_rot("Thigh.L", rx=1.22 + 0.30 * s)
    pose_rot("Shin.L", rx=-1.48 + 0.14 * s)
    pose_rot("Foot.L", rx=-0.35)

    pose_rot("Thigh.R", rx=1.22 - 0.30 * s)
    pose_rot("Shin.R", rx=-1.48 - 0.14 * s)
    pose_rot("Foot.R", rx=-0.35)

    # Arms reaching down underneath shoulders, alternating contralateral
    pose_rot("UpperArm.L", rx=1.42 - 0.32 * s, ry=0.06, rz=-0.08)
    pose_rot("LowerArm.L", rx=-0.12 + 0.16 * max(0.0, c))
    pose_rot("Hand.L", rx=-0.50)

    pose_rot("UpperArm.R", rx=1.42 + 0.32 * s, ry=-0.06, rz=0.08)
    pose_rot("LowerArm.R", rx=-0.12 + 0.16 * max(0.0, -c))
    pose_rot("Hand.R", rx=-0.50)

    hips_pb.location = _hips_world_delta(dx=0.035 * s, dy=0.0, dz=drop_z + 0.018 * abs(c))

# Measure true lowest Z across all crawl phases
arm_obj.animation_data.action = None
min_z_all = 999.0
test_drop = -0.42
for t_sample in (0.0, 0.25, 0.5, 0.75):
    reset_pose()
    eval_crawl(t_sample, drop_z=test_drop)
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    arm_z = arm_obj.matrix_world.translation.z
    for obj in col.objects:
        if obj.type != "MESH":
            continue
        ev = obj.evaluated_get(dg)
        m = ev.to_mesh()
        mw = ev.matrix_world
        for v in m.vertices:
            wz = (mw @ v.co).z - arm_z
            if wz < min_z_all:
                min_z_all = wz
        ev.to_mesh_clear()

# Put knees/hands squarely kissing wood floor at z=+0.010m
drop_z = max(-0.62, min(-0.22, test_drop + (0.010 - min_z_all)))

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

# Render wide side-3/4 check showing head, arms, knees, shins, and feet!
arm_obj.animation_data.action = None
reset_pose()
eval_crawl(0.22, drop_z=drop_z)
bpy.context.view_layer.update()

scene = bpy.context.scene
orig_cam = scene.camera
orig_res = (scene.render.resolution_x, scene.render.resolution_y)
cam_data = bpy.data.cameras.new("Temp_CrawlCam3")
cam_data.lens = 35.0
cam_obj = bpy.data.objects.new("Temp_CrawlCam3", cam_data)
scene.collection.objects.link(cam_obj)
p = arm_obj.location
cam_obj.location = Vector((p.x + 2.25, p.y - 0.85, 0.72))
cam_obj.rotation_euler = (Vector((p.x, p.y + 0.15, 0.36)) - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
scene.camera = cam_obj
scene.render.resolution_x = 960
scene.render.resolution_y = 640
scene.render.filepath = str(RENDERS_DIR / "valeko_crawl_check.png")
bpy.ops.render.render(write_still=True)

# Export player.glb at origin
orig_loc = arm_obj.location.copy()
orig_rot = arm_obj.rotation_euler.copy()
reset_pose()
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

arm_obj.location = orig_loc
arm_obj.rotation_euler = orig_rot
reset_pose()
if orig_cam:
    scene.camera = orig_cam
    scene.render.resolution_x = orig_res[0]
    scene.render.resolution_y = orig_res[1]
bpy.data.objects.remove(cam_obj, do_unlink=True)
bpy.data.cameras.remove(cam_data)
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_PATH))

RESULT = {
    "min_z_all_before": round(min_z_all, 4),
    "calibrated_drop_z": round(drop_z, 4),
    "out_size_bytes": OUT_GLB.stat().st_size,
}
