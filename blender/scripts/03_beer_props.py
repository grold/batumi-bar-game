"""Build faceted beer glasses (matching reference photo!) and pale-pine tasting flight board."""

import math
import sys
import importlib.util
from pathlib import Path

SCRIPTS_DIR = WORKSPACE / "blender" / "scripts"
spec = importlib.util.spec_from_file_location("common_bar", SCRIPTS_DIR / "01_common.py")
C = importlib.util.module_from_spec(spec)
spec.loader.exec_module(C)

import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

# Materials
m_glass = C.make_mat("mat_beer_glass", (0.92, 0.96, 1.0), roughness=0.06, metallic=0.04, alpha=0.28, coat=1.0, specular=0.95, double_sided=True)
m_stout = C.make_mat("mat_beer_stout", (0.045, 0.012, 0.006), roughness=0.14, coat=0.75, emission=(0.06, 0.015, 0.005), emission_strength=0.15)
m_amber = C.make_mat("mat_beer_amber", (0.62, 0.22, 0.03), roughness=0.14, alpha=0.92, coat=0.7, emission=(0.55, 0.18, 0.02), emission_strength=0.28)
m_wheat = C.make_mat("mat_beer_wheat", (0.78, 0.56, 0.10), roughness=0.28, alpha=0.95, coat=0.45, emission=(0.62, 0.44, 0.08), emission_strength=0.25)
m_lager = C.make_mat("mat_beer_lager", (0.86, 0.58, 0.06), roughness=0.12, alpha=0.86, coat=0.8, emission=(0.75, 0.48, 0.06), emission_strength=0.32)
m_foam = C.make_mat("mat_beer_foam", (0.94, 0.90, 0.80), roughness=0.88, sheen=0.2)
m_foam_stout = C.make_mat("mat_beer_foam_stout", (0.76, 0.64, 0.48), roughness=0.88, sheen=0.2)
m_flight_wood = C.make_mat("mat_flight_wood", (0.66, 0.52, 0.32), roughness=0.58, coat=0.12)
m_coaster = C.make_mat("mat_coaster_pinta", (0.04, 0.04, 0.045), roughness=0.82)


