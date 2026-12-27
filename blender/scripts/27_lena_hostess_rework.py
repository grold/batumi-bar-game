"""Rework Lena (NPC_Jukebox / Lena_Armature) into a clothed, tasteful PG-13 retro pub waitress / sporty hostess.
Keeps Lena_Armature name, exact bones, scale, grounding (minZ == 0), +Z glTF forward, and Idle/Talk/Walk tracks intact.
"""

from __future__ import annotations

import math
import importlib.util
from pathlib import Path

SCRIPTS_DIR = WORKSPACE / "blender" / "scripts"
spec_c = importlib.util.spec_from_file_location("common_bar", SCRIPTS_DIR / "01_common.py")
C = importlib.util.module_from_spec(spec_c)
spec_c.loader.exec_module(C)

spec_h = importlib.util.spec_from_file_location("chars_lib", SCRIPTS_DIR / "05_characters_lib.py")
H = importlib.util.module_from_spec(spec_h)
spec_h.loader.exec_module(H)

import numpy as np
from PIL import Image, ImageDraw, ImageFont
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

BTEX = WORKSPACE / "blender" / "textures"
BTEX.mkdir(parents=True, exist_ok=True)
MODELS_DIR = WORKSPACE / "game" / "public" / "models"
RENDERS_DIR = BLENDER_DIR / "renders"
RENDERS_DIR.mkdir(parents=True, exist_ok=True)
BLEND_PATH = BLENDER_DIR / "bar_game.blend"

# -------- 1) Crisp unmirrored cream "PINTA" front tee texture (PIL) --------
tee_path = BTEX / "lena_pinta_tee.png"
W, Hpx = 512, 512
rng = np.random.default_rng(7)
cream = np.array([246.0, 241.0, 230.0], dtype=np.float32)  # #f6f1e6
noise = rng.normal(0.0, 2.2, (Hpx, W, 1)).astype(np.float32)
# Subtle vertical knit ribbing
xs = np.arange(W, dtype=np.float32)[None, :, None]
knit = np.sin(xs * 0.9) * 1.4
arr = np.clip(cream + noise + knit, 0, 255).astype(np.uint8)
img_tee = Image.fromarray(arr, mode="RGB")
draw = ImageDraw.Draw(img_tee)

orange = (232, 90, 28)   # #e85a1c
orange_dark = (188, 62, 16)
# Retro sporty chest stripes behind lettering
draw.rectangle([48, 178, 464, 186], fill=orange)
draw.rectangle([48, 282, 464, 290], fill=orange)

font_candidates = [
    "/usr/share/fonts/noto/NotoSans-Bold.ttf",
    "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/liberation/LiberationSans-Bold.ttf",
]
font_big = font_small = None
for fp in font_candidates:
    if Path(fp).exists():
        font_big = ImageFont.truetype(fp, 86)
        font_small = ImageFont.truetype(fp, 24)
        break
if font_big is None:
    font_big = ImageFont.load_default()
    font_small = ImageFont.load_default()

text = "PINTA"
bb = draw.textbbox((0, 0), text, font=font_big)
tw_px, th_px = bb[2] - bb[0], bb[3] - bb[1]
tx = (W - tw_px) * 0.5 - bb[0]
ty = 232 - th_px * 0.5 - bb[1]
draw.text((tx + 2, ty + 3), text, font=font_big, fill=orange_dark)
draw.text((tx, ty), text, font=font_big, fill=orange)

sub = "BATUMI"
sbb = draw.textbbox((0, 0), sub, font=font_small)
sw_px = sbb[2] - sbb[0]
draw.text(((W - sw_px) * 0.5 - sbb[0], 304), sub, font=font_small, fill=orange_dark)
img_tee.save(tee_path)

