"""Export the 1x-polished Lena hostess (npc_jukebox.glb), restore placement, and render lena_hostess.png."""
import bpy
from PIL import Image
from mathutils import Vector, Euler

MODELS_DIR = WORKSPACE / "game" / "public" / "models"
RENDERS_DIR = BLENDER_DIR / "renders"
BLEND_PATH = BLENDER_DIR / "bar_game.blend"

col = bpy.data.collections["NPC_Jukebox"]
arm = bpy.data.objects["Lena_Armature"]
orig_loc = Vector((4.7, 3.8, 0.0))
orig_rot = Euler((0.0, 0.0, -0.9425), "XYZ")
orig_mutes = [(t.name, t.mute) for t in arm.animation_data.nla_tracks]

arm.location = Vector((0.0, 0.0, 0.0))
arm.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
bpy.context.view_layer.update()

bpy.ops.object.select_all(action="DESELECT")
selected = []
for o in list(col.objects):
    if o is None:
        continue
    o.hide_set(False)
    o.hide_viewport = False
    o.select_set(True)
    selected.append(o.name)
bpy.context.view_layer.objects.active = arm

out_path = MODELS_DIR / "npc_jukebox.glb"
bpy.ops.export_scene.gltf(
    filepath=str(out_path), export_format="GLB", use_selection=True,
    export_yup=True, export_apply=False, export_materials="EXPORT",
    export_image_format="AUTO", export_texcoords=True, export_normals=True,
    export_skins=True, export_animations=True, export_animation_mode="NLA_TRACKS",
    export_nla_strips=True, export_force_sampling=True,
)
raw_bytes = out_path.stat().st_size

# Render isolated front + 3/4 + back check composite -> lena_hostess.png
scene = bpy.context.scene
orig_cam = scene.camera
orig_res = (scene.render.resolution_x, scene.render.resolution_y)
orig_samples = scene.eevee.taa_render_samples
scene.eevee.taa_render_samples = 28

hidden_cols = [(cobj, cobj.hide_render) for cname, cobj in bpy.data.collections.items() if cname != "NPC_Jukebox"]
for cobj, _ in hidden_cols:
    cobj.hide_render = True
for tr in arm.animation_data.nla_tracks:
    tr.mute = (tr.name != "Idle")
scene.frame_set(1)

def _sl(nm, loc, en, rgb, sz_l):
    ld = bpy.data.lights.new(nm, type="AREA"); ld.energy, ld.color, ld.size = en, rgb, sz_l
    lo = bpy.data.objects.new(nm, ld); lo.location = Vector(loc)
    lo.rotation_euler = (Vector((0.0, 0.0, 0.95)) - lo.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(lo); return lo

l1 = _sl("_LK", (-1.4, -2.5, 2.2), 145.0, (1.0, 0.94, 0.88), 1.6)
l2 = _sl("_LF", (1.6, -1.9, 1.6), 75.0, (0.80, 0.90, 1.0), 1.8)
l3 = _sl("_LR", (0.4, 2.4, 2.2), 110.0, (1.0, 0.92, 0.82), 1.6)
cd = bpy.data.cameras.new("_LenaCam2"); cd.lens = 42.0
co = bpy.data.objects.new("_LenaCam2", cd); scene.collection.objects.link(co)
scene.camera = co; scene.render.resolution_x, scene.render.resolution_y = 600, 900
paths = []
for sn, cl, ct in [("front", (0.0, -2.75, 0.96), (0.0, 0.0, 0.86)), ("q34", (-1.85, -2.20, 1.15), (0.0, 0.0, 0.90)), ("back34", (1.55, 2.25, 1.24), (0.0, 0.0, 1.00))]:
    co.location = Vector(cl)
    co.rotation_euler = (Vector(ct) - co.location).to_track_quat("-Z", "Y").to_euler()
    p = RENDERS_DIR / f"_lp_{sn}.png"
    scene.render.filepath = str(p)
    bpy.ops.render.render(write_still=True)
    paths.append(p)
comp = Image.new("RGB", (1800, 900), (24, 26, 36))
for i, p in enumerate(paths):
    comp.paste(Image.open(p).convert("RGB"), (i * 600, 0))
    p.unlink()
comp.save(RENDERS_DIR / "lena_hostess.png")

for lt in (l1, l2, l3): bpy.data.objects.remove(lt, do_unlink=True)
bpy.data.objects.remove(co, do_unlink=True); bpy.data.cameras.remove(cd)
for cobj, hr in hidden_cols: cobj.hide_render = hr
if orig_cam: scene.camera = orig_cam
scene.render.resolution_x, scene.render.resolution_y = orig_res
scene.eevee.taa_render_samples = orig_samples
for tname, muted in orig_mutes:
    tr = arm.animation_data.nla_tracks.get(tname)
    if tr: tr.mute = muted
arm.location = orig_loc
arm.rotation_euler = orig_rot
bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_PATH))

min_z = min(v.co.z for o in col.objects if o and o.type == "MESH" for v in o.data.vertices)
max_z = max(v.co.z for o in col.objects if o and o.type == "MESH" for v in o.data.vertices)
RESULT = {"raw_bytes": raw_bytes, "count": len(selected), "min_z": round(min_z, 5), "max_z": round(max_z, 5)}
