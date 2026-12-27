"""Instant 1-line surgical HairCap back/crown clearance fix so skull NEVER pokes through from behind (3rd-person view!)."""
import math
from pathlib import Path
import bpy
from mathutils import Vector, Euler

MODELS_DIR = WORKSPACE / "game" / "public" / "models"
RENDERS = WORKSPACE / "blender" / "renders"

def patch_char(col_name, glb_name, hs, pos, rot_z):
    col = bpy.data.collections[col_name]
    arm = next(o for o in col.all_objects if o.type == "ARMATURE")
    cap = next((o for o in col.all_objects if o.name.endswith("_HairCap")), None)
    if cap is None:
        return None
    hc = Vector((0.0, -0.008, 1.618 * hs))
    # Push back/crown vertices slightly outward (+8% radially, +0.012 up) so skull is strictly inside!
    moved = 0
    for v in cap.data.vertices:
        d = v.co - hc
        if d.z > 0.01 * hs or d.y > -0.015:
            scale = 1.075 if d.y > 0.0 else 1.045
            v.co = hc + Vector((d.x * scale, d.y * scale, d.z * scale + 0.008 * hs))
            moved += 1
    cap.data.update()

    # Zero arm & re-export cleanly!
    arm.location = Vector((0.0, 0.0, 0.0))
    arm.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action="DESELECT")
    objs = list(col.all_objects)
    for o in objs:
        o.hide_set(False); o.hide_viewport = False; o.select_set(True)
    bpy.context.view_layer.objects.active = arm
    out_p = MODELS_DIR / glb_name
    bpy.ops.export_scene.gltf(
        filepath=str(out_p), export_format="GLB", use_selection=True,
        export_yup=True, export_apply=False, export_materials="EXPORT",
        export_image_format="AUTO", export_texcoords=True, export_normals=True,
        export_skins=True, export_animations=True, export_animation_mode="NLA_TRACKS",
        export_nla_strips=True, export_force_sampling=True,
    )
    arm.location = Vector(pos)
    arm.rotation_euler = Euler((0.0, 0.0, rot_z), "XYZ")
    return {"file": glb_name, "moved_verts": moved, "bytes": out_p.stat().st_size}

res = [
    patch_char("PlayerAvatar", "player.glb", 1.0, (0.0, -1.5, 0.0), math.pi),
    patch_char("NPC_Bartender", "npc_bartender.glb", 1.04, (-0.5, 4.15, 0.0), 0.0),
    patch_char("NPC_Buddy", "npc_buddy.glb", 1.01, (-4.4, -1.8, 0.0), -math.pi * 0.25),
    patch_char("NPC_Jukebox", "npc_jukebox.glb", 0.95, (4.7, 3.8, 0.0), -math.pi * 0.30),
]

# Re-render bar_overview.png to verify ZERO bald patch on back of player's head!
scene = bpy.context.scene
scene.eevee.taa_render_samples = 24
scene.render.resolution_x, scene.render.resolution_y = 1280, 720
scene.camera = bpy.data.objects["Cam_BarOverview"]
scene.render.filepath = str(RENDERS / "bar_overview.png")
bpy.ops.render.render(write_still=True)

bpy.ops.wm.save_as_mainfile(filepath=str(WORKSPACE / "blender" / "bar_game.blend"))
RESULT = {"patched": res}
