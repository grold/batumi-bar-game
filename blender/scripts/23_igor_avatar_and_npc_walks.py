"""Build photo-accurate Igor avatar (NPC_Regular -> npc_regular.glb) from assets/igor_reference.jpg
textures, AND add smooth Walk animation clips to Mikhail 'grold' (npc_bartender.glb),
Alexey (npc_buddy.glb), and Lena (npc_jukebox.glb) so all 5 NPCs roam naturally around the bar!
"""

from __future__ import annotations

import math
from pathlib import Path

import bpy
from mathutils import Euler, Vector

TEX_DIR = WORKSPACE / "assets" / "textures"
MODELS_DIR = WORKSPACE / "game" / "public" / "models"
RENDERS_DIR = BLENDER_DIR / "renders"
BLEND_PATH = BLENDER_DIR / "bar_game.blend"

def _make_img_mat(name, img_path, roughness=0.65, spec=0.25):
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

def _make_solid_mat(name, rgba, roughness=0.72, spec=0.18):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = spec
    return mat

def _export_col(col, arm_obj, out_path):
    orig_loc = arm_obj.location.copy()
    orig_rot = arm_obj.rotation_euler.copy()
    arm_obj.animation_data.action = None
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = Euler((0.0, 0.0, 0.0))
        pb.location = Vector((0.0, 0.0, 0.0))
    arm_obj.location = Vector((0.0, 0.0, 0.0))
    arm_obj.rotation_euler = Euler((0.0, 0.0, 0.0))
    bpy.context.view_layer.update()

    bpy.ops.object.select_all(action="DESELECT")
    for o in col.objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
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
    arm_obj.location = orig_loc
    arm_obj.rotation_euler = orig_rot
    bpy.context.view_layer.update()

def _add_walk_to_std_arm(arm_obj):
    if arm_obj.animation_data is None:
        arm_obj.animation_data_create()
    old_t = next((t for t in arm_obj.animation_data.nla_tracks if t.name == "Walk"), None)
    if old_t:
        arm_obj.animation_data.nla_tracks.remove(old_t)
    aname = f"{arm_obj.name}_Walk"
    old_a = bpy.data.actions.get(aname)
    if old_a:
        bpy.data.actions.remove(old_a)
    act = bpy.data.actions.new(aname)
    arm_obj.animation_data.action = act
    pbs = arm_obj.pose.bones

    def rst():
        for pb in pbs:
            pb.rotation_mode = "XYZ"
            pb.rotation_euler = Euler((0.0, 0.0, 0.0))
            pb.location = Vector((0.0, 0.0, 0.0))

    def pr(n, rx=0.0, ry=0.0, rz=0.0):
        pb = pbs.get(n)
        if pb:
            pb.rotation_euler = Euler((rx, ry, rz))

    length = 28
    for f in range(1, length + 1, 3):
        t = (f - 1) / (length - 1)
        ph = t * math.tau
        s, c = math.sin(ph), math.cos(ph)
        rst()
        pr("Thigh.L", rx=-0.42 * s)
        pr("Shin.L", rx=-max(0.0, 0.45 * s + 0.14 * max(0.0, -c)))
        pr("Foot.L", rx=0.14 * s)
        pr("Thigh.R", rx=0.42 * s)
        pr("Shin.R", rx=-max(0.0, -0.45 * s + 0.14 * max(0.0, c)))
        pr("Foot.R", rx=-0.14 * s)
        pr("UpperArm.L", rx=0.38 * s, ry=0.04)
        pr("LowerArm.L", rx=-0.22 - 0.14 * max(0.0, -s))
        pr("UpperArm.R", rx=-0.38 * s, ry=-0.04)
        pr("LowerArm.R", rx=-0.22 - 0.14 * max(0.0, s))
        pr("Hips", rz=0.07 * s, ry=0.03 * c)
        pr("Chest", rx=-0.04, rz=-0.09 * s)
        pr("Head", rx=0.03, rz=0.04 * s)
        if "Hips" in pbs:
            pbs["Hips"].location = Vector((0.0, 0.0, 0.022 * abs(c) - 0.011))
        for pb in pbs:
            pb.keyframe_insert(data_path="rotation_euler", frame=f)
            if pb.name == "Hips":
                pb.keyframe_insert(data_path="location", frame=f)

    track = arm_obj.animation_data.nla_tracks.new()
    track.name = "Walk"
    strip = track.strips.new("Walk", 1, act)
    strip.action_frame_start = 1
    strip.action_frame_end = length
    strip.name = "Walk"
    arm_obj.animation_data.action = None
    rst()

