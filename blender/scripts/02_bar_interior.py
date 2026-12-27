"""Build the Pinta Bar cozy wood-paneled pub interior (Phase 1 geometry + materials)."""

import math
import sys
import random
from pathlib import Path

SCRIPTS_DIR = WORKSPACE / "blender" / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import bpy
import bmesh
from mathutils import Vector, Matrix, Euler
import importlib.util
spec_name = "common_bar"
import importlib.util
spec = importlib.util.spec_from_file_location(spec_name, SCRIPTS_DIR / "01_common.py")
C = importlib.util.module_from_spec(spec)
spec.loader.exec_module(C)

random.seed(42)

# Clean and recreate BarInterior collection
C.clear_collection("BarInterior")
col = C.ensure_collection("BarInterior")
C.set_viewport((0.0, 0.5, 1.3), 11.5, (1.12, 0.0, 0.65), "Building Bar Interior — Pinta Bar...")

# ---------------- Materials ----------------
m_floor = C.make_mat("mat_wood_floor", (0.14, 0.08, 0.045), roughness=0.48, coat=0.22, coat_roughness=0.35)
m_panel = C.make_mat("mat_wood_panel", (0.19, 0.10, 0.052), roughness=0.52, coat=0.12)
m_panel_dark = C.make_mat("mat_wood_dark", (0.09, 0.045, 0.025), roughness=0.44, coat=0.18)
m_bar_top = C.make_mat("mat_bar_top", (0.14, 0.068, 0.032), roughness=0.26, coat=0.55, coat_roughness=0.14)
m_plaster = C.make_mat("mat_plaster_warm", (0.16, 0.125, 0.095), roughness=0.88)
m_ceiling = C.make_mat("mat_ceiling_dark", (0.055, 0.042, 0.034), roughness=0.92)
m_brick = C.make_mat("mat_brick_wall", (0.42, 0.21, 0.12), roughness=0.82)
m_brass = C.make_mat("mat_brass", (0.78, 0.58, 0.24), metallic=0.92, roughness=0.26)
m_chrome = C.make_mat("mat_chrome", (0.86, 0.87, 0.89), metallic=0.96, roughness=0.16)
m_metal = C.make_mat("mat_dark_metal", (0.075, 0.078, 0.085), metallic=0.82, roughness=0.38)
m_burgundy = C.make_mat("mat_burgundy_leather", (0.28, 0.045, 0.065), roughness=0.46, sheen=0.25, coat=0.1)
m_lamp_shade = C.make_mat("mat_lamp_shade", (0.055, 0.06, 0.065), metallic=0.72, roughness=0.42, double_sided=True)
m_lamp_inner = C.make_mat("mat_lamp_inner", (0.88, 0.62, 0.28), metallic=0.6, roughness=0.32, emission=(1.0, 0.72, 0.34), emission_strength=2.2, double_sided=True)
m_bulb = C.make_mat("mat_lamp_bulb", (1.0, 0.80, 0.42), roughness=0.2, emission=(1.0, 0.74, 0.34), emission_strength=14.0)
m_twilight = C.make_mat("mat_twilight_window", (0.07, 0.22, 0.50), roughness=0.2, emission=(0.09, 0.30, 0.68), emission_strength=2.4)
m_twilight_high = C.make_mat("mat_twilight_upper", (0.08, 0.32, 0.68), roughness=0.2, emission=(0.12, 0.44, 0.90), emission_strength=2.8)
m_city_glow = C.make_mat("mat_city_bokeh", (1.0, 0.68, 0.32), roughness=0.5, emission=(1.0, 0.65, 0.28), emission_strength=4.5)
m_tv = C.make_mat("mat_tv_screen", (0.14, 0.34, 0.62), roughness=0.15, emission=(0.24, 0.50, 0.92), emission_strength=2.6)
m_menu = C.make_mat("mat_menu_board", (0.08, 0.09, 0.085), roughness=0.78, emission=(0.08, 0.09, 0.085), emission_strength=0.4)
m_neon = C.make_mat("mat_neon_pinta", (0.06, 0.04, 0.05), roughness=0.3, emission=(1.0, 0.55, 0.16), emission_strength=2.8)
m_backbar_strip = C.make_mat("mat_backbar_bottles", (0.35, 0.22, 0.09), roughness=0.3, emission=(0.95, 0.58, 0.20), emission_strength=1.9)
m_shelf_glow = C.make_mat("mat_shelf_glow", (1.0, 0.68, 0.28), roughness=0.2, emission=(1.0, 0.66, 0.24), emission_strength=4.8)
m_exit_sign = C.make_mat("mat_exit_sign", (0.06, 0.42, 0.18), roughness=0.3, emission=(0.18, 0.95, 0.42), emission_strength=3.6)
m_greenery = C.make_mat("mat_greenery", (0.09, 0.22, 0.08), roughness=0.72, double_sided=True)
m_phone = C.make_mat("mat_phone", (0.02, 0.02, 0.028), metallic=0.5, roughness=0.14, coat=0.8)
m_poster1 = C.make_mat("mat_poster_warm", (0.42, 0.18, 0.10), roughness=0.65)
m_poster2 = C.make_mat("mat_poster_teal", (0.12, 0.26, 0.30), roughness=0.65)
m_napkin = C.make_mat("mat_napkin", (0.86, 0.80, 0.68), roughness=0.92)
m_candle = C.make_mat("mat_candle_glow", (1.0, 0.72, 0.30), roughness=0.2, emission=(1.0, 0.68, 0.22), emission_strength=7.5)
m_juke_wood = C.make_mat("mat_jukebox_body", (0.20, 0.08, 0.035), roughness=0.32, coat=0.5)
m_juke_amber = C.make_mat("mat_jukebox_amber", (1.0, 0.62, 0.14), roughness=0.2, emission=(1.0, 0.60, 0.12), emission_strength=6.5)
m_juke_teal = C.make_mat("mat_jukebox_teal", (0.14, 0.86, 0.82), roughness=0.2, emission=(0.12, 0.90, 0.86), emission_strength=5.8)
m_juke_pink = C.make_mat("mat_jukebox_pink", (0.98, 0.24, 0.46), roughness=0.2, emission=(1.0, 0.22, 0.48), emission_strength=5.0)
m_glass_clear = C.make_mat("mat_glass_clear", (0.88, 0.94, 0.98), roughness=0.06, metallic=0.05, alpha=0.26, coat=0.9, specular=0.9, double_sided=True)

