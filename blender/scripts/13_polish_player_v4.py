"""Targeted v4 polish pass on player.glb ONLY (exact same rig, bones, animations, +Z forward, height):
1. Smooth jaw-to-neck flow + natural oval head proportion + taller balanced face UV V-span.
2. Soft overlapping flat straight hair locks (no pointy spikes!), slightly fuller temples/crown, zero bald patch from rear/side.
3. Smooth rounded shoulder-to-sleeve transition (no 90° ledges!) + hoodie front graphic raised higher onto chest.
Re-exports player.glb, saves bar_game.blend, renders avatar_closeup.png, avatar_3q.png, bar_windows_jukebox.png.
"""

import json
import math
import random
import importlib.util
from pathlib import Path

SCRIPTS_DIR = WORKSPACE / "blender" / "scripts"
spec_c = importlib.util.spec_from_file_location("common_bar", SCRIPTS_DIR / "01_common.py")
C = importlib.util.module_from_spec(spec_c)
spec_c.loader.exec_module(C)

spec_h = importlib.util.spec_from_file_location("chars_lib_v4p", SCRIPTS_DIR / "05_characters_lib.py")
H = importlib.util.module_from_spec(spec_h)
spec_h.loader.exec_module(H)

import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

MODELS_DIR = WORKSPACE / "game" / "public" / "models"
RENDERS = WORKSPACE / "blender" / "renders"

manifest = json.loads((WORKSPACE / "assets" / "textures_manifest.json").read_text(encoding="utf-8"))
lm = manifest["face_landmarks"]

# Keep exact existing materials + add subtle lighter/darker sandy-brown hair strand variation
m_skin_player = bpy.data.materials["mat_skin_player"]
m_face_player = bpy.data.materials["mat_face_player"]
m_hoodie_yellow = bpy.data.materials["mat_hoodie_yellow"]
m_hoodie_front = bpy.data.materials["mat_hoodie_player"]
m_denim_dark = bpy.data.materials["mat_denim_dark"]
m_shoe_navy = bpy.data.materials["mat_shoe_navy"]
m_sole_white = bpy.data.materials["mat_shoe_sole"]

m_hair_base = C.make_mat("mat_hair_player", (0.14, 0.090, 0.048), roughness=0.62, sheen=0.28)
m_hair_light = C.make_mat("mat_hair_player_hi", (0.24, 0.165, 0.095), roughness=0.58, sheen=0.32)
m_hair_dark_s = C.make_mat("mat_hair_player_lo", (0.095, 0.060, 0.032), roughness=0.66, sheen=0.20)

# Rebuild ONLY PlayerAvatar meshes bound to the EXACT existing Player_Armature (same bones, same animations, same height!)
p_col = bpy.data.collections["PlayerAvatar"]
arm = bpy.data.objects["Player_Armature"]
arm.location = Vector((0.0, 0.0, 0.0))
arm.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
bpy.context.view_layer.update()

# Reset pose to rest for clean geometry fitting
orig_mutes = [(tr.name, tr.mute) for tr in arm.animation_data.nla_tracks]
for tr in arm.animation_data.nla_tracks:
    tr.mute = True
arm.animation_data.action = None
for pb in arm.pose.bones:
    pb.rotation_euler = (0.0, 0.0, 0.0)
    pb.location = (0.0, 0.0, 0.0)
bpy.context.view_layer.update()

# Remove old Player meshes (keep armature untouched so every clip & bone matches @game 100%!)
keep_names = {"Player_Armature", "Player_Pelvis", "Player_Leg_L", "Player_Leg_R", "Player_Sole_L", "Player_Sole_R", "Player_Shoe_L", "Player_Shoe_R", "Player_Hand_L", "Player_Hand_R", "Player_Thumb_L", "Player_Thumb_R"}
for o in list(p_col.all_objects):
    if o.type == "MESH" and o.name not in keep_names:
        bpy.data.objects.remove(o, do_unlink=True)