# 1. Build Igor avatar inside NPC_Regular by cloning PlayerAvatar cleanly
reg_col = bpy.data.collections.get("NPC_Regular")
p_col = bpy.data.collections.get("PlayerAvatar")
if not reg_col or not p_col:
    raise RuntimeError("Missing NPC_Regular or PlayerAvatar")

old_dima = bpy.data.objects.get("Dima_Armature")
igor_pos = old_dima.location.copy() if old_dima else Vector((-2.2, 1.32, 0.0))
igor_rot = old_dima.rotation_euler.copy() if old_dima else Euler((0.0, 0.0, 0.0))

for obj in list(reg_col.objects):
    bpy.data.objects.remove(obj, do_unlink=True)

# Duplicate PlayerAvatar objects (skipping hood collar, drawstrings, and graphic overlay plane)
skip_suffixes = ("HoodCollar", "Drawstring_L", "Drawstring_R", "TorsoFront")
orig_to_copy = {}
for src in p_col.objects:
    if any(src.name.endswith(sfx) for sfx in skip_suffixes):
        continue
    cp = src.copy()
    if src.data:
        cp.data = src.data.copy()
    new_name = src.name.replace("Player_", "Igor_")
    cp.name = new_name
    reg_col.objects.link(cp)
    orig_to_copy[src] = cp

# Reparent cloned meshes + Armature modifiers to Igor_Armature
igor_arm = orig_to_copy[bpy.data.objects["Player_Armature"]]
igor_arm.name = "Igor_Armature"
igor_arm.location = igor_pos.copy()
igor_arm.rotation_euler = igor_rot.copy()
# Make Igor's animation data independent
igor_arm.animation_data_clear()
igor_arm.animation_data_create()

for src, cp in orig_to_copy.items():
    if cp == igor_arm:
        continue
    if src.parent in orig_to_copy:
        cp.parent = orig_to_copy[src.parent]
    for mod in cp.modifiers:
        if mod.type == "ARMATURE":
            mod.object = igor_arm

# Build Igor materials (photo face, fair skin, dark brown hair, black tee, slim black jeans, olive sneakers)
mat_face = _make_img_mat("Mat_IgorFace", TEX_DIR / "face_igor.png", roughness=0.60, spec=0.28)
mat_skin = _make_img_mat("Mat_IgorSkin", TEX_DIR / "skin_igor.png", roughness=0.62, spec=0.26)
mat_hair = _make_img_mat("Mat_IgorHair", TEX_DIR / "igor_hair_strands.png", roughness=0.72, spec=0.20)
mat_tee = _make_solid_mat("Mat_IgorBlackTee", (0.045, 0.048, 0.055, 1.0), roughness=0.82, spec=0.14)
mat_jeans = _make_img_mat("Mat_IgorBlackJeans", TEX_DIR / "denim_black_igor.png", roughness=0.86, spec=0.10)
mat_shoe = _make_solid_mat("Mat_IgorOliveShoe", (0.14, 0.19, 0.11, 1.0), roughness=0.68, spec=0.22)
mat_sole = _make_solid_mat("Mat_IgorSole", (0.08, 0.085, 0.09, 1.0), roughness=0.78, spec=0.18)

def _set_mat(obj_name, mat):
    o = bpy.data.objects.get(obj_name)
    if o and o.type == "MESH":
        o.data.materials.clear()
        o.data.materials.append(mat)

_set_mat("Igor_Head", mat_face)
_set_mat("Igor_Ear_L", mat_skin)
_set_mat("Igor_Ear_R", mat_skin)
_set_mat("Igor_Neck", mat_skin)
_set_mat("Igor_Hand_L", mat_skin)
_set_mat("Igor_Thumb_L", mat_skin)
_set_mat("Igor_Hand_R", mat_skin)
_set_mat("Igor_Thumb_R", mat_skin)
_set_mat("Igor_HairCap", mat_hair)
_set_mat("Igor_Torso", mat_tee)
_set_mat("Igor_Deltoid_L", mat_tee)
_set_mat("Igor_Deltoid_R", mat_tee)
_set_mat("Igor_Pelvis", mat_jeans)
_set_mat("Igor_Leg_L", mat_jeans)
_set_mat("Igor_Leg_R", mat_jeans)
_set_mat("Igor_Shoe_L", mat_shoe)
_set_mat("Igor_Shoe_R", mat_shoe)
_set_mat("Igor_Sole_L", mat_sole)
_set_mat("Igor_Sole_R", mat_sole)

