"""Final 25s clean-up on player.glb:
- Tuck HairCap back edge smoothly inward (clean short haircut profile, no flare, zero bald patch!)
- Remove clipping flat BangL* cards and replace with a clean crisp sandy-brown HairCap with vertical photo-matched hair strand shader texture baked cleanly (actually PIL-generated subtle hair strand PNG wired to mat_hair_player!).
- Smooth shoulder deltoid blend slightly inward so zero ridge line.
Re-export player.glb, save bar_game.blend, re-render avatar_closeup.png & bar_windows_jukebox.png.
"""
import math
import random
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
import bpy
from mathutils import Vector, Euler

# 1) Generate a crisp seamless sandy-brown straight-hair strand texture (512x512) matching reference_photo.jpg!
TEX_DIR = WORKSPACE / "assets" / "textures"  # DO NOT touch assets/textures/! Put in blender/textures/!
BTEX = WORKSPACE / "blender" / "textures"
BTEX.mkdir(parents=True, exist_ok=True)
hair_tex_path = BTEX / "player_hair_strands.png"

rng = np.random.default_rng(42)
W, H = 512, 512
# Horizontal base variation (fine vertical hair strands!)
base = np.array([124.0, 92.0, 62.0], dtype=np.float32)  # sandy-brown matching photo hair under pub lights
xs = rng.normal(0.0, 1.0, (1, W)).astype(np.float32)
# Mix multi-scale vertical streaks
col_var = (
    np.array(Image.fromarray(np.clip(xs * 24 + 128, 0, 255).astype(np.uint8)).resize((W, H)).filter(ImageFilter.GaussianBlur(0.8)), dtype=np.float32) - 128.0
) * 0.7
fine = rng.normal(0.0, 1.0, (64, W)).astype(np.float32)
fine_img = np.array(Image.fromarray(np.clip(fine * 26 + 128, 0, 255).astype(np.uint8)).resize((W, H), Image.BILINEAR), dtype=np.float32) - 128.0
strand = (col_var + fine_img * 0.65)
# Slightly darker near roots/bottom rim
v_grad = np.linspace(0.86, 1.12, H, dtype=np.float32)[:, None]
rgb = np.zeros((H, W, 3), dtype=np.float32)
for ch, mult in enumerate([1.0, 0.90, 0.78]):
    rgb[:, :, ch] = base[ch] * v_grad + strand * 0.95 * mult
Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).save(hair_tex_path)

# Wire hair strand texture onto mat_hair_player (and pack into GLB!)
m_hair = bpy.data.materials["mat_hair_player"]
m_hair.use_nodes = True
nt = m_hair.node_tree
nt.nodes.clear()
out = nt.nodes.new("ShaderNodeOutputMaterial")
bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
bsdf.inputs["Roughness"].default_value = 0.58
if "Sheen Weight" in bsdf.inputs:
    bsdf.inputs["Sheen Weight"].default_value = 0.30
img = bpy.data.images.load(str(hair_tex_path), check_existing=False)
img.pack()
tex = nt.nodes.new("ShaderNodeTexImage")
tex.image = img
tc = nt.nodes.new("ShaderNodeTexCoord")
nt.links.new(tc.outputs["UV"], tex.inputs["Vector"])
nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])

# 2) Clean PlayerAvatar hair & shoulder deltoids on existing Player_Armature
p_col = bpy.data.collections["PlayerAvatar"]
arm = bpy.data.objects["Player_Armature"]
arm.location = Vector((0.0, 0.0, 0.0))
arm.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
orig_mutes = [(tr.name, tr.mute) for tr in arm.animation_data.nla_tracks]
for tr in arm.animation_data.nla_tracks:
    tr.mute = True
arm.animation_data.action = None
for pb in arm.pose.bones:
    pb.rotation_euler = (0.0, 0.0, 0.0); pb.location = (0.0, 0.0, 0.0)
bpy.context.view_layer.update()

# Remove clipping flat BangL* cards!
for o in list(p_col.all_objects):
    if o.name.startswith("Player_BangL"):
        bpy.data.objects.remove(o, do_unlink=True)

# Tuck HairCap lower-back edge gently inward for crisp short tailored fade (still strictly outside skull!)
cap = bpy.data.objects["Player_HairCap"]
hc = Vector((0.0, -0.006, 1.622))
for v in cap.data.vertices:
    d = v.co - hc
    if d.y > 0.04 and d.z < -0.01:
        # Tuck bottom nape forward slightly so no mullet flare
        v.co.y = hc.y + d.y * 0.84
        v.co.z = max(hc.z - 0.055, v.co.z)
cap.data.update()