# Exact joint coords matching existing armature
def bone_head(bname):
    return tuple(arm.data.bones[bname].head_local)
def bone_tail(bname):
    return tuple(arm.data.bones[bname].tail_local)

joints = {
    "hips": bone_head("Hips"),
    "spine": bone_head("Spine"),
    "chest": bone_head("Chest"),
    "neck": bone_head("Neck"),
    "head_base": bone_head("Head"),
    "head_top": bone_tail("Head"),
    "sh_L": bone_head("UpperArm.L"),
    "el_L": bone_head("LowerArm.L"),
    "wr_L": bone_head("Hand.L"),
    "ha_L": bone_tail("Hand.L"),
    "sh_R": bone_head("UpperArm.R"),
    "el_R": bone_head("LowerArm.R"),
    "wr_R": bone_head("Hand.R"),
    "ha_R": bone_tail("Hand.R"),
    "hip_L": bone_head("Thigh.L"),
    "kn_L": bone_head("Shin.L"),
    "an_L": bone_head("Foot.L"),
    "to_L": bone_tail("Foot.L"),
    "hip_R": bone_head("Thigh.R"),
    "kn_R": bone_head("Shin.R"),
    "an_R": bone_head("Foot.R"),
    "to_R": bone_tail("Foot.R"),
}

w_torso = H.make_torso_weight_fn(joints)
w_head = lambda _co: {"Head": 1.0}
w_neck = lambda co: {"Neck": 1.0 - H._smoothstep(1.47, 1.54, co.z), "Head": H._smoothstep(1.47, 1.54, co.z)}

# -------- 1) Sculpted Oval Head with Smooth Jaw-to-Neck Flow & Natural Face UV --------
hc = (0.0, -0.006, 1.622)
sx, sy, sz = 0.99, 1.03, 1.13  # taller natural oval face matching photo!
cx, cy, cz = hc
c_vec = Vector(hc)

bm = bmesh.new()
u_segs, v_rings = 44, 34
verts_grid = []
for vi in range(v_rings + 1):
    v = vi / v_rings
    phi = -math.pi * 0.49 + v * math.pi * 0.985
    cp, sp = math.cos(phi), math.sin(phi)
    row = []
    for ui in range(u_segs):
        theta = math.pi * 0.5 + ui * (2.0 * math.pi / u_segs)
        ct, st = math.cos(theta), math.sin(theta)  # st=-1 front (-Y)

        x = ct * cp * 0.089 * sx
        y = st * cp * 0.102 * sy
        z = sp * 0.114 * sz

        # Graceful jawline tapering cleanly down into neck (NO flat cut step!)
        if sp < -0.10:
            jt = min(1.0, (-sp - 0.10) / 0.90)
            x *= (1.0 - 0.28 * jt * jt)
            if st < 0.0:
                y *= (1.0 - 0.14 * jt * jt)
                # Gently round chin forward slightly, pull submental underside smoothly back to neck!
                if sp < -0.68:
                    sub_t = (-sp - 0.68) / 0.32
                    y += 0.032 * sub_t * sub_t
                    z -= 0.010 * sub_t
            else:
                # Back of jaw/skull slopes cleanly into back of neck
                y *= (1.0 - 0.45 * jt)

        # Smooth rounded cranium (no pointy egg top!)
        if sp > 0.30:
            cr = (sp - 0.30) / 0.70
            x *= (1.0 + 0.045 * math.sin(cr * math.pi))
            y *= (1.0 + 0.045 * math.sin(cr * math.pi))
        if sp > 0.68:
            dk = (sp - 0.68) / 0.32
            z -= 0.008 * sz * dk * dk

        # Subtle natural facial anatomy on front (-Y)
        if st < -0.15:
            fw = (-st - 0.15) / 0.85
            aa = abs(ct)
            y += 0.007 * sy * fw * (1.0 - aa * 0.5)
            cheek = math.exp(-((sp + 0.06) / 0.18) ** 2) * math.exp(-((aa - 0.48) / 0.26) ** 2)
            y -= 0.006 * sy * cheek * fw
            eye_sock = math.exp(-((sp - 0.12) / 0.10) ** 2) * math.exp(-((aa - 0.34) / 0.18) ** 2)
            y += 0.005 * sy * eye_sock * fw
            brow = math.exp(-((sp - 0.24) / 0.08) ** 2) * math.exp(-(aa / 0.65) ** 2)
            y -= 0.005 * sy * brow * fw
            if -0.28 < sp < 0.22:
                np = math.exp(-((sp + 0.09) / 0.15) ** 2)
                if sp > -0.05:
                    np *= max(0.35, 1.0 - (sp + 0.05) * 1.35)
                y -= 0.017 * sy * np * math.exp(-(aa / 0.16) ** 2) * fw
            chin = math.exp(-((sp + 0.60) / 0.18) ** 2) * math.exp(-(aa / 0.30) ** 2)
            y -= 0.008 * sy * chin * fw
            mouth_m = math.exp(-((sp + 0.36) / 0.12) ** 2) * math.exp(-(aa / 0.38) ** 2)
            y -= 0.004 * sy * mouth_m * fw

        row.append(bm.verts.new((cx + x, cy + y, cz + z)))
    verts_grid.append(row)