# Short-sleeve t-shirt effect on Igor_Arm_L/R: upper 36% black tee sleeve, lower 64% bare skin!
for side in ("L", "R"):
    arm_mesh = bpy.data.objects.get(f"Igor_Arm_{side}")
    if arm_mesh and arm_mesh.type == "MESH":
        arm_mesh.data.materials.clear()
        arm_mesh.data.materials.append(mat_tee)   # slot 0: black short sleeve
        arm_mesh.data.materials.append(mat_skin)  # slot 1: bare forearm skin
        zs = [v.co.z for v in arm_mesh.data.vertices]
        z_cut = min(zs) + (max(zs) - min(zs)) * 0.62
        for poly in arm_mesh.data.polygons:
            zc = sum(arm_mesh.data.vertices[vi].co.z for vi in poly.vertices) / len(poly.vertices)
            poly.material_index = 0 if zc >= z_cut else 1

# Lift Igor's HairCap slightly so it shows his natural short slightly receding forehead from the photo
hc = bpy.data.objects.get("Igor_HairCap")
if hc:
    for v in hc.data.vertices:
        v.co.z += 0.018
        if v.co.y < -0.02:
            v.co.z += 0.016  # expose forehead cleanly above face_igor.png eyebrows
    hc.data.update()

# Build Idle, Talk, and Walk on Igor_Armature
pbs_i = igor_arm.pose.bones
def _push_igor(clip_name, length, eval_fn):
    act = bpy.data.actions.new(f"Igor_{clip_name}")
    igor_arm.animation_data.action = act
    for f in range(1, length + 1, 3):
        t = (f - 1) / (length - 1)
        for pb in pbs_i:
            pb.rotation_mode = "XYZ"
            pb.rotation_euler = Euler((0.0, 0.0, 0.0))
            pb.location = Vector((0.0, 0.0, 0.0))
        eval_fn(t)
        for pb in pbs_i:
            pb.keyframe_insert(data_path="rotation_euler", frame=f)
            if pb.name == "Hips":
                pb.keyframe_insert(data_path="location", frame=f)
    tr = igor_arm.animation_data.nla_tracks.new()
    tr.name = clip_name
    st = tr.strips.new(clip_name, 1, act)
    st.action_frame_start = 1
    st.action_frame_end = length
    st.name = clip_name
    igor_arm.animation_data.action = None

def _ig_idle(t):
    ph = t * math.tau
    br = math.sin(ph)
    pbs_i["Spine"].rotation_euler = Euler((-0.015 + 0.015 * br, 0.0, 0.02 * math.sin(ph * 0.5)))
    pbs_i["Chest"].rotation_euler = Euler((0.018 * br, 0.0, -0.02 * math.sin(ph)))
    pbs_i["Head"].rotation_euler = Euler((0.02 * math.sin(ph + 0.6), 0.0, 0.06 * math.sin(ph * 0.5)))
    pbs_i["UpperArm.L"].rotation_euler = Euler((-0.03, 0.05, 0.0))
    pbs_i["UpperArm.R"].rotation_euler = Euler((-0.03, -0.05, 0.0))
    pbs_i["LowerArm.L"].rotation_euler = Euler((-0.18, 0.0, 0.0))
    pbs_i["LowerArm.R"].rotation_euler = Euler((-0.18, 0.0, 0.0))

def _ig_talk(t):
    ph = t * math.tau
    s = math.sin(ph)
    pbs_i["Chest"].rotation_euler = Euler((0.02, 0.0, 0.06 * s))
    pbs_i["Head"].rotation_euler = Euler((0.06 * math.sin(ph * 2), 0.0, 0.08 * math.cos(ph)))
    pbs_i["UpperArm.L"].rotation_euler = Euler((-0.34 - 0.16 * s, 0.12, 0.08))
    pbs_i["LowerArm.L"].rotation_euler = Euler((-0.65 - 0.22 * s, 0.0, 0.0))
    pbs_i["UpperArm.R"].rotation_euler = Euler((-0.12, -0.05, 0.0))
    pbs_i["LowerArm.R"].rotation_euler = Euler((-0.24, 0.0, 0.0))

_push_igor("Idle", 49, _ig_idle)
_push_igor("Talk", 43, _ig_talk)
_add_walk_to_std_arm(igor_arm)

# Export npc_regular.glb (Igor!)
_export_col(reg_col, igor_arm, MODELS_DIR / "npc_regular.glb")

# 2. Add Walk to Alexey (Max_Armature) and Lena (Lena_Armature) and re-export
for cname, aname, fname in (
    ("NPC_Buddy", "Max_Armature", "npc_buddy.glb"),
    ("NPC_Jukebox", "Lena_Armature", "npc_jukebox.glb"),
):
    c = bpy.data.collections.get(cname)
    a = bpy.data.objects.get(aname)
    if c and a:
        _add_walk_to_std_arm(a)
        _export_col(c, a, MODELS_DIR / fname)