# Also subtle warm chestnut hair strand texture so ponytail & cap look rich, not flat plastic
hair_path = BTEX / "lena_hair_chestnut.png"
hrng = np.random.default_rng(19)
hbase = np.array([102.0, 50.0, 26.0], dtype=np.float32)  # warm chestnut/auburn
hx = hrng.normal(0.0, 1.0, (1, 256)).astype(np.float32)
hstrip = np.array(Image.fromarray(np.clip(hx * 28 + 128, 0, 255).astype(np.uint8)).resize((256, 256)), dtype=np.float32) - 128.0
hgrad = np.linspace(0.84, 1.15, 256, dtype=np.float32)[:, None]
hrgb = np.zeros((256, 256, 3), dtype=np.float32)
for ch, m in enumerate([1.0, 0.72, 0.54]):
    hrgb[:, :, ch] = hbase[ch] * hgrad + hstrip * 0.75 * m
Image.fromarray(np.clip(hrgb, 0, 255).astype(np.uint8)).save(hair_path)

# -------- 2) Materials --------
def _srgb_lin(hx):
    hx = hx.lstrip("#")
    vals = [int(hx[i:i+2], 16) / 255.0 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in vals) + (1.0,)

def _make_tex_mat(name, path, roughness=0.72, sheen=0.22, extension="CLIP"):
    old = bpy.data.materials.get(name)
    if old:
        bpy.data.materials.remove(old, do_unlink=True)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = roughness
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen
    img = bpy.data.images.load(str(path), check_existing=False)
    img.pack()
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    tex.extension = extension
    tc = nt.nodes.new("ShaderNodeTexCoord")
    nt.links.new(tc.outputs["UV"], tex.inputs["Vector"])
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return m

m_skin = bpy.data.materials.get("mat_skin_fair") or C.make_mat("mat_skin_fair", (0.78, 0.56, 0.44), roughness=0.52)
m_tee_cream = C.make_mat("mat_lena_tee_cream", _srgb_lin("#f6f1e6"), roughness=0.76, sheen=0.28)
m_tee_front = _make_tex_mat("mat_lena_tee_front", tee_path, roughness=0.74, sheen=0.25, extension="CLIP")
m_orange = C.make_mat("mat_lena_orange", _srgb_lin("#e85a1c"), roughness=0.66, sheen=0.25)
m_white = C.make_mat("mat_lena_white", _srgb_lin("#f5f5f2"), roughness=0.70, sheen=0.18)
m_gum = C.make_mat("mat_lena_gum_sole", _srgb_lin("#b87a38"), roughness=0.72)
m_hair = _make_tex_mat("mat_lena_hair_chestnut", hair_path, roughness=0.52, sheen=0.36, extension="REPEAT")
m_brow = C.make_mat("mat_lena_brow", _srgb_lin("#5a2b14"), roughness=0.62)
m_lips = C.make_mat("mat_lena_lips", _srgb_lin("#c45558"), roughness=0.42, coat=0.25)

# -------- 3) Prepare Lena_Armature untouched at origin for clean geometry & export --------
col = bpy.data.collections.get("NPC_Jukebox")
arm = bpy.data.objects.get("Lena_Armature")
if not col or not arm:
    raise RuntimeError("Missing NPC_Jukebox or Lena_Armature")

orig_loc = arm.location.copy()
orig_rot = arm.rotation_euler.copy()
orig_mutes = [(t.name, t.mute) for t in arm.animation_data.nla_tracks]

for t in arm.animation_data.nla_tracks:
    t.mute = True
arm.animation_data.action = None
for pb in arm.pose.bones:
    pb.rotation_mode = "XYZ"
    pb.rotation_euler = (0.0, 0.0, 0.0)
    pb.location = (0.0, 0.0, 0.0)
arm.location = Vector((0.0, 0.0, 0.0))
arm.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
bpy.context.view_layer.update()

def bone_head(bn):
    return tuple(arm.data.bones[bn].head_local)
def bone_tail(bn):
    return tuple(arm.data.bones[bn].tail_local)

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