uv_layer = bm.loops.layers.uv.verify()
eye_uv_v = float(lm["eye_v"])         # 0.5577
mouth_uv_v = float(lm["mouth_v"])     # 0.3232
eye_half_u = 0.5 * abs(float(lm["right_eye_u"]) - float(lm["left_eye_u"]))
# Place eyes squarely near mid-head with comfortable natural forehead & full chin!
head_eye_z = cz + 0.010 * sz
head_mouth_z = cz - 0.048 * sz
k_v = ((eye_uv_v - mouth_uv_v) / max(1e-4, head_eye_z - head_mouth_z)) * 0.88
k_u = (eye_half_u / max(1e-4, 0.0355 * sx)) * 0.94

for vi in range(v_rings):
    for ui in range(u_segs):
        un = (ui + 1) % u_segs
        f = bm.faces.new((verts_grid[vi][ui], verts_grid[vi][un], verts_grid[vi + 1][un], verts_grid[vi + 1][ui]))
        f.normal_update()
        if f.normal.dot(f.calc_center_median() - c_vec) < 0.0:
            f.normal_flip()
        avg_y = sum(v.co.y for v in f.verts) * 0.25 - cy
        avg_z = sum(v.co.z for v in f.verts) * 0.25 - cz
        avg_x = abs(sum(v.co.x for v in f.verts) * 0.25 - cx)
        use_face = (avg_y < -0.006 * sy) and (avg_x < 0.082 * sx) and (-0.114 * sz < avg_z < 0.110 * sz)
        f.material_index = 1 if use_face else 0
        for loop in f.loops:
            co = loop.vert.co
            if use_face:
                u = 0.5 + (co.x - cx) * k_u
                v = eye_uv_v + (co.z - head_eye_z) * k_v
                loop[uv_layer].uv = (max(0.02, min(0.98, u)), max(0.02, min(0.98, v)))
            else:
                loop[uv_layer].uv = (0.12, 0.12)

f_bot = bm.faces.new(list(reversed(verts_grid[0])))
f_bot.normal_update()
if f_bot.normal.z > 0.0: f_bot.normal_flip()
f_top = bm.faces.new(verts_grid[-1])
f_top.normal_update()
if f_top.normal.z < 0.0: f_top.normal_flip()

hmesh = bpy.data.meshes.new("Player_Head")
bm.to_mesh(hmesh); bm.free()
for p in hmesh.polygons: p.use_smooth = True
head = bpy.data.objects.new("Player_Head", hmesh)
head.data.materials.append(m_skin_player)
head.data.materials.append(m_face_player)
H._link(head, p_col)
H.assign_part_weights(head, arm, w_head)

for e in H.build_ears("Player", hc, (sx, sy, sz * 0.94), m_skin_player, p_col):
    H.assign_part_weights(e, arm, w_head)

