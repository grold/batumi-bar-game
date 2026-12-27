"""Set up cozy pub EEVEE lighting, export Phase 1 .glb files and initial bar_layout.json."""

import json
import math
import importlib.util
from pathlib import Path

SCRIPTS_DIR = WORKSPACE / "blender" / "scripts"
spec = importlib.util.spec_from_file_location("common_bar", SCRIPTS_DIR / "01_common.py")
C = importlib.util.module_from_spec(spec)
spec.loader.exec_module(C)

import bpy
from mathutils import Vector, Euler

scene = bpy.context.scene
scene.render.engine = "BLENDER_EEVEE"
scene.eevee.taa_render_samples = 48
scene.eevee.use_shadows = True

# World ambient: deep cool twilight night so warm pendants pop!
if scene.world is None:
    scene.world = bpy.data.worlds.new("BarWorld")
scene.world.use_nodes = True
bg = scene.world.node_tree.nodes.get("Background")
if bg:
    bg.inputs[0].default_value = (0.04, 0.08, 0.16, 1.0)
    bg.inputs[1].default_value = 0.55

# Lights collection
C.clear_collection("BarLights")
lcol = C.ensure_collection("BarLights")

pendant_positions = [
    (-3.2, 2.9, 2.26, 130.0),
    (-1.4, 2.9, 2.26, 145.0),
    (0.4, 2.9, 2.26, 145.0),
    (2.2, 2.9, 2.26, 130.0),
    (-5.65, 0.5, 2.14, 95.0),
    (-5.65, -1.8, 2.14, 125.0),
    (-5.65, -4.0, 2.14, 95.0),
    (1.8, -1.6, 2.28, 100.0),
    (4.2, -2.8, 2.28, 95.0),
    (4.8, 2.6, 2.28, 95.0),
    (-0.2, -1.2, 2.50, 140.0),
    (-0.2, -4.3, 2.40, 105.0),
]
for i, (lx, ly, lz, power) in enumerate(pendant_positions):
    ld = bpy.data.lights.new(f"PendantLight_{i}", type="POINT")
    ld.energy = power
    ld.color = (1.0, 0.72, 0.36)
    ld.shadow_soft_size = 0.24
    lo = bpy.data.objects.new(f"PendantLight_{i}", ld)
    lo.location = Vector((lx, ly, lz))
    C.link_to_collection(lo, lcol)

# Cool twilight blue rim area lights streaming from East windows!
for i, wy in enumerate((-3.2, 0.0, 3.2)):
    ld = bpy.data.lights.new(f"TwilightWinLight_{i}", type="AREA")
    ld.shape = "RECTANGLE"
    ld.size = 1.9
    ld.size_y = 2.0
    ld.energy = 150.0
    ld.color = (0.28, 0.56, 1.0)
    lo = bpy.data.objects.new(f"TwilightWinLight_{i}", ld)
    lo.location = Vector((6.75, wy, 2.25))
    lo.rotation_euler = Euler((0.0, math.pi * 0.5, 0.0), "XYZ")
    C.link_to_collection(lo, lcol)

# Subtle warm fill on backbar menu & neon
ld_bb = bpy.data.lights.new("BackbarFill", type="AREA")
ld_bb.shape = "RECTANGLE"
ld_bb.size = 6.0
ld_bb.size_y = 1.2
ld_bb.energy = 90.0
ld_bb.color = (1.0, 0.76, 0.44)
lo_bb = bpy.data.objects.new("BackbarFill", ld_bb)
lo_bb.location = Vector((-0.5, 4.15, 3.25))
lo_bb.rotation_euler = Euler((-1.05, 0.0, 0.0), "XYZ")
C.link_to_collection(lo_bb, lcol)

# Save camera helper
def ensure_cam(name, loc, target, lens=28.0):
    cam = bpy.data.objects.get(name)
    if cam is None:
        cd = bpy.data.cameras.new(name)
        cam = bpy.data.objects.new(name, cd)
        C.link_to_collection(cam, bpy.context.scene.collection)
    cam.data.lens = lens
    cam.location = Vector(loc)
    direction = Vector(target) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    return cam

cam_ov = ensure_cam("Cam_BarOverview", (1.6, -4.4, 2.35), (-1.1, 1.8, 1.15), lens=24.0)
cam_hero = ensure_cam("Cam_BarHero", (-4.1, -0.75, 1.45), (-5.55, -1.8, 0.85), lens=36.0)
scene.camera = cam_ov