# Remove old green boxy sweater, bob curtains, headphones, denim pants, black boots
remove_names = {
    "Lena_Torso", "Lena_Arm_L", "Lena_Arm_R",
    "Lena_Pelvis", "Lena_Leg_L", "Lena_Leg_R",
    "Lena_Sole_L", "Lena_Sole_R", "Lena_Shoe_L", "Lena_Shoe_R",
    "Lena_HairCap", "Lena_BobCurtain_L", "Lena_BobCurtain_R",
    "Lena_HPBand", "Lena_HPCup_L", "Lena_HPCup_R",
}
for o in list(col.all_objects):
    if o.name in remove_names or o.name.startswith("Lena_Hostess_"):
        bpy.data.objects.remove(o, do_unlink=True)

# Match brow & smile lip materials to warm hostess look
for bn in ("Lena_Brow_L", "Lena_Brow_R"):
    bo = bpy.data.objects.get(bn)
    if bo:
        bo.data.materials.clear()
        bo.data.materials.append(m_brow)
mo = bpy.data.objects.get("Lena_Mouth")
if mo:
    mo.data.materials.clear()
    mo.data.materials.append(m_lips)

# Gently push eyes/brows/mouth 0.002m forward? No, keep untouched — already verified clean!

# -------- 4) Hair: Warm Chestnut/Auburn HairCap + High Sporty Ponytail + Orange Scrunchie --------
hs = 0.95
hc = (0.0, -0.008, 1.618 * hs)  # (0, -0.008, 1.5371)
cx, cy, cz = hc
h_sc = (0.94, 0.94, 0.96)
sx, sy, sz = h_sc
c_vec = Vector(hc)

bm_h = bmesh.new()
hu_segs, hv_rings = 32, 18
hgrid = []
for vi in range(hv_rings + 1):
    t = vi / hv_rings
    phi = -0.14 + t * (math.pi * 0.495 - (-0.14))
    cp, sp = math.cos(phi), math.sin(phi)
    row = []
    for ui in range(hu_segs):
        a = ui * (2.0 * math.pi / hu_segs)
        ca, sa = math.cos(a), math.sin(a)
        rx = 0.098 * sx
        ry = 0.114 * sy
        rz = 0.124 * sz
        if sp > 0.65:
            dk = (sp - 0.65) / 0.35
            rz -= 0.007 * sz * dk * dk
        z_drop = 0.0
        if sa > 0.05:
            z_drop = -0.058 * sz * (1.0 - t) * ((sa - 0.05) / 0.95)
        elif sa < -0.10:
            front_k = (-sa - 0.10) / 0.90
            z_drop = 0.056 * sz * (1.0 - t) * front_k
        else:
            z_drop = 0.010 * sz * (1.0 - t)
        pt = Vector((cx + ca * cp * rx, cy + sa * cp * ry + 0.006 * sy, cz + 0.006 * sz + sp * rz + z_drop))
        d = pt - c_vec
        if d.z > 0.012 or d.y > -0.005:
            sc = 1.055 if d.y > 0.0 else 1.03
            pt = c_vec + Vector((d.x * sc, d.y * sc, d.z * sc + 0.005))
        row.append(bm_h.verts.new(pt))
    hgrid.append(row)

uv_h = bm_h.loops.layers.uv.verify()
for vi in range(hv_rings):
    for ui in range(hu_segs):
        un = (ui + 1) % hu_segs
        f = bm_h.faces.new((hgrid[vi][ui], hgrid[vi][un], hgrid[vi + 1][un], hgrid[vi + 1][ui]))
        f.normal_update()
        if f.normal.dot(f.calc_center_median() - c_vec) < 0.0:
            f.normal_flip()
        for loop in f.loops:
            loop[uv_h].uv = (ui / hu_segs * 2.0, vi / hv_rings)
ftop = bm_h.faces.new(hgrid[-1])
ftop.normal_update()
if ftop.normal.z < 0.0:
    ftop.normal_flip()
for loop in ftop.loops:
    loop[uv_h].uv = (0.5, 0.98)

cap_mesh = bpy.data.meshes.new("Lena_Hostess_HairCap")
bm_h.to_mesh(cap_mesh)
bm_h.free()
for p in cap_mesh.polygons:
    p.use_smooth = True