# Smooth flared neck tapering UP under the jaw cleanly (zero hard step!)
neck = H._loft_tube(
    "Player_Neck",
    [
        (0.0, 0.010, 1.40, 0.072, 0.068, 1.0),
        (0.0, 0.008, 1.46, 0.061, 0.059, 1.0),
        (0.0, 0.005, 1.505, 0.057, 0.056, 1.0),
        (0.0, 0.003, 1.555, 0.058, 0.060, 1.0),
    ],
    segs=20, mat=m_skin_player, col=p_col,
)
H.assign_part_weights(neck, arm, w_neck)

# -------- 2) Soft Natural Hair Cap (full temples/crown, zero bald patch!) + Overlapping Flat Locks --------
bm_h = bmesh.new()
hu_segs, hv_rings = 36, 20
hgrid = []
for vi in range(hv_rings + 1):
    t = vi / hv_rings
    phi = -0.18 + t * (math.pi * 0.495 - (-0.18))
    cp, sp = math.cos(phi), math.sin(phi)
    row = []
    for ui in range(hu_segs):
        a = ui * (2.0 * math.pi / hu_segs)
        ca, sa = math.cos(a), math.sin(a)  # sa<0 front, sa>0 back
        # Strictly fuller & wider than skull everywhere (plus gentle temple volume!)
        rx = 0.104 * sx
        ry = 0.118 * sy
        rz = 0.125 * sz
        if sp > 0.65:
            dk = (sp - 0.65) / 0.35
            rz -= 0.007 * sz * dk * dk
        # Slight natural hair puff at upper sides/temples
        temple_puff = math.exp(-((sp - 0.32) / 0.25) ** 2) * (ca * ca)
        rx += 0.005 * sx * temple_puff
        z_drop = 0.0
        if sa > 0.02:
            z_drop = -0.066 * sz * (1.0 - t) * ((sa - 0.02) / 0.98)
        elif sa < -0.12:
            front_k = (-sa - 0.12) / 0.88
            z_drop = 0.060 * sz * (1.0 - t) * front_k
        else:
            z_drop = 0.006 * sz * (1.0 - t)
        # Subtle organic hair texture ripple (NOT smooth plastic swim cap!)
        rip = 0.0022 * math.sin(a * 11.0 + t * 4.0) + 0.0014 * math.cos(a * 17.0)
        pt = Vector((
            cx + ca * cp * (rx + rip),
            cy + sa * cp * (ry + rip) + 0.010 * sy,
            cz + 0.008 * sz + sp * (rz + rip * 0.6) + z_drop,
        ))
        # Extra rear/crown safety clearance so skull NEVER pokes through!
        d = pt - c_vec
        if d.z > 0.015 or d.y > -0.005:
            sc = 1.04 if d.y > 0.0 else 1.015
            pt = c_vec + Vector((d.x * sc, d.y * sc, d.z * sc + 0.006))
        row.append(bm_h.verts.new(pt))
    hgrid.append(row)

uv_h = bm_h.loops.layers.uv.verify()
for vi in range(hv_rings):
    for ui in range(hu_segs):
        un = (ui + 1) % hu_segs
        f = bm_h.faces.new((hgrid[vi][ui], hgrid[vi][un], hgrid[vi + 1][un], hgrid[vi + 1][ui]))
        f.normal_update()
        if f.normal.dot(f.calc_center_median() - c_vec) < 0.0: f.normal_flip()
        for loop in f.loops: loop[uv_h].uv = (ui / hu_segs, vi / hv_rings)
ftop = bm_h.faces.new(hgrid[-1])
ftop.normal_update()
if ftop.normal.z < 0.0: ftop.normal_flip()
cap_mesh = bpy.data.meshes.new("Player_HairCap")
bm_h.to_mesh(cap_mesh); bm_h.free()
for p in cap_mesh.polygons: p.use_smooth = True
cap_obj = bpy.data.objects.new("Player_HairCap", cap_mesh)
cap_obj.data.materials.append(m_hair_base)
H._link(cap_obj, p_col)
H.assign_part_weights(cap_obj, arm, w_head)