m_bottles = [
    C.make_mat("mat_bottle_amber", (0.48, 0.19, 0.04), roughness=0.14, alpha=0.86, coat=0.85, emission=(0.65, 0.28, 0.05), emission_strength=0.45),
    C.make_mat("mat_bottle_emerald", (0.06, 0.34, 0.14), roughness=0.14, alpha=0.86, coat=0.85, emission=(0.08, 0.44, 0.18), emission_strength=0.35),
    C.make_mat("mat_bottle_ruby", (0.46, 0.06, 0.08), roughness=0.14, alpha=0.86, coat=0.85, emission=(0.56, 0.08, 0.10), emission_strength=0.35),
    C.make_mat("mat_bottle_cobalt", (0.08, 0.16, 0.52), roughness=0.14, alpha=0.86, coat=0.85, emission=(0.10, 0.22, 0.65), emission_strength=0.4),
    C.make_mat("mat_bottle_gold", (0.72, 0.48, 0.12), roughness=0.12, alpha=0.82, coat=0.9, emission=(0.85, 0.56, 0.16), emission_strength=0.5),
]
m_bottle_label = C.make_mat("mat_bottle_label", (0.90, 0.84, 0.72), roughness=0.72)

# ---------------- Room Shell (Exact interior: X[-7,7], Y[-5.5,5.5], Z[0,3.8]) ----------------
WALL_T = 0.24
C.make_box("Floor", (14.48, 11.48, 0.2), (0.0, 0.0, -0.1), m_floor, col, uv_scale=0.55)
C.make_box("Ceiling", (14.48, 11.48, 0.2), (0.0, 0.0, 3.9), m_ceiling, col, uv_scale=0.4)

# Timber ceiling beams
for by in (-4.2, -2.0, 0.2, 2.4, 4.4):
    C.make_box(f"CeilingBeam_{by:+.1f}", (14.0, 0.24, 0.18), (0.0, by, 3.71), m_panel_dark, col, uv_scale=0.6)
for bx in (-4.6, 0.0, 4.6):
    C.make_box(f"CeilingPurlin_{bx:+.1f}", (0.18, 11.0, 0.12), (bx, 0.0, 3.74), m_panel_dark, col, uv_scale=0.6)

# North / Back Bar Wall (y = +5.5)
C.make_box("Wall_North_Upper", (14.48, WALL_T, 2.45), (0.0, 5.5 + WALL_T * 0.5, 2.575), m_plaster, col, uv_scale=0.4)
C.make_box("Wall_North_Wainscot", (14.0, 0.06, 1.35), (0.0, 5.47, 0.675), m_panel, col, uv_scale=0.75)
C.make_box("Wall_North_Rail", (14.0, 0.11, 0.06), (0.0, 5.445, 1.36), m_panel_dark, col, bevel=0.01)
C.make_box("Wall_North_Baseboard", (14.0, 0.09, 0.12), (0.0, 5.455, 0.06), m_panel_dark, col)

# South Wall (y = -5.5) with Entrance Door at x = -0.2 (width 1.24, height 2.28)
door_x, door_w, door_h = -0.2, 1.24, 2.28
C.make_box("Wall_South_Left", (6.58, WALL_T, 3.8), (-3.91, -5.5 - WALL_T * 0.5, 1.9), m_plaster, col, uv_scale=0.4)
C.make_box("Wall_South_Right", (6.78, WALL_T, 3.8), (3.81, -5.5 - WALL_T * 0.5, 1.9), m_plaster, col, uv_scale=0.4)
C.make_box("Wall_South_Header", (door_w, WALL_T, 3.8 - door_h), (door_x, -5.5 - WALL_T * 0.5, door_h + (3.8 - door_h) * 0.5), m_plaster, col, uv_scale=0.4)
# Wainscoting on south wall
C.make_box("Wall_South_Wain_L", (6.18, 0.06, 1.35), (-3.91, -5.47, 0.675), m_panel, col, uv_scale=0.75)
C.make_box("Wall_South_Wain_R", (6.58, 0.06, 1.35), (3.71, -5.47, 0.675), m_panel, col, uv_scale=0.75)
C.make_box("Wall_South_Rail_L", (6.18, 0.10, 0.06), (-3.91, -5.45, 1.36), m_panel_dark, col, bevel=0.01)
C.make_box("Wall_South_Rail_R", (6.58, 0.10, 0.06), (3.71, -5.45, 1.36), m_panel_dark, col, bevel=0.01)