cap_obj = bpy.data.objects.new("Lena_Hostess_HairCap", cap_mesh)
cap_obj.data.materials.append(m_hair)
H._link(cap_obj, col)
H.assign_part_weights(cap_obj, arm, w_head)

# Subtle swept hair bangs/side wisps framing temples neatly above eyebrows
for side, sign in (("L", 1.0), ("R", -1.0)):
    wisp = H._make_polyline_tube(
        f"Lena_Hostess_HairWisp_{side}",
        [
            (Vector((cx + sign * 0.032, cy - 0.088, cz + 0.084)), 0.024, 0.012),
            (Vector((cx + sign * 0.066, cy - 0.068, cz + 0.062)), 0.022, 0.011),
            (Vector((cx + sign * 0.085, cy - 0.036, cz + 0.016)), 0.014, 0.010),
        ],
        segs=10, mat=m_hair, col=col,
    )
    H.assign_part_weights(wisp, arm, w_head)

# Orange scrunchie ring at upper back crown
bm_sc = bmesh.new()
maj_s, min_s = 20, 10
R_sc, r_sc = 0.036, 0.014
sgrid = []
for i in range(maj_s):
    a = i * math.tau / maj_s
    ca, sa = math.cos(a), math.sin(a)
    row = []
    for j in range(min_s):
        b = j * math.tau / min_s
        cb, sb = math.cos(b), math.sin(b)
        row.append(bm_sc.verts.new(((R_sc + r_sc * cb) * ca, (R_sc + r_sc * cb) * sa, r_sc * sb)))
    sgrid.append(row)
for i in range(maj_s):
    inext = (i + 1) % maj_s
    for j in range(min_s):
        jn = (j + 1) % min_s
        bm_sc.faces.new((sgrid[i][j], sgrid[inext][j], sgrid[inext][jn], sgrid[i][jn]))
bmesh.ops.recalc_face_normals(bm_sc, faces=bm_sc.faces)
# Place tilted cleanly at upper back crown
sc_mat = Matrix.Translation(Vector((cx, cy + 0.104, cz + 0.066))) @ Euler((math.radians(52.0), 0.0, 0.0)).to_matrix().to_4x4()
bmesh.ops.transform(bm_sc, matrix=sc_mat, verts=bm_sc.verts)
sc_mesh = bpy.data.meshes.new("Lena_Hostess_Scrunchie")
bm_sc.to_mesh(sc_mesh)
bm_sc.free()
for p in sc_mesh.polygons:
    p.use_smooth = True
sc_obj = bpy.data.objects.new("Lena_Hostess_Scrunchie", sc_mesh)
sc_obj.data.materials.append(m_orange)
H._link(sc_obj, col)
H.assign_part_weights(sc_obj, arm, w_head)

# Bouncy high sporty ponytail sweeping out from scrunchie and curving gracefully down!
pony = H._make_polyline_tube(
    "Lena_Hostess_Ponytail",
    [
        (Vector((cx, cy + 0.095, cz + 0.062)), 0.030, 0.028),
        (Vector((cx, cy + 0.145, cz + 0.068)), 0.042, 0.036),
        (Vector((cx, cy + 0.184, cz + 0.024)), 0.046, 0.038),
        (Vector((cx, cy + 0.194, cz - 0.056)), 0.040, 0.032),
        (Vector((cx, cy + 0.178, cz - 0.145)), 0.028, 0.022),
        (Vector((cx, cy + 0.160, cz - 0.215)), 0.011, 0.010),
    ],
    segs=16, mat=m_hair, col=col,
)
H.assign_part_weights(pony, arm, w_head)

