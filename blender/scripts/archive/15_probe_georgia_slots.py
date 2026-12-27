import bpy
from mathutils import Vector

names = sorted(o.name for o in bpy.data.objects)
targets = [n for n in names if any(k in n for k in ("WestPoster", "PillarPoster", "Window_Twilight", "Window_Bokeh", "MenuBoard", "NeonSign", "TV_Screen", "Wall_North", "Wall_East", "Wall_West"))]

info = {}
for n in targets:
    o = bpy.data.objects[n]
    info[n] = {
        "loc": [round(v, 3) for v in o.location],
        "rot": [round(v, 3) for v in o.rotation_euler],
        "dim": [round(v, 3) for v in o.dimensions],
        "mats": [m.name for m in o.data.materials] if o.type == "MESH" else [],
    }
RESULT = info