# Entrance Door
C.make_box("EntranceDoor_Leaf", (door_w - 0.04, 0.08, door_h - 0.02), (door_x, -5.52, door_h * 0.5), m_panel_dark, col, bevel=0.01)
C.make_box("EntranceDoor_FrameL", (0.12, 0.16, door_h + 0.12), (door_x - door_w * 0.5 - 0.05, -5.46, (door_h + 0.12) * 0.5), m_panel, col, bevel=0.01)
C.make_box("EntranceDoor_FrameR", (0.12, 0.16, door_h + 0.12), (door_x + door_w * 0.5 + 0.05, -5.46, (door_h + 0.12) * 0.5), m_panel, col, bevel=0.01)
C.make_box("EntranceDoor_FrameT", (door_w + 0.24, 0.18, 0.14), (door_x, -5.46, door_h + 0.07), m_panel, col, bevel=0.01)
# Twilight glass panes in upper door
C.make_box("EntranceDoor_Glass", (0.72, 0.04, 0.72), (door_x, -5.49, 1.66), m_twilight, col)
C.make_box("EntranceDoor_MullionV", (0.04, 0.06, 0.74), (door_x, -5.48, 1.66), m_panel_dark, col)
C.make_box("EntranceDoor_MullionH", (0.74, 0.06, 0.04), (door_x, -5.48, 1.66), m_panel_dark, col)
# Brass push bar & kickplate
C.make_cyl("EntranceDoor_PushBar", 0.018, 0.018, 0.88, (door_x, -5.42, 1.02), m_brass, col, rot=(0.0, math.pi * 0.5, 0.0))
C.make_box("EntranceDoor_Kickplate", (1.02, 0.02, 0.26), (door_x, -5.47, 0.14), m_brass, col)
# Exit sign
C.make_box("ExitSign_Housing", (0.46, 0.09, 0.18), (door_x, -5.43, 2.55), m_metal, col)
C.make_box("ExitSign_Face", (0.40, 0.02, 0.13), (door_x, -5.38, 2.55), m_exit_sign, col)

# West Wall (x = -7.0)
C.make_box("Wall_West_Upper", (WALL_T, 11.48, 2.45), (-7.0 - WALL_T * 0.5, 0.0, 2.575), m_plaster, col, uv_scale=0.4)
C.make_box("Wall_West_Wainscot", (0.08, 11.0, 1.38), (-6.96, 0.0, 0.69), m_panel, col, uv_scale=0.75)
C.make_box("Wall_West_Rail", (0.12, 11.0, 0.06), (-6.94, 0.0, 1.39), m_panel_dark, col, bevel=0.01)

# East Wall (x = +7.0) — Tall Twilight-Blue Evening Windows!
C.make_box("Wall_East_Lower", (WALL_T, 11.48, 1.04), (7.0 + WALL_T * 0.5, 0.0, 0.52), m_plaster, col)
C.make_box("Wall_East_Wainscot", (0.08, 11.0, 1.04), (6.96, 0.0, 0.52), m_panel, col, uv_scale=0.75)
C.make_box("Wall_East_Sill", (0.28, 11.0, 0.06), (6.93, 0.0, 1.05), m_panel_dark, col, bevel=0.01)
C.make_box("Wall_East_Header", (WALL_T, 11.48, 0.44), (7.0 + WALL_T * 0.5, 0.0, 3.58), m_plaster, col)

win_centers = [-3.6, -1.2, 1.2, 3.6]
win_w, win_z0, win_z1 = 1.88, 1.08, 3.36
win_h = win_z1 - win_z0
win_zc = 0.5 * (win_z0 + win_z1)
# Brick/plaster piers between windows
pier_spans = [(-5.5, -4.54), (-2.66, -2.14), (-0.26, 0.26), (2.14, 2.66), (4.54, 5.5)]
for i, (y0, y1) in enumerate(pier_spans):
    C.make_box(f"Wall_East_Pier_{i}", (0.24, y1 - y0, win_h + 0.04), (7.0 + 0.12, 0.5 * (y0 + y1), win_zc), m_plaster, col, uv_scale=0.45)
    C.make_box(f"Wall_East_Pilaster_{i}", (0.10, 0.18, win_h + 0.1), (6.95, 0.5 * (y0 + y1), win_zc), m_panel_dark, col, bevel=0.01)

for i, wy in enumerate(win_centers):
    # Outer twilight glow panes (lower deeper blue, upper brighter dusk cyan-blue)
    C.make_box(f"Window_TwilightLo_{i}", (0.04, win_w, win_h * 0.52), (7.22, wy, win_z0 + win_h * 0.26), m_twilight, col)
    C.make_box(f"Window_TwilightHi_{i}", (0.04, win_w, win_h * 0.48), (7.22, wy, win_z0 + win_h * 0.76), m_twilight_high, col)
    # Soft warm distant street bokeh lights
    for b_idx in range(3):
        by = wy + random.uniform(-0.68, 0.68)
        bz = win_z0 + random.uniform(0.25, 0.88)
        C.make_box(f"Window_Bokeh_{i}_{b_idx}", (0.02, random.uniform(0.08, 0.16), random.uniform(0.06, 0.11)), (7.17, by, bz), m_city_glow, col)
    # Dark steel window frame & mullions
    C.make_box(f"Window_FrameT_{i}", (0.10, win_w + 0.06, 0.06), (7.02, wy, win_z1 - 0.02), m_metal, col)
    C.make_box(f"Window_FrameB_{i}", (0.10, win_w + 0.06, 0.05), (7.02, wy, win_z0 + 0.02), m_metal, col)
    C.make_box(f"Window_MullionV_{i}", (0.07, 0.05, win_h), (7.02, wy, win_zc), m_metal, col)
    C.make_box(f"Window_MullionH_{i}", (0.07, win_w, 0.045), (7.02, wy, win_z0 + win_h * 0.64), m_metal, col)

