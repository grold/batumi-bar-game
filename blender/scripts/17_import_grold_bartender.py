"""Import Mikhail aka 'grold' (avatar_casual.glb) as the bartender NPC in bar_game.blend.

Leaves the external avatars showcase directory strictly untouched (read-only import;
override source path with AVATAR_CASUAL_GLB env var if needed).
Centers rig at origin for export, aligns facing to -Y (Three.js +Z), downscales >1024px
imported images for fast web loading, adds Idle & Talk animations, updates live Super + U
viewport, exports game/public/models/npc_bartender.glb, and renders verification shots.
"""

from __future__ import annotations

import math
import os
from pathlib import Path

import bpy
from mathutils import Euler, Vector

SRC_GLB = Path(
    os.environ.get(
        "AVATAR_CASUAL_GLB",
        WORKSPACE.parent / "2026-12-27-blender" / "avatars" / "exports" / "avatar_casual.glb",
    )
).expanduser()
if not SRC_GLB.is_file():
    raise FileNotFoundError(
        f"Source avatar GLB not found: {SRC_GLB}. Set AVATAR_CASUAL_GLB to the path of avatar_casual.glb."
    )
OUT_GLB = WORKSPACE / "game" / "public" / "models" / "npc_bartender.glb"
BLEND_PATH = BLENDER_DIR / "bar_game.blend"
RENDERS_DIR = BLENDER_DIR / "renders"
RENDERS_DIR.mkdir(parents=True, exist_ok=True)

BARTENDER_POS = Vector((-0.5, 4.15, 0.0))

# 1. Remove old placeholder Viktor objects inside NPC_Bartender
col = bpy.data.collections.get("NPC_Bartender")
if col is None:
    col = bpy.data.collections.new("NPC_Bartender")
    bpy.context.scene.collection.children.link(col)

for obj in list(col.objects):
    data = obj.data
    bpy.data.objects.remove(obj, do_unlink=True)
    if data and data.users == 0:
        try:
            if isinstance(data, bpy.types.Mesh):
                bpy.data.meshes.remove(data)
            elif isinstance(data, bpy.types.Armature):
                bpy.data.armatures.remove(data)
        except Exception:
            pass

# Track existing objects/images before import
before_objs = set(bpy.data.objects)
before_imgs = set(bpy.data.images)

# 2. Import avatar_casual.glb (read-only)
bpy.ops.import_scene.gltf(filepath=str(SRC_GLB))
new_objs = [o for o in bpy.data.objects if o not in before_objs]
new_imgs = [img for img in bpy.data.images if img not in before_imgs]

# Move imported objects into NPC_Bartender collection
for obj in new_objs:
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)

# Find the armature
rig = next((o for o in new_objs if o.type == "ARMATURE"), None)
if rig is None:
    raise RuntimeError("No armature found in avatar_casual.glb!")
rig.name = "Grold_Armature"

# Check which way the face/nose points before placing
head_meshes = [o for o in new_objs if o.type == "MESH" and ("head" in o.name.lower() or "eye" in o.name.lower())]
# Compute mean Y of eye meshes relative to rig origin in world space
eye_ys = []
for hm in head_meshes:
    if "eye" in hm.name.lower() and "brow" not in hm.name.lower() and "lash" not in hm.name.lower():
        mw = hm.matrix_world
        pts = [mw @ Vector(corner) for corner in hm.bound_box]
        eye_ys.append(sum(p.y for p in pts) / len(pts))
rig_y = rig.matrix_world.translation.y
eye_y_rel = (sum(eye_ys) / len(eye_ys) - rig_y) if eye_ys else 0.0

# Clear showcase offset (-0.52, 0, 0) and apply clean scale=1 at origin
rig.location = Vector((0.0, 0.0, 0.0))
# If eyes are on +Y side, rotate Z by pi so character faces -Y (Three.js +Z)
needs_flip = eye_y_rel > 0.0
rig.rotation_mode = "XYZ"
rig.rotation_euler = Euler((0.0, 0.0, math.pi if needs_flip else 0.0), "XYZ")
bpy.context.view_layer.update()