# Overlapping soft flat draped locks across the forehead (NO pointy spikes/teeth!)
def make_soft_lock(name, ang_rad, width, length, z_off, y_off, mat, sway=0.0):
    ca, sa = math.cos(ang_rad), math.sin(ang_rad)
    # 4 vertical rows following forehead curvature smoothly downward
    bm_l = bmesh.new()
    segs_w = 2
    rows = []
    # Tangent perpendicular to radial direction in XY
    tx, ty = -sa, ca
    for ri, (tv, w_fac, drop_y) in enumerate([(0.0, 0.92, 0.0), (0.35, 1.05, -0.003), (0.72, 0.88, -0.004), (1.0, 0.42, -0.001)]):
        r_x = 0.097 * sx
        r_y = 0.106 * sy + y_off + drop_y
        cur_ang = ang_rad + sway * tv
        cca, ssa = math.cos(cur_ang), math.sin(cur_ang)
        mid = Vector((cx + cca * r_x, cy + ssa * r_y, cz + (0.096 + z_off) * sz - length * tv))
        hw = width * 0.5 * w_fac
        v_row = []
        for wi in range(segs_w + 1):
            uf = (wi / segs_w) * 2.0 - 1.0
            # Slight pillowed curve across width of lock so it reads soft & volumetric
            bulge = (1.0 - uf * uf) * 0.0035
            pt = mid + Vector((tx * uf * hw + cca * bulge, ty * uf * hw + ssa * bulge, 0.0))
            v_row.append(bm_l.verts.new(pt))
        rows.append(v_row)
    uv_l = bm_l.loops.layers.uv.verify()
    for ri in range(len(rows) - 1):
        for wi in range(segs_w):
            f = bm_l.faces.new((rows[ri][wi], rows[ri][wi + 1], rows[ri + 1][wi + 1], rows[ri + 1][wi]))
            f.normal_update()
            if f.normal.dot(Vector((ca, sa, 0.0))) < 0.0: f.normal_flip()
            for loop in f.loops: loop[uv_l].uv = (0.5, ri / 3.0)
    lm_mesh = bpy.data.meshes.new(name)
    bm_l.to_mesh(lm_mesh); bm_l.free()
    for p in lm_mesh.polygons: p.use_smooth = True
    lo = bpy.data.objects.new(name, lm_mesh)
    lo.data.materials.append(mat)
    # Double-sided soft hair lock shading
    mat.use_backface_culling = False
    H._link(lo, p_col)
    H.assign_part_weights(lo, arm, w_head)

rng = random.Random(29)
hair_mats = [m_hair_base, m_hair_light, m_hair_dark_s]
# Two staggered overlapping layers of soft flat bangs matching reference_photo.jpg!
for layer_i, (count, y_off, z_off, lmin, lmax) in enumerate([(14, 0.001, -0.004, 0.036, 0.048), (11, 0.005, 0.004, 0.028, 0.040)]):
    for i in range(count):
        frac = (i / max(1, count - 1)) * 2.0 - 1.0
        ang = -math.pi * 0.5 + frac * math.radians(52.0 if layer_i == 0 else 48.0) + rng.uniform(-0.025, 0.025)
        w = rng.uniform(0.021, 0.030)
        ln = rng.uniform(lmin, lmax) * (1.0 - 0.16 * frac * frac)
        sway = rng.uniform(-0.05, 0.05) + frac * 0.03
        mat_l = hair_mats[(i + layer_i) % len(hair_mats)]
        make_soft_lock(f"Player_BangL{layer_i}_{i}", ang, w, ln, z_off, y_off, mat_l, sway)