# ---------------- Main Bar Counter (x in [-4.7, 3.7], y in [2.425, 3.375], h=1.08) ----------------
bar_cx, bar_cy, bar_len, bar_dep, bar_h = -0.5, 2.9, 8.4, 0.95, 1.08
C.make_box("BarCounter_Body", (bar_len, bar_dep - 0.06, bar_h - 0.07), (bar_cx, bar_cy, (bar_h - 0.07) * 0.5), m_panel, col, uv_scale=0.8)
# Decorative vertical recessed front panels & pilasters along bar front (y = 2.425)
panel_count = 7
pw = bar_len / panel_count
for i in range(panel_count + 1):
    px = bar_cx - bar_len * 0.5 + i * pw
    C.make_box(f"BarCounter_Pilaster_{i}", (0.09, 0.05, bar_h - 0.08), (px, 2.44, (bar_h - 0.08) * 0.5), m_panel_dark, col, bevel=0.008)
for i in range(panel_count):
    px = bar_cx - bar_len * 0.5 + (i + 0.5) * pw
    C.make_box(f"BarCounter_TrimT_{i}", (pw - 0.18, 0.03, 0.04), (px, 2.445, 0.92), m_panel_dark, col)
    C.make_box(f"BarCounter_TrimB_{i}", (pw - 0.18, 0.03, 0.04), (px, 2.445, 0.18), m_panel_dark, col)
    # Recessed brass inlay strip
    C.make_box(f"BarCounter_BrassStrip_{i}", (pw - 0.24, 0.015, 0.018), (px, 2.442, 0.87), m_brass, col)

# Overhanging polished dark walnut bar top
C.make_box("BarCounter_Top", (bar_len + 0.22, bar_dep + 0.20, 0.075), (bar_cx, bar_cy - 0.02, bar_h - 0.0375), m_bar_top, col, uv_scale=0.45, bevel=0.012)
# Kickplate + brass footrail
C.make_box("BarCounter_Kickplate", (bar_len + 0.04, 0.04, 0.14), (bar_cx, 2.45, 0.07), m_panel_dark, col)
C.make_cyl("BarCounter_Footrail", 0.024, 0.024, bar_len - 0.2, (bar_cx, 2.25, 0.21), m_brass, col, rot=(0.0, math.pi * 0.5, 0.0), segments=18)
for bx in (-4.4, -2.5, -0.5, 1.5, 3.4):
    C.make_box(f"BarCounter_FootBracket_{bx:+.1f}", (0.04, 0.22, 0.04), (bx, 2.35, 0.21), m_brass, col)
    C.make_cyl(f"BarCounter_FootPost_{bx:+.1f}", 0.02, 0.02, 0.21, (bx, 2.25, 0.105), m_brass, col, segments=12)

# 4 Beer Tap Towers on Bar Counter
for ti, tx in enumerate((-3.0, -1.8, 0.7, 2.0)):
    # Drip tray
    C.make_box(f"TapDripTray_{ti}", (0.36, 0.18, 0.02), (tx, 2.74, bar_h + 0.01), m_chrome, col, bevel=0.004)
    # Tower pedestal & column
    C.make_cyl(f"TapBase_{ti}", 0.075, 0.055, 0.06, (tx, 2.94, bar_h + 0.03), m_brass, col, segments=18)
    C.make_cyl(f"TapColumn_{ti}", 0.048, 0.045, 0.34, (tx, 2.94, bar_h + 0.22), m_chrome, col, segments=20)
    C.make_cyl(f"TapCap_{ti}", 0.052, 0.042, 0.035, (tx, 2.94, bar_h + 0.40), m_brass, col, segments=18)
    # Cross bar & dual tap faucets
    C.make_cyl(f"TapCross_{ti}", 0.03, 0.03, 0.24, (tx, 2.94, bar_h + 0.34), m_chrome, col, rot=(0.0, math.pi * 0.5, 0.0), segments=14)
    for side in (-0.075, 0.075):
        C.make_cyl(f"TapSpout_{ti}_{side:+.2f}", 0.012, 0.012, 0.09, (tx + side, 2.86, bar_h + 0.33), m_brass, col, rot=(math.pi * 0.5, 0.0, 0.0), segments=10)
        C.make_cyl(f"TapNozzle_{ti}_{side:+.2f}", 0.009, 0.007, 0.05, (tx + side, 2.82, bar_h + 0.30), m_brass, col, segments=10)
        C.make_cyl(f"TapHandle_{ti}_{side:+.2f}", 0.011, 0.018, 0.14, (tx + side, 2.86, bar_h + 0.42), m_panel_dark if side < 0 else m_burgundy, col, rot=(-0.18, 0.0, 0.0), segments=12)

# Small bar counter props (napkin caddy, candle votives, coasters)
for ci, cx in enumerate((-3.9, -1.2, 0.2, 2.9)):
    C.make_cyl(f"BarCandle_{ci}", 0.036, 0.040, 0.07, (cx, 2.66, bar_h + 0.035), m_glass_clear, col, segments=14)
    C.make_cyl(f"BarCandleFlame_{ci}", 0.018, 0.012, 0.03, (cx, 2.66, bar_h + 0.025), m_candle, col, segments=10)
C.make_box("BarNapkins", (0.14, 0.11, 0.10), (1.35, 2.75, bar_h + 0.05), m_napkin, col, bevel=0.006)
C.make_box("BarTipJar_Box", (0.12, 0.12, 0.14), (-0.12, 2.72, bar_h + 0.07), m_glass_clear, col)

# ---------------- Backbar Credenza, Glowing Shelves, Bottles, Menu Board, Neon Sign ----------------
C.make_box("Backbar_Credenza", (8.4, 0.62, 0.94), (-0.5, 5.16, 0.47), m_panel, col, uv_scale=0.8)
C.make_box("Backbar_CounterTop", (8.5, 0.68, 0.05), (-0.5, 5.14, 0.965), m_bar_top, col, uv_scale=0.5, bevel=0.008)

