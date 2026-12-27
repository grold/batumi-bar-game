"""Add snappy right-cross 'Punch' animation to Player_Armature (Valeko), keeping all
7 existing clips (Idle, HoldIdle, Walk, Drink, Wave, Stagger, Crawl) intact.
Exports game/public/models/player.glb and saves blender/bar_game.blend.
"""

from __future__ import annotations

import math
import bpy
from mathutils import Euler, Vector

OUT_GLB = WORKSPACE / "game" / "public" / "models" / "player.glb"
BLEND_PATH = BLENDER_DIR / "bar_game.blend"

col = bpy.data.collections.get("PlayerAvatar")
arm_obj = bpy.data.objects.get("Player_Armature")
if not col or not arm_obj:
    raise RuntimeError("Missing PlayerAvatar / Player_Armature")

pbs = arm_obj.pose.bones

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

old_track = next((t for t in arm_obj.animation_data.nla_tracks if t.name == "Punch"), None)
if old_track:
    arm_obj.animation_data.nla_tracks.remove(old_track)
old_act = bpy.data.actions.get("Player_Armature_Punch")
if old_act:
    bpy.data.actions.remove(old_act)

# Evaluate in armature space (-Y forward, +Z up; remember +rx pitches torso forward!)
def _ss(a, b, x):
    t = max(0.0, min(1.0, (x - a) / max(1e-5, b - a)))
    return t * t * (3.0 - 2.0 * t)

def eval_punch(t):
    # 0.00 -> 0.28: wind-up back (twist right shoulder back)
    # 0.28 -> 0.50: explosive right-cross whip straight forward (-Y)!
    # 0.50 -> 0.62: hold extension impact frame
    # 0.62 -> 1.00: crisp snap return to guard
    if t < 0.28:
        w = _ss(0.0, 0.28, t)
        twist = -0.38 * w     # pull R shoulder back
        fwd = -0.06 * w
        arm_r = 0.25 * w      # cock back
        elbow_r = -1.35 * w
        guard_l = -0.55 * w
    elif t < 0.50:
        p = _ss(0.28, 0.50, t)
        twist = -0.38 + 0.90 * p   # whip torso into punch!
        fwd = -0.06 + 0.28 * p
        arm_r = 0.25 - 1.72 * p    # shoot fist straight forward (-Y)!
        elbow_r = -1.35 + 1.25 * p # straighten arm at impact
        guard_l = -0.55 - 0.15 * p
    elif t < 0.62:
        twist = 0.52
        fwd = 0.22
        arm_r = -1.47
        elbow_r = -0.10
        guard_l = -0.70
    else:
        r = 1.0 - _ss(0.62, 1.0, t)
        twist = 0.52 * r
        fwd = 0.22 * r
        arm_r = -1.47 * r
        elbow_r = -0.10 * r
        guard_l = -0.70 * r

    pose_rot("Hips", rx=fwd * 0.4, rz=twist * 0.45)
    pose_rot("Spine", rx=fwd * 0.5, rz=twist * 0.55)
    pose_rot("Chest", rx=fwd * 0.5, rz=twist * 0.70)
    pose_rot("Head", rx=-fwd * 0.35, rz=-twist * 0.95)  # eyes locked on target!

    # Right punching arm (-X swings straight forward toward -Y)
    pose_rot("UpperArm.R", rx=arm_r, ry=-0.06, rz=0.10 * max(0.0, twist))
    pose_rot("LowerArm.R", rx=elbow_r)
    # Left guard arm bent up protecting chin
    pose_rot("UpperArm.L", rx=guard_l, ry=0.18, rz=-0.15)
    pose_rot("LowerArm.L", rx=-1.15 * abs(guard_l))
    # Slight athletic lunge stance
    pose_rot("Thigh.L", rx=-0.18 * max(0.0, fwd * 4.0))
    pose_rot("Thigh.R", rx=0.16 * max(0.0, fwd * 4.0))
    pose_rot("Shin.L", rx=0.16 * max(0.0, fwd * 4.0))

act = bpy.data.actions.new("Player_Armature_Punch")
arm_obj.animation_data.action = act
length = 17  # crisp ~0.53s at 30fps
for f in range(1, length + 1, 2):
    t = (f - 1) / (length - 1)
    reset_pose()
    eval_punch(t)
    key_all(f)

track = arm_obj.animation_data.nla_tracks.new()
track.name = "Punch"
strip = track.strips.new("Punch", 1, act)
strip.action_frame_start = 1
strip.action_frame_end = length
strip.name = "Punch"
track.mute = False

# Export player.glb at origin, neutral pose
orig_loc = arm_obj.location.copy()
orig_rot = arm_obj.rotation_euler.copy()
arm_obj.animation_data.action = None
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
bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_PATH))

RESULT = {
    "out_size_bytes": OUT_GLB.stat().st_size,
    "nla_tracks": [t.name for t in arm_obj.animation_data.nla_tracks],
}