# -------- 3) Rounded Hoodie Shoulders + Raised Chest Graphic ("MIRROR"!) --------
tw, sw, ww = 1.02, 1.02, 0.98
torso_profiles = [
    (0.0, 0.000, 0.880, 0.184 * ww, 0.128 * tw, 0.92),
    (0.0, 0.000, 0.96, 0.174 * ww, 0.119 * tw, 0.92),
    (0.0, -0.004, 1.09, 0.162 * ww, 0.114 * tw, 0.90),
    (0.0, -0.006, 1.24, 0.180 * tw, 0.122 * tw, 0.90),
    (0.0, -0.004, 1.355, 0.194 * sw, 0.116 * tw, 0.96),
    (0.0, 0.000, 1.405, 0.168 * sw, 0.104 * tw, 1.00),
    (0.0, 0.004, 1.445, 0.126 * sw, 0.088 * tw, 1.00),
    (0.0, 0.006, 1.472, 0.086 * tw, 0.072, 1.00),
]
torso = H._loft_tube("Player_Torso", torso_profiles, segs=28, mat=m_hoodie_yellow, col=p_col, uv_scale=(2.0, 1.0))
H.assign_part_weights(torso, arm, w_torso)

# Raise the graphic print cleanly UP onto the upper-mid chest (z in [0.99, 1.405]!) so "MIRROR" pops!
chest_profs = [
    (0.0, -0.001, 0.99, 0.170 * ww, 0.118 * tw, 0.92),
    (0.0, -0.004, 1.11, 0.164 * ww, 0.116 * tw, 0.90),
    (0.0, -0.006, 1.23, 0.180 * tw, 0.124 * tw, 0.90),
    (0.0, -0.004, 1.34, 0.193 * sw, 0.119 * tw, 0.95),
    (0.0, -0.001, 1.405, 0.168 * sw, 0.106 * tw, 1.00),
]
front = H.build_front_print_overlay("Player_TorsoFront", chest_profs, m_hoodie_front, p_col, segs_u=18)
H.assign_part_weights(front, arm, w_torso)

# Soft continuous draped hood collar
collar_pts = []
for s in range(19):
    ang = math.radians(-128.0 + s * (256.0 / 18.0)) + math.pi * 0.5
    ca, sa = math.cos(ang), math.sin(ang)
    r_x = 0.106 * tw
    r_y = 0.100 * tw if sa > 0 else 0.086
    z_c = 1.448 + (0.016 if sa > 0 else -0.012)
    rad = 0.044 if sa > 0 else 0.022
    collar_pts.append((Vector((ca * r_x, sa * r_y + 0.016, z_c)), rad, rad * 0.74))
collar = H._make_polyline_tube("Player_HoodCollar", collar_pts, segs=12, mat=m_hoodie_yellow, col=p_col)
H.assign_part_weights(collar, arm, lambda _co: {"Chest": 0.88, "Neck": 0.12})

for side, sign in (("L", 1.0), ("R", -1.0)):
    ds = H._make_polyline_tube(
        f"Player_Drawstring_{side}",
        [
            (Vector((sign * 0.044, -0.108 * tw, 1.430)), 0.0052, 0.0052),
            (Vector((sign * 0.048, -0.132 * tw, 1.335)), 0.0050, 0.0050),
            (Vector((sign * 0.050, -0.132 * tw, 1.245)), 0.0060, 0.0060),
        ],
        segs=8, mat=m_hoodie_yellow, col=p_col,
    )
    H.assign_part_weights(ds, arm, lambda _co: {"Chest": 1.0})

