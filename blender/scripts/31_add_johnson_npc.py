#!/usr/bin/env python3
"""Build Harry Johnson (Джонсон / Гарри Джонсон), Batumi's beloved eccentric boulevard dandy.

Standalone & idempotent:
- Reuses modeling, vertex AO, PBR material, animation & GLB export helpers from
  30_rebuild_npcs_anatomical.py without modifying bar_game.blend or indoor NPCs.
- Creates a fresh 19-bone Igor-proportioned skeleton (Johnson_Armature) facing -Y
  in Blender (+Z glTF forward) with DrinkSocket, Hand.L/R, Head, and Hips.
- Exports game/public/models/npc_johnson.glb with seamless Idle / Talk / Walk clips.
- Optionally renders 4 EEVEE verification angles to --renders-dir (default /tmp/johnson-renders).
"""

from __future__ import annotations

import argparse
import importlib.util
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = Path(__file__).resolve().parent
WORKSPACE = SCRIPT_DIR.parent.parent
MODELS_DIR = WORKSPACE / "game" / "public" / "models"
TEX_DIR = SCRIPT_DIR.parent / "textures"

# Load shared anatomical NPC helpers without executing 30_rebuild_npcs_anatomical.main()
_MOD_SPEC = importlib.util.spec_from_file_location(
    "npc_lib_v2", SCRIPT_DIR / "30_rebuild_npcs_anatomical.py"
)
npc_lib = importlib.util.module_from_spec(_MOD_SPEC)
sys.modules[_MOD_SPEC.name] = npc_lib
_MOD_SPEC.loader.exec_module(npc_lib)


def _reset_empty_scene() -> None:
    """Clear current empty/default objects cleanly without calling read_factory_settings."""
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for col in list(bpy.data.collections):
        bpy.data.collections.remove(col)
    for arm in list(bpy.data.armatures):
        bpy.data.armatures.remove(arm)
    for mesh in list(bpy.data.meshes):
        bpy.data.meshes.remove(mesh)


def _create_johnson_armature(col: bpy.types.Collection) -> bpy.types.Object:
    """Create a 19-bone humanoid rig matching Igor's proportions (~1.75 m crown)."""
    bone_specs = [
        ("Root", None, (0.0, 0.0, 0.0), (0.0, 0.0, 0.24)),
        ("Hips", "Root", (0.0, 0.0, 0.90), (0.0, 0.0, 1.04)),
        ("Spine", "Hips", (0.0, 0.0, 1.04), (0.0, 0.0, 1.22)),
        ("Chest", "Spine", (0.0, 0.0, 1.22), (0.0, 0.0, 1.45)),
        ("Neck", "Chest", (0.0, 0.0, 1.45), (0.0, 0.0, 1.505)),
        ("Head", "Neck", (0.0, 0.0, 1.505), (0.0, 0.0, 1.75)),
        ("UpperArm.L", "Chest", (0.175, 0.008, 1.385), (0.237, 0.012, 1.125)),
        ("LowerArm.L", "UpperArm.L", (0.237, 0.012, 1.125), (0.267, -0.02, 0.88)),
        ("Hand.L", "LowerArm.L", (0.267, -0.02, 0.88), (0.275, -0.03, 0.775)),
        ("UpperArm.R", "Chest", (-0.175, 0.008, 1.385), (-0.237, 0.012, 1.125)),
        ("LowerArm.R", "UpperArm.R", (-0.237, 0.012, 1.125), (-0.267, -0.02, 0.88)),
        ("Hand.R", "LowerArm.R", (-0.267, -0.02, 0.88), (-0.275, -0.03, 0.775)),
        ("DrinkSocket", "Hand.R", (-0.273, -0.052, 0.812), (-0.273, -0.052, 0.872)),
        ("Thigh.L", "Hips", (0.09, 0.0, 0.90), (0.093, -0.012, 0.49)),
        ("Shin.L", "Thigh.L", (0.093, -0.012, 0.49), (0.093, 0.012, 0.088)),
        ("Foot.L", "Shin.L", (0.093, 0.012, 0.088), (0.093, -0.14, 0.028)),
        ("Thigh.R", "Hips", (-0.09, 0.0, 0.90), (-0.093, -0.012, 0.49)),
        ("Shin.R", "Thigh.R", (-0.093, -0.012, 0.49), (-0.093, 0.012, 0.088)),
        ("Foot.R", "Shin.R", (-0.093, 0.012, 0.088), (-0.093, -0.14, 0.028)),
    ]

    arm_data = bpy.data.armatures.new("Johnson_Armature_Data")
    arm_obj = bpy.data.objects.new("Johnson_Armature", arm_data)
    col.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")

    ebones = arm_data.edit_bones
    created: dict[str, bpy.types.EditBone] = {}
    for name, parent_name, head, tail in bone_specs:
        eb = ebones.new(name)
        eb.head = Vector(head)
        eb.tail = Vector(tail)
        if parent_name:
            eb.parent = created[parent_name]
        created[name] = eb

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


def _coat_skirt_weight_fn(arm_obj: bpy.types.Object):
    """Smooth blend from Chest/Spine down to Hips and Thighs on the flared coat hem."""
    def wf(co: Vector):
        if co.z >= 1.10:
            return npc_lib._torso_weight_fn(arm_obj)(co)
        if co.z >= 0.88:
            t = npc_lib._smoothstep(0.88, 1.10, co.z)
            return {"Hips": 1.0 - 0.55 * t, "Spine": 0.55 * t}
        # Lower flared tails split gently left/right so walking clears knees smoothly
        leg_t = npc_lib._smoothstep(0.88, 0.62, co.z)
        hips_w = 1.0 - 0.68 * leg_t
        if abs(co.x) < 0.045:
            return {"Hips": hips_w, "Thigh.L": 0.34 * leg_t, "Thigh.R": 0.34 * leg_t}
        side = "L" if co.x > 0 else "R"
        return {"Hips": hips_w, f"Thigh.{side}": 0.68 * leg_t}

    return wf


def _make_rosette(
    name: str,
    center: Vector,
    radius: float,
    thickness: float,
    rot_euler: Euler,
    mat: bpy.types.Material,
    col: bpy.types.Collection,
    arm: bpy.types.Object,
    weight_fn,
) -> None:
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=18, radius1=radius, radius2=radius * 0.92, depth=thickness)
    bmesh.ops.rotate(bm, verts=bm.verts, matrix=rot_euler.to_matrix())
    bmesh.ops.translate(bm, verts=bm.verts, vec=center)
    uv = bm.loops.layers.uv.new("UVMap")
    # Project UV cleanly in local plane before rotation via simple box-ish mapping around center
    inv = rot_euler.to_matrix().transposed()
    for f in bm.faces:
        for lp in f.loops:
            local = inv @ (lp.vert.co - center)
            lp[uv].uv = (0.5 + local.x / (radius * 2.0), 0.5 + local.y / (radius * 2.0))
    npc_lib._finalize_bm(name, bm, mat, col, arm, weight_fn)