# Left and right glowing backlit bottle shelf bays (keep center clear for huge Menu Board + Viktor!)
for side_name, x0, x1 in [("L", -4.55, -1.68), ("R", 0.68, 3.55)]:
    sx_mid = 0.5 * (x0 + x1)
    sw = x1 - x0
    # Back glowing accent panel (receives backbar_bottles.png texture in Phase 2)
    C.make_uv_panel(f"Backbar_GlowPanel_{side_name}", sw - 0.1, 1.56, (sx_mid, 5.42, 1.78), m_backbar_strip, col, thickness=0.02)
    # Outer vertical dividers
    C.make_box(f"Backbar_DivOuter_{side_name}", (0.08, 0.34, 1.68), (x0 if side_name == "L" else x1, 5.29, 1.82), m_panel_dark, col)
    C.make_box(f"Backbar_DivInner_{side_name}", (0.08, 0.34, 1.68), (x1 if side_name == "L" else x0, 5.29, 1.82), m_panel_dark, col)
    C.make_box(f"Backbar_Cap_{side_name}", (sw + 0.12, 0.38, 0.08), (sx_mid, 5.28, 2.68), m_panel_dark, col, bevel=0.01)
    for sh_i, sz in enumerate((1.30, 1.74, 2.18)):
        C.make_box(f"Backbar_Shelf_{side_name}_{sh_i}", (sw, 0.28, 0.035), (sx_mid, 5.30, sz), m_panel_dark, col)
        # Warm glowing LED strip under shelf
        C.make_box(f"Backbar_LED_{side_name}_{sh_i}", (sw - 0.08, 0.04, 0.015), (sx_mid, 5.20, sz - 0.025), m_shelf_glow, col)
        # Populate bottles!
        num_b = 11
        for bi in range(num_b):
            bx = x0 + 0.16 + bi * ((sw - 0.32) / (num_b - 1)) + random.uniform(-0.02, 0.02)
            by = 5.28 + random.uniform(-0.05, 0.05)
            bh = random.uniform(0.24, 0.33)
            br = random.uniform(0.032, 0.044)
            bm_mat = m_bottles[(bi + sh_i * 2) % len(m_bottles)]
            C.make_cyl(f"Bottle_{side_name}_{sh_i}_{bi}", br, br * 0.96, bh * 0.62, (bx, by, sz + 0.018 + bh * 0.31), bm_mat, col, segments=10)
            C.make_cyl(f"BottleNeck_{side_name}_{sh_i}_{bi}", br * 0.92, br * 0.34, bh * 0.18, (bx, by, sz + 0.018 + bh * 0.71), bm_mat, col, segments=10)
            C.make_cyl(f"BottleTop_{side_name}_{sh_i}_{bi}", br * 0.33, br * 0.35, bh * 0.20, (bx, by, sz + 0.018 + bh * 0.89), bm_mat, col, segments=10)
            if bi % 2 == 0:
                C.make_cyl(f"BottleLabel_{side_name}_{sh_i}_{bi}", br + 0.002, br + 0.002, bh * 0.26, (bx, by, sz + 0.018 + bh * 0.30), m_bottle_label, col, segments=10)

# Low center bottle shelf behind Viktor (z = 1.24)
C.make_box("Backbar_CenterShelf", (2.28, 0.26, 0.035), (-0.5, 5.31, 1.24), m_panel_dark, col)
C.make_box("Backbar_CenterLED", (2.16, 0.04, 0.016), (-0.5, 5.22, 1.215), m_shelf_glow, col)
for bi in range(8):
    bx = -1.42 + bi * 0.26
    bh = random.uniform(0.22, 0.29)
    bm_mat = m_bottles[bi % len(m_bottles)]
    C.make_cyl(f"Bottle_C_{bi}", 0.036, 0.035, bh * 0.65, (bx, 5.30, 1.26 + bh * 0.325), bm_mat, col, segments=10)
    C.make_cyl(f"BottleNeck_C_{bi}", 0.034, 0.014, bh * 0.35, (bx, 5.30, 1.26 + bh * 0.82), bm_mat, col, segments=10)

# Hero Chalk Menu Board (1024x640 = 1.6 ratio -> 1.92m x 1.20m)
menu_cx, menu_cy, menu_cz = -0.5, 5.39, 2.22
C.make_box("MenuBoard_Frame", (2.06, 0.07, 1.34), (menu_cx, menu_cy + 0.01, menu_cz), m_panel_dark, col, bevel=0.012)
C.make_uv_panel("MenuBoard_Screen", 1.92, 1.20, (menu_cx, menu_cy - 0.025, menu_cz), m_menu, col, thickness=0.02)

# Hero Neon "ПИНТА BAR" Sign (1024x384 = 2.667 ratio -> 1.92m x 0.72m)
neon_cx, neon_cy, neon_cz = -0.5, 5.37, 3.28
C.make_box("NeonSign_Backing", (2.02, 0.06, 0.79), (neon_cx, neon_cy + 0.02, neon_cz), m_metal, col, bevel=0.01)
C.make_uv_panel("NeonSign_Face", 1.92, 0.72, (neon_cx, neon_cy - 0.015, neon_cz), m_neon, col, thickness=0.02)

