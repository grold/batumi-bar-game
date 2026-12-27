"""Fix Valeko's 'Crawl' animation: reach arms straight down onto floorboards (+1.55 rx),
bend knees cleanly on top of wood floor (measure lowest evaluated vertex across all phases
using bpy.context.evaluated_depsgraph_get + proper shin/knee clearance), smooth neck lift.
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
if not col or not arm_obj:
    raise RuntimeError("PlayerAvatar / Player_Armature missing!")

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

def eval_crawl(t, drop_z=-0.34):
    ph = t * 2.0 * math.pi
    s, c = math.sin(ph), math.cos(ph)
    # Torso pitched ~72 deg forward toward -Y (front)
    pose_rot("Hips", rx=-1.26 + 0.04 * abs(s), ry=0.07 * s, rz=0.07 * c)
    pose_rot("Spine", rx=-0.06, ry=-0.06 * s, rz=0.04 * c)
    pose_rot("Chest", rx=-0.08, ry=0.05 * s, rz=-0.05 * c)
    # Lift head comfortably looking ahead without collapsing into hood
    pose_rot("Neck", rx=0.38)
    pose_rot("Head", rx=0.46 + 0.05 * c, rz=0.07 * s)

    # Legs: cancel Hips pitch (-1.26) -> Thigh rx=+1.22 points straight down to knees on floor!
    pose_rot("Thigh.L", rx=1.22 + 0.30 * s)
    pose_rot("Shin.L", rx=1.42 - 0.14 * s)  # bends straight back horizontal behind knee
    pose_rot("Foot.L", rx=0.45)

    pose_rot("Thigh.R", rx=1.22 - 0.30 * s)
    pose_rot("Shin.R", rx=1.42 + 0.14 * s)
    pose_rot("Foot.R", rx=0.45)

    # Arms: cancel Hips+Spine+Chest pitch (-1.40) -> +1.55 reaches straight down/slightly forward!
    pose_rot("UpperArm.L", rx=1.55 - 0.34 * s, ry=0.06, rz=-0.08)
    pose_rot("LowerArm.L", rx=0.14 + 0.16 * max(0.0, c))
    pose_rot("Hand.L", rx=-0.55)

    pose_rot("UpperArm.R", rx=1.55 + 0.34 * s, ry=-0.06, rz=0.08)
    pose_rot("LowerArm.R", rx=0.14 + 0.16 * max(0.0, -c))
    pose_rot("Hand.R", rx=-0.55)

    hips_pb.location = _hips_world_delta(dx=0.04 * s, dy=0.0, dz=drop_z + 0.02 * abs(c))

# Measure true lowest world Z across ALL crawl phases (use mesh vertices transformed by arm_obj+bone? No, evaluated depsgraph!)
arm_obj.animation_data.action = None
min_z_all = 999.0
test_drop = -0.36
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

# Shift so lowest knee/hand/toe vertex kisses floor at +0.015m above wood planks
drop_z = test_drop + (0.015 - min_z_all)
drop_z = max(-0.62, min(-0.18, drop_z))

# Bake Crawl action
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

# Check final post-adjust min Z at t=0.22
arm_obj.animation_data.action = None
reset_pose()
eval_crawl(0.22, drop_z=drop_z)
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
final_min_z = 999.0
arm_z = arm_obj.matrix_world.translation.z
for obj in col.objects:
    if obj.type != "MESH":
        continue
    ev = obj.evaluated_get(dg)
    m = ev.to_mesh()
    mw = ev.matrix_world
    for v in m.vertices:
        wz = (mw @ v.co).z - arm_z
        if wz < final_min_z:
            final_min_z = wz
    ev.to_mesh_clear()

# Render crawl side-3/4 check!
scene = bpy.context.scene
orig_cam = scene.camera
orig_res = (scene.render.resolution_x, scene.render.resolution_y)
cam_data = bpy.data.cameras.new("Temp_CrawlCam2")
cam_data.lens = 38.0
cam_obj = bpy.data.objects.new("Temp_CrawlCam2", cam_data)
scene.collection.objects.link(cam_obj)
p = arm_obj.location
cam_obj.location = Vector((p.x + 1.85, p.y - 1.15, 0.72))
cam_obj.rotation_euler = (Vector((p.x, p.y, 0.34)) - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
scene.camera = cam_obj
scene.render.resolution_x = 960
scene.render.resolution_y = 640
scene.render.filepath = str(RENDERS_DIR / "valeko_crawl_check.png")
bpy.ops.render.render(write_still=True)

# Export player.glb cleanly at origin with neutral pose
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
    "final_min_z_at_t022": round(final_min_z, 4),
    "out_size_bytes": OUT_GLB.stat().st_size,
    "nla_tracks": [t.name for t in arm_obj.animation_data.nla_tracks],
}