def make_faceted_glass(prefix, col, loc=(0.0, 0.0, 0.0), scale=1.0, beer_mat=None, foam_mat=None, fill_frac=0.76, foam_h_frac=0.10, parent=None):
    """Photo-faithful 10-facet lower tumbler transitioning to smooth upper flared rim.
    Origin sits at bottom-center (z=0) so attaching to Hand.R or tabletop is effortless.
    """
    h = 0.132 * scale
    r_bot = 0.032 * scale
    r_mid = 0.040 * scale
    r_top = 0.046 * scale
    base_thick = 0.014 * scale
    segs = 10

    root = bpy.data.objects.new(prefix, None)
    root.location = Vector(loc)
    C.link_to_collection(root, col)
    if parent:
        root.parent = parent

    # Faceted outer glass shell + thick solid glass bottom
    bm = bmesh.new()
    rings = [
        (0.0, r_bot),
        (base_thick * 0.9, r_bot * 1.03),
        (h * 0.52, r_mid),
        (h * 0.58, r_mid * 1.02),
        (h, r_top),
        (h, r_top - 0.0032 * scale),
        (base_thick, r_bot - 0.004 * scale),
    ]
    v_rings = []
    for z, r in rings:
        ring = []
        for s in range(segs):
            a = s * (2 * math.pi / segs)
            ring.append(bm.verts.new((math.cos(a) * r, math.sin(a) * r, z)))
        v_rings.append(ring)

    for ri in range(len(v_rings) - 1):
        ra, rb = v_rings[ri], v_rings[ri + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((ra[s], ra[sn], rb[sn], rb[s]))
    bm.faces.new(list(reversed(v_rings[0])))
    bm.faces.new(v_rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    C.box_project_uv(bm, scale_u=5.0, scale_v=5.0)
    mesh = bpy.data.meshes.new(f"{prefix}_Glass")
    bm.to_mesh(mesh)
    bm.free()
    # Keep lower facets crisp, rim slightly smoother
    for p in mesh.polygons:
        p.use_smooth = False
    o_glass = bpy.data.objects.new(f"{prefix}_Glass", mesh)
    o_glass.data.materials.append(m_glass)
    C.link_to_collection(o_glass, col)
    o_glass.parent = root

    if beer_mat is not None and fill_frac > 0.02:
        liq_z0 = base_thick + 0.002 * scale
        liq_z1 = base_thick + (h - base_thick) * fill_frac
        t0 = liq_z0 / h
        t1 = liq_z1 / h
        lr0 = (r_bot + (r_top - r_bot) * t0) - 0.005 * scale
        lr1 = (r_bot + (r_top - r_bot) * t1) - 0.005 * scale
        liq = C.make_cyl(f"{prefix}_Liquid", lr0, lr1, liq_z1 - liq_z0, (0.0, 0.0, 0.5 * (liq_z0 + liq_z1)), beer_mat, col, segments=16)
        liq.parent = root

        if foam_mat is not None and foam_h_frac > 0.01:
            fh = (h - base_thick) * foam_h_frac
            fr1 = min(r_top - 0.004 * scale, lr1 + 0.0015 * scale)
            foam = C.make_cyl(f"{prefix}_Foam", lr1, fr1, fh, (0.0, 0.0, liq_z1 + fh * 0.45), foam_mat, col, segments=16)
            foam.parent = root
    return root


def build_flight_board(col_name, origin=(0.0, 0.0, 0.0), parent_to_bar=False):
    col = C.ensure_collection(col_name)
    root = bpy.data.objects.new(f"{col_name}_Root", None)
    root.location = Vector(origin)
    C.link_to_collection(root, col)

    # Pale pine board (matching photo: 0.36m x 0.25m, routed recessed inner tray!)
    bw, bd, bh = 0.36, 0.25, 0.020
    # Outer recessed tray base + 4 raised rim strips
    o_base = C.make_box(f"{col_name}_Base", (bw - 0.04, bd - 0.04, 0.012), (0.0, 0.0, 0.006), m_flight_wood, col, uv_scale=2.2)
    o_base.parent = root
    rims = [
        ("N", (bw, 0.026, bh), (0.0, bd * 0.5 - 0.013, bh * 0.5)),
        ("S", (bw, 0.026, bh), (0.0, -bd * 0.5 + 0.013, bh * 0.5)),
        ("W", (0.026, bd - 0.052, bh), (-bw * 0.5 + 0.013, 0.0, bh * 0.5)),
        ("E", (0.026, bd - 0.052, bh), (bw * 0.5 - 0.013, 0.0, bh * 0.5)),
    ]
    for rn, rs, rp in rims:
        o = C.make_box(f"{col_name}_Rim_{rn}", rs, rp, m_flight_wood, col, uv_scale=2.2, bevel=0.003)
        o.parent = root

    # Round black "ПИНТА ТЕМНОЕ" coaster with clean circular planar UV map on top face!
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=28, radius1=0.046, radius2=0.046, depth=0.004)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            u = 0.5 + co.x / (0.092)
            v = 0.5 + co.y / (0.092)
            loop[uv_layer].uv = (u, v)
    mesh = bpy.data.meshes.new(f"{col_name}_Coaster")
    bm.to_mesh(mesh)
    bm.free()
    o_coaster = bpy.data.objects.new(f"{col_name}_Coaster", mesh)
    o_coaster.location = Vector((0.0, 0.0, 0.014))
    o_coaster.data.materials.append(m_coaster)
    C.link_to_collection(o_coaster, col)
    o_coaster.parent = root

    # 4 faceted tasting glasses arranged around the coaster matching the photo!
    # Back-left: nearly finished stout/clear; Front-left: amber; Front-right: hazy wheat; Back-right: golden lager
    glasses = [
        ("G_ClearEmpty", (-0.11, 0.065, 0.012), None, None, 0.0, 0.0),
        ("G_Amber", (-0.095, -0.065, 0.012), m_amber, m_foam, 0.68, 0.08),
        ("G_Wheat", (0.095, -0.065, 0.012), m_wheat, m_foam, 0.55, 0.09),
        ("G_Lager", (0.105, 0.065, 0.012), m_lager, m_foam, 0.48, 0.07),
    ]
    for gn, gpos, bmat, fmat, fill, fh in glasses:
        make_faceted_glass(f"{col_name}_{gn}", col, loc=gpos, scale=0.80, beer_mat=bmat, foam_mat=fmat, fill_frac=fill, foam_h_frac=fh, parent=root)
    return root


# Build standalone exportable Beer Prop collections (centered at origin!)
prop_specs = [
    ("BeerStout", m_stout, m_foam_stout, 1.0, 0.78, 0.11),
    ("BeerAmber", m_amber, m_foam, 1.04, 0.80, 0.10),
    ("BeerWheat", m_wheat, m_foam, 1.08, 0.78, 0.14),
    ("BeerLager", m_lager, m_foam, 1.05, 0.82, 0.10),
]
for cname, bmat, fmat, sc, fill, fh in prop_specs:
    C.clear_collection(cname)
    pcol = C.ensure_collection(cname)
    make_faceted_glass(cname, pcol, loc=(0.0, 0.0, 0.0), scale=sc, beer_mat=bmat, foam_mat=fmat, fill_frac=fill, foam_h_frac=fh)

C.clear_collection("BeerFlight")
build_flight_board("BeerFlight", origin=(0.0, 0.0, 0.0))

# Also place the iconic Beer Flight + Stout pint on Hero Booth #2 table inside BarInterior!
bar_col = C.ensure_collection("BarInterior")
for o in list(bar_col.objects):
    if o.name.startswith("HeroTableFlight") or o.name.startswith("HeroTableStout"):
        bpy.data.objects.remove(o, do_unlink=True)

flight_in_bar = build_flight_board("BarInterior", origin=(-5.42, -1.80, 0.76))
# Wait: rename root cleanly so BarInterior stays tidy
flight_in_bar.name = "HeroTableFlight_Root"
flight_in_bar.rotation_euler = Euler((0.0, 0.0, -math.pi * 0.5), "XYZ")  # face east toward room & Max!
for child in flight_in_bar.children_recursive:
    if child.name.startswith("BarInterior_"):
        child.name = child.name.replace("BarInterior_", "HeroTableFlight_", 1)

stout_in_bar = make_faceted_glass("HeroTableStout", bar_col, loc=(-5.38, -1.52, 0.76), scale=0.98, beer_mat=m_stout, foam_mat=m_foam_stout, fill_frac=0.76, foam_h_frac=0.10)

# Hide standalone prop collections from viewport/renders so they don't float at world origin (0,0,0)!
for cname in ("BeerStout", "BeerAmber", "BeerWheat", "BeerLager", "BeerFlight"):
    pcol = bpy.data.collections.get(cname)
    if pcol:
        pcol.hide_render = True
        pcol.hide_viewport = True

RESULT = {"beer_props_built": ["BeerStout", "BeerAmber", "BeerWheat", "BeerLager", "BeerFlight"]}