def _make_feather(
    name: str,
    pts: list[tuple[Vector, float, float]],
    mat: bpy.types.Material,
    col: bpy.types.Collection,
    arm: bpy.types.Object,
    weight_fn,
) -> None:
    """Thin sweeping plume feather lofted along control points."""
    npc_lib._make_limb_tube(name, pts, 8, mat, col, arm, weight_fn, fold_amp=0.0)


def build_johnson() -> tuple[bpy.types.Collection, bpy.types.Object]:
    col = bpy.data.collections.new("NPC_Johnson")
    bpy.context.scene.collection.children.link(col)
    arm = _create_johnson_armature(col)
    tw = npc_lib._torso_weight_fn(arm)
    cw = _coat_skirt_weight_fn(arm)
    head_w = lambda co: {"Head": 1.0}
    hand_r_w = lambda co: {"Hand.R": 1.0}
    hand_l_w = lambda co: {"Hand.L": 1.0}

    # --- Materials (kept tidy at ~15 unique PBR materials for lean draw calls) ---
    m_coat = npc_lib._make_pbr_mat(
        "mat_johnson_coat",
        albedo_file="johnson_coat_albedo.png",
        albedo_scale=(2.2, 2.6),
        normal_file="npc_macro_cloth_normal.png",
        normal_strength=0.9,
        normal_scale=(2.4, 2.8),
        orm_file="npc_macro_cloth_orm.png",
        orm_scale=(2.4, 2.8),
        specular=0.22,
        sheen=0.0,
    )
    m_burgundy = npc_lib._make_pbr_mat(
        "mat_johnson_burgundy",
        rgba=(0.24, 0.024, 0.052, 1.0),
        normal_file="npc_macro_cloth_normal.png",
        normal_strength=0.65,
        normal_scale=(2.5, 2.5),
        roughness=0.82,
        specular=0.14,
        sheen=0.0,
    )
    m_waistcoat = npc_lib._make_pbr_mat(
        "mat_johnson_waistcoat",
        albedo_file="johnson_waistcoat_albedo.png",
        albedo_scale=(1.8, 1.8),
        normal_file="npc_macro_cloth_normal.png",
        normal_strength=0.75,
        normal_scale=(2.6, 2.6),
        orm_file="npc_macro_cloth_orm.png",
        orm_scale=(2.6, 2.6),
        specular=0.22,
        sheen=0.0,
    )
    m_pants = npc_lib._make_pbr_mat(
        "mat_johnson_pants",
        albedo_file="johnson_pants_albedo.png",
        albedo_scale=(1.8, 2.4),
        normal_file="npc_macro_cloth_normal.png",
        normal_strength=0.82,
        normal_scale=(2.4, 3.0),
        orm_file="npc_macro_cloth_orm.png",
        orm_scale=(2.4, 3.0),
        specular=0.18,
        sheen=0.0,
    )
    m_cream = npc_lib._make_pbr_mat(
        "mat_johnson_cream",
        rgba=(0.88, 0.81, 0.68, 1.0),
        normal_file="npc_macro_cloth_normal.png",
        normal_strength=0.45,
        normal_scale=(3.0, 3.0),
        roughness=0.68,
        sheen=0.0,
    )
    m_teal_satin = npc_lib._make_pbr_mat(
        "mat_johnson_teal_satin",
        rgba=(0.05, 0.56, 0.54, 1.0),
        roughness=0.38,
        specular=0.42,
        sheen=0.0,
    )
    m_brass = npc_lib._make_pbr_mat(
        "mat_johnson_brass",
        rgba=(0.92, 0.73, 0.28, 1.0),
        roughness=0.24,
        metallic=0.92,
        specular=0.75,
    )
    m_medal = npc_lib._make_pbr_mat(
        "mat_johnson_medal",
        albedo_file="johnson_medal_albedo.png",
        albedo_ext="CLIP",
        roughness=0.22,
        metallic=0.76,
        specular=0.70,
    )
    m_leather = npc_lib._make_pbr_mat(
        "mat_johnson_oxblood",
        rgba=(0.24, 0.06, 0.06, 1.0),
        normal_file="npc_macro_leather_normal.png",
        normal_strength=0.90,
        normal_scale=(2.5, 2.5),
        orm_file="npc_macro_leather_orm.png",
        orm_scale=(2.5, 2.5),
        specular=0.62,
        coat=0.45,
    )
    m_skin = npc_lib._make_pbr_mat(
        "mat_johnson_skin",
        rgba=(0.74, 0.54, 0.42, 1.0),
        normal_file="npc_skin_normal.png",
        normal_strength=0.38,
        normal_scale=(3.2, 3.2),
        orm_file="npc_skin_rough.png",
        orm_scale=(3.2, 3.2),
        specular=0.35,
    )
    m_hair = npc_lib._make_pbr_mat(
        "mat_johnson_silver_hair",
        rgba=(0.80, 0.79, 0.77, 1.0),
        normal_file="npc_macro_hair_normal.png",
        normal_strength=0.36,
        normal_scale=(2.0, 2.0),
        orm_file="npc_macro_hair_orm.png",
        orm_scale=(2.0, 2.0),
        specular=0.24,
        sheen=0.0,
    )
    m_iris = npc_lib._make_pbr_mat(
        "mat_johnson_iris",
        albedo_file="npc_iris_green.png",
        albedo_ext="CLIP",
        roughness=0.10,
        specular=0.70,
        coat=0.80,
    )
    m_lip = npc_lib._make_pbr_mat(
        "mat_johnson_lip",
        rgba=(0.56, 0.34, 0.30, 1.0),
        roughness=0.48,
        specular=0.38,
    )
    m_lens = npc_lib._make_pbr_mat(
        "mat_johnson_shades",
        rgba=(0.03, 0.04, 0.06, 1.0),
        roughness=0.05,
        metallic=0.68,
        specular=0.92,
        coat=1.0,
    )
    m_bag = npc_lib._make_pbr_mat(
        "mat_johnson_bag",
        albedo_file="johnson_bag_albedo.png",
        albedo_scale=(1.0, 1.0),
        normal_file="npc_macro_cloth_normal.png",
        normal_strength=0.70,
        normal_scale=(2.8, 2.8),
        orm_file="npc_macro_cloth_orm.png",
        orm_scale=(2.8, 2.8),
        specular=0.20,
        sheen=0.0,
    )

    # --- 1. Inner Tartan Waistcoat & Cream Silk Ascot ---
    npc_lib._make_loft("Johnson_Waistcoat", [
        {"z": 0.90, "rx": 0.146, "ry": 0.108, "front": 0.012, "sq": 0.88},
        {"z": 1.08, "rx": 0.148, "ry": 0.112, "front": 0.014, "sq": 0.87},
        {"z": 1.28, "rx": 0.172, "ry": 0.125, "front": 0.016, "sq": 0.85},
        {"z": 1.41, "rx": 0.150, "ry": 0.110, "sq": 0.87},
        {"z": 1.465, "rx": 0.072, "ry": 0.068},
    ], 24, m_waistcoat, col, arm, tw, fold_amp=0.010, fold_freq=4.0)

    # Ruffled cream silk cravat / ascot tucked at the throat + brass-ruby pin
    npc_lib._make_loft("Johnson_Ascot", [
        {"z": 1.29, "rx": 0.050, "ry": 0.032, "front": 0.105},
        {"z": 1.36, "rx": 0.064, "ry": 0.038, "front": 0.095},
        {"z": 1.43, "rx": 0.074, "ry": 0.044, "front": 0.075},
        {"z": 1.485, "rx": 0.068, "ry": 0.058},
    ], 18, m_cream, col, arm, tw, fold_amp=0.018, fold_freq=5.0)
    _make_rosette(
        "Johnson_AscotPin",
        Vector((0.0, -0.146, 1.39)),
        0.020,
        0.012,
        Euler((math.pi * 0.5, 0.0, 0.0)),
        m_medal,
        col,
        arm,
        tw,
    )

    # --- 2. Long Flared Royal Emerald-Teal Brocade Overcoat ---
    def coat_open_front(c: Vector) -> bool:
        if c.y > -0.02:
            return False
        if c.z >= 1.00:
            half_w = 0.040 + (c.z - 1.00) * 0.165
            return abs(c.x) < min(0.118, half_w)
        # Flared open bottom hem revealing striped vintage trousers
        half_w = 0.045 + (1.00 - c.z) * 0.18
        return abs(c.x) < min(0.128, half_w)

    npc_lib._make_loft("Johnson_Overcoat", [
        {"z": 0.56, "rx": 0.242, "ry": 0.175, "back": 0.028, "side": 0.018, "sq": 0.88},
        {"z": 0.72, "rx": 0.214, "ry": 0.156, "back": 0.022, "side": 0.014, "sq": 0.87},
        {"z": 0.89, "rx": 0.182, "ry": 0.136, "back": 0.016, "sq": 0.86},
        {"z": 1.06, "rx": 0.168, "ry": 0.126, "sq": 0.85},
        {"z": 1.24, "rx": 0.192, "ry": 0.138, "front": 0.020, "back": 0.010, "sq": 0.83},
        {"z": 1.38, "rx": 0.208, "ry": 0.142, "front": 0.018, "back": 0.014, "side": 0.014, "sq": 0.82, "spine_groove": True},
        {"z": 1.445, "rx": 0.192, "ry": 0.130, "side": 0.012, "sq": 0.84},
        {"z": 1.485, "rx": 0.088, "ry": 0.082, "sq": 0.90},
    ], 34, m_coat, col, arm, cw, solidify=0.012, fold_amp=0.028, fold_freq=5.0, open_front_fn=coat_open_front)

    # Wide contrasting burgundy velvet notched lapels & standing Regency collar
    for sgn, side in ((1.0, "L"), (-1.0, "R")):
        npc_lib._make_limb_tube(f"Johnson_Lapel_{side}", [
            (Vector((sgn * 0.044, -0.142, 0.985)), 0.028, 0.012),
            (Vector((sgn * 0.072, -0.158, 1.155)), 0.040, 0.013),
            (Vector((sgn * 0.104, -0.158, 1.320)), 0.048, 0.014),
            (Vector((sgn * 0.102, -0.112, 1.445)), 0.042, 0.015),
            (Vector((sgn * 0.056, 0.074, 1.485)), 0.036, 0.014),
        ], 8, m_burgundy, col, arm, tw)

        # Gold-trimmed epaulette pad + dangling bullion fringe cords
        npc_lib._make_limb_tube(f"Johnson_Epaulette_{side}", [
            (Vector((sgn * 0.112, 0.008, 1.466)), 0.030, 0.012),
            (Vector((sgn * 0.165, 0.008, 1.456)), 0.036, 0.014),
            (Vector((sgn * 0.214, 0.008, 1.434)), 0.038, 0.015),
        ], 10, m_brass, col, arm, tw)
        for k in range(5):
            ang = (k - 2) * 0.34
            fx = sgn * (0.214 + 0.020 * math.cos(ang))
            fy = 0.008 + 0.034 * math.sin(ang)
            npc_lib._make_limb_tube(f"Johnson_Fringe_{side}_{k}", [
                (Vector((fx, fy, 1.432)), 0.0055, 0.0055),
                (Vector((fx + sgn * 0.009, fy, 1.384)), 0.0045, 0.0045),
            ], 6, m_brass, col, arm, tw)

        # Burgundy hem pocket flaps
        npc_lib._make_limb_tube(f"Johnson_PocketFlap_{side}", [
            (Vector((sgn * 0.076, -0.146, 0.89)), 0.009, 0.024),
            (Vector((sgn * 0.132, -0.138, 0.89)), 0.009, 0.024),
            (Vector((sgn * 0.172, -0.110, 0.895)), 0.009, 0.022),
        ], 6, m_burgundy, col, arm, cw)

    # Gold piping along lower edge of the coat lapels & front waist buttons
    for bz in (1.03, 1.13, 1.23):
        for sgn in (-1.0, 1.0):
            bm_btn = bmesh.new()
            bmesh.ops.create_uvsphere(bm_btn, u_segments=10, v_segments=8, radius=0.012)
            bmesh.ops.scale(bm_btn, verts=bm_btn.verts, vec=Vector((1.0, 0.45, 1.0)))
            bmesh.ops.translate(bm_btn, verts=bm_btn.verts, vec=Vector((sgn * 0.074, -0.144, bz)))
            npc_lib._finalize_bm(f"Johnson_Btn_{int(bz*100)}_{int(sgn)}", bm_btn, m_brass, col, arm, tw)

    # Gleaming cluster of collector's medals & enamel crests on chest lapels!
    medal_specs = [
        (Vector((0.095, -0.171, 1.315)), 0.024, m_medal, -0.14),
        (Vector((0.128, -0.162, 1.275)), 0.020, m_brass, -0.22),
        (Vector((0.088, -0.169, 1.248)), 0.018, m_medal, -0.10),
        (Vector((-0.094, -0.171, 1.320)), 0.023, m_brass, 0.14),
        (Vector((-0.126, -0.161, 1.280)), 0.021, m_medal, 0.22),
        (Vector((-0.086, -0.169, 1.250)), 0.017, m_medal, 0.10),
    ]
    for idx, (mpos, mrad, mmat, yaw) in enumerate(medal_specs):
        _make_rosette(
            f"Johnson_Medal_{idx}",
            mpos,
            mrad,
            0.009,
            Euler((math.pi * 0.5, 0.0, yaw)),
            mmat,
            col,
            arm,
            tw,
        )

    # Oxblood leather belt + large ornate brass buckle + sash knot
    npc_lib._make_loft("Johnson_Belt", [
        {"z": 0.905, "rx": 0.180, "ry": 0.134, "sq": 0.87},
        {"z": 0.946, "rx": 0.180, "ry": 0.134, "sq": 0.87},
    ], 24, m_leather, col, arm, lambda co: {"Hips": 1.0}, solidify=0.007)
    bm_bk = bmesh.new()
    bmesh.ops.create_cube(bm_bk, size=1.0)
    bmesh.ops.scale(bm_bk, verts=bm_bk.verts, vec=Vector((0.062, 0.020, 0.050)))
    bmesh.ops.translate(bm_bk, verts=bm_bk.verts, vec=Vector((0.0, -0.148, 0.925)))
    npc_lib._finalize_bm("Johnson_Buckle", bm_bk, m_brass, col, arm, lambda co: {"Hips": 1.0})

    # Turquoise silk sash peeking under the belt on the right hip
    npc_lib._make_limb_tube("Johnson_Sash", [
        (Vector((0.125, -0.118, 0.915)), 0.024, 0.012),
        (Vector((0.168, -0.102, 0.785)), 0.028, 0.011),
        (Vector((0.192, -0.092, 0.655)), 0.032, 0.009),
    ], 8, m_teal_satin, col, arm, cw)

    # --- 3. Pelvis, Vintage Plaid Trousers & Spatted Oxblood Boots ---
    npc_lib._make_loft("Johnson_Pelvis", [
        {"z": 0.77, "rx": 0.156, "ry": 0.116, "back": 0.014, "sq": 0.88},
        {"z": 0.90, "rx": 0.164, "ry": 0.120, "back": 0.016, "sq": 0.88},
        {"z": 0.97, "rx": 0.158, "ry": 0.114, "sq": 0.88},
    ], 24, m_pants, col, arm, lambda co: {"Hips": 1.0}, fold_amp=0.016, fold_freq=3.0)

    for side in ("L", "R"):
        lw = npc_lib._leg_weight_fn(arm, side)
        th = arm.data.bones[f"Thigh.{side}"].head_local
        kn = arm.data.bones[f"Shin.{side}"].head_local
        ak = arm.data.bones[f"Foot.{side}"].head_local
        npc_lib._make_limb_tube(f"Johnson_Leg_{side}", [
            (th + Vector((0, 0, 0.035)), 0.088, 0.094),
            (th.lerp(kn, 0.45), 0.080, 0.084),
            (kn + Vector((0, -0.003, 0)), 0.064, 0.066),
            (kn.lerp(ak, 0.35) + Vector((0, 0.010, 0)), 0.066, 0.070),
            (ak + Vector((0, 0, 0.045)), 0.052, 0.054),
        ], 16, m_pants, col, arm, lw, fold_amp=0.022, uv_scale=(1.5, 2.5))
        # Cream dandy spats around ankle
        npc_lib._make_limb_tube(f"Johnson_Spat_{side}", [
            (ak + Vector((0, -0.006, 0.082)), 0.054, 0.058),
            (ak + Vector((0, -0.010, 0.022)), 0.056, 0.064),
        ], 14, m_cream, col, arm, lambda co, s=side: {f"Shin.{s}": 0.45, f"Foot.{s}": 0.55})
        npc_lib._make_sculpted_shoe(
            "Johnson_Boot", arm, side, m_leather, m_leather, m_brass, col, is_boot=True, sole_h=0.028, width_scale=1.0
        )

    # --- 4. Overcoat Sleeves, Turned Burgundy/Gold Cuffs & 5-finger Hands ---
    for sgn, side in ((1.0, "L"), (-1.0, "R")):
        aw = npc_lib._arm_weight_fn(arm, side)
        sh = arm.data.bones[f"UpperArm.{side}"].head_local
        el = arm.data.bones[f"LowerArm.{side}"].head_local
        wr = arm.data.bones[f"Hand.{side}"].head_local
        npc_lib._make_limb_tube(f"Johnson_Sleeve_{side}", [
            (sh + Vector((-sgn * 0.026, 0.0, -0.006)), 0.064, 0.066),
            (sh + Vector((sgn * 0.014, 0.0, -0.016)), 0.060, 0.062),
            (sh.lerp(el, 0.55), 0.055, 0.057),
            (el, 0.050, 0.052),
            (el.lerp(wr, 0.55), 0.046, 0.048),
            (wr + Vector((0, 0, 0.032)), 0.046, 0.048),
        ], 16, m_coat, col, arm, aw, fold_amp=0.022, uv_scale=(0.72, 1.05), deform_fn=npc_lib._sleeve_slope_fn(sh, sgn, 0.024))
        # Wide turned-back burgundy velvet gauntlet cuff + gold braid ring
        npc_lib._make_limb_tube(f"Johnson_Cuff_{side}", [
            (wr + Vector((0, 0, 0.072)), 0.058, 0.058),
            (wr + Vector((0, 0, 0.010)), 0.049, 0.049),
        ], 14, m_burgundy, col, arm, lambda co, s=side: {f"LowerArm.{s}": 0.72, f"Hand.{s}": 0.28})
        npc_lib._make_limb_tube(f"Johnson_CuffBraid_{side}", [
            (wr + Vector((0, 0, 0.064)), 0.060, 0.060),
            (wr + Vector((0, 0, 0.052)), 0.059, 0.059),
        ], 14, m_brass, col, arm, lambda co, s=side: {f"LowerArm.{s}": 0.72, f"Hand.{s}": 0.28})
        npc_lib._make_articulated_hand(f"Johnson_Hand_{side}", arm, side, m_skin, col, scale=0.98)

    # --- 5. Head, Silver-Grey Lush Beard & Mustache, Round Brass Sunglasses ---
    _, hinfo = npc_lib._make_anatomical_head(
        "Johnson", arm, m_skin, col, head_rx=0.090, head_ry=0.102, head_rz=0.120, jaw_strength=1.18
    )
    npc_lib._make_stylized_eyes_brows("Johnson", arm, hinfo, m_iris, m_hair, None, m_lip, col, female=False)

    cx, cy, cz = hinfo["cx"], hinfo["cy"], hinfo["cz"]
    rx, ry, rz = hinfo["rx"], hinfo["ry"], hinfo["rz"]

    # Full curved silver-grey hair tucked cleanly beneath the hat brim across temples & back
    def back_hair_cut(c: Vector) -> bool:
        return c.y < cy - 0.008

    npc_lib._make_loft("Johnson_BackHairCap", [
        {"z": cz - rz * 0.62, "cy": cy + 0.020, "rx": rx * 0.90, "ry": ry * 0.88},
        {"z": cz - rz * 0.28, "cy": cy + 0.016, "rx": rx * 1.06, "ry": ry * 1.04},
        {"z": cz + rz * 0.16, "cy": cy + 0.010, "rx": rx * 1.10, "ry": ry * 1.08},
        {"z": cz + rz * 0.62, "cy": cy + 0.004, "rx": rx * 1.05, "ry": ry * 1.03},
    ], 24, m_hair, col, arm, head_w, solidify=0.012, open_front_fn=back_hair_cut)

    # Lush sculpted silver-grey full beard flowing gracefully below the chin
    beard_pts = [
        (Vector((rx * 0.86, cy - 0.006, cz - rz * 0.14)), 0.019, 0.022),
        (Vector((rx * 0.68, cy - ry * 0.68, cz - rz * 0.56)), 0.030, 0.028),
        (Vector((rx * 0.34, cy - ry * 0.90, cz - rz * 0.88)), 0.036, 0.032),
        (Vector((0.0, cy - ry * 0.94, cz - rz * 1.02)), 0.040, 0.034),
        (Vector((-rx * 0.34, cy - ry * 0.90, cz - rz * 0.88)), 0.036, 0.032),
        (Vector((-rx * 0.68, cy - ry * 0.68, cz - rz * 0.56)), 0.030, 0.028),
        (Vector((-rx * 0.86, cy - 0.006, cz - rz * 0.14)), 0.019, 0.022),
    ]
    npc_lib._make_limb_tube("Johnson_Beard", beard_pts, 12, m_hair, col, arm, head_w)
    # Tapered lower beard tip for unmistakably distinguished silhouette
    npc_lib._make_loft("Johnson_BeardTip", [
        {"z": cz - rz * 1.38, "cy": cy - ry * 0.78, "rx": 0.020, "ry": 0.018},
        {"z": cz - rz * 1.15, "cy": cy - ry * 0.82, "rx": 0.048, "ry": 0.034},
        {"z": cz - rz * 0.86, "cy": cy - ry * 0.76, "rx": 0.068, "ry": 0.040},
    ], 14, m_hair, col, arm, head_w, cap_bottom=True, fold_amp=0.025, fold_freq=3.0)

    # Grand handlebar silver mustache
    npc_lib._make_limb_tube("Johnson_Mustache", [
        (Vector((-0.056, cy - ry * 0.76, cz - rz * 0.32)), 0.007, 0.006),
        (Vector((-0.034, cy - ry * 0.92, cz - rz * 0.42)), 0.013, 0.011),
        (Vector((0.0, cy - ry * 1.00, cz - rz * 0.36)), 0.015, 0.012),
        (Vector((0.034, cy - ry * 0.92, cz - rz * 0.42)), 0.013, 0.011),
        (Vector((0.056, cy - ry * 0.76, cz - rz * 0.32)), 0.007, 0.006),
    ], 8, m_hair, col, arm, head_w)

    # Bushy expressive silver eyebrows just above sunglasses
    ez = hinfo["eye_z"]
    ey = hinfo["eye_y"] - 0.024
    for sgn, side in ((1.0, "L"), (-1.0, "R")):
        npc_lib._make_limb_tube(f"Johnson_Brow_{side}", [
            (Vector((sgn * 0.014, ey - 0.003, ez + 0.033)), 0.009, 0.007),
            (Vector((sgn * 0.036, ey + 0.002, ez + 0.038)), 0.011, 0.008),
            (Vector((sgn * 0.058, ey + 0.012, ez + 0.030)), 0.007, 0.006),
        ], 6, m_hair, col, arm, head_w)

    # Vintage round dark sunglasses with gleaming brass rims & bridge
    for sgn, side in ((1.0, "L"), (-1.0, "R")):
        lx = sgn * 0.034
        bm_l = bmesh.new()
        bmesh.ops.create_uvsphere(bm_l, u_segments=16, v_segments=12, radius=1.0)
        bmesh.ops.scale(bm_l, verts=bm_l.verts, vec=Vector((0.027, 0.007, 0.026)))
        bmesh.ops.translate(bm_l, verts=bm_l.verts, vec=Vector((lx, ey, ez)))
        npc_lib._finalize_bm(f"Johnson_Lens_{side}", bm_l, m_lens, col, arm, head_w)
        # Circular brass rim around lens
        rim_pts = []
        for k in range(17):
            ang = k * math.tau / 16.0
            rim_pts.append((Vector((lx + math.cos(ang) * 0.0285, ey - 0.001, ez + math.sin(ang) * 0.0275)), 0.0038, 0.0038))
        npc_lib._make_limb_tube(f"Johnson_Rim_{side}", rim_pts, 6, m_brass, col, arm, head_w)
        npc_lib._make_limb_tube(f"Johnson_Temple_{side}", [
            (Vector((sgn * 0.062, ey + 0.003, ez + 0.004)), 0.003, 0.0035),
            (Vector((sgn * (rx + 0.008), cy + 0.006, ez + 0.004)), 0.003, 0.0035),
            (Vector((sgn * (rx + 0.008), cy + 0.046, ez - 0.010)), 0.0028, 0.003),
        ], 6, m_brass, col, arm, head_w)
    npc_lib._make_limb_tube("Johnson_Bridge", [
        (Vector((-0.010, ey - 0.002, ez + 0.005)), 0.0035, 0.0035),
        (Vector((0.0, ey - 0.006, ez + 0.010)), 0.0035, 0.0035),
        (Vector((0.010, ey - 0.002, ez + 0.005)), 0.0035, 0.0035),
    ], 6, m_brass, col, arm, head_w)

    # --- 6. Signature Towering Handmade Hat / "Crown of Batumi" ---
    hat_z = cz + rz * 0.60
    # Wide sculpted deep-burgundy velvet cavalier brim (flat clean lip + curled crown seat)
    brim_pts = [
        {"z": hat_z - 0.008, "cy": cy + 0.004, "rx": 0.195, "ry": 0.185},
        {"z": hat_z + 0.006, "cy": cy + 0.004, "rx": 0.214, "ry": 0.196},
        {"z": hat_z + 0.014, "cy": cy + 0.004, "rx": 0.118, "ry": 0.126},
    ]
    npc_lib._make_loft(
        "Johnson_HatBrim", brim_pts, 32, m_burgundy, col, arm, head_w,
        solidify=0.012, fold_amp=0.0
    )
    # Gold braided rim around exact outer edge of brim (matches brim superellipse radius)
    b_ring = []
    for k in range(33):
        ang = k * math.tau / 32.0
        ca, sa = math.cos(ang), math.sin(ang)
        bx = math.copysign(abs(ca) ** 0.90, ca) * 0.216
        by = cy + 0.004 + math.copysign(abs(sa) ** 0.90, sa) * 0.198
        b_ring.append((Vector((bx, by, hat_z + 0.006)), 0.0065, 0.0065))
    npc_lib._make_limb_tube("Johnson_BrimTrim", b_ring, 6, m_brass, col, arm, head_w)

    # Tall slightly flared baroque top-hat crown (burgundy velvet)
    npc_lib._make_loft("Johnson_HatCrown", [
        {"z": hat_z + 0.010, "cy": cy + 0.006, "rx": 0.106, "ry": 0.114},
        {"z": hat_z + 0.095, "cy": cy + 0.010, "rx": 0.102, "ry": 0.110},
        {"z": hat_z + 0.190, "cy": cy + 0.014, "rx": 0.126, "ry": 0.132},
        {"z": hat_z + 0.214, "cy": cy + 0.014, "rx": 0.122, "ry": 0.128},
    ], 28, m_burgundy, col, arm, head_w, cap_top=True, fold_amp=0.010, fold_freq=4.0)

    # Bright turquoise-emerald satin hatband + gold trim rings
    npc_lib._make_loft("Johnson_HatBand", [
        {"z": hat_z + 0.016, "cy": cy + 0.007, "rx": 0.111, "ry": 0.119},
        {"z": hat_z + 0.068, "cy": cy + 0.008, "rx": 0.109, "ry": 0.117},
    ], 28, m_teal_satin, col, arm, head_w, solidify=0.004)
    for rz_off in (0.018, 0.068, 0.204):
        rad_x = 0.129 if rz_off > 0.15 else 0.113
        rad_y = 0.135 if rz_off > 0.15 else 0.121
        hy = cy + (0.014 if rz_off > 0.15 else 0.007)
        ring_pts = [(Vector((math.cos(k * math.tau / 28.0) * rad_x, hy + math.sin(k * math.tau / 28.0) * rad_y, hat_z + rz_off)), 0.0055, 0.0055) for k in range(29)]
        npc_lib._make_limb_tube(f"Johnson_HatTrim_{int(rz_off*100)}", ring_pts, 6, m_brass, col, arm, head_w)

    # Front enamel crest & side brass stars pinned cleanly proud of the hatband!
    _make_rosette(
        "Johnson_HatCrest",
        Vector((0.0, cy - 0.119, hat_z + 0.088)),
        0.044,
        0.012,
        Euler((math.pi * 0.5, 0.0, 0.0)),
        m_medal,
        col,
        arm,
        head_w,
    )
    for sgn in (-1.0, 1.0):
        _make_rosette(
            f"Johnson_HatPin_{int(sgn)}",
            Vector((sgn * 0.092, cy - 0.082, hat_z + 0.056)),
            0.019,
            0.012,
            Euler((math.pi * 0.5, 0.0, -sgn * 0.78)),
            m_brass,
            col,
            arm,
            head_w,
        )

    # Three soaring peacock-teal, brass-gold & burgundy feathers tucked in left hatband!
    _make_feather("Johnson_Feather_Teal", [
        (Vector((0.105, cy - 0.020, hat_z + 0.050)), 0.006, 0.010),
        (Vector((0.145, cy + 0.005, hat_z + 0.175)), 0.008, 0.032),
        (Vector((0.172, cy + 0.045, hat_z + 0.295)), 0.007, 0.038),
        (Vector((0.195, cy + 0.085, hat_z + 0.375)), 0.004, 0.014),
    ], m_teal_satin, col, arm, head_w)
    _make_feather("Johnson_Feather_Gold", [
        (Vector((0.100, cy - 0.005, hat_z + 0.052)), 0.005, 0.009),
        (Vector((0.125, cy + 0.025, hat_z + 0.165)), 0.007, 0.026),
        (Vector((0.142, cy + 0.072, hat_z + 0.275)), 0.006, 0.030),
        (Vector((0.155, cy + 0.112, hat_z + 0.335)), 0.003, 0.010),
    ], m_brass, col, arm, head_w)
    _make_feather("Johnson_Feather_Cream", [
        (Vector((0.108, cy + 0.012, hat_z + 0.050)), 0.005, 0.008),
        (Vector((0.160, cy + 0.042, hat_z + 0.150)), 0.006, 0.022),
        (Vector((0.195, cy + 0.086, hat_z + 0.240)), 0.005, 0.024),
        (Vector((0.214, cy + 0.124, hat_z + 0.292)), 0.003, 0.008),
    ], m_cream, col, arm, head_w)

    # --- 7. Ornate Walking Cane (weighted to Hand.R, grounded cleanly at z=0.0) ---
    hr = arm.data.bones["Hand.R"].head_local
    grip_r = hr + Vector((-0.016, -0.045, -0.062))
    cane_top = grip_r + Vector((0.0, -0.005, 0.055))
    cane_tip = Vector((grip_r.x - 0.012, grip_r.y - 0.062, 0.002))
    npc_lib._make_limb_tube("Johnson_CaneShaft", [
        (cane_tip + Vector((0, 0, 0.045)), 0.010, 0.010),
        (cane_tip.lerp(cane_top, 0.5), 0.012, 0.012),
        (cane_top - Vector((0, 0, 0.035)), 0.0135, 0.0135),
    ], 12, m_leather, col, arm, hand_r_w)
    # Brass ferrule tip touching ground cleanly
    npc_lib._make_limb_tube("Johnson_CaneTip", [
        (Vector((cane_tip.x, cane_tip.y, 0.0)), 0.011, 0.011),
        (cane_tip + Vector((0, 0, 0.052)), 0.0115, 0.0115),
    ], 10, m_brass, col, arm, hand_r_w)
    # Curved golden crook / pommel handle
    npc_lib._make_limb_tube("Johnson_CaneHandle", [
        (cane_top - Vector((0, 0, 0.042)), 0.0155, 0.0155),
        (cane_top + Vector((0.0, -0.008, 0.016)), 0.016, 0.016),
        (cane_top + Vector((0.0, -0.042, 0.046)), 0.015, 0.015),
        (cane_top + Vector((0.0, -0.088, 0.040)), 0.014, 0.014),
        (cane_top + Vector((0.0, -0.112, 0.012)), 0.017, 0.017),
    ], 10, m_brass, col, arm, hand_r_w)

    # --- 8. Colorful Georgian Bazaar Collector's Tote Bag (weighted to Hand.L) ---
    hl = arm.data.bones["Hand.L"].head_local
    grip_l = hl + Vector((0.022, -0.026, -0.068))
    bag_cx, bag_cy = grip_l.x + 0.030, grip_l.y + 0.005
    # Woven tote body (centered cleanly under Hand.L via cx/cy!)
    npc_lib._make_loft("Johnson_CollectorBag", [
        {"z": 0.34, "cx": bag_cx, "cy": bag_cy, "rx": 0.064, "ry": 0.142, "sq": 0.52},
        {"z": 0.48, "cx": bag_cx, "cy": bag_cy, "rx": 0.074, "ry": 0.156, "sq": 0.52},
        {"z": 0.62, "cx": bag_cx, "cy": bag_cy, "rx": 0.068, "ry": 0.150, "sq": 0.52},
    ], 22, m_bag, col, arm, hand_l_w, cap_bottom=True, solidify=0.008, fold_amp=0.016, fold_freq=4.0)
    # Braided leather handles up to Hand.L palm
    for hy_off in (-0.085, 0.085):
        npc_lib._make_limb_tube(f"Johnson_BagHandle_{int(hy_off*100)}", [
            (Vector((bag_cx - 0.032, bag_cy + hy_off, 0.615)), 0.007, 0.007),
            (Vector((grip_l.x, grip_l.y + hy_off * 0.25, grip_l.z + 0.008)), 0.007, 0.007),
            (Vector((bag_cx + 0.032, bag_cy + hy_off, 0.615)), 0.007, 0.007),
        ], 8, m_leather, col, arm, hand_l_w)
    # Rolled vintage fashion sketches / newspapers peeking out the collector's bag!
    for idx, (dx, dy, tilt, rlen) in enumerate((
        (0.012, -0.055, 0.24, 0.18),
        (-0.010, 0.048, -0.20, 0.15),
    )):
        npc_lib._make_limb_tube(f"Johnson_Scroll_{idx}", [
            (Vector((bag_cx + dx, bag_cy + dy, 0.56)), 0.020, 0.020),
            (Vector((bag_cx + dx + 0.016, bag_cy + dy + tilt * 0.18, 0.56 + rlen)), 0.022, 0.022),
        ], 10, m_cream, col, arm, hand_l_w)
    # Bright turquoise ribbon streamer on bag handle
    npc_lib._make_limb_tube("Johnson_BagRibbon", [
        (Vector((bag_cx + 0.030, bag_cy - 0.085, 0.61)), 0.008, 0.004),
        (Vector((bag_cx + 0.068, bag_cy - 0.115, 0.51)), 0.011, 0.004),
        (Vector((bag_cx + 0.082, bag_cy - 0.130, 0.41)), 0.013, 0.004),
    ], 6, m_teal_satin, col, arm, hand_l_w)

    # Normalize grounding so minZ == 0.000 cleanly across all meshes
    bpy.context.view_layer.update()
    min_z = min((o.matrix_world @ Vector(c)).z for o in col.objects if o.type == "MESH" for c in o.bound_box)
    if abs(min_z) > 1e-4:
        for o in col.objects:
            if o.type == "MESH":
                o.data.transform(Matrix.Translation((0.0, 0.0, -min_z)))
                o.data.update()
        # Shift armature bones slightly to match? Keep Root at z=0 by shifting only cane/shoe floor contact:
        # Just nudge mesh vertices up/down cleanly inside local space.
        print(f"[ground] shifted Johnson meshes by {-min_z:+.4f}m -> min_z=0.0000")

    # Bake smooth vertex AO (COLOR_0) & consolidate by material for lean draw calls
    npc_lib._bake_vertex_ao(col, distance=0.28, n_rays=24)
    npc_lib._consolidate_by_material(col, arm, "Johnson")
    return col, arm


