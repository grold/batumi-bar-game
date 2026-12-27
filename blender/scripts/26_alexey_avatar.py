"""Build photo-accurate Alexey avatar inside NPC_Buddy -> game/public/models/npc_buddy.glb.

Clones sculpted PlayerAvatar meshes & rig cleanly (keeping grey hoodie collar & white
drawstrings!), applies Alexey's photo face, warm skin, dark-brown swept hair, heather-grey
orange-print hoodie visible inside open digital-camo fishing jacket & matching camo cargo
pants, dark navy sneakers with white soles, and Idle/Talk/Walk animations.
"""

from __future__ import annotations

import math
import bpy
from mathutils import Euler, Vector

TEX_DIR = WORKSPACE / "assets" / "textures"
MODELS_DIR = WORKSPACE / "game" / "public" / "models"
RENDERS_DIR = BLENDER_DIR / "renders"
BLEND_PATH = BLENDER_DIR / "bar_game.blend"

def _make_img_mat(name, img_path, roughness=0.68, spec=0.22):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = spec
    tex = nt.nodes.new("ShaderNodeTexImage")
    img = bpy.data.images.load(str(img_path), check_existing=False)
    img.pack()
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat

def _make_solid_mat(name, rgba, roughness=0.72, spec=0.20):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = spec
    return mat

buddy_col = bpy.data.collections.get("NPC_Buddy")
p_col = bpy.data.collections.get("PlayerAvatar")
if not buddy_col or not p_col:
    raise RuntimeError("Missing NPC_Buddy or PlayerAvatar")

old_max = bpy.data.objects.get("Max_Armature")
alex_pos = old_max.location.copy() if old_max else Vector((-4.4, -1.8, 0.0))
alex_rot = old_max.rotation_euler.copy() if old_max else Euler((0.0, 0.0, 0.0))

for obj in list(buddy_col.objects):
    bpy.data.objects.remove(obj, do_unlink=True)

# Clone ALL PlayerAvatar parts (keep HoodCollar, Drawstring_L/R, AND TorsoFront for the hoodie-under-camo!)
orig_to_copy = {}
for src in p_col.objects:
    cp = src.copy()
    if src.data:
        cp.data = src.data.copy()
    cp.name = src.name.replace("Player_", "Alexey_")
    buddy_col.objects.link(cp)
    orig_to_copy[src] = cp

alex_arm = orig_to_copy[bpy.data.objects["Player_Armature"]]
alex_arm.name = "Alexey_Armature"
alex_arm.location = alex_pos.copy()
alex_arm.rotation_euler = alex_rot.copy()
alex_arm.animation_data_clear()
alex_arm.animation_data_create()

for src, cp in orig_to_copy.items():
    if cp == alex_arm:
        continue
    if src.parent in orig_to_copy:
        cp.parent = orig_to_copy[src.parent]
    for mod in cp.modifiers:
        if mod.type == "ARMATURE":
            mod.object = alex_arm

# Materials
mat_face = _make_img_mat("Mat_AlexeyFace", TEX_DIR / "face_alexey.png", roughness=0.60, spec=0.26)
mat_skin = _make_img_mat("Mat_AlexeySkin", TEX_DIR / "skin_alexey.png", roughness=0.62, spec=0.25)
mat_hair = _make_img_mat("Mat_AlexeyHair", TEX_DIR / "alexey_hair_strands.png", roughness=0.72, spec=0.22)
mat_camo = _make_img_mat("Mat_AlexeyCamo", TEX_DIR / "camo_alexey.png", roughness=0.82, spec=0.14)
mat_hood_front = _make_img_mat("Mat_AlexeyHoodFront", TEX_DIR / "hoodie_alexey.png", roughness=0.84, spec=0.12)
mat_hood_grey = _make_solid_mat("Mat_AlexeyHoodGrey", (0.31, 0.32, 0.34, 1.0), roughness=0.86, spec=0.10)
mat_string = _make_solid_mat("Mat_AlexeyString", (0.86, 0.87, 0.89, 1.0), roughness=0.82, spec=0.12)
mat_shoe = _make_solid_mat("Mat_AlexeyNavyShoe", (0.07, 0.09, 0.13, 1.0), roughness=0.66, spec=0.24)
mat_sole = _make_solid_mat("Mat_AlexeySole", (0.12, 0.13, 0.15, 1.0), roughness=0.78, spec=0.18)

def _set_mat(name, mat):
    o = bpy.data.objects.get(name)
    if o and o.type == "MESH":
        o.data.materials.clear()
        o.data.materials.append(mat)