# -------- 5) Top: Fitted Cream Sporty Waitress Tee + Burnt-Orange Trim & "PINTA" Chest Print --------
torso_profs = [
    (0.0, -0.002, 0.878, 0.132, 0.092, 0.96),   # fitted waist hem meeting top of orange shorts cleanly!
    (0.0, -0.004, 0.955, 0.122, 0.088, 0.96),   # athletic slim waist
    (0.0, -0.008, 1.075, 0.134, 0.098, 0.94),   # ribcage
    (0.0, -0.016, 1.185, 0.150, 0.114, 0.92),   # tasteful fitted chest contour
    (0.0, -0.008, 1.285, 0.158, 0.104, 0.95),   # upper chest/shoulders
    (0.0, 0.002, 1.350, 0.128, 0.086, 0.98),    # sloped shoulders
    (0.0, 0.005, 1.385, 0.068, 0.062, 1.00),    # neckline
]
torso = H._loft_tube("Lena_Hostess_Tee", torso_profs, segs=28, mat=m_tee_cream, col=col)
H.assign_part_weights(torso, arm, w_torso)

# Front "PINTA" chest emblem panel (unmirrored, upright!)
chest_profs = [
    (0.0, -0.006, 1.045, 0.132, 0.096, 0.94),
    (0.0, -0.014, 1.145, 0.147, 0.111, 0.92),
    (0.0, -0.016, 1.215, 0.152, 0.114, 0.92),
    (0.0, -0.008, 1.295, 0.156, 0.102, 0.95),
    (0.0, 0.000, 1.348, 0.126, 0.086, 0.98),
]
front_logo = H.build_front_print_overlay("Lena_Hostess_TeeLogo", chest_profs, m_tee_front, col, segs_u=18)
H.assign_part_weights(front_logo, arm, w_torso)

# Helper for snug trim bands
def _make_band(name, z0, z1, rx0, ry0, rx1, ry1, cy0, cy1, mat, wfn):
    band = H._loft_tube(name, [(0.0, cy0, z0, rx0, ry0, 0.96), (0.0, cy1, z1, rx1, ry1, 0.96)], segs=26, mat=mat, col=col, cap_bottom=False, cap_top=False)
    H.assign_part_weights(band, arm, wfn)
    return band

# Orange collar trim & bottom hem trim on tee!
_make_band("Lena_Hostess_CollarTrim", 1.368, 1.394, 0.086, 0.072, 0.072, 0.064, 0.002, 0.005, m_orange, lambda _co: {"Chest": 0.85, "Neck": 0.15})
_make_band("Lena_Hostess_HemTrim", 0.870, 0.900, 0.138, 0.098, 0.135, 0.095, -0.002, -0.002, m_orange, w_torso)

# -------- 6) Short Cap Sleeves + Bare Athletic Arms --------
for side, sign in (("L", 1.0), ("R", -1.0)):
    w_arm = H.make_arm_weight_fn(side, joints)
    sh = Vector(joints[f"sh_{side}"])
    el = Vector(joints[f"el_{side}"])
    wr = Vector(joints[f"wr_{side}"])
    ha = Vector(joints[f"ha_{side}"])

    # Rounded cream tee cap sleeve
    delt = H._make_sphere_part(
        f"Lena_Hostess_ShCap_{side}",
        sh + Vector((-sign * 0.010, 0.0, -0.008)),
        (0.056, 0.056, 0.054), segs=14, rings=10, mat=m_tee_cream, col=col,
    )
    H.assign_part_weights(delt, arm, lambda _co, s=side: {"Chest": 0.45, f"UpperArm.{s}": 0.55})

    cap_end = sh.lerp(el, 0.36)
    sleeve = H._make_polyline_tube(
        f"Lena_Hostess_Sleeve_{side}",
        [
            (sh + Vector((-sign * 0.036, 0.0, -0.008)), 0.050, 0.050),
            (sh + Vector((sign * 0.004, 0.0, -0.012)), 0.052, 0.052),
            (cap_end, 0.046, 0.046),
        ],
        segs=16, mat=m_tee_cream, col=col,
    )
    H.assign_part_weights(sleeve, arm, w_arm)

    # Burnt-orange athletic sleeve cuff trim
    cuff_a = sh.lerp(el, 0.31)
    cuff_b = sh.lerp(el, 0.40)
    cuff = H._make_polyline_tube(
        f"Lena_Hostess_SleeveTrim_{side}",
        [(cuff_a, 0.049, 0.049), (cuff_b, 0.047, 0.047)],
        segs=16, mat=m_orange, col=col,
    )
    H.assign_part_weights(cuff, arm, w_arm)

    # Smooth bare skin arm from inside sleeve down into hand
    bare_arm = H._make_polyline_tube(
        f"Lena_Hostess_BareArm_{side}",
        [
            (sh.lerp(el, 0.30), 0.041, 0.041),
            (sh.lerp(el, 0.62), 0.039, 0.039),
            (el, 0.036, 0.036),
            (el.lerp(wr, 0.52), 0.033, 0.033),
            (wr.lerp(ha, 0.14), 0.027, 0.027),
        ],
        segs=14, mat=m_skin, col=col,
    )
    H.assign_part_weights(bare_arm, arm, w_arm)