def author_johnson_clips(arm: bpy.types.Object) -> None:
    """Author seamless looping Idle, Talk, and Walk theatrical dandy animations."""
    # Idle: regal upright stance, gentle breath, cane hand poised, curious head scan
    npc_lib._set_rot_keys(arm, "Johnson_Armature_Idle", 96, lambda t: {
        "_hips_z": 0.004 * math.sin(t * 2.0),
        "Hips": (0.0, 0.0, 0.018 * math.sin(t)),
        "Spine": (0.018 + 0.016 * math.sin(t * 2.0), 0.0, -0.022 * math.sin(t)),
        "Chest": (0.02 + 0.022 * math.sin(t * 2.0), 0.0, 0.018 * math.sin(t)),
        "Head": (0.025 * math.sin(t * 2.0), 0.16 * math.sin(t), 0.03 * math.sin(t)),
        "UpperArm.L": (0.04 + 0.025 * math.sin(t), 0.0, -0.10),
        "LowerArm.L": (-0.18 + 0.03 * math.sin(t * 2.0), 0.0, 0.05),
        "UpperArm.R": (-0.10 + 0.02 * math.sin(t), 0.0, 0.09),
        "LowerArm.R": (-0.28 + 0.03 * math.sin(t * 2.0), 0.0, -0.04),
        "Thigh.L": (-0.02, 0.0, -0.03),
        "Thigh.R": (-0.02, 0.0, 0.03),
    })
    # Talk: dramatic Batumi couturier storytelling & polite cane flourish
    npc_lib._set_rot_keys(arm, "Johnson_Armature_Talk", 64, lambda t: {
        "_hips_z": 0.005 * math.sin(t * 2.0),
        "Chest": (0.035 + 0.025 * math.sin(t * 2.0), 0.0, 0.045 * math.sin(t)),
        "Head": (-0.04 + 0.07 * math.sin(t * 2.0), 0.14 * math.sin(t), 0.04 * math.sin(t)),
        "UpperArm.L": (-0.14 + 0.10 * math.sin(t), 0.0, -0.14),
        "LowerArm.L": (-0.42 + 0.14 * math.sin(t * 2.0), 0.0, 0.10),
        "UpperArm.R": (-0.34 + 0.14 * math.sin(t), 0.0, 0.12),
        "LowerArm.R": (-0.76 + 0.22 * math.sin(t * 2.0), 0.0, -0.08),
    })
    # Walk: jaunty upright boulevard promenade with rhythmic cane stride
    npc_lib._set_rot_keys(arm, "Johnson_Armature_Walk", 36, lambda t: {
        "_hips_z": 0.015 * abs(math.sin(t)),
        "Hips": (0.0, 0.0, 0.035 * math.sin(t)),
        "Spine": (0.025, 0.0, -0.03 * math.sin(t)),
        "Chest": (0.015, 0.0, -0.045 * math.sin(t)),
        "Head": (-0.02, 0.04 * math.sin(t), 0.02 * math.sin(t)),
        "UpperArm.L": (0.18 * math.sin(t), 0.0, -0.11),
        "LowerArm.L": (-0.16 - 0.08 * max(0.0, math.sin(t)), 0.0, 0.04),
        "UpperArm.R": (-0.22 * math.sin(t) - 0.08, 0.0, 0.10),
        "LowerArm.R": (-0.28 - 0.10 * max(0.0, -math.sin(t)), 0.0, -0.04),
        "Thigh.L": (-0.36 * math.sin(t), 0.0, 0.0),
        "Shin.L": (0.42 * max(0.0, math.sin(t + 0.6)), 0.0, 0.0),
        "Thigh.R": (0.36 * math.sin(t), 0.0, 0.0),
        "Shin.R": (0.42 * max(0.0, -math.sin(t + 0.6)), 0.0, 0.0),
    })