_set_mat("Alexey_Head", mat_face)
_set_mat("Alexey_Ear_L", mat_skin)
_set_mat("Alexey_Ear_R", mat_skin)
_set_mat("Alexey_Neck", mat_skin)
_set_mat("Alexey_Hand_L", mat_skin)
_set_mat("Alexey_Thumb_L", mat_skin)
_set_mat("Alexey_Hand_R", mat_skin)
_set_mat("Alexey_Thumb_R", mat_skin)
_set_mat("Alexey_HairCap", mat_hair)
_set_mat("Alexey_HoodCollar", mat_hood_grey)
_set_mat("Alexey_Drawstring_L", mat_string)
_set_mat("Alexey_Drawstring_R", mat_string)
_set_mat("Alexey_Torso", mat_camo)
_set_mat("Alexey_TorsoFront", mat_hood_front)
_set_mat("Alexey_Deltoid_L", mat_camo)
_set_mat("Alexey_Deltoid_R", mat_camo)
_set_mat("Alexey_Arm_L", mat_camo)
_set_mat("Alexey_Arm_R", mat_camo)
_set_mat("Alexey_Pelvis", mat_camo)
_set_mat("Alexey_Leg_L", mat_camo)
_set_mat("Alexey_Leg_R", mat_camo)
_set_mat("Alexey_Shoe_L", mat_shoe)
_set_mat("Alexey_Shoe_R", mat_shoe)
_set_mat("Alexey_Sole_L", mat_sole)
_set_mat("Alexey_Sole_R", mat_sole)

# Scale UVs on camo jacket/pants meshes so the digital camo blocks read crisp and proportional
for nm in ("Alexey_Torso", "Alexey_Arm_L", "Alexey_Arm_R", "Alexey_Deltoid_L", "Alexey_Deltoid_R", "Alexey_Pelvis", "Alexey_Leg_L", "Alexey_Leg_R"):
    o = bpy.data.objects.get(nm)
    if o and o.type == "MESH" and o.data.uv_layers:
        uvl = o.data.uv_layers.active
        for d in uvl.data:
            d.uv.x *= 2.2
            d.uv.y *= 2.2

# Adjust HairCap slightly higher & neater so Alexey's eyebrows/forehead show cleanly
hc = bpy.data.objects.get("Alexey_HairCap")
if hc:
    for v in hc.data.vertices:
        if v.co.y < -0.015:
            v.co.z += 0.018
    hc.data.update()

# Bake Idle, Talk, and Walk animations
pbs = alex_arm.pose.bones
def _push(clip_name, length, eval_fn):
    act = bpy.data.actions.new(f"Alexey_{clip_name}")
    alex_arm.animation_data.action = act
    for f in range(1, length + 1, 3):
        t = (f - 1) / (length - 1)
        for pb in pbs:
            pb.rotation_mode = "XYZ"
            pb.rotation_euler = Euler((0.0, 0.0, 0.0))
            pb.location = Vector((0.0, 0.0, 0.0))
        eval_fn(t)
        for pb in pbs:
            pb.keyframe_insert(data_path="rotation_euler", frame=f)
            if pb.name == "Hips":
                pb.keyframe_insert(data_path="location", frame=f)
    tr = alex_arm.animation_data.nla_tracks.new()
    tr.name = clip_name
    st = tr.strips.new(clip_name, 1, act)
    st.action_frame_start = 1
    st.action_frame_end = length
    st.name = clip_name
    alex_arm.animation_data.action = None

def _idle(t):
    ph = t * math.tau
    br = math.sin(ph)
    pbs["Spine"].rotation_euler = Euler((-0.015 + 0.015 * br, 0.0, 0.02 * math.sin(ph * 0.5)))
    pbs["Chest"].rotation_euler = Euler((0.018 * br, 0.0, -0.02 * math.sin(ph)))
    pbs["Head"].rotation_euler = Euler((0.02 * math.sin(ph + 0.4), 0.0, 0.055 * math.sin(ph * 0.5)))
    pbs["UpperArm.L"].rotation_euler = Euler((-0.03, 0.05, 0.0))
    pbs["UpperArm.R"].rotation_euler = Euler((-0.03, -0.05, 0.0))
    pbs["LowerArm.L"].rotation_euler = Euler((-0.18, 0.0, 0.0))
    pbs["LowerArm.R"].rotation_euler = Euler((-0.18, 0.0, 0.0))

def _talk(t):
    ph = t * math.tau
    s = math.sin(ph)
    pbs["Chest"].rotation_euler = Euler((0.02, 0.0, -0.06 * s))
    pbs["Head"].rotation_euler = Euler((0.06 * math.sin(ph * 2), 0.0, 0.07 * math.cos(ph)))
    pbs["UpperArm.R"].rotation_euler = Euler((-0.36 - 0.16 * s, -0.10, -0.06))
    pbs["LowerArm.R"].rotation_euler = Euler((-0.62 - 0.22 * s, 0.0, 0.0))
    pbs["UpperArm.L"].rotation_euler = Euler((-0.12, 0.05, 0.0))
    pbs["LowerArm.L"].rotation_euler = Euler((-0.24, 0.0, 0.0))