# Seamless rounded sleeves + smooth deltoid blend into torso (NO boxy 90° ledges!)
for side, sign in (("L", 1.0), ("R", -1.0)):
    w_arm = H.make_arm_weight_fn(side, joints)
    sh = Vector(joints[f"sh_{side}"])
    el = Vector(joints[f"el_{side}"])
    wr = Vector(joints[f"wr_{side}"])
    ha = Vector(joints[f"ha_{side}"])
    # Smoothly rounded shoulder deltoid tucked slightly INSIDE torso slope
    deltoid = H._make_sphere_part(
        f"Player_Deltoid_{side}",
        sh + Vector((-sign * 0.014, 0.0, -0.010)),
        (0.068 * tw, 0.068 * tw, 0.066),
        segs=16, rings=12, mat=m_hoodie_yellow, col=p_col,
    )
    H.assign_part_weights(deltoid, arm, lambda _co, s=side: {"Chest": 0.45, f"UpperArm.{s}": 0.55})

    arm_mesh = H._make_polyline_tube(
        f"Player_Arm_{side}",
        [
            (sh + Vector((-sign * 0.048, 0.0, -0.012)), 0.056 * tw, 0.056),
            (sh + Vector((sign * 0.005, 0.0, -0.018)), 0.058 * tw, 0.058),
            (sh.lerp(el, 0.46), 0.054 * tw, 0.054),
            (el, 0.049 * tw, 0.049),
            (el.lerp(wr, 0.52), 0.044 * tw, 0.044),
            (wr.lerp(ha, 0.14), 0.036 * tw, 0.036),
        ],
        segs=18, mat=m_hoodie_yellow, col=p_col,
    )
    H.assign_part_weights(arm_mesh, arm, w_arm)

# Restore NLA tracks untouched!
for tname, muted in orig_mutes:
    tr = arm.animation_data.nla_tracks.get(tname)
    if tr:
        tr.mute = muted

# Export upgraded player.glb at clean origin (0,0,0)!
bpy.context.view_layer.update()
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

# Re-render avatar_closeup.png, avatar_3q.png, and bar_windows_jukebox.png!
scene = bpy.context.scene
scene.eevee.taa_render_samples = 28
bar_col = bpy.data.collections["BarInterior"]
lights_col = bpy.data.collections["BarLights"]
bar_col.hide_render = True
lights_col.hide_render = True
for cname in ("NPC_Bartender", "NPC_Regular", "NPC_Buddy", "NPC_Jukebox", "NPC_Bouncer"):
    bpy.data.collections[cname].hide_render = True

for tr in arm.animation_data.nla_tracks:
    tr.mute = (tr.name != "HoldIdle")
scene.frame_set(15)

def sl(nm, loc, en, col_rgb, sz_l):
    ld = bpy.data.lights.new(nm, type="AREA"); ld.energy = en; ld.color = col_rgb; ld.size = sz_l
    lo = bpy.data.objects.new(nm, ld); lo.location = Vector(loc)
    lo.rotation_euler = (Vector((0.0, 0.0, 1.44)) - lo.location).to_track_quat("-Z", "Y").to_euler()
    C.link_to_collection(lo, scene.collection)
    return lo

l1 = sl("_V4K", (-1.3, -2.5, 2.2), 145.0, (1.0, 0.93, 0.85), 1.6)
l2 = sl("_V4F", (1.6, -1.9, 1.8), 75.0, (0.76, 0.88, 1.0), 1.8)
l3 = sl("_V4R", (0.5, 2.2, 2.3), 90.0, (0.85, 0.92, 1.0), 1.4)

scene.render.resolution_x, scene.render.resolution_y = 900, 900
cam_cu = bpy.data.objects["Cam_AvatarCloseup"]
cam_cu.location = Vector((-0.12, -1.16, 1.54))
cam_cu.rotation_euler = (Vector((0.0, -0.02, 1.49)) - cam_cu.location).to_track_quat("-Z", "Y").to_euler()
scene.camera = cam_cu
scene.render.filepath = str(RENDERS / "avatar_closeup.png")
bpy.ops.render.render(write_still=True)

scene.render.resolution_x, scene.render.resolution_y = 800, 1000
scene.camera = bpy.data.objects["Cam_Avatar3Q"]
scene.render.filepath = str(RENDERS / "avatar_3q.png")
bpy.ops.render.render(write_still=True)

for lt in (l1, l2, l3):
    bpy.data.objects.remove(lt, do_unlink=True)

# Restore full dressed bar & render bar_windows_jukebox.png to prove zero bald patch from rear/side!
bar_col.hide_render = False
lights_col.hide_render = False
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