def render_previews(out_dir: Path) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    engines = {e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items}
    scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"
    scene.render.resolution_x = 640
    scene.render.resolution_y = 640
    scene.render.image_settings.file_format = "PNG"
    if scene.world and scene.world.node_tree:
        bg = scene.world.node_tree.nodes.get("Background")
        if bg:
            bg.inputs[0].default_value = (0.09, 0.12, 0.18, 1.0)
            bg.inputs[1].default_value = 1.0

    # Studio 3-point warm promenade lighting
    def add_light(name, ltype, loc, energy, color, rot=(0, 0, 0), size=2.0):
        ld = bpy.data.lights.new(name, ltype)
        ld.energy = energy
        ld.color = color
        if ltype == "AREA":
            ld.size = size
        lo = bpy.data.objects.new(name, ld)
        lo.location = loc
        lo.rotation_euler = rot
        scene.collection.objects.link(lo)

    add_light("Key", "AREA", (2.2, -2.8, 2.8), 180.0, (1.0, 0.90, 0.76), (0.85, 0.0, 0.62), 2.2)
    add_light("Fill", "AREA", (-2.4, -2.2, 1.8), 80.0, (0.68, 0.82, 1.0), (1.0, 0.0, -0.78), 2.6)
    add_light("Rim", "AREA", (0.2, 2.6, 2.6), 140.0, (0.55, 0.88, 1.0), (-0.85, 0.0, 3.14), 2.4)

    # Neutral dark ground disc
    bm_g = bmesh.new()
    bmesh.ops.create_cone(bm_g, cap_ends=True, segments=32, radius1=1.4, radius2=1.4, depth=0.02)
    bmesh.ops.translate(bm_g, verts=bm_g.verts, vec=Vector((0, 0, -0.01)))
    mg = bpy.data.meshes.new("PreviewGround")
    bm_g.to_mesh(mg)
    bm_g.free()
    go = bpy.data.objects.new("PreviewGround", mg)
    gm = bpy.data.materials.new("PreviewGroundMat")
    if gm.node_tree is None:
        gm.use_nodes = True
    gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.14, 0.14, 0.16, 1.0)
    gm.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.85
    go.data.materials.append(gm)
    scene.collection.objects.link(go)

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    def aim(loc: tuple[float, float, float], target: tuple[float, float, float], lens: float = 42.0):
        cam.location = Vector(loc)
        cam_data.lens = lens
        d = Vector(target) - cam.location
        cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()

    views = [
        ("johnson_front.png", (0.0, -3.55, 1.25), (0.0, 0.0, 1.05), 44.0),
        ("johnson_3q.png", (-2.15, -2.85, 1.40), (0.0, 0.0, 1.06), 44.0),
        ("johnson_back.png", (0.95, 3.30, 1.35), (0.0, 0.0, 1.05), 44.0),
        ("johnson_face.png", (-0.42, -1.25, 1.72), (0.02, -0.02, 1.66), 54.0),
    ]
    for fname, loc, tgt, lens in views:
        aim(loc, tgt, lens)
        scene.render.filepath = str(out_dir / fname)
        bpy.ops.render.render(write_still=True)
        print(f"[render] saved {out_dir / fname}")