# -------- 7) Fitted Retro Bright-Orange Waitress Shorts with White Piping & Hem Trim --------
shorts_body = H._loft_tube(
    "Lena_Hostess_ShortsWaist",
    [
        (0.0, 0.002, 0.720, 0.156, 0.108, 0.90),
        (0.0, 0.003, 0.790, 0.158, 0.110, 0.90),
        (0.0, 0.000, 0.858, 0.138, 0.098, 0.92),
        (0.0, -0.001, 0.882, 0.133, 0.094, 0.94),
    ],
    segs=24, mat=m_orange, col=col,
)
H.assign_part_weights(shorts_body, arm, lambda _co: {"Hips": 1.0})

# Bare legs + orange short leg cuffs + white piping + white crew socks + orange sock stripes + white retro sneakers with gum soles!
for side, sign in (("L", 1.0), ("R", -1.0)):
    hip = Vector(joints[f"hip_{side}"])
    kn = Vector(joints[f"kn_{side}"])
    an = Vector(joints[f"an_{side}"])
    w_leg = H.make_leg_weight_fn(side, joints)

    # Short orange thigh cuff
    sh_top = hip + Vector((sign * 0.002, 0.0, 0.00))
    sh_bot = hip.lerp(kn, 0.42)
    short_leg = H._make_polyline_tube(
        f"Lena_Hostess_ShortLeg_{side}",
        [(sh_top, 0.081, 0.086), (hip.lerp(kn, 0.22), 0.078, 0.082), (sh_bot, 0.073, 0.076)],
        segs=16, mat=m_orange, col=col,
    )
    H.assign_part_weights(short_leg, arm, w_leg)

    # Crisp white hem trim ring at bottom of shorts leg
    hem_a = hip.lerp(kn, 0.38)
    hem_b = hip.lerp(kn, 0.44)
    hem_ring = H._make_polyline_tube(
        f"Lena_Hostess_ShortHem_{side}",
        [(hem_a, 0.076, 0.079), (hem_b, 0.074, 0.077)],
        segs=16, mat=m_white, col=col,
    )
    H.assign_part_weights(hem_ring, arm, w_leg)

    # Crisp white side stripe piping down outer hip & short leg
    pipe = H._make_polyline_tube(
        f"Lena_Hostess_ShortPipe_{side}",
        [
            (Vector((sign * 0.136, 0.0, 0.870)), 0.007, 0.008),
            (Vector((sign * 0.159, 0.0, 0.785)), 0.008, 0.009),
            (Vector((sign * (abs(sh_bot.x) + 0.073), 0.0, sh_bot.z)), 0.007, 0.009),
        ],
        segs=8, mat=m_white, col=col,
    )
    H.assign_part_weights(pipe, arm, lambda co, s=side: {"Hips": 1.0} if co.z > 0.79 else {f"Thigh.{s}": 1.0})

    # Bare shapely skin leg (from inside shorts cuff down to sock!)
    bare_leg = H._make_polyline_tube(
        f"Lena_Hostess_BareLeg_{side}",
        [
            (hip.lerp(kn, 0.32), 0.067, 0.069),
            (hip.lerp(kn, 0.66), 0.059, 0.061),
            (kn, 0.052, 0.054),
            (kn.lerp(an, 0.36), 0.051, 0.053),  # gentle calf contour
            (kn.lerp(an, 0.72), 0.042, 0.044),
            (an, 0.036, 0.038),
        ],
        segs=16, mat=m_skin, col=col,
    )
    H.assign_part_weights(bare_leg, arm, w_leg)

    # White crew sock (z ~ 0.080 .. 0.220)
    sock_top = kn.lerp(an, 0.64)  # ~0.22m
    sock_mid = kn.lerp(an, 0.82)
    sock = H._make_polyline_tube(
        f"Lena_Hostess_Sock_{side}",
        [(sock_top, 0.048, 0.050), (sock_mid, 0.043, 0.045), (an, 0.040, 0.042)],
        segs=16, mat=m_white, col=col,
    )
    H.assign_part_weights(sock, arm, w_leg)

    # Twin orange athletic stripes near top of crew sock!
    for si, (ta, tb) in enumerate([(0.66, 0.685), (0.705, 0.730)]):
        st = H._make_polyline_tube(
            f"Lena_Hostess_SockStripe_{side}_{si}",
            [(kn.lerp(an, ta), 0.0495, 0.0515), (kn.lerp(an, tb), 0.0485, 0.0505)],
            segs=16, mat=m_orange, col=col,
        )
        H.assign_part_weights(st, arm, w_leg)

    # White retro sneakers with amber/gum rubber soles strictly grounded at z = 0.0!
    fx = an.x
    sole = H._make_sphere_part(
        f"Lena_Hostess_Sole_{side}", (fx, -0.050, 0.020), (0.048, 0.122, 0.020),
        segs=16, rings=8, mat=m_gum, col=col, flatten_bottom_z=0.0,
    )
    H.assign_part_weights(sole, arm, lambda _co, s=side: {f"Foot.{s}": 1.0})

    upper = H._make_sphere_part(
        f"Lena_Hostess_Shoe_{side}", (fx, -0.046, 0.054), (0.045, 0.112, 0.038),
        segs=16, rings=10, mat=m_white, col=col,
    )
    H.assign_part_weights(upper, arm, lambda _co, s=side: {f"Foot.{s}": 1.0})

    # Tiny orange retro accent stripe on outer side of sneaker
    accent = H._make_sphere_part(
        f"Lena_Hostess_ShoeStripe_{side}", (fx + sign * 0.040, -0.044, 0.050), (0.009, 0.046, 0.011),
        segs=10, rings=6, mat=m_orange, col=col, rot=(0.08, 0.0, sign * 0.06),
    )
    H.assign_part_weights(accent, arm, lambda _co, s=side: {f"Foot.{s}": 1.0})