# Hanging Glass Racks over left & right wings of the bar (keeps center Viktor/Menu/Neon clear!)
for side_name, rx0, rx1 in [("L", -4.15, -2.15), ("R", 1.15, 3.15)]:
    rcx = 0.5 * (rx0 + rx1)
    rw = rx1 - rx0
    C.make_box(f"GlassRack_Frame_{side_name}", (rw, 0.52, 0.045), (rcx, 2.9, 2.52), m_metal, col)
    C.make_box(f"GlassRack_Trim_{side_name}", (rw + 0.04, 0.56, 0.02), (rcx, 2.9, 2.545), m_brass, col)
    for hx in (rx0 + 0.14, rx1 - 0.14):
        for hy in (2.70, 3.10):
            C.make_cyl(f"GlassRack_Rod_{side_name}_{hx:.2f}_{hy:.2f}", 0.012, 0.012, 1.28, (hx, hy, 3.16), m_metal, col, segments=8)
    for gi in range(5):
        gx = rx0 + 0.24 + gi * ((rw - 0.48) / 4.0)
        C.make_cyl(f"HangingGlass_Stem_{side_name}_{gi}", 0.006, 0.006, 0.10, (gx, 2.9, 2.45), m_glass_clear, col, segments=8)
        C.make_cyl(f"HangingGlass_Bowl_{side_name}_{gi}", 0.046, 0.022, 0.11, (gx, 2.9, 2.36), m_glass_clear, col, segments=12)

# ---------------- Bar Stools (Open center around x=-0.5 for player!) ----------------
def build_stool(prefix, x, y, seat_h=0.74):
    C.make_cyl(f"{prefix}_Base", 0.22, 0.08, 0.045, (x, y, 0.0225), m_metal, col, segments=18)
    C.make_cyl(f"{prefix}_Pedestal", 0.032, 0.028, seat_h - 0.10, (x, y, (seat_h - 0.10) * 0.5 + 0.04), m_metal, col, segments=14)
    # Footrest ring
    ring_z = seat_h * 0.34
    for seg in range(16):
        a0 = seg * (2 * math.pi / 16)
        a1 = (seg + 1) * (2 * math.pi / 16)
        mx = x + 0.18 * math.cos(0.5 * (a0 + a1))
        my = y + 0.18 * math.sin(0.5 * (a0 + a1))
        C.make_cyl(f"{prefix}_Ring_{seg}", 0.010, 0.010, 0.075, (mx, my, ring_z), m_brass, col, rot=(math.pi * 0.5, 0.0, 0.5 * (a0 + a1)), segments=8)
    C.make_cyl(f"{prefix}_SeatRim", 0.185, 0.185, 0.03, (x, y, seat_h - 0.045), m_brass, col, segments=20)
    C.make_cyl(f"{prefix}_Cushion", 0.18, 0.172, 0.068, (x, y, seat_h - 0.012), m_burgundy, col, segments=20)

for i, sx in enumerate((-3.7, -2.2, 1.0, 2.5)):
    build_stool(f"BarStool_{i}", sx, 1.66, 0.74)

# ---------------- West Wall Wood-Paneled Booths (photo-faithful!) ----------------
def build_booth_divider(name, y_pos):
    # Main vertical wood panel
    C.make_box(f"{name}_Panel", (2.06, 0.10, 1.18), (-5.97, y_pos, 0.59), m_panel, col, uv_scale=0.8)
    # Arched dark wood top rail (3 angled segments)
    C.make_box(f"{name}_RailMid", (1.20, 0.135, 0.09), (-5.97, y_pos, 1.24), m_panel_dark, col, bevel=0.012)
    C.make_box(f"{name}_RailL", (0.48, 0.135, 0.09), (-6.74, y_pos, 1.20), m_panel_dark, col, rot=(0.0, -0.14, 0.0), bevel=0.012)
    C.make_box(f"{name}_RailR", (0.48, 0.135, 0.09), (-5.20, y_pos, 1.20), m_panel_dark, col, rot=(0.0, 0.14, 0.0), bevel=0.012)
    # Corner post with pyramid cap (signature detail from photo!)
    C.make_box(f"{name}_Post", (0.14, 0.14, 1.38), (-4.92, y_pos, 0.69), m_panel_dark, col, bevel=0.01)
    C.make_cyl(f"{name}_Cap", 0.105, 0.008, 0.09, (-4.92, y_pos, 1.425), m_panel_dark, col, segments=4, rot=(0.0, 0.0, math.pi * 0.25), smooth=False)

for i, dy in enumerate((1.65, -0.65, -2.95, -5.05)):
    build_booth_divider(f"BoothDiv_{i}", dy)

booth_centers = [(0.5, 2.30), (-1.8, 2.30), (-4.0, 2.10)]
for bi, (by, bw) in enumerate(booth_centers):
    # Back bench along West wall
    C.make_box(f"Booth_{bi}_BackBase", (0.58, bw - 0.12, 0.40), (-6.64, by, 0.20), m_panel_dark, col)
    C.make_box(f"Booth_{bi}_BackSeat", (0.56, bw - 0.16, 0.12), (-6.61, by, 0.46), m_burgundy, col, bevel=0.025)
    C.make_box(f"Booth_{bi}_BackRest", (0.14, bw - 0.16, 0.56), (-6.82, by, 0.78), m_burgundy, col, bevel=0.03)
    # Side benches facing each other
    half = bw * 0.5 - 0.29
    for side_s, sign in (("N", 1.0), ("S", -1.0)):
        sy = by + sign * half
        C.make_box(f"Booth_{bi}_SideBase_{side_s}", (1.36, 0.44, 0.40), (-5.78, sy, 0.20), m_panel_dark, col)
        C.make_box(f"Booth_{bi}_SideSeat_{side_s}", (1.34, 0.46, 0.12), (-5.78, sy, 0.46), m_burgundy, col, bevel=0.025)
        C.make_box(f"Booth_{bi}_SideRest_{side_s}", (1.34, 0.11, 0.54), (-5.78, sy + sign * 0.20, 0.76), m_burgundy, col, bevel=0.028)
    # Dark mahogany booth table
    tx, ty = -5.65, by
    C.make_box(f"BoothTable_{bi}_Base", (0.54, 0.46, 0.045), (tx, ty, 0.0225), m_metal, col, bevel=0.008)
    C.make_cyl(f"BoothTable_{bi}_Ped", 0.06, 0.05, 0.69, (tx, ty, 0.38), m_metal, col, segments=14)
    C.make_box(f"BoothTable_{bi}_Top", (1.16, 0.96, 0.05), (tx, ty, 0.735), m_bar_top, col, uv_scale=0.6, bevel=0.01)
    if bi != 1:
        C.make_cyl(f"BoothCandle_{bi}", 0.035, 0.04, 0.07, (tx + 0.15, ty + 0.18, 0.795), m_glass_clear, col, segments=12)
        C.make_cyl(f"BoothCandleFlame_{bi}", 0.018, 0.01, 0.03, (tx + 0.15, ty + 0.18, 0.785), m_candle, col, segments=8)
    else:
        # Hero Booth #2 phone easter egg on edge of table (matches photo!)
        C.make_box("BoothHero_Phone", (0.078, 0.158, 0.009), (-5.28, -1.42, 0.765), m_phone, col, rot=(0.0, 0.0, 0.24), bevel=0.002)