def _walk(t):
    ph = t * math.tau
    s, c = math.sin(ph), math.cos(ph)
    pbs["Thigh.L"].rotation_euler = Euler((-0.42 * s, 0.0, 0.0))
    pbs["Shin.L"].rotation_euler = Euler((max(0.0, 0.45 * s + 0.14 * max(0.0, -c)), 0.0, 0.0))
    pbs["Foot.L"].rotation_euler = Euler((-0.14 * s, 0.0, 0.0))
    pbs["Thigh.R"].rotation_euler = Euler((0.42 * s, 0.0, 0.0))
    pbs["Shin.R"].rotation_euler = Euler((max(0.0, -0.45 * s + 0.14 * max(0.0, c)), 0.0, 0.0))
    pbs["Foot.R"].rotation_euler = Euler((0.14 * s, 0.0, 0.0))
    pbs["UpperArm.L"].rotation_euler = Euler((0.38 * s, 0.04, 0.0))
    pbs["LowerArm.L"].rotation_euler = Euler((-0.22 - 0.14 * max(0.0, -s), 0.0, 0.0))
    pbs["UpperArm.R"].rotation_euler = Euler((-0.38 * s, -0.04, 0.0))
    pbs["LowerArm.R"].rotation_euler = Euler((-0.22 - 0.14 * max(0.0, s), 0.0, 0.0))
    pbs["Hips"].rotation_euler = Euler((0.0, 0.03 * c, 0.07 * s))
    pbs["Chest"].rotation_euler = Euler((-0.04, 0.0, -0.09 * s))
    pbs["Head"].rotation_euler = Euler((0.03, 0.0, 0.04 * s))
    pbs["Hips"].location = Vector((0.0, 0.0, 0.022 * abs(c) - 0.011))

_push("Idle", 49, _idle)
_push("Talk", 43, _talk)
_push("Walk", 28, _walk)

# Export npc_buddy.glb centered at (0,0,0) facing -Y (Three.js +Z)
alex_arm.animation_data.action = None
for pb in pbs:
    pb.rotation_euler = Euler((0.0, 0.0, 0.0))
    pb.location = Vector((0.0, 0.0, 0.0))
orig_loc = alex_arm.location.copy()
orig_rot = alex_arm.rotation_euler.copy()
alex_arm.location = Vector((0.0, 0.0, 0.0))
alex_arm.rotation_euler = Euler((0.0, 0.0, 0.0))
bpy.context.view_layer.update()

bpy.ops.object.select_all(action="DESELECT")
for o in buddy_col.objects:
    o.select_set(True)
bpy.context.view_layer.objects.active = alex_arm
bpy.ops.export_scene.gltf(
    filepath=str(MODELS_DIR / "npc_buddy.glb"),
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

# Place back at Booth #2 & render closeup facing Alexey!
alex_arm.location = orig_loc
alex_arm.rotation_euler = orig_rot
bpy.context.view_layer.update()

# Compute true forward direction in world space (where face points)
fwd = alex_arm.matrix_world.to_3x3() @ Vector((0.0, -1.0, 0.0))
scene = bpy.context.scene
orig_cam = scene.camera
orig_res = (scene.render.resolution_x, scene.render.resolution_y)
cd = bpy.data.cameras.new("Temp_AlexeyCam")
cd.lens = 45.0
co = bpy.data.objects.new("Temp_AlexeyCam", cd)
scene.collection.objects.link(co)
target = alex_arm.location + Vector((0.0, 0.0, 1.44))
co.location = target + fwd * 1.80 + Vector((0.0, 0.0, 0.06))
co.rotation_euler = (target - co.location).to_track_quat("-Z", "Y").to_euler()
scene.camera = co
scene.render.resolution_x = 960
scene.render.resolution_y = 720
scene.render.filepath = str(RENDERS_DIR / "alexey_closeup.png")
bpy.ops.render.render(write_still=True)

if orig_cam:
    scene.camera = orig_cam
    scene.render.resolution_x = orig_res[0]
    scene.render.resolution_y = orig_res[1]
bpy.data.objects.remove(co, do_unlink=True)
bpy.data.cameras.remove(cd)
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_PATH))

RESULT = {
    "out_size_bytes": (MODELS_DIR / "npc_buddy.glb").stat().st_size,
    "tracks": [t.name for t in alex_arm.animation_data.nla_tracks],
    "pos": [round(v, 3) for v in alex_arm.location],
}