# Verify grounding minZ across all Lena meshes
bpy.context.view_layer.update()
min_z = min(v.co.z for o in col.all_objects if o.type == "MESH" for v in o.data.vertices)
max_z = max(v.co.z for o in col.all_objects if o.type == "MESH" for v in o.data.vertices)

# Restore NLA tracks untouched and export npc_jukebox.glb at origin facing -Y (glTF +Z)!
for tname, muted in orig_mutes:
    tr = arm.animation_data.nla_tracks.get(tname)
    if tr:
        tr.mute = muted

bpy.ops.object.select_all(action="DESELECT")
for o in col.all_objects:
    o.hide_set(False)
    o.hide_viewport = False
    o.select_set(True)
bpy.context.view_layer.objects.active = arm
out_path = MODELS_DIR / "npc_jukebox.glb"
bpy.ops.export_scene.gltf(
    filepath=str(out_path),
    export_format="GLB",
    use_selection=True,
    export_yup=True,
    export_apply=False,
    export_materials="EXPORT",
    export_image_format="AUTO",
    export_texcoords=True,
    export_normals=True,
    export_skins=True,
    export_animations=True,
    export_animation_mode="NLA_TRACKS",
    export_nla_strips=True,
    export_force_sampling=True,
)
raw_bytes = out_path.stat().st_size