# Framed vintage posters on West wall above booths
for pi, py in enumerate((0.5, -1.8, -4.0)):
    pmat = m_poster1 if pi % 2 == 0 else m_poster2
    C.make_box(f"WestPoster_Frame_{pi}", (0.05, 0.68, 0.88), (-6.94, py, 2.24), m_panel_dark, col, bevel=0.008)
    C.make_box(f"WestPoster_Art_{pi}", (0.03, 0.58, 0.78), (-6.915, py, 2.24), pmat, col)

# ---------------- Brick Pillar + Mounted TV + Hanging Greenery (x=+3.8, y=0.0) ----------------
px, py = 3.8, 0.0
C.make_box("BrickPillar_Core", (0.65, 0.65, 3.8), (px, py, 1.9), m_brick, col, uv_scale=0.65)
C.make_box("BrickPillar_Plinth", (0.72, 0.72, 0.14), (px, py, 0.07), m_panel_dark, col, bevel=0.01)
C.make_box("BrickPillar_Crown", (0.72, 0.72, 0.10), (px, py, 3.60), m_panel_dark, col, bevel=0.01)

# TV mounted on West face of Brick Pillar, angled slightly SW toward player spawn & booths
tv_pivot = Vector((3.30, -0.06, 2.38))
tv_rot = (0.08, 0.0, -1.18)  # front (-Y local) points toward (-0.92, -0.38) i.e. WSW!
C.make_box("TV_MountArm", (0.28, 0.08, 0.08), (3.44, -0.02, 2.38), m_metal, col, rot=(0.0, 0.0, 0.2))
C.make_box("TV_Bezel", (1.14, 0.055, 0.67), tv_pivot, m_metal, col, rot=tv_rot, bevel=0.008)
# Screen slightly offset along local -Y forward
tv_fwd = Euler(tv_rot, "XYZ").to_matrix() @ Vector((0.0, -0.03, 0.0))
C.make_uv_panel("TV_Screen", 1.06, 0.596, tv_pivot + tv_fwd, m_tv, col, rot=tv_rot, thickness=0.012)

# Framed promotional poster below TV (matches photo!)
C.make_box("PillarPoster_Frame", (0.04, 0.44, 0.58), (3.46, 0.0, 1.62), m_panel_dark, col, bevel=0.006)
C.make_box("PillarPoster_Art", (0.02, 0.37, 0.50), (3.445, 0.0, 1.62), m_poster1, col)

# Lush hanging ivy/greenery near top of pillar (matches photo!)
for gi in range(28):
    ang = random.uniform(0.0, 2 * math.pi)
    rr = random.uniform(0.28, 0.52)
    gz = random.uniform(2.75, 3.48)
    gx = px + math.cos(ang) * rr
    gy = py + math.sin(ang) * rr
    C.make_box(f"PillarIvy_{gi}", (random.uniform(0.10, 0.20), random.uniform(0.08, 0.14), 0.02), (gx, gy, gz), m_greenery, col, rot=(random.uniform(-0.8, 0.8), random.uniform(-0.8, 0.8), ang))

# ---------------- High-Top Round Pub Tables & Stools ----------------
hightop_positions = [(1.8, -1.6), (4.2, -2.8), (4.8, 2.6)]
for hi, (hx, hy) in enumerate(hightop_positions):
    C.make_cyl(f"HighTop_{hi}_Base", 0.30, 0.07, 0.045, (hx, hy, 0.0225), m_metal, col, segments=20)
    C.make_cyl(f"HighTop_{hi}_Ped", 0.045, 0.042, 0.96, (hx, hy, 0.51), m_metal, col, segments=14)
    C.make_cyl(f"HighTop_{hi}_Rim", 0.435, 0.435, 0.036, (hx, hy, 1.015), m_brass, col, segments=28)
    C.make_cyl(f"HighTop_{hi}_Top", 0.42, 0.42, 0.048, (hx, hy, 1.025), m_bar_top, col, segments=28, uv_scale=0.8)
    C.make_cyl(f"HighTopCandle_{hi}", 0.032, 0.036, 0.065, (hx, hy, 1.08), m_glass_clear, col, segments=12)
    C.make_cyl(f"HighTopFlame_{hi}", 0.015, 0.01, 0.028, (hx, hy, 1.072), m_candle, col, segments=8)
    # 2 stools tucked neatly on opposite diagonal sides
    ang_off = 0.6 if hi == 0 else (-0.4 if hi == 1 else 0.9)
    for si, s_ang in enumerate((ang_off, ang_off + math.pi)):
        sx = hx + math.cos(s_ang) * 0.64
        sy = hy + math.sin(s_ang) * 0.64
        build_stool(f"HighTopStool_{hi}_{si}", sx, sy, 0.72)