# Export helper for static collections
MODELS_DIR = WORKSPACE / "game" / "public" / "models"
MODELS_DIR.mkdir(parents=True, exist_ok=True)


def export_collection_glb(col_name, filename):
    col = bpy.data.collections.get(col_name)
    if col is None:
        raise RuntimeError(f"Missing collection {col_name}")
    was_hidden_vp = col.hide_viewport
    was_hidden_r = col.hide_render
    col.hide_viewport = False
    col.hide_render = False

    bpy.ops.object.select_all(action="DESELECT")
    objs = list(col.all_objects)
    for o in objs:
        o.hide_set(False)
        o.hide_viewport = False
        o.select_set(True)
    if objs:
        bpy.context.view_layer.objects.active = objs[0]

    out_path = MODELS_DIR / filename
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_texcoords=True,
        export_normals=True,
        export_animations=False,
    )
    col.hide_viewport = was_hidden_vp
    col.hide_render = was_hidden_r
    return {"file": filename, "bytes": out_path.stat().st_size}


exported = [
    export_collection_glb("BarInterior", "bar_interior.glb"),
    export_collection_glb("BeerStout", "beer_stout.glb"),
    export_collection_glb("BeerAmber", "beer_amber.glb"),
    export_collection_glb("BeerWheat", "beer_wheat.glb"),
    export_collection_glb("BeerLager", "beer_lager.glb"),
    export_collection_glb("BeerFlight", "beer_flight.glb"),
]

# Export exact bar_layout.json from live world bounding boxes (converted to Three.js Y-up!)
def box_collider(cid, obj_names):
    bmins, bmaxs = [], []
    for n in obj_names:
        o = bpy.data.objects.get(n)
        if o:
            mn, mx = C.world_bbox(o)
            bmins.append(mn)
            bmaxs.append(mx)
    if not bmins:
        return None
    mn = Vector((min(v.x for v in bmins), min(v.y for v in bmins), min(v.z for v in bmins)))
    mx = Vector((max(v.x for v in bmaxs), max(v.y for v in bmaxs), max(v.z for v in bmaxs)))
    tb = C.bl_to_three_box(mn, mx)
    return {"id": cid, "type": "box", "min": [tb["min"][0], tb["min"][2]], "max": [tb["max"][0], tb["max"][2]], "yMax": tb["max"][1]}

colliders = [
    c for c in [
        box_collider("bar_counter", ["BarCounter_Body", "BarCounter_Top"]),
        box_collider("backbar", ["Backbar_Credenza"]),
        box_collider("brick_pillar", ["BrickPillar_Core"]),
        box_collider("booth_0", ["Booth_0_BackBase", "Booth_0_SideBase_N", "Booth_0_SideBase_S", "BoothTable_0_Top"]),
        box_collider("booth_1", ["Booth_1_BackBase", "Booth_1_SideBase_N", "Booth_1_SideBase_S", "BoothTable_1_Top"]),
        box_collider("booth_2", ["Booth_2_BackBase", "Booth_2_SideBase_N", "Booth_2_SideBase_S", "BoothTable_2_Top"]),
        box_collider("jukebox", ["Jukebox_Cabinet"]),
    ] if c
]

# Circular colliders for high-tops & stools
for hi, (hx, hy) in enumerate([(1.8, -1.6), (4.2, -2.8), (4.8, 2.6)]):
    tp = C.bl_to_three_pt((hx, hy, 0.0))
    colliders.append({"id": f"hightop_{hi}", "type": "circle", "x": tp[0], "z": tp[2], "radius": 0.48})
for si, sx in enumerate((-3.7, -2.2, 1.0, 2.5)):
    tp = C.bl_to_three_pt((sx, 1.66, 0.0))
    colliders.append({"id": f"bar_stool_{si}", "type": "circle", "x": tp[0], "z": tp[2], "radius": 0.24})

def yaw_from_bl_dir(dx, dy):
    """Three.js yaw where local +Z is forward: atan2(tx, tz) with tx=dx, tz=-dy."""
    return round(float(math.atan2(dx, -dy)), 4)