# 3. Downscale >1024px newly imported images (in-memory copy only, never touches source files!)
# Use JPEG-safe / PNG scaled images packed into blend/GLB for fast external loading
resized_info = []
for img in new_imgs:
    w, h = img.size[0], img.size[1]
    max_dim = max(w, h)
    if max_dim > 1024:
        scale = 1024.0 / max_dim
        nw = max(64, int(round(w * scale)))
        nh = max(64, int(round(h * scale)))
        img.scale(nw, nh)
        resized_info.append(f"{img.name}: {w}x{h}->{nw}x{nh}")
    # Ensure packed
    if not img.packed_file:
        try:
            img.pack()
        except Exception:
            pass

# 4. Also check if any material uses Principled BSDF with overly strong roughness/normal or missing bump
# Keep avatar materials faithful to original; slightly tone down skin specular for warm pub lights
for obj in new_objs:
    if obj.type != "MESH":
        continue
    for slot in obj.material_slots:
        mat = slot.material
        if not mat or not mat.use_nodes:
            continue
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf and "skin" in mat.name.lower() or (bsdf and "head" in mat.name.lower()):
            if "Specular IOR Level" in bsdf.inputs:
                bsdf.inputs["Specular IOR Level"].default_value = 0.35

# 5. Build clean Idle and Talk actions directly on rig pose bones (rotation_quaternion)
def _find_bone(*names):
    for n in names:
        if n in rig.pose.bones:
            return rig.pose.bones[n]
    return None

b_chest = _find_bone("DEF-spine.002", "DEF-spine.001")
b_spine = _find_bone("DEF-spine.001", "DEF-spine")
b_neck = _find_bone("DEF-spine.004", "DEF-spine.005")
b_head = _find_bone("DEF-spine.006", "DEF-spine.005")
b_uarm_l = _find_bone("DEF-upper_arm.L")
b_uarm_r = _find_bone("DEF-upper_arm.R")
b_farm_l = _find_bone("DEF-forearm.L")
b_farm_r = _find_bone("DEF-forearm.R")

all_anim_bones = [b for b in [b_spine, b_chest, b_neck, b_head, b_uarm_l, b_uarm_r, b_farm_l, b_farm_r] if b]
for b in rig.pose.bones:
    b.rotation_mode = "XYZ"
    b.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
    b.location = Vector((0.0, 0.0, 0.0))

def _clear_pose():
    for b in all_anim_bones:
        b.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")

def _key(frame):
    for b in all_anim_bones:
        b.keyframe_insert(data_path="rotation_euler", frame=frame)

if rig.animation_data is None:
    rig.animation_data_create()

# Clear any old NLA strips
for tr in list(rig.animation_data.nla_tracks):
    rig.animation_data.nla_tracks.remove(tr)

# Idle action (60 frames, subtle breathing + calm bartender posture + slight head sway)
act_idle = bpy.data.actions.new(name="Grold_Idle")
rig.animation_data.action = act_idle
for f in (1, 16, 31, 46, 61):
    t = (f - 1) / 60.0 * math.tau
    _clear_pose()
    if b_spine:
        b_spine.rotation_euler = Euler((math.sin(t) * 0.025, 0.0, math.sin(t * 0.5) * 0.02))
    if b_chest:
        b_chest.rotation_euler = Euler((math.sin(t) * 0.03, 0.0, math.cos(t * 0.5) * 0.025))
    if b_head:
        b_head.rotation_euler = Euler((math.sin(t - 0.5) * 0.035, 0.0, math.sin(t * 0.5 + 0.3) * 0.06))
    if b_uarm_l:
        b_uarm_l.rotation_euler = Euler((0.06 + math.sin(t) * 0.02, 0.0, -0.04))
    if b_uarm_r:
        b_uarm_r.rotation_euler = Euler((0.06 - math.sin(t) * 0.02, 0.0, 0.04))
    if b_farm_l:
        b_farm_l.rotation_euler = Euler((-0.18 + math.sin(t) * 0.03, 0.0, 0.0))
    if b_farm_r:
        b_farm_r.rotation_euler = Euler((-0.18 - math.sin(t) * 0.03, 0.0, 0.0))
    _key(f)