# ---------------- Vintage Glowing Jukebox (x=+5.8, y=+4.3, facing SW) ----------------
jx, jy = 5.8, 4.3
jrot_z = -math.pi * 0.25  # local -Y faces SW (-0.707, -0.707)
jroot = bpy.data.objects.new("Jukebox_Root", None)
jroot.location = Vector((jx, jy, 0.0))
jroot.rotation_euler = Euler((0.0, 0.0, jrot_z), "XYZ")
C.link_to_collection(jroot, col)

def jbox(name, size, loc, mat, bevel=0.0, rot=(0.0, 0.0, 0.0)):
    o = C.make_box(name, size, loc, mat, col, rot=rot, bevel=bevel)
    o.parent = jroot
    return o

def jcyl(name, r1, r2, d, loc, mat, rot=(0.0, 0.0, 0.0), segs=20):
    o = C.make_cyl(name, r1, r2, d, loc, mat, col, rot=rot, segments=segs)
    o.parent = jroot
    return o

jbox("Jukebox_Cabinet", (0.94, 0.62, 1.18), (0.0, 0.0, 0.59), m_juke_wood, bevel=0.03)
jcyl("Jukebox_ArchBody", 0.47, 0.47, 0.62, (0.0, 0.0, 1.18), m_juke_wood, rot=(math.pi * 0.5, 0.0, 0.0), segs=24)
# Glowing neon arch tubes on front (-Y)
for seg in range(13):
    a = math.pi * (seg / 12.0)
    ax = math.cos(a) * 0.43
    az = 1.18 + math.sin(a) * 0.43
    jbox(f"Jukebox_ArchAmber_{seg}", (0.11, 0.06, 0.06), (ax, -0.31, az), m_juke_amber, rot=(0.0, -a + math.pi * 0.5, 0.0), bevel=0.015)
    ix = math.cos(a) * 0.34
    iz = 1.18 + math.sin(a) * 0.34
    jbox(f"Jukebox_ArchTeal_{seg}", (0.09, 0.055, 0.048), (ix, -0.315, iz), m_juke_teal, rot=(0.0, -a + math.pi * 0.5, 0.0), bevel=0.01)
# Vertical glowing side pilasters
for side_s, sx in (("L", -0.43), ("R", 0.43)):
    jbox(f"Jukebox_PillarAmber_{side_s}", (0.065, 0.065, 1.08), (sx, -0.305, 0.62), m_juke_amber, bevel=0.015)
    jbox(f"Jukebox_PillarPink_{side_s}", (0.042, 0.05, 0.96), (sx * 0.80, -0.312, 0.62), m_juke_pink, bevel=0.01)
# Record display window & selector panel
jbox("Jukebox_WindowBack", (0.58, 0.04, 0.34), (0.0, -0.295, 1.24), m_juke_amber)
jcyl("Jukebox_Vinyl", 0.12, 0.12, 0.02, (0.0, -0.315, 1.22), m_metal, rot=(math.pi * 0.5, 0.0, 0.0), segs=20)
jcyl("Jukebox_VinylLabel", 0.045, 0.045, 0.024, (0.0, -0.316, 1.22), m_juke_pink, rot=(math.pi * 0.5, 0.0, 0.0), segs=16)
jbox("Jukebox_Buttons", (0.58, 0.06, 0.12), (0.0, -0.32, 0.95), m_chrome, bevel=0.008)
# Speaker grille bars
jbox("Jukebox_GrilleBack", (0.58, 0.03, 0.66), (0.0, -0.298, 0.46), m_juke_teal)
for gi in range(7):
    gx = -0.24 + gi * 0.08
    jbox(f"Jukebox_GrilleBar_{gi}", (0.022, 0.05, 0.64), (gx, -0.32, 0.46), m_chrome, bevel=0.005)
jbox("Jukebox_Kick", (0.98, 0.66, 0.10), (0.0, 0.0, 0.05), m_chrome, bevel=0.01)

# ---------------- Industrial Metal Cone Pendant Lamps (matching photo!) ----------------
pendant_positions = [
    (-3.2, 2.9, 2.38),
    (-1.4, 2.9, 2.38),
    (0.4, 2.9, 2.38),
    (2.2, 2.9, 2.38),
    (-5.65, 0.5, 2.26),
    (-5.65, -1.8, 2.26),
    (-5.65, -4.0, 2.26),
    (1.8, -1.6, 2.40),
    (4.2, -2.8, 2.40),
    (4.8, 2.6, 2.40),
    (-0.2, -1.2, 2.62),
    (-0.2, -4.3, 2.52),
]
for i, (lx, ly, lz) in enumerate(pendant_positions):
    cord_h = 3.8 - (lz + 0.14)
    C.make_cyl(f"PendantCord_{i}", 0.009, 0.009, cord_h, (lx, ly, lz + 0.14 + cord_h * 0.5), m_metal, col, segments=8)
    C.make_cyl(f"PendantSocket_{i}", 0.042, 0.035, 0.09, (lx, ly, lz + 0.11), m_brass, col, segments=12)
    C.make_cyl(f"PendantShade_{i}", 0.25, 0.048, 0.18, (lx, ly, lz), m_lamp_shade, col, segments=22, cap=False)
    C.make_cyl(f"PendantInner_{i}", 0.242, 0.044, 0.165, (lx, ly, lz - 0.005), m_lamp_inner, col, segments=22, cap=False)
    C.make_cyl(f"PendantBulb_{i}", 0.042, 0.025, 0.085, (lx, ly, lz - 0.055), m_bulb, col, segments=12)

C.set_viewport((0.0, 0.8, 1.4), 10.5, (1.14, 0.0, 0.52), "Bar Interior complete — building beer props...")
RESULT = {"bar_objects": len(col.objects), "pendants": len(pendant_positions)}