# -------- 8) Render isolated front + 3/4 + back check composite -> lena_hostess.png --------
scene = bpy.context.scene
orig_cam = scene.camera
orig_res = (scene.render.resolution_x, scene.render.resolution_y)
orig_samples = scene.eevee.taa_render_samples
scene.eevee.taa_render_samples = 28

hidden_cols = []
for cname, cobj in bpy.data.collections.items():
    if cname != "NPC_Jukebox":
        hidden_cols.append((cobj, cobj.hide_render))
        cobj.hide_render = True

# Play Idle frame 1 cleanly
for tr in arm.animation_data.nla_tracks:
    tr.mute = (tr.name != "Idle")
scene.frame_set(1)

def _sl(nm, loc, en, rgb, sz_l):
    ld = bpy.data.lights.new(nm, type="AREA")
    ld.energy, ld.color, ld.size = en, rgb, sz_l
    lo = bpy.data.objects.new(nm, ld)
    lo.location = Vector(loc)
    lo.rotation_euler = (Vector((0.0, 0.0, 0.95)) - lo.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(lo)
    return lo

l1 = _sl("_LK", (-1.4, -2.5, 2.2), 145.0, (1.0, 0.94, 0.88), 1.6)
l2 = _sl("_LF", (1.6, -1.9, 1.6), 75.0, (0.80, 0.90, 1.0), 1.8)
l3 = _sl("_LR", (0.4, 2.4, 2.2), 110.0, (1.0, 0.92, 0.82), 1.6)

cd = bpy.data.cameras.new("_LenaCheckCam")
cd.lens = 42.0
co = bpy.data.objects.new("_LenaCheckCam", cd)
scene.collection.objects.link(co)
scene.camera = co
scene.render.resolution_x, scene.render.resolution_y = 600, 900

shots = [
    ("front", (0.0, -2.75, 0.96), (0.0, 0.0, 0.86)),
    ("q34", (-1.85, -2.20, 1.15), (0.0, 0.0, 0.90)),
    ("back34", (1.55, 2.25, 1.24), (0.0, 0.0, 1.00)),
]
shot_paths = []
for sname, cloc, ctgt in shots:
    co.location = Vector(cloc)
    co.rotation_euler = (Vector(ctgt) - co.location).to_track_quat("-Z", "Y").to_euler()
    sp = RENDERS_DIR / f"_lena_{sname}.png"
    scene.render.filepath = str(sp)
    bpy.ops.render.render(write_still=True)
    shot_paths.append(sp)

# Stitch 3 panels into blender/renders/lena_hostess.png
imgs = [Image.open(p).convert("RGB") for p in shot_paths]
comp = Image.new("RGB", (600 * 3, 900), (24, 26, 36))
for i, im in enumerate(imgs):
    comp.paste(im, (i * 600, 0))
comp_path = RENDERS_DIR / "lena_hostess.png"
comp.save(comp_path)
for p in shot_paths:
    try: p.unlink()
    except OSError: pass

# Cleanup temp lights/cam & restore full scene + Lena placement!
for lt in (l1, l2, l3):
    bpy.data.objects.remove(lt, do_unlink=True)
bpy.data.objects.remove(co, do_unlink=True)
bpy.data.cameras.remove(cd)
for cobj, hr in hidden_cols:
    cobj.hide_render = hr
if orig_cam:
    scene.camera = orig_cam
scene.render.resolution_x, scene.render.resolution_y = orig_res
scene.eevee.taa_render_samples = orig_samples

for tname, muted in orig_mutes:
    tr = arm.animation_data.nla_tracks.get(tname)
    if tr:
        tr.mute = muted
arm.location = orig_loc
arm.rotation_euler = orig_rot
bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_PATH))

RESULT = {
    "out": str(out_path),
    "raw_bytes": raw_bytes,
    "tracks": [t.name for t in arm.animation_data.nla_tracks],
    "min_z": round(min_z, 5),
    "max_z": round(max_z, 5),
    "render": str(comp_path),
}
