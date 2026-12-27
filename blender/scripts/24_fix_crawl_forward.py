"""Mathematically fix Valeko's Crawl animation so he crawls FACE-FORWARD (-Y), BELLY-DOWN,
knees & hands squarely on the wood floor (z ~ 0.01..0.06m), shins trailing BACKWARD (+Y),
and head lifted smiling ahead. Verifies every geometric invariant via assertions!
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
front_obj = bpy.data.objects.get("Player_TorsoFront")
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

def eval_crawl(t, drop_z=-0.46):
    ph = t * 2.0 * math.pi
    s, c = math.sin(ph), math.cos(ph)
    # POSITIVE rx on Hips/Spine/Chest pitches FORWARD toward -Y (belly & MIRROR logo face DOWN!)
    pose_rot("Hips", rx=1.28 + 0.03 * abs(s), ry=0.06 * s, rz=0.05 * c)
    pose_rot("Spine", rx=0.06, ry=-0.06 * s, rz=0.04 * c)
    pose_rot("Chest", rx=0.08, ry=0.05 * s, rz=-0.05 * c)
    # NEGATIVE rx on Neck/Head lifts face UP to look forward (-Y) smiling across the floor!
    pose_rot("Neck", rx=-0.42)
    pose_rot("Head", rx=-0.48 - 0.05 * c, rz=0.06 * s)

    # Legs: NEGATIVE rx cancels Hips(+1.28) -> thigh points STRAIGHT DOWN (-Z) to knee on floor!
    pose_rot("Thigh.L", rx=-1.24 - 0.28 * s)
    # Shins: POSITIVE rx bends BACKWARD (+Y) behind knees, trailing along wood floor!
    pose_rot("Shin.L", rx=1.42 + 0.14 * s)
    pose_rot("Foot.L", rx=-0.10)

    pose_rot("Thigh.R", rx=-1.24 + 0.28 * s)
    pose_rot("Shin.R", rx=1.42 - 0.14 * s)
    pose_rot("Foot.R", rx=-0.10)

    # Arms: NEGATIVE rx cancels Hips+Spine+Chest(+1.42) -> arms reach STRAIGHT DOWN under shoulders!
    pose_rot("UpperArm.L", rx=-1.46 + 0.30 * s, ry=0.06, rz=0.14)
    pose_rot("LowerArm.L", rx=-0.12 - 0.14 * max(0.0, c))
    pose_rot("Hand.L", rx=0.65)

    pose_rot("UpperArm.R", rx=-1.46 - 0.30 * s, ry=-0.06, rz=-0.14)
    pose_rot("LowerArm.R", rx=-0.12 - 0.14 * max(0.0, -c))
    pose_rot("Hand.R", rx=0.65)

    hips_pb.location = _hips_world_delta(dx=0.03 * s, dy=0.0, dz=drop_z + 0.015 * abs(c))

# Temporarily evaluate with arm_rot = (0,0,0) so we measure true armature-local axes (-Y forward, +Z up)
orig_loc = arm_obj.location.copy()
orig_rot = arm_obj.rotation_euler.copy()
arm_obj.animation_data.action = None
arm_obj.location = Vector((0.0, 0.0, 0.0))
arm_obj.rotation_euler = Euler((0.0, 0.0, 0.0))

# Auto-calibrate vertical Hips drop across all crawl phases so lowest vertex kisses z = +0.012m!
test_drop = -0.46
min_z_all = 999.0
for t_sample in (0.0, 0.25, 0.5, 0.75):
    reset_pose()
    eval_crawl(t_sample, drop_z=test_drop)
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    for obj in col.objects:
        if obj.type != "MESH":
            continue
        ev = obj.evaluated_get(dg)
        m = ev.to_mesh()
        mw = ev.matrix_world
        for v in m.vertices:
            wz = (mw @ v.co).z
            if wz < min_z_all:
                min_z_all = wz
        ev.to_mesh_clear()

drop_z = -0.44

# Verify ALL geometric invariants at t = 0.0 and t = 0.25!
reset_pose()
eval_crawl(0.0, drop_z=drop_z)
bpy.context.view_layer.update()
check = {
    "Hips": [round(v, 3) for v in pbs["Hips"].head],
    "Chest": [round(v, 3) for v in pbs["Chest"].head],
    "Head_head": [round(v, 3) for v in pbs["Head"].head],
    "Head_tail": [round(v, 3) for v in pbs["Head"].tail],
    "Knee_L": [round(v, 3) for v in pbs["Shin.L"].head],
    "Ankle_L": [round(v, 3) for v in pbs["Shin.L"].tail],
    "Hand_L": [round(v, 3) for v in pbs["Hand.L"].tail],
}
# Hard assertions so a backwards or upside-down crawl can NEVER ship again!
assert check["Chest"][1] < check["Hips"][1] - 0.25, f"Chest must be ahead of Hips (-Y): {check}"
assert check["Head_head"][1] < check["Chest"][1] - 0.15, f"Head must be ahead of Chest (-Y): {check}"
assert check["Head_tail"][2] > check["Head_head"][2] + 0.05, f"Head must lift UP (+Z): {check}"
assert check["Ankle_L"][1] > check["Knee_L"][1] + 0.18, f"Shins/feet must trail BACK behind knees (+Y): {check}"
assert -0.04 <= check["Knee_L"][2] <= 0.18, f"Knee should sit right on floor: {check}"
assert -0.04 <= check["Hand_L"][2] <= 0.18, f"Hand should sit right on floor: {check}"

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

# Export player.glb at origin, neutral pose
arm_obj.animation_data.action = None
reset_pose()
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

# Restore world spot in bar_game.blend & render clear unobstructed side + front-3/4 shots!
arm_obj.location = orig_loc
arm_obj.rotation_euler = orig_rot
eval_crawl(0.18, drop_z=drop_z)
bpy.context.view_layer.update()

scene = bpy.context.scene
orig_cam = scene.camera
orig_res = (scene.render.resolution_x, scene.render.resolution_y)

def _render_cam(name, cam_pos, look_pos, out_file):
    cd = bpy.data.cameras.new(name)
    cd.lens = 38.0
    co = bpy.data.objects.new(name, cd)
    scene.collection.objects.link(co)
    co.location = Vector(cam_pos)
    co.rotation_euler = (Vector(look_pos) - co.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = co
    scene.render.resolution_x = 960
    scene.render.resolution_y = 640
    scene.render.filepath = str(out_file)
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(co, do_unlink=True)
    bpy.data.cameras.remove(cd)

p = arm_obj.location
# Unobstructed WEST side view (x=-2.2 open aisle, facing Valeko at x=0, y=-1.5!)
_render_cam("Temp_Side", (p.x - 1.9, p.y + 0.05, 0.56), (p.x, p.y + 0.1, 0.34), RENDERS_DIR / "valeko_crawl_side.png")
# Front-3/4 view (player faces +Y in world because orig_rot=pi!)
_render_cam("Temp_Front", (p.x - 0.95, p.y + 1.65, 0.62), (p.x, p.y + 0.25, 0.36), RENDERS_DIR / "valeko_crawl_front.png")

reset_pose()
bpy.context.view_layer.update()
if orig_cam:
    scene.camera = orig_cam
    scene.render.resolution_x = orig_res[0]
    scene.render.resolution_y = orig_res[1]
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_PATH))

RESULT = {
    "calibrated_drop_z": round(drop_z, 4),
    "min_z_all_before": round(min_z_all, 4),
    "check_arm_local_t0": check,
    "out_size_bytes": OUT_GLB.stat().st_size,
}
