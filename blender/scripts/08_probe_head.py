import bpy
from mathutils import Vector

for name in ("Player_Head", "Max_Head"):
    obj = bpy.data.objects.get(name)
    if not obj:
        print(name, "missing")
        continue
    m = obj.data
    mat_counts = {}
    ys_front = []
    norms_front = []
    for p in m.polygons:
        mat_counts[p.material_index] = mat_counts.get(p.material_index, 0) + 1
        c = p.center
        if c.y < -0.05 and abs(c.x) < 0.05 and abs(c.z - 1.65) < 0.06:
            ys_front.append(round(c.y, 4))
            norms_front.append(tuple(round(v, 2) for v in p.normal))

    # Sample UV range of material slot 1
    uv_layer = m.uv_layers.active
    us1, vs1 = [], []
    if uv_layer:
        for p in m.polygons:
            if p.material_index == 1:
                for li in p.loop_indices:
                    u, v = uv_layer.data[li].uv
                    us1.append(u); vs1.append(v)

    if name == "Player_Head":
        res_p = {
            "materials": [mt.name for mt in m.materials],
            "mat_counts": mat_counts,
            "ys_front_sample": ys_front[:5],
            "norms_front_sample": norms_front[:5],
            "uv1_u": [round(min(us1), 3), round(max(us1), 3)] if us1 else None,
            "uv1_v": [round(min(vs1), 3), round(max(vs1), 3)] if vs1 else None,
        }
    else:
        res_m = {
            "materials": [mt.name for mt in m.materials],
            "mat_counts": mat_counts,
            "norms_front_sample": norms_front[:5],
        }

# Check HairCap bounds & Player_Head world bounds
ph = bpy.data.objects.get("Player_Head")
phc = bpy.data.objects.get("Player_HairCap")
face_mat = bpy.data.materials.get("mat_face_player")
face_img_info = None
if face_mat:
    for n in face_mat.node_tree.nodes:
        if n.type == "TEX_IMAGE":
            face_img_info = {"name": n.image.name if n.image else None, "path": n.image.filepath if n.image else None, "size": list(n.image.size) if n.image else None, "packed": bool(n.image.packed_file) if n.image else False}

# Also inspect Max's HairCap & Eye bounds!
mh = bpy.data.objects.get("Max_Head")
mhc = bpy.data.objects.get("Max_HairCap")
me = bpy.data.objects.get("Max_EyeW_L")

def z_range(o):
    if not o: return None
    zs = [v.co.z for v in o.data.vertices]
    ys = [v.co.y for v in o.data.vertices]
    return {"z": [round(min(zs), 4), round(max(zs), 4)], "y": [round(min(ys), 4), round(max(ys), 4)]}

RESULT = {
    "Player_Head": res_p,
    "Max_Head": res_m,
    "face_img": face_img_info,
    "Player_Head_bounds": z_range(ph),
    "Player_HairCap_bounds": z_range(phc),
    "Max_Head_bounds": z_range(mh),
    "Max_HairCap_bounds": z_range(mhc),
    "Max_EyeW_L_bounds": z_range(me),
    "Player_Head_mat_world_y": round(ph.location.y, 4) if ph else None,
    "Player_modifiers": [md.name for md in ph.modifiers] if ph else None,
    "mat_skin_player_nodes": [(n.name, n.type) for n in bpy.data.materials["mat_skin_player"].node_tree.nodes],
    "mat_face_player_nodes": [(n.name, n.type) for n in bpy.data.materials["mat_face_player"].node_tree.nodes],
}