# 3. Add Walk to Mikhail 'grold' (Grold_Armature, Rigify DEF-* bones!) and re-export npc_bartender.glb
g_col = bpy.data.collections.get("NPC_Bartender")
g_arm = bpy.data.objects.get("Grold_Armature")
if g_col and g_arm:
    old_t = next((t for t in g_arm.animation_data.nla_tracks if t.name == "Walk"), None)
    if old_t:
        g_arm.animation_data.nla_tracks.remove(old_t)
    old_a = bpy.data.actions.get("Grold_Walk")
    if old_a:
        bpy.data.actions.remove(old_a)
    act = bpy.data.actions.new("Grold_Walk")
    g_arm.animation_data.action = act
    gp = g_arm.pose.bones
    # Keep exact arm tuck signs from step 20 (best_z_sign=-1.0, best_x_sign=1.0)
    length = 28
    for f in range(1, length + 1, 3):
        t = (f - 1) / (length - 1)
        ph = t * math.tau
        s, c = math.sin(ph), math.cos(ph)
        for pb in gp:
            pb.rotation_mode = "XYZ"
            pb.rotation_euler = Euler((0.0, 0.0, 0.0))
        if "DEF-thigh.L" in gp: gp["DEF-thigh.L"].rotation_euler = Euler((0.36 * s, 0.0, 0.0))
        if "DEF-thigh.R" in gp: gp["DEF-thigh.R"].rotation_euler = Euler((-0.36 * s, 0.0, 0.0))
        if "DEF-shin.L" in gp: gp["DEF-shin.L"].rotation_euler = Euler((-max(0.0, 0.35 * s), 0.0, 0.0))
        if "DEF-shin.R" in gp: gp["DEF-shin.R"].rotation_euler = Euler((-max(0.0, -0.35 * s), 0.0, 0.0))
        if "DEF-upper_arm.L" in gp: gp["DEF-upper_arm.L"].rotation_euler = Euler((0.28 * s, 0.0, -0.30))
        if "DEF-upper_arm.R" in gp: gp["DEF-upper_arm.R"].rotation_euler = Euler((-0.28 * s, 0.0, 0.30))
        if "DEF-forearm.L" in gp: gp["DEF-forearm.L"].rotation_euler = Euler((0.22, 0.0, 0.0))
        if "DEF-forearm.R" in gp: gp["DEF-forearm.R"].rotation_euler = Euler((0.22, 0.0, 0.0))
        if "DEF-spine.002" in gp: gp["DEF-spine.002"].rotation_euler = Euler((0.02, 0.0, -0.06 * s))
        if "DEF-spine.006" in gp: gp["DEF-spine.006"].rotation_euler = Euler((0.02, 0.0, 0.05 * s))
        for pb in gp:
            if pb.name.startswith("DEF-"):
                pb.keyframe_insert(data_path="rotation_euler", frame=f)
    tr = g_arm.animation_data.nla_tracks.new()
    tr.name = "Walk"
    st = tr.strips.new("Walk", 1, act)
    st.action_frame_start = 1
    st.action_frame_end = length
    st.name = "Walk"
    g_arm.animation_data.action = None
    _export_col(g_col, g_arm, MODELS_DIR / "npc_bartender.glb")

# 4. Render Igor closeup + save bar_game.blend!
scene = bpy.context.scene
orig_cam = scene.camera
orig_res = (scene.render.resolution_x, scene.render.resolution_y)
cam_data = bpy.data.cameras.new("Temp_IgorCam")
cam_data.lens = 46.0
cam_obj = bpy.data.objects.new("Temp_IgorCam", cam_data)
scene.collection.objects.link(cam_obj)
p = igor_arm.location
cam_obj.location = Vector((p.x + 0.15, p.y - 1.75, 1.50))
cam_obj.rotation_euler = (Vector((p.x, p.y, 1.46)) - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
scene.camera = cam_obj
scene.render.resolution_x = 960
scene.render.resolution_y = 720
scene.render.filepath = str(RENDERS_DIR / "igor_closeup.png")
bpy.ops.render.render(write_still=True)

if orig_cam:
    scene.camera = orig_cam
    scene.render.resolution_x = orig_res[0]
    scene.render.resolution_y = orig_res[1]
bpy.data.objects.remove(cam_obj, do_unlink=True)
bpy.data.cameras.remove(cam_data)
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_PATH))

RESULT = {
    "igor_tracks": [t.name for t in igor_arm.animation_data.nla_tracks],
    "igor_glb_bytes": (MODELS_DIR / "npc_regular.glb").stat().st_size,
    "grold_glb_bytes": (MODELS_DIR / "npc_bartender.glb").stat().st_size,
    "buddy_glb_bytes": (MODELS_DIR / "npc_buddy.glb").stat().st_size,
    "jukebox_glb_bytes": (MODELS_DIR / "npc_jukebox.glb").stat().st_size,
}