npcs = [
    {
        "id": "npc_bartender",
        "name": "Viktor",
        "role": "bartender",
        "model": "./models/npc_bartender.glb",
        "pos": C.bl_to_three_pt((-0.5, 4.15, 0.0)),
        "yaw": yaw_from_bl_dir(0.0, -1.0),  # facing -Y bl = +Z three
        "interactRadius": 2.4,
    },
    {
        "id": "npc_regular",
        "name": "Dima",
        "role": "regular",
        "model": "./models/npc_regular.glb",
        "pos": C.bl_to_three_pt((-2.2, 1.65, 0.0)),
        "yaw": yaw_from_bl_dir(0.0, 1.0),  # facing bar
        "interactRadius": 1.8,
        "seated": True,
    },
    {
        "id": "npc_buddy",
        "name": "Max",
        "role": "buddy",
        "model": "./models/npc_buddy.glb",
        "pos": C.bl_to_three_pt((-4.4, -1.8, 0.0)),
        "yaw": yaw_from_bl_dir(-0.7, -0.7),  # facing SW toward flight board & player!
        "interactRadius": 2.0,
    },
    {
        "id": "npc_jukebox",
        "name": "Lena",
        "role": "music_fan",
        "model": "./models/npc_jukebox.glb",
        "pos": C.bl_to_three_pt((4.7, 3.8, 0.0)),
        "yaw": yaw_from_bl_dir(-0.8, -0.6),  # facing W/SW
        "interactRadius": 1.9,
    },
    {
        "id": "npc_bouncer",
        "name": "Boris",
        "role": "bouncer",
        "model": "./models/npc_bouncer.glb",
        "pos": C.bl_to_three_pt((1.2, -4.4, 0.0)),
        "yaw": yaw_from_bl_dir(-0.2, 1.0),  # facing into bar (+Y bl = -Z three)
        "interactRadius": 2.1,
    },
]

interactables = [
    {"id": "bartender", "kind": "bartender", "label": "Order Beer (Viktor)", "pos": C.bl_to_three_pt((-0.5, 2.55, 1.1)), "radius": 2.1},
    {"id": "flight_table", "kind": "flight_table", "label": "Inspect Tasting Flight", "pos": C.bl_to_three_pt((-5.15, -1.8, 0.85)), "radius": 1.9},
    {"id": "jukebox", "kind": "jukebox", "label": "Switch Jukebox Track", "pos": C.bl_to_three_pt((5.45, 3.95, 1.1)), "radius": 2.0},
    {"id": "door", "kind": "door", "label": "Exit Bar", "pos": C.bl_to_three_pt((-0.2, -5.25, 1.1)), "radius": 1.6},
]
for n in npcs:
    interactables.append({"id": n["id"], "kind": "npc", "label": f"Talk to {n['name']}", "pos": n["pos"], "radius": n["interactRadius"]})

layout = {
    "room": {"minX": -7.0, "maxX": 7.0, "minZ": -5.5, "maxZ": 5.5, "height": 3.8},
    "spawn": {"pos": C.bl_to_three_pt((0.0, -1.5, 0.0)), "yaw": yaw_from_bl_dir(0.0, 1.0)},
    "flightIncludedInBarInterior": True,
    "colliders": colliders,
    "interactables": interactables,
    "npcs": npcs,
    "lights": [
        {"pos": C.bl_to_three_pt((lx, ly, lz)), "color": "#ffb85c", "intensity": round(p / 30.0, 2)}
        for lx, ly, lz, p in pendant_positions
    ],
    "windows": [
        {"pos": C.bl_to_three_pt((7.0, wy, 2.22)), "color": "#3d8cff"}
        for wy in (-3.6, -1.2, 1.2, 3.6)
    ],
    "models": {
        "barInterior": "./models/bar_interior.glb",
        "player": "./models/player.glb",
        "beers": {
            "stout": "./models/beer_stout.glb",
            "amber": "./models/beer_amber.glb",
            "wheat": "./models/beer_wheat.glb",
            "lager": "./models/beer_lager.glb",
            "flight": "./models/beer_flight.glb",
        },
    },
}

layout_path = WORKSPACE / "game" / "public" / "bar_layout.json"
layout_path.write_text(json.dumps(layout, indent=2), encoding="utf-8")

# Render Phase 1 bar preview
scene.render.image_settings.file_format = "PNG"
scene.render.resolution_x = 1280
scene.render.resolution_y = 720
scene.camera = cam_ov
scene.render.filepath = str(WORKSPACE / "blender" / "renders" / "bar_overview_p1.png")
bpy.ops.render.render(write_still=True)

bpy.ops.wm.save_as_mainfile(filepath=str(WORKSPACE / "blender" / "bar_game.blend"))
C.set_viewport((0.2, 0.8, 1.2), 9.5, (1.12, 0.0, 0.56), "Phase 1 Exported — Waiting for textures...")

RESULT = {"exported": exported, "layout": str(layout_path), "render": "blender/renders/bar_overview_p1.png"}