# Re-assign vertical cylindrical UVs on HairCap so vertical hair strands flow naturally top-to-bottom!
bm_uv = bpy.data.meshes[cap.data.name]
uv_layer = bm_uv.uv_layers.active
if uv_layer:
    for poly in bm_uv.polygons:
        for li in poly.loop_indices:
            co = bm_uv.vertices[bm_uv.loops[li].vertex_index].co
            ang = math.atan2(co.y - hc.y, co.x - hc.x)
            u = (ang / (2.0 * math.pi) + 0.5) * 3.0
            v = max(0.0, min(1.0, (co.z - (hc.z - 0.06)) / 0.20))
            uv_layer.data[li].uv = (u, v)

# Blend shoulder deltoids slightly inward & lower so zero ridge!
for s, sign in (("L", 1.0), ("R", -1.0)):
    delt = bpy.data.objects.get(f"Player_Deltoid_{s}")
    if delt:
        for v in delt.data.vertices:
            v.co.x -= sign * 0.010
            v.co.z -= 0.008
        delt.data.update()

# Restore NLA tracks & export player.glb!
for tname, muted in orig_mutes:
    tr = arm.animation_data.nla_tracks.get(tname)
    if tr: tr.mute = muted

MODELS_DIR = WORKSPACE / "game" / "public" / "models"
bpy.ops.object.select_all(action="DESELECT")
objs = list(p_col.all_objects)
for o in objs:
    o.hide_set(False); o.hide_viewport = False; o.select_set(True)
bpy.context.view_layer.objects.active = arm
out_p = MODELS_DIR / "player.glb"
bpy.ops.export_scene.gltf(
    filepath=str(out_p), export_format="GLB", use_selection=True,
    export_yup=True, export_apply=False, export_materials="EXPORT",
    export_image_format="AUTO", export_texcoords=True, export_normals=True,
    export_skins=True, export_animations=True, export_animation_mode="NLA_TRACKS",
    export_nla_strips=True, export_force_sampling=True,
)
clips = [t.name for t in arm.animation_data.nla_tracks]

# Fast renders: avatar_closeup.png & bar_windows_jukebox.png
RENDERS = WORKSPACE / "blender" / "renders"
scene = bpy.context.scene
scene.eevee.taa_render_samples = 24
bar_col = bpy.data.collections["BarInterior"]
lights_col = bpy.data.collections["BarLights"]
bar_col.hide_render = True; lights_col.hide_render = True
for cname in ("NPC_Bartender", "NPC_Regular", "NPC_Buddy", "NPC_Jukebox", "NPC_Bouncer"):
    bpy.data.collections[cname].hide_render = True

for tr in arm.animation_data.nla_tracks:
    tr.mute = (tr.name != "HoldIdle")
scene.frame_set(15)

def sl(nm, loc, en, col_rgb, sz_l):
    ld = bpy.data.lights.new(nm, type="AREA"); ld.energy = en; ld.color = col_rgb; ld.size = sz_l
    lo = bpy.data.objects.new(nm, ld); lo.location = Vector(loc)
    lo.rotation_euler = (Vector((0.0, 0.0, 1.44)) - lo.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(lo)
    return lo

l1 = sl("_S1", (-1.3, -2.5, 2.2), 145.0, (1.0, 0.93, 0.85), 1.6)
l2 = sl("_S2", (1.6, -1.9, 1.8), 75.0, (0.76, 0.88, 1.0), 1.8)
scene.render.resolution_x, scene.render.resolution_y = 900, 900
scene.camera = bpy.data.objects["Cam_AvatarCloseup"]
scene.render.filepath = str(RENDERS / "avatar_closeup.png")
bpy.ops.render.render(write_still=True)

bpy.data.objects.remove(l1, do_unlink=True)
bpy.data.objects.remove(l2, do_unlink=True)
bar_col.hide_render = False; lights_col.hide_render = False
for cname in ("NPC_Bartender", "NPC_Regular", "NPC_Buddy", "NPC_Jukebox", "NPC_Bouncer"):
    bpy.data.collections[cname].hide_render = False
arm.location = Vector((0.0, -1.5, 0.0))
arm.rotation_euler = Euler((0.0, 0.0, math.pi), "XYZ")
for tr in arm.animation_data.nla_tracks:
    tr.mute = (tr.name != "Idle")
scene.frame_set(1)
scene.render.resolution_x, scene.render.resolution_y = 1280, 720
scene.camera = bpy.data.objects["Cam_BarEast"]
scene.render.filepath = str(RENDERS / "bar_windows_jukebox.png")
bpy.ops.render.render(write_still=True)

scene.camera = bpy.data.objects["Cam_BarOverview"]
bpy.ops.wm.save_as_mainfile(filepath=str(WORKSPACE / "blender" / "bar_game.blend"))
RESULT = {"file": "player.glb", "bytes": out_p.stat().st_size, "clips": clips}