# Talk action (48 frames, welcoming bartender nod & right-hand gesture)
act_talk = bpy.data.actions.new(name="Grold_Talk")
rig.animation_data.action = act_talk
for f in (1, 13, 25, 37, 49):
    t = (f - 1) / 48.0 * math.tau
    _clear_pose()
    if b_spine:
        b_spine.rotation_euler = Euler((0.03 + math.sin(t) * 0.03, 0.0, math.sin(t) * 0.035))
    if b_chest:
        b_chest.rotation_euler = Euler((0.03 + math.sin(t * 2) * 0.025, 0.0, -math.sin(t) * 0.04))
    if b_head:
        b_head.rotation_euler = Euler((0.04 + math.sin(t * 2) * 0.075, 0.0, math.cos(t) * 0.08))
    if b_uarm_l:
        b_uarm_l.rotation_euler = Euler((0.18 + math.sin(t) * 0.08, 0.0, -0.06))
    if b_uarm_r:
        b_uarm_r.rotation_euler = Euler((0.36 + math.sin(t) * 0.16, 0.0, 0.10))
    if b_farm_l:
        b_farm_l.rotation_euler = Euler((-0.34 - math.sin(t) * 0.12, 0.0, 0.0))
    if b_farm_r:
        b_farm_r.rotation_euler = Euler((-0.62 - math.sin(t) * 0.22, 0.0, 0.0))
    _key(f)

# Push to NLA tracks named EXACTLY "Idle" and "Talk" (glTF exports strip names!)
rig.animation_data.action = None
for act, clip_name, end_f in ((act_idle, "Idle", 61), (act_talk, "Talk", 49)):
    track = rig.animation_data.nla_tracks.new()
    track.name = clip_name
    strip = track.strips.new(clip_name, 1, act)
    strip.action_frame_start = 1
    strip.action_frame_end = end_f
    strip.name = clip_name
    track.mute = False

# Reset frame to 1 and place rig at (0,0,0) for export
bpy.context.scene.frame_set(1)
_clear_pose()
bpy.context.view_layer.update()

# 6. Export npc_bartender.glb centered at (0,0,0) facing -Y (Three.js +Z)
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

# 7. Now place Mikhail 'grold' at his actual bartender spot behind the bar in bar_game.blend!
rig.location = BARTENDER_POS.copy()
bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_PATH))

# 8. Render verification close-up + bar overview
scene = bpy.context.scene
orig_cam = scene.camera
orig_res = (scene.render.resolution_x, scene.render.resolution_y)

# Temporary closeup camera looking directly at Mikhail 'grold' behind the bar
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

# Restore overview camera and render overview
if orig_cam:
    scene.camera = orig_cam
    scene.render.resolution_x = orig_res[0]
    scene.render.resolution_y = orig_res[1]
    scene.render.filepath = str(RENDERS_DIR / "bar_overview_grold.png")
    bpy.ops.render.render(write_still=True)

bpy.data.objects.remove(cam_obj, do_unlink=True)
bpy.data.cameras.remove(cam_data)

RESULT = {
    "out_glb": str(OUT_GLB),
    "out_size_bytes": OUT_GLB.stat().st_size,
    "rig_name": rig.name,
    "mesh_count": sum(1 for o in col.objects if o.type == "MESH"),
    "eye_y_rel": round(eye_y_rel, 4),
    "flipped_180": needs_flip,
    "resized_images": resized_info,
    "nla_tracks": [t.name for t in rig.animation_data.nla_tracks],
    "bartender_pos": [round(v, 3) for v in rig.location],
}