def _unwrap_ao_for_gltf(col: bpy.types.Collection) -> None:
    """Remove _v2_ao_mix preview node before glTF export so constant Base Colors export
    explicit baseColorFactor values while baked COLOR_0 vertex AO stays on every mesh."""
    seen: set[str] = set()
    for o in col.objects:
        if o.type != "MESH":
            continue
        for mat in o.data.materials:
            if not mat or mat.name in seen or not mat.node_tree:
                continue
            seen.add(mat.name)
            nt = mat.node_tree
            mix = nt.nodes.get("_v2_ao_mix")
            vc = nt.nodes.get("_v2_ao_vc")
            bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if mix and bsdf:
                a_in = next((inp for inp in mix.inputs if inp.name == "A" and inp.type == "RGBA"), None)
                if a_in is None:
                    a_in = mix.inputs["A"]
                base_in = bsdf.inputs["Base Color"]
                for lk in list(base_in.links):
                    nt.links.remove(lk)
                if a_in.is_linked:
                    src_socket = a_in.links[0].from_socket
                    nt.links.new(src_socket, base_in)
                else:
                    base_in.default_value = tuple(a_in.default_value)
                nt.nodes.remove(mix)
            if vc:
                nt.nodes.remove(vc)


def _parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    raw = sys.argv[1:] if argv is None else argv
    raw = raw[raw.index("--") + 1 :] if "--" in raw else []
    parser = argparse.ArgumentParser(description="Build and export Harry Johnson NPC GLB")
    parser.add_argument("--no-render", action="store_true", help="Skip EEVEE preview renders")
    parser.add_argument(
        "--renders-dir",
        type=Path,
        default=Path("/tmp/johnson-renders"),
        help="Output directory for preview PNGs",
    )
    return parser.parse_args(raw)


def main() -> None:
    args = _parse_args()
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    # Require textures already generated by generate_johnson_textures.py
    for needed in (
        "johnson_coat_albedo.png",
        "johnson_waistcoat_albedo.png",
        "johnson_pants_albedo.png",
        "johnson_bag_albedo.png",
        "johnson_medal_albedo.png",
    ):
        if not (TEX_DIR / needed).exists():
            raise FileNotFoundError(f"Missing {TEX_DIR / needed} — run generate_johnson_textures.py first")

    _reset_empty_scene()
    col, arm = build_johnson()
    author_johnson_clips(arm)
    _unwrap_ao_for_gltf(col)
    npc_lib.export_npc_glb("NPC_Johnson", "Johnson_Armature", "npc_johnson.glb")

    if not args.no_render:
        render_previews(args.renders_dir)


if __name__ == "__main__":
    main()
