#!/usr/bin/env python3
"""Generate Georgian / Batumi textures & update bar signage (leaves face_player.png and hoodie_player.png untouched!)."""

import json
import math
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

BASE = "/home/grold/Work/tries/2026-12-27-blender-game/assets"
TEX_DIR = os.path.join(BASE, "textures")
PREV_DIR = os.path.join(BASE, "previews")
os.makedirs(TEX_DIR, exist_ok=True)
os.makedirs(PREV_DIR, exist_ok=True)

FONT_COND_XBOLD = "/usr/share/fonts/TTF/OpenSans-CondensedExtraBold.ttf"
FONT_COND_BOLD = "/usr/share/fonts/TTF/OpenSans-CondensedBold.ttf"
FONT_COND_REG = "/usr/share/fonts/TTF/OpenSans-CondensedRegular.ttf"
FONT_SANS_BLACK = "/usr/share/fonts/noto/NotoSans-Black.ttf"
FONT_SANS_BOLD = "/usr/share/fonts/noto/NotoSans-Bold.ttf"
FONT_SANS_REG = "/usr/share/fonts/noto/NotoSans-Regular.ttf"
FONT_GEO_BOLD = "/usr/share/fonts/noto/NotoSansGeorgian-Bold.ttf"
FONT_GEO_REG = "/usr/share/fonts/noto/NotoSansGeorgian-Regular.ttf"
FONT_GEO_SERIF = "/usr/share/fonts/noto/NotoSerifGeorgian-Bold.ttf"
FONT_MONO_BOLD = "/usr/share/fonts/liberation/LiberationMono-Bold.ttf"


def rgb_hex(rgb):
    r, g, b = [int(np.clip(round(v), 0, 255)) for v in rgb]
    return f"#{r:02x}{g:02x}{b:02x}"


def mean_hex(path):
    arr = np.array(Image.open(path).convert("RGB"), dtype=np.float32)
    return rgb_hex(arr.reshape(-1, 3).mean(axis=0))


def periodic_fbm(h, w, octaves=(4, 8, 16, 32), weights=None, seed=42):
    rng = np.random.default_rng(seed)
    if weights is None:
        weights = [0.5 ** i for i in range(len(octaves))]
    acc = np.zeros((h, w), dtype=np.float32)
    wsum = 0.0
    for freq, wt in zip(octaves, weights):
        grid = rng.standard_normal((max(2, freq), max(2, freq))).astype(np.float32)
        tiled = np.tile(grid, (3, 3))
        img = Image.fromarray(tiled, mode="F").resize((w * 3, h * 3), Image.Resampling.BICUBIC)
        acc += np.array(img, dtype=np.float32)[h:2 * h, w:2 * w] * wt
        wsum += wt
    acc /= max(wsum, 1e-6)
    return (acc - acc.mean()) / max(acc.std(), 1e-6)


def is_geo_or_lari(ch):
    cp = ord(ch)
    return (0x10A0 <= cp <= 0x10FF) or (0x1C90 <= cp <= 0x1CBF) or cp == 0x20BE


def split_runs(text, base_font, geo_font):
    """Split text into contiguous (segment, font) runs choosing geo_font for Georgian & U+20BE Lari."""
    runs = []
    cur = []
    cur_geo = None
    for ch in text:
        g = is_geo_or_lari(ch)
        if cur_geo is None or g == cur_geo:
            cur.append(ch)
            cur_geo = g
        else:
            runs.append(("".join(cur), geo_font if cur_geo else base_font))
            cur = [ch]
            cur_geo = g
    if cur:
        runs.append(("".join(cur), geo_font if cur_geo else base_font))
    return runs


def measure_mixed(draw, text, base_font, geo_font, tracking=0):
    total = 0.0
    runs = split_runs(text, base_font, geo_font)
    for seg, fnt in runs:
        if tracking:
            for ch in seg:
                total += draw.textlength(ch, font=fnt) + tracking
        else:
            total += draw.textlength(seg, font=fnt)
    if tracking and len(text) > 0:
        total -= tracking
    return total


def draw_mixed(draw, xy, text, base_font, geo_font, fill, anchor="mm", stroke_width=0, stroke_fill=None, tracking=0):
    """Draw mixed Cyrillic/Latin + Georgian/Lari text smoothly aligned on baseline."""
    x, y = xy
    total_w = measure_mixed(draw, text, base_font, geo_font, tracking=tracking)
    if anchor[0] == "m":
        cx = x - total_w * 0.5
    elif anchor[0] == "r":
        cx = x - total_w
    else:
        cx = x
    v_anc = anchor[1] if len(anchor) > 1 else "m"
    # Use consistent baseline vertically centered via main font ascent/descent
    asc, desc = base_font.getmetrics()
    if v_anc == "m":
        base_y = y + (asc - desc) * 0.42
    elif v_anc == "t":
        base_y = y + asc
    elif v_anc == "b":
        base_y = y - desc
    else:
        base_y = y

    for seg, fnt in split_runs(text, base_font, geo_font):
        if tracking:
            for ch in seg:
                draw.text((cx, base_y), ch, fill=fill, font=fnt, anchor="ls",
                          stroke_width=stroke_width, stroke_fill=stroke_fill)
                cx += draw.textlength(ch, font=fnt) + tracking
        else:
            draw.text((cx, base_y), seg, fill=fill, font=fnt, anchor="ls",
                      stroke_width=stroke_width, stroke_fill=stroke_fill)
            cx += draw.textlength(seg, font=fnt)
    return total_w


def draw_bolnisi_cross(cx, cy, size, fill=(214, 18, 28)):
    """Return an exact official-proportion Georgian Bolnisi cross (concave sides, flared rounded arms)."""
    # Official construction of Georgian Five-Crosses flag Bolnisi cross using pure numpy SDF:
    # A central square-ish cross formed by intersecting 4 large arcs carved from the diagonals
    # and clipped by a gentle outer circle so arms flare gracefully with ZERO hairline artifacts!
    S = int(size * 2)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    # Normalize coords to [-1, 1] across box of width size*2 (half-extent of cross = 0.50)
    u = (xx - S * 0.5) / (size * 0.5)
    v = (yy - S * 0.5) / (size * 0.5)
    # Rotate 45 deg check? No, Bolnisi cross arms lie along U and V axes!
    # 4 concave diagonal cutouts (centered at (+/-c, +/-c) with radius r_cut)
    c = 1.06
    r_cut = 0.875
    d_cut = np.minimum.reduce([
        np.hypot(u - c, v - c),
        np.hypot(u + c, v - c),
        np.hypot(u - c, v + c),
        np.hypot(u + c, v + c),
    ])
    # Outer convex boundary: intersection of slightly flat-curved square + circle of radius 1.0
    # Official Bolnisi cross tips curve softly from radius ~0.98
    r_outer = np.hypot(u, v)
    # Arm clip (keeps flat-ish flared tips instead of fat diamond)
    arm_box = np.maximum(np.abs(u), np.abs(v))
    # Combine with slight 1.5px antialiasing
    aa = 2.0 / max(size, 1)
    m_in = np.clip((d_cut - r_cut) / aa + 0.5, 0.0, 1.0)
    m_out = np.clip((1.0 - r_outer) / aa + 0.5, 0.0, 1.0)
    m_box = np.clip((0.96 - arm_box) / aa + 0.5, 0.0, 1.0)
    # Keep cross strictly narrower at arm ends: classic flared Maltese-Bolnisi ratio!
    # Intersect with diagonal-rotated rounded diamond? Wait: check official ratio via distance:
    # With c=1.06, r_cut=0.875: at u=0, v=0.185 (waist half-width ~0.185), at u=0.96, v=0.45 (tip half-width ~0.45).
    alpha = np.clip(np.minimum.reduce([m_in, m_out, m_box]) * 255.0, 0, 255).astype(np.uint8)
    return Image.fromarray(alpha), fill


def build_georgian_flag():
    W, H = 1024, 640
    # Crisp Georgian Five-Crosses Flag rendered at 2x then downsampled for razor edges
    ss = 2
    img = Image.new("RGB", (W * ss, H * ss), (246, 243, 236))
    d = ImageDraw.Draw(img)
    red = (212, 18, 28)

    # Large St. George central cross (bar width = H/5)
    bw = int(H * ss / 5.0)
    cx, cy = W * ss // 2, H * ss // 2
    d.rectangle([cx - bw // 2, 0, cx + bw // 2, H * ss], fill=red)
    d.rectangle([0, cy - bw // 2, W * ss, cy + bw // 2], fill=red)

    # 4 Bolnisi crosses centered cleanly inside each white quadrant
    qw = (W * ss - bw) // 2
    qh = (H * ss - bw) // 2
    cross_size = int(min(qw, qh) * 0.50)
    centers = [
        (qw // 2, qh // 2),
        (cx + bw // 2 + qw // 2, qh // 2),
        (qw // 2, cy + bw // 2 + qh // 2),
        (cx + bw // 2 + qw // 2, cy + bw // 2 + qh // 2),
    ]
    for qx, qy in centers:
        cmask, col = draw_bolnisi_cross(qx, qy, cross_size, red)
        solid = Image.new("RGB", cmask.size, col)
        img.paste(solid, (qx - cmask.size[0] // 2, qy - cmask.size[1] // 2), cmask)

    img = img.resize((W, H), Image.Resampling.LANCZOS)
    arr = np.array(img, dtype=np.float32)

    # Subtle woven cloth texture + gentle hanging fabric folds
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    weave = (np.sin(2.0 * np.pi * xx / 4.0) * 0.5 + np.sin(2.0 * np.pi * yy / 4.0) * 0.5) * 3.0
    folds = (np.sin(xx / W * 5.2 * np.pi + 0.4) * 0.65 + np.sin((xx + yy * 0.25) / W * 9.0 * np.pi) * 0.35) * 10.5
    vig = 1.0 - 0.10 * (((xx - W * 0.5) / (W * 0.62)) ** 2 + ((yy - H * 0.5) / (H * 0.65)) ** 2)
    arr = np.clip((arr + weave[:, :, None] + folds[:, :, None]) * vig[:, :, None], 0, 255).astype(np.uint8)
    Image.fromarray(arr).save(os.path.join(TEX_DIR, "georgian_flag.png"))


def build_borjgali_emblem():
    S = 512
    ss = 2
    W = S * ss
    # Dark warm walnut carved circular plaque background
    yy, xx = np.mgrid[0:W, 0:W].astype(np.float32)
    cx, cy = W * 0.5, W * 0.5
    grain = periodic_fbm(W, W, octaves=(4, 8, 16, 32), seed=710) * 8.0
    r = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
    base = np.zeros((W, W, 3), dtype=np.float32)
    base[:, :, 0] = 44.0 + grain * 0.9
    base[:, :, 1] = 26.0 + grain * 0.6
    base[:, :, 2] = 16.0 + grain * 0.35
    # Subtle brass vignette & radial sheen
    sheen = np.exp(-((r / (W * 0.42)) ** 2)) * 26.0
    base[:, :, 0] += sheen * 1.15
    base[:, :, 1] += sheen * 0.85
    base[:, :, 2] += sheen * 0.38
    img = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(img)

    # Outer carved walnut rim, burnished brass rings, crimson enamel band
    d.ellipse([24, 24, W - 24, W - 24], outline=(196, 148, 56), width=20)
    d.ellipse([48, 48, W - 48, W - 48], outline=(112, 76, 26), width=8)
    d.ellipse([58, 58, W - 58, W - 58], fill=(116, 20, 26), outline=(228, 186, 88), width=10)
    d.ellipse([116, 116, W - 116, W - 116], fill=(38, 22, 14), outline=(218, 174, 74), width=8)

    # Decorative studs in crimson band
    for k in range(24):
        ang = k * (2.0 * math.pi / 24.0)
        sx = cx + math.cos(ang) * (W * 0.415)
        sy = cy + math.sin(ang) * (W * 0.415)
        if abs(sy - W * 0.86) > 56 or abs(sx - cx) > 220:
            d.ellipse([sx - 6, sy - 6, sx + 6, sy + 6], fill=(232, 192, 92))

    # Mathematically precise 7-rayed Georgian Borjgali solar swirl!
    # Center slightly raised above bottom ribbon
    bcy = cy - 28
    gold_hi = (244, 206, 104)
    gold_mid = (206, 152, 48)
    gold_sh = (130, 88, 22)

    def draw_borjgali_ray(offset_ang, dx=0, dy=0, col=gold_hi, width_mul=1.0, r_end=338.0):
        outer_pts = []
        inner_pts = []
        steps = 48
        for i in range(steps + 1):
            t = i / steps
            rad = 56.0 + t * (r_end - 56.0)
            # Graceful clockwise spiral hook curve tapering cleanly to a razor point at t=1.0!
            a_center = offset_ang + 1.56 * (t ** 1.08)
            half_ang = 0.215 * width_mul * (1.0 - t) ** 0.72 * (0.78 + 0.22 * math.sin(min(1.0, t * 2.2) * math.pi * 0.5))
            outer_pts.append((cx + dx + math.cos(a_center + half_ang) * rad, bcy + dy + math.sin(a_center + half_ang) * rad))
            inner_pts.append((cx + dx + math.cos(a_center - half_ang) * rad, bcy + dy + math.sin(a_center - half_ang) * rad))
        d.polygon(outer_pts + list(reversed(inner_pts)), fill=col)

    # Smooth nested carved gold layers (shadow -> burnished mid -> bright core bevel)
    for k in range(7):
        ang = k * (2.0 * math.pi / 7.0) - math.pi * 0.5
        draw_borjgali_ray(ang, dx=6, dy=8, col=gold_sh, width_mul=1.06, r_end=342.0)
    for k in range(7):
        ang = k * (2.0 * math.pi / 7.0) - math.pi * 0.5
        draw_borjgali_ray(ang, dx=0, dy=0, col=gold_mid, width_mul=1.0, r_end=340.0)
    for k in range(7):
        ang = k * (2.0 * math.pi / 7.0) - math.pi * 0.5
        draw_borjgali_ray(ang, dx=0, dy=0, col=gold_hi, width_mul=0.58, r_end=330.0)

    # Central sun medallion
    d.ellipse([cx - 64, bcy - 64, cx + 64, bcy + 64], fill=gold_sh)
    d.ellipse([cx - 56, bcy - 56, cx + 56, bcy + 56], fill=gold_mid, outline=gold_hi, width=6)
    d.ellipse([cx - 32, bcy - 32, cx + 32, bcy + 32], fill=gold_hi)

    # Bottom banner ribbon reading საქართველო • BATUMI
    rib_y0, rib_y1 = W - 188, W - 92
    d.rounded_rectangle([140, rib_y0, W - 140, rib_y1], radius=22, fill=(92, 16, 22), outline=(232, 192, 92), width=7)
    f_lat = ImageFont.truetype(FONT_SANS_BOLD, 48)
    f_geo = ImageFont.truetype(FONT_GEO_BOLD, 44)
    draw_mixed(d, (cx, (rib_y0 + rib_y1) // 2 + 2), "საქართველო • BATUMI", f_lat, f_geo, (248, 226, 152), anchor="mm")

    img = img.resize((S, S), Image.Resampling.LANCZOS)
    img.save(os.path.join(TEX_DIR, "borjgali_emblem.png"))


def build_batumi_window():
    """2048x768 moody Black Sea evening skyline outside the tall east pub windows."""
    W, H = 2048, 768
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    horizon_y = int(H * 0.72)

    # Rich evening cobalt sky -> teal-blue -> warm sunset whisper at horizon
    t_sky = np.clip(yy / horizon_y, 0.0, 1.0)
    sky = np.zeros((H, W, 3), dtype=np.float32)
    sky[:, :, 0] = 6.0 + 26.0 * (t_sky ** 2.1) + 46.0 * (t_sky ** 6.0)
    sky[:, :, 1] = 28.0 + 84.0 * (t_sky ** 1.35)
    sky[:, :, 2] = 74.0 + 114.0 * (t_sky ** 1.05) - 24.0 * (t_sky ** 4.0)

    # Soft evening twilight glow over the bay (left-center)
    glow = np.exp(-(((xx - W * 0.42) / 560.0) ** 2 + ((yy - horizon_y * 0.92) / 210.0) ** 2))
    sky[:, :, 0] += glow * 64.0
    sky[:, :, 1] += glow * 52.0
    sky[:, :, 2] += glow * 32.0

    # Faint stars high up
    rng = np.random.default_rng(2025)
    for _ in range(110):
        sx = int(rng.uniform(10, W - 10))
        sy = int(rng.uniform(8, horizon_y * 0.55))
        br = rng.uniform(140, 235)
        sky[sy, sx] = [br, br * 0.98, min(255, br * 1.08)]

    # Black Sea water below horizon
    water = yy >= horizon_y
    t_sea = np.clip((yy - horizon_y) / (H - horizon_y), 0.0, 1.0)
    sky[water, 0] = 8.0 + 18.0 * (1.0 - t_sea[water])
    sky[water, 1] = 32.0 + 52.0 * (1.0 - t_sea[water])
    sky[water, 2] = 68.0 + 78.0 * (1.0 - t_sea[water])

    img = Image.fromarray(np.clip(sky, 0, 255).astype(np.uint8))
    draw = ImageDraw.Draw(img, "RGBA")

    # Distant misty Adjara foothills along far right & left horizon
    hills_r = [(1340, horizon_y), (1490, horizon_y - 42), (1680, horizon_y - 78), (1850, horizon_y - 108), (2048, horizon_y - 64), (2048, horizon_y)]
    hills_l = [(0, horizon_y), (0, horizon_y - 52), (190, horizon_y - 34), (360, horizon_y - 16), (480, horizon_y)]
    draw.polygon(hills_r, fill=(10, 30, 56, 220))
    draw.polygon(hills_l, fill=(10, 32, 60, 210))

    # Glowing Batumi skyline high-rises & curved seaside towers
    towers = [
        (110, 74, 195, (14, 24, 44), "flat"),
        (205, 86, 268, (16, 28, 50), "step"),
        (308, 68, 225, (12, 24, 46), "flat"),
        (415, 118, 345, (15, 26, 48), "batumi_tower"),  # Iconic golden mini-wheel tower!
        (555, 82, 250, (13, 24, 46), "sail"),
        (658, 92, 315, (16, 28, 52), "step"),
        # Open bay promenade space for Alphabet Tower (x~1020) and Ferris Wheel (x~1330)!
        (780, 68, 178, (12, 22, 42), "flat"),
        (1490, 88, 240, (14, 25, 46), "sail"),
        (1598, 98, 290, (15, 27, 48), "step"),
        (1718, 76, 210, (12, 22, 42), "flat"),
        (1820, 84, 258, (14, 26, 46), "flat"),
        (1928, 96, 175, (12, 24, 44), "step"),
    ]
    glow_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow_layer)

    def add_reflection(rx, rw, col, intensity=0.5):
        for ry in range(horizon_y + 4, H, 6):
            frac = (ry - horizon_y) / (H - horizon_y)
            jitter = math.sin(ry * 0.43 + rx * 0.1) * (4.0 + frac * 14.0)
            rw_s = rw * (0.85 + frac * 0.9)
            al = int(max(0, (1.0 - frac * 0.72) * 115 * intensity))
            gd.rectangle([rx + jitter - rw_s * 0.5, ry, rx + jitter + rw_s * 0.5, ry + 3], fill=(col[0], col[1], col[2], al))

    for tx, tw, th, tcol, style in towers:
        top = horizon_y - th
        draw.rectangle([tx, top, tx + tw, horizon_y], fill=tcol + (255,))
        if style == "step":
            draw.rectangle([tx + tw // 6, top - 34, tx + 5 * tw // 6, top], fill=tcol + (255,))
            draw.line([(tx + tw // 2, top - 78), (tx + tw // 2, top - 34)], fill=(120, 170, 220, 220), width=3)
            draw.ellipse([tx + tw // 2 - 4, top - 82, tx + tw // 2 + 4, top - 74], fill=(255, 110, 90, 255))
        elif style == "sail":
            draw.polygon([(tx, top), (tx + tw, top + 58), (tx + tw, top)], fill=(0, 0, 0, 0))
            draw.polygon([(tx, top - 28), (tx + tw, horizon_y), (tx, horizon_y)], fill=tcol + (255,))
        elif style == "batumi_tower":
            # Iconic Batumi Tower spire + glowing gold Ferris wheel inset near top!
            draw.polygon([(tx + tw * 0.25, top - 90), (tx + tw * 0.75, top - 90), (tx + tw, top), (tx, top)], fill=tcol + (255,))
            draw.line([(tx + tw // 2, top - 165), (tx + tw // 2, top - 90)], fill=(230, 196, 120, 240), width=4)
            wx, wy, wr = tx + tw // 2, top + 58, 34
            gd.ellipse([wx - wr - 10, wy - wr - 10, wx + wr + 10, wy + wr + 10], fill=(255, 190, 70, 90))
            draw.ellipse([wx - wr, wy - wr, wx + wr, wy + wr], outline=(255, 220, 120, 255), width=5)
            for sp in range(8):
                a = sp * math.pi / 4.0
                draw.line([(wx, wy), (wx + math.cos(a) * wr, wy + math.sin(a) * wr)], fill=(255, 200, 90, 210), width=2)
            add_reflection(wx, 48, (255, 190, 82), 0.75)

        # Warm glowing apartment/office window grid
        for wy in range(top + 18, horizon_y - 14, 14):
            for wx in range(tx + 9, tx + tw - 9, 12):
                if rng.random() < 0.42:
                    c_choice = rng.random()
                    if c_choice < 0.65:
                        wc = (255, 204, 122, int(rng.uniform(165, 245)))
                    elif c_choice < 0.88:
                        wc = (176, 224, 255, int(rng.uniform(135, 210)))
                    else:
                        wc = (255, 152, 82, int(rng.uniform(160, 230)))
                    draw.rectangle([wx, wy, wx + 6, wy + 7], fill=wc)
        add_reflection(tx + tw // 2, tw * 0.65, (255, 194, 108), 0.42)

    # HERO LANDMARK 1: Batumi Alphabet Tower (ანბანის კოშკი) at x=1020!
    ax = 1020
    ab_base = horizon_y
    ab_top = horizon_y - 432
    # Warm teal-gold atmospheric halo around Alphabet Tower
    gd.ellipse([ax - 110, ab_top - 40, ax + 110, ab_base], fill=(42, 188, 220, 42))
    gd.ellipse([ax - 76, ab_top - 36, ax + 76, ab_top + 112], fill=(255, 208, 102, 115))
    # Central sleek core shaft
    draw.rectangle([ax - 10, ab_top + 74, ax + 10, ab_base], fill=(22, 46, 74, 245))
    # DNA double-helix glowing lattice ribbons wrapping around the tower
    helix_l, helix_r = [], []
    for k in range(60):
        t = k / 59.0
        yy_h = ab_base - t * (ab_base - (ab_top + 72))
        half_w = 54.0 - 24.0 * t
        s = math.sin(t * 3.8 * math.pi)
        helix_l.append((ax + s * half_w, yy_h))
        helix_r.append((ax - s * half_w, yy_h))
    # Diagonal lattice cross-bracing
    for k in range(0, len(helix_l) - 1, 2):
        draw.line([helix_l[k], helix_r[k]], fill=(132, 226, 250, 210), width=3)
        draw.line([helix_l[k], helix_r[min(len(helix_r) - 1, k + 2)]], fill=(255, 212, 128, 155), width=2)
    draw.line(helix_l, fill=(255, 224, 152, 245), width=7)
    draw.line(helix_r, fill=(104, 232, 246, 245), width=7)
    # Glowing spherical crown deck
    draw.ellipse([ax - 44, ab_top, ax + 44, ab_top + 88], fill=(24, 62, 92, 250), outline=(255, 216, 126, 255), width=6)
    draw.ellipse([ax - 24, ab_top + 18, ax + 24, ab_top + 66], fill=(255, 236, 178, 220))
    draw.line([(ax, ab_top - 48), (ax, ab_top)], fill=(255, 236, 184, 255), width=4)
    add_reflection(ax, 54, (112, 228, 246), 0.85)
    add_reflection(ax, 28, (255, 210, 114), 0.85)

    # HERO LANDMARK 2: Batumi Ferris Wheel at x=1315!
    fx, fy, fr = 1315, horizon_y - 168, 118
    # A-frame legs
    draw.line([(fx - 76, horizon_y), (fx, fy)], fill=(30, 56, 86, 255), width=8)
    draw.line([(fx + 76, horizon_y), (fx, fy)], fill=(30, 56, 86, 255), width=8)
    # Glowing cyan/coral rim halo
    gd.ellipse([fx - fr - 18, fy - fr - 18, fx + fr + 18, fy + fr + 18], outline=(62, 220, 246, 95), width=22)
    draw.ellipse([fx - fr, fy - fr, fx + fr, fy + fr], outline=(112, 238, 252, 245), width=6)
    draw.ellipse([fx - fr + 18, fy - fr + 18, fx + fr - 18, fy + fr - 18], outline=(255, 166, 92, 210), width=3)
    for sp in range(20):
        a = sp * (2.0 * math.pi / 20.0)
        ex, ey = fx + math.cos(a) * fr, fy + math.sin(a) * fr
        draw.line([(fx, fy), (ex, ey)], fill=(120, 210, 242, 160), width=2)
        c_pod = (255, 128, 92, 255) if sp % 2 == 0 else (255, 224, 112, 255)
        draw.ellipse([ex - 5, ey - 5, ex + 5, ey + 5], fill=c_pod)
    draw.ellipse([fx - 12, fy - 12, fx + 12, fy + 12], fill=(255, 238, 180, 255))
    add_reflection(fx, 110, (92, 218, 242), 0.72)

    # Subtle pier & Ali & Nino glowing twin silhouettes near x=1165
    draw.rectangle([1100, horizon_y - 8, 1225, horizon_y + 2], fill=(16, 26, 44, 255))
    draw.ellipse([1146, horizon_y - 44, 1160, horizon_y - 8], fill=(255, 146, 96, 235))
    draw.ellipse([1158, horizon_y - 42, 1172, horizon_y - 8], fill=(92, 218, 252, 235))

    # Glowing Batumi Boulevard seawall promenade lights
    for lx in range(24, W, 38):
        gd.ellipse([lx - 7, horizon_y - 9, lx + 7, horizon_y + 3], fill=(255, 198, 102, 120))
        draw.ellipse([lx - 2, horizon_y - 5, lx + 2, horizon_y - 1], fill=(255, 242, 196, 255))

    # Soft blurred glow layer composite
    glow_blur = glow_layer.filter(ImageFilter.GaussianBlur(8))
    img = Image.alpha_composite(img.convert("RGBA"), glow_blur)

    # Foreground palm tree silhouettes framing left & right boulevard edges
    pd = ImageDraw.Draw(img, "RGBA")
    for px, lean, ph in [(65, 24, 235), (168, 42, 185), (1865, -36, 225), (1975, -18, 255)]:
        tx, ty = px + lean, horizon_y + 32 - ph
        pd.line([(px, horizon_y + 38), (px + lean * 0.45, horizon_y - ph * 0.45), (tx, ty)], fill=(8, 16, 28, 245), width=11)
        for fa in [-2.6, -2.0, -1.4, -0.7, -0.2, 0.4, 2.2]:
            ln = rng.uniform(54, 88)
            mx = tx + math.cos(fa) * ln * 0.55
            my = ty + math.sin(fa) * ln * 0.42 - 14
            ex = tx + math.cos(fa) * ln
            ey = ty + math.sin(fa) * ln * 0.55 + 22
            pd.line([(tx, ty), (mx, my), (ex, ey)], fill=(8, 16, 28, 245), width=7)

    img.convert("RGB").save(os.path.join(TEX_DIR, "batumi_window.png"))


def build_poster_batumi_ali():
    """640x860 vintage travel poster of Ali & Nino against a Black Sea twilight sunset."""
    W, H = 640, 860
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    # Warm sunset orange/gold fading to deep cobalt twilight sky
    horizon = 580.0
    t = np.clip(yy / horizon, 0.0, 1.0)
    bg = np.zeros((H, W, 3), dtype=np.float32)
    bg[:, :, 0] = 22.0 + 216.0 * (t ** 1.8)
    bg[:, :, 1] = 52.0 + 118.0 * (t ** 1.45) - 22.0 * (t ** 4.0)
    bg[:, :, 2] = 126.0 - 48.0 * (t ** 1.6)
    # Sun orb above the sea
    sun_r = np.sqrt((xx - W * 0.5) ** 2 + (yy - 405.0) ** 2)
    sun = np.clip((132.0 - sun_r) / 6.0, 0.0, 1.0)
    bg[:, :, 0] = bg[:, :, 0] * (1 - sun) + 252.0 * sun
    bg[:, :, 1] = bg[:, :, 1] * (1 - sun) + 214.0 * sun
    bg[:, :, 2] = bg[:, :, 2] * (1 - sun) + 112.0 * sun
    # Black Sea water
    sea = yy >= horizon
    ts = np.clip((yy - horizon) / (H - horizon), 0.0, 1.0)
    bg[sea, 0] = 16.0 + 48.0 * (1 - ts[sea])
    bg[sea, 1] = 44.0 + 54.0 * (1 - ts[sea])
    bg[sea, 2] = 88.0 + 36.0 * (1 - ts[sea])
    # Shimmering sun reflection ripples
    ref = np.exp(-((xx - W * 0.5) / (92.0 + ts * 140.0)) ** 2) * np.clip(0.5 + 0.5 * np.sin(yy * 0.72), 0, 1)
    bg[sea, 0] += ref[sea] * 185.0
    bg[sea, 1] += ref[sea] * 124.0
    bg[sea, 2] += ref[sea] * 48.0

    img = Image.fromarray(np.clip(bg, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(img)

    # Stylized Ali & Nino twin steel-ribbed kinetic figures stepping together on plinth!
    d.rectangle([156, 560, 484, 594], fill=(18, 28, 48))
    # Draw male figure (left, crimson-bronze steel) and female figure (right, cobalt-silver steel)
    fig_m = Image.new("L", (W, H), 0)
    dm = ImageDraw.Draw(fig_m)
    dm.ellipse([236, 258, 288, 320], fill=255)  # head
    dm.polygon([(216, 336), (308, 328), (322, 434), (294, 562), (242, 562), (228, 444)], fill=255)  # torso/legs
    dm.line([(294, 344), (350, 396)], fill=255, width=26)  # reaching arm
    # Horizontal slat cutouts like real Ali & Nino steel sculpture!
    for sy in range(256, 568, 12):
        dm.rectangle([190, sy, 365, sy + 4], fill=0)
    img.paste((34, 24, 38), (0, 0), fig_m)

    fig_f = Image.new("L", (W, H), 0)
    df = ImageDraw.Draw(fig_f)
    df.ellipse([350, 272, 398, 330], fill=255)  # head
    df.polygon([(334, 342), (414, 348), (432, 562), (326, 562), (318, 444)], fill=255)  # flowing dress
    df.line([(342, 356), (292, 404)], fill=255, width=24)  # reaching arm
    for sy in range(266, 568, 12):
        df.rectangle([276, sy, 450, sy + 4], fill=0)
    img.paste((22, 34, 62), (0, 0), fig_f)

    # Cream vintage poster border frame & subtle grain
    d.rectangle([0, 0, W - 1, H - 1], outline=(244, 232, 204), width=32)
    d.rectangle([34, 34, W - 35, H - 35], outline=(196, 148, 66), width=4)
    # Bottom navy info band
    d.rectangle([34, 678, W - 35, H - 35], fill=(16, 30, 56))
    d.line([(68, 686), (W - 68, 686)], fill=(238, 186, 86), width=3)

    f_top = ImageFont.truetype(FONT_COND_XBOLD, 66)
    f_geo = ImageFont.truetype(FONT_GEO_BOLD, 56)
    f_sub = ImageFont.truetype(FONT_COND_BOLD, 30)
    f_geo_s = ImageFont.truetype(FONT_GEO_BOLD, 28)
    draw_mixed(d, (W // 2, 108), "BATUMI", f_top, f_geo, (250, 240, 212), anchor="mm")
    draw_mixed(d, (W // 2, 174), "ბათუმი", f_top, f_geo, (255, 212, 114), anchor="mm")
    draw_mixed(d, (W // 2, 740), "ALI & NINO • ალი და ნინო", f_sub, f_geo_s, (248, 224, 152), anchor="mm")
    draw_mixed(d, (W // 2, 788), "BLACK SEA • GEORGIA", f_sub, f_geo_s, (168, 216, 232), anchor="mm")

    arr = np.array(img, dtype=np.float32)
    rng = np.random.default_rng(771)
    arr = np.clip(arr + rng.standard_normal((H, W, 1)).astype(np.float32) * 3.0, 0, 255).astype(np.uint8)
    Image.fromarray(arr).save(os.path.join(TEX_DIR, "poster_batumi_ali.png"))


def build_poster_khachapuri():
    """640x860 warm craft pub poster of Adjarian Khachapuri + dark stout pint."""
    W, H = 640, 860
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    bg = np.zeros((H, W, 3), dtype=np.float32)
    dist = np.sqrt(((xx - W * 0.5) / 360.0) ** 2 + ((yy - 430.0) / 380.0) ** 2)
    bg[:, :, 0] = 66.0 - 28.0 * dist
    bg[:, :, 1] = 28.0 - 12.0 * dist
    bg[:, :, 2] = 22.0 - 10.0 * dist
    img = Image.fromarray(np.clip(bg, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(img)

    # Decorative warm sunburst aura behind khachapuri
    cx, cy = W // 2, 435
    d.ellipse([cx - 210, cy - 210, cx + 210, cy + 210], fill=(104, 48, 28), outline=(222, 168, 68), width=4)
    # Dark wood serving board
    d.rounded_rectangle([88, 396, 552, 578], radius=24, fill=(78, 46, 24), outline=(126, 82, 42), width=5)

    # Stylized smooth Adjarian Khachapuri boat! (pointed tips + plump curved crust!)
    def boat_curve(rx, ry, tip_pinch=2.1, n=96):
        pts = []
        for i in range(n):
            a = 2.0 * math.pi * i / n
            ca, sa = math.cos(a), math.sin(a)
            y_off = ry * (abs(sa) ** 0.82) * (1.0 if sa >= 0 else -1.0) * (1.0 - (abs(ca) ** tip_pinch) * 0.88)
            pts.append((cx + rx * ca, 488 + y_off))
        return pts

    d.polygon(boat_curve(214, 96, 2.0), fill=(196, 128, 48), outline=(138, 78, 26), width=5)
    d.polygon(boat_curve(190, 80, 2.1), fill=(224, 166, 72))
    d.polygon(boat_curve(148, 60, 2.3), fill=(248, 238, 206), outline=(232, 206, 148), width=4)
    # Subtle golden melted cheese bubbles
    for bx, by, br in [(238, 474, 14), (402, 496, 12), (366, 456, 10), (268, 514, 11)]:
        d.ellipse([bx - br, by - br * 0.65, bx + br, by + br * 0.65], fill=(238, 208, 122))
    # Glossy golden egg yolk in center + pat of butter
    d.ellipse([cx - 48, 448, cx + 48, 524], fill=(244, 168, 28), outline=(212, 122, 14), width=4)
    d.ellipse([cx - 26, 462, cx + 10, 492], fill=(255, 224, 120))
    d.polygon([(352, 446), (398, 440), (406, 468), (360, 476)], fill=(254, 244, 182), outline=(228, 198, 92), width=2)

    # Dark stout glass accent sitting above-right behind board
    gx, gy = 486, 260
    d.polygon([(gx - 38, gy), (gx + 38, gy), (gx + 28, gy + 124), (gx - 28, gy + 124)], fill=(38, 20, 14), outline=(220, 210, 190), width=4)
    d.rounded_rectangle([gx - 40, gy - 14, gx + 40, gy + 24], radius=10, fill=(244, 234, 210))
    d.line([(gx - 22, gy + 32), (gx - 18, gy + 112)], fill=(180, 120, 68), width=4)

    # Vintage frame & typography
    d.rectangle([0, 0, W - 1, H - 1], outline=(242, 228, 198), width=32)
    d.rectangle([34, 34, W - 35, H - 35], outline=(224, 168, 68), width=4)
    f_top = ImageFont.truetype(FONT_COND_XBOLD, 62)
    f_geo = ImageFont.truetype(FONT_GEO_BOLD, 52)
    f_sub = ImageFont.truetype(FONT_COND_BOLD, 30)
    f_geo_s = ImageFont.truetype(FONT_GEO_BOLD, 34)
    draw_mixed(d, (W // 2, 108), "ADJARA • აჭარა", f_top, f_geo, (250, 216, 122), anchor="mm")
    draw_mixed(d, (W // 2, 174), "KHACHAPURI & STOUT", f_sub, f_geo_s, (244, 236, 214), anchor="mm")

    d.rounded_rectangle([108, 668, W - 108, 756], radius=16, fill=(142, 28, 30), outline=(238, 190, 88), width=4)
    draw_mixed(d, (W // 2, 712), "გაუმარჯოს!", f_top, f_geo, (252, 234, 164), anchor="mm")
    draw_mixed(d, (W // 2, 788), "FRESH FROM THE OVEN • BATUMI", f_sub, f_geo_s, (218, 206, 182), anchor="mm")

    arr = np.array(img, dtype=np.float32)
    rng = np.random.default_rng(772)
    arr = np.clip(arr + rng.standard_normal((H, W, 1)).astype(np.float32) * 3.0, 0, 255).astype(np.uint8)
    Image.fromarray(arr).save(os.path.join(TEX_DIR, "poster_khachapuri.png"))


def build_poster_wine_beer():
    """640x860 heritage Georgian Qvevri + wheat/hops + Caucasus mountains poster."""
    W, H = 640, 860
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    t = yy / H
    bg = np.zeros((H, W, 3), dtype=np.float32)
    bg[:, :, 0] = 20.0 + 78.0 * (t ** 1.4)
    bg[:, :, 1] = 68.0 + 62.0 * (1.0 - np.abs(t - 0.45))
    bg[:, :, 2] = 88.0 - 24.0 * t
    img = Image.fromarray(np.clip(bg, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(img)

    # Golden sun halo behind Caucasus peaks
    d.ellipse([W // 2 - 140, 175, W // 2 + 140, 455], fill=(228, 174, 76))
    # Layered snow-capped Caucasus Mountains
    mtn_back = [(34, 460), (148, 304), (242, 378), (336, 254), (446, 368), (528, 294), (606, 440), (606, 540), (34, 540)]
    d.polygon(mtn_back, fill=(44, 62, 86))
    # Snow caps
    d.polygon([(336, 254), (376, 304), (344, 296), (324, 314), (298, 306)], fill=(242, 240, 232))
    d.polygon([(148, 304), (178, 338), (150, 332), (124, 344)], fill=(242, 240, 232))
    d.polygon([(528, 294), (558, 332), (528, 324), (502, 336)], fill=(242, 240, 232))
    # Lower foothills & earthen cross-section holding Qvevri
    d.rectangle([34, 488, W - 35, H - 35], fill=(58, 34, 22))
    d.line([(34, 488), (W - 35, 488)], fill=(192, 146, 68), width=4)

    # Iconic smoothly-curved terracotta Georgian Qvevri clay amphora vessel!
    cx = W // 2
    qv_left, qv_right = [], []
    for i in range(44):
        t = i / 43.0
        yy_q = 386 + t * (668 - 386)
        # Authentic teardrop/egg amphora profile
        hw = 42.0 * (1.0 - t) ** 4 + 126.0 * (math.sin(t * math.pi) ** 0.78) * (0.65 + 0.55 * math.sin(min(1.0, t * 1.15) * math.pi))
        if t < 0.08:
            hw = 42.0 + t * 50.0
        qv_right.append((cx + hw, yy_q))
        qv_left.append((cx - hw, yy_q))
    qv_pts = qv_right + list(reversed(qv_left))
    d.polygon(qv_pts, fill=(184, 86, 44), outline=(112, 44, 22), width=5)
    # Terracotta highlight & horizontal clay bands
    d.arc([cx - 102, 462, cx + 102, 588], 190, 350, fill=(232, 142, 82), width=6)
    d.line([(cx - 98, 496), (cx + 98, 496)], fill=(138, 56, 26), width=4)
    d.line([(cx - 114, 548), (cx + 114, 548)], fill=(138, 56, 26), width=4)
    d.rounded_rectangle([cx - 52, 376, cx + 52, 396], radius=6, fill=(154, 68, 32), outline=(232, 152, 92), width=3)
    # Tiny golden mini-Borjgali crest stamped on Qvevri!
    d.ellipse([cx - 32, 514, cx + 32, 578], fill=(116, 26, 28), outline=(238, 198, 96), width=4)
    for k in range(7):
        a = k * 2.0 * math.pi / 7.0
        d.line([(cx, 546), (cx + math.cos(a) * 20, 546 + math.sin(a) * 20)], fill=(244, 206, 102), width=4)

    # Flanking golden wheat stalks & green hop cones
    for side in (-1, 1):
        base_x = cx + side * 148
        d.line([(base_x, 636), (base_x + side * 38, 412)], fill=(224, 182, 76), width=5)
        for k in range(6):
            ky = 432 + k * 26
            kx = base_x + side * (36 - k * 5)
            d.ellipse([kx - 14, ky - 7, kx + 14, ky + 7], fill=(238, 196, 84), outline=(146, 108, 36), width=2)
        # Green hop cluster at foot of Qvevri
        hx, hy = cx + side * 124, 622
        for ox, oy in [(0, 0), (-14, 10), (14, 10), (-8, 24), (8, 24)]:
            d.ellipse([hx + ox - 12, hy + oy - 12, hx + ox + 12, hy + oy + 12], fill=(78, 146, 62), outline=(42, 88, 34), width=2)

    # Vintage frame & typography
    d.rectangle([0, 0, W - 1, H - 1], outline=(244, 232, 204), width=32)
    d.rectangle([34, 34, W - 35, H - 35], outline=(222, 174, 72), width=4)
    f_geo = ImageFont.truetype(FONT_GEO_BOLD, 56)
    f_top = ImageFont.truetype(FONT_COND_XBOLD, 54)
    f_sub = ImageFont.truetype(FONT_COND_BOLD, 28)
    f_geo_s = ImageFont.truetype(FONT_GEO_BOLD, 26)
    draw_mixed(d, (W // 2, 108), "საქართველო", f_top, f_geo, (252, 224, 134), anchor="mm")
    draw_mixed(d, (W // 2, 168), "CRAFT & TRADITION", f_sub, f_geo_s, (244, 238, 220), anchor="mm")
    draw_mixed(d, (W // 2, 732), "QVEVRI • ALE • ბათუმი", f_sub, f_geo_s, (248, 224, 152), anchor="mm")
    draw_mixed(d, (W // 2, 778), "8000 YEARS OF HERITAGE", f_sub, f_geo_s, (186, 212, 198), anchor="mm")

    arr = np.array(img, dtype=np.float32)
    rng = np.random.default_rng(773)
    arr = np.clip(arr + rng.standard_normal((H, W, 1)).astype(np.float32) * 3.0, 0, 255).astype(np.uint8)
    Image.fromarray(arr).save(os.path.join(TEX_DIR, "poster_wine_beer.png"))


def build_neon_pinta():
    W, H = 1024, 384
    bg = np.zeros((H, W, 3), dtype=np.float32)
    n = periodic_fbm(H, W, octaves=(6, 12, 24), seed=303) * 4.0
    bg[:, :, 0] = 14.0 + n
    bg[:, :, 1] = 16.0 + n
    bg[:, :, 2] = 22.0 + n * 1.1
    for y in range(0, H, 48):
        bg[max(0, y - 2):y + 2, :] *= 0.6
        offset = 0 if (y // 48) % 2 == 0 else 64
        for x in range(offset, W, 128):
            bg[y:min(H, y + 48), max(0, x - 2):x + 2] *= 0.6

    def neon_layer(draw_fn, color_rgb, core_rgb=(255, 252, 240)):
        mask = Image.new("L", (W, H), 0)
        d = ImageDraw.Draw(mask)
        draw_fn(d)
        wide = np.array(mask.filter(ImageFilter.GaussianBlur(30)), dtype=np.float32) / 255.0
        mid = np.array(mask.filter(ImageFilter.GaussianBlur(11)), dtype=np.float32) / 255.0
        tight = np.array(mask.filter(ImageFilter.GaussianBlur(3.8)), dtype=np.float32) / 255.0
        core = np.array(mask.filter(ImageFilter.GaussianBlur(0.9)), dtype=np.float32) / 255.0
        col = np.array(color_rgb, dtype=np.float32)[None, None, :]
        ccol = np.array(core_rgb, dtype=np.float32)[None, None, :]
        return col * (wide[:, :, None] * 0.8 + mid[:, :, None] * 1.1 + tight[:, :, None] * 0.95) + ccol * (core[:, :, None] * 0.92)

    f_main = ImageFont.truetype(FONT_COND_REG, 128)
    f_geo_sub = ImageFont.truetype(FONT_GEO_REG, 54)
    f_lat_sub = ImageFont.truetype(FONT_COND_REG, 54)

    # Amber outer rounded frame + "ПИНТА" + Georgian sub-line "ბათუმი"
    amber_glow = neon_layer(
        lambda d: (
            d.rounded_rectangle([30, 30, W - 30, H - 30], radius=34, outline=255, width=9),
            draw_mixed(d, (318, 152), "ПИНТА", f_main, f_geo_sub, 255, anchor="mm", stroke_width=3, stroke_fill=255, tracking=14),
            draw_mixed(d, (W // 2, 286), "ბათუმი • GEORGIA", f_lat_sub, f_geo_sub, 255, anchor="mm", stroke_width=2, stroke_fill=255, tracking=4),
        ),
        color_rgb=(255, 148, 30),
        core_rgb=(255, 244, 212),
    )
    # Teal inner rounded frame + divider + "BATUMI"
    teal_glow = neon_layer(
        lambda d: (
            d.rounded_rectangle([52, 52, W - 52, H - 52], radius=24, outline=255, width=4),
            draw_mixed(d, (746, 152), "BATUMI", f_main, f_geo_sub, 255, anchor="mm", stroke_width=3, stroke_fill=255, tracking=12),
            d.line([(534, 86), (534, 224)], fill=255, width=6),
        ),
        color_rgb=(28, 224, 216),
        core_rgb=(220, 255, 252),
    )
    out = np.clip(bg + amber_glow + teal_glow, 0, 255).astype(np.uint8)
    Image.fromarray(out).save(os.path.join(TEX_DIR, "neon_pinta.png"))


def build_menu_board():
    W, H = 1024, 640
    dust = periodic_fbm(H, W, octaves=(3, 6, 12, 24), weights=(0.45, 0.25, 0.2, 0.1), seed=202)
    rng = np.random.default_rng(203)
    grain = rng.standard_normal((H, W)).astype(np.float32) * 2.5
    base = np.zeros((H, W, 3), dtype=np.float32)
    base[:, :, 0] = 26.0 + dust * 6.0 + grain
    base[:, :, 1] = 30.0 + dust * 6.2 + grain
    base[:, :, 2] = 33.0 + dust * 6.5 + grain
    img = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8))
    draw = ImageDraw.Draw(img)

    draw.rectangle([0, 0, W - 1, H - 1], outline=(78, 48, 28), width=18)
    draw.rectangle([18, 18, W - 19, H - 19], outline=(48, 30, 18), width=4)
    draw.rectangle([38, 38, W - 39, H - 39], outline=(206, 198, 174), width=3)
    draw.rectangle([48, 48, W - 49, H - 49], outline=(112, 114, 108), width=2)
    for cx, cy in [(52, 52), (W - 52, 52), (52, H - 52), (W - 52, H - 52)]:
        draw.ellipse([cx - 8, cy - 8, cx + 8, cy + 8], fill=(224, 184, 96))

    f_title = ImageFont.truetype(FONT_COND_XBOLD, 56)
    f_title_g = ImageFont.truetype(FONT_GEO_BOLD, 48)
    f_sub = ImageFont.truetype(FONT_COND_BOLD, 21)
    f_sub_g = ImageFont.truetype(FONT_GEO_BOLD, 19)

    draw_mixed(draw, (W // 2, 86), "ПИНТА БАР • ბათუმი", f_title, f_title_g, (246, 206, 112), anchor="mm")
    draw_mixed(draw, (W // 2, 126), "CRAFT DRAFT  •  TAP LIST  •  ბათუმის კრაფტ ბარი", f_sub, f_sub_g, (168, 212, 210), anchor="mm")
    draw.line([(96, 148), (W - 96, 148)], fill=(214, 186, 122), width=3)

    items = [
        ("ПИНТА ТЁМНОЕ", "12₾", (248, 214, 132), "DARK STOUT • 4.4%"),
        ("AMBER ALE", "14₾", (240, 238, 228), "MALTY & CRISP • 5.6%"),
        ("HAZY WHEAT", "14₾", (240, 238, 228), "CITRUS UNFILTERED • 5.1%"),
        ("GOLDEN LAGER", "10₾", (240, 238, 228), "CLEAN & LIGHT • 4.7%"),
        ("TASTING FLIGHT (4)", "32₾", (166, 224, 218), "4 × 150ML POURS + COASTER"),
        ("BORJOMI & KHACHAPURI", "6₾", (218, 222, 218), "ADJARA SOBERING CLASSIC"),
    ]
    f_item = ImageFont.truetype(FONT_COND_XBOLD, 37)
    f_item_g = ImageFont.truetype(FONT_GEO_BOLD, 34)
    f_price = ImageFont.truetype(FONT_COND_XBOLD, 39)
    f_price_g = ImageFont.truetype(FONT_SANS_BOLD, 36)  # crisp Georgian Lari U+20BE!
    f_desc = ImageFont.truetype(FONT_SANS_BOLD, 14)

    y = 188
    for idx, (label, price, col, sub) in enumerate(items):
        if idx == 0:
            draw.rounded_rectangle([84, y - 26, W - 84, y + 29], radius=8, fill=(56, 46, 30), outline=(228, 178, 78), width=2)
        tw = draw_mixed(draw, (104, y - 6), label, f_item, f_item_g, col, anchor="lm")
        draw.text((106, y + 17), sub, fill=(166, 174, 172), font=f_desc, anchor="lm")
        pw = draw_mixed(draw, (W - 104, y), price, f_price, f_price_g, (246, 206, 112), anchor="rm")
        dot_x = 122 + int(tw)
        end_x = W - 122 - int(pw)
        for dx in range(dot_x, end_x, 16):
            draw.ellipse([dx, y - 2, dx + 4, y + 2], fill=(104, 108, 108))
        y += 59

    draw.line([(96, 532), (W - 96, 532)], fill=(120, 122, 118), width=2)
    f_foot = ImageFont.truetype(FONT_COND_BOLD, 22)
    f_foot_g = ImageFont.truetype(FONT_GEO_BOLD, 20)
    draw_mixed(draw, (W // 2, 560), "გაუმარჯოს!  •  ASK MIKHAIL 'grold' FOR A FLIGHT", f_foot, f_foot_g, (218, 214, 198), anchor="mm")

    arr = np.array(img, dtype=np.float32)
    arr = np.clip(arr + rng.standard_normal((H, W, 1)).astype(np.float32) * 1.8, 0, 255).astype(np.uint8)
    Image.fromarray(arr).save(os.path.join(TEX_DIR, "menu_board.png"))


def build_tv_screen():
    W, H = 640, 360
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    grad = np.zeros((H, W, 3), dtype=np.float32)
    t = yy / H
    grad[:, :, 0] = 16.0 + 34.0 * (1.0 - t)
    grad[:, :, 1] = 88.0 + 72.0 * (1.0 - np.abs(t - 0.35))
    grad[:, :, 2] = 164.0 + 68.0 * (1.0 - t * 0.5)
    glow = np.exp(-(((xx - W * 0.45) / 210.0) ** 2 + ((yy - H * 0.36) / 145.0) ** 2))
    grad += glow[:, :, None] * np.array([62.0, 96.0, 82.0])
    img = Image.fromarray(np.clip(grad, 0, 255).astype(np.uint8))
    draw = ImageDraw.Draw(img)

    for gx in range(30, 260, 38):
        draw.rectangle([gx, 48, gx + 28, 256], fill=(108, 212, 248), outline=(22, 68, 128), width=3)
    for gy in range(88, 256, 46):
        draw.line([(20, gy), (266, gy)], fill=(22, 68, 128), width=4)
    draw.rectangle([380, 44, 608, 248], fill=(14, 52, 98), outline=(66, 152, 212), width=3)
    for gx in range(394, 598, 42):
        draw.line([(gx, 48), (gx, 246)], fill=(38, 118, 184), width=2)
    draw.rounded_rectangle([422, 84, 568, 198], radius=6, fill=(18, 92, 72), outline=(146, 232, 212), width=2)
    draw.ellipse([475, 121, 515, 161], outline=(230, 250, 245), width=2)
    draw.line([(495, 86), (495, 196)], fill=(230, 250, 245), width=2)

    draw.polygon([(210, 286), (235, 192), (288, 166), (344, 166), (392, 196), (414, 286)], fill=(18, 24, 38))
    draw.polygon([(292, 166), (338, 166), (315, 248)], fill=(242, 246, 252))
    draw.polygon([(310, 174), (320, 174), (324, 224), (315, 244), (306, 224)], fill=(214, 36, 44))
    draw.line([(292, 168), (274, 224), (315, 252)], fill=(48, 62, 88), width=4)
    draw.line([(338, 168), (356, 224), (315, 252)], fill=(48, 62, 88), width=4)
    draw.polygon([(356, 218), (376, 218), (373, 228), (359, 228)], fill=(232, 152, 68))
    draw.rectangle([301, 146, 329, 174], fill=(214, 164, 138))
    draw.polygon([(286, 112), (288, 92), (315, 78), (342, 92), (344, 112), (336, 148), (315, 160), (294, 148)], fill=(232, 184, 158))
    draw.pieslice([282, 74, 348, 116], 180, 360, fill=(52, 38, 30))
    draw.line([(295, 108), (309, 110)], fill=(66, 48, 38), width=3)
    draw.line([(321, 110), (335, 108)], fill=(66, 48, 38), width=3)
    draw.ellipse([299, 114, 306, 119], fill=(42, 54, 68))
    draw.ellipse([324, 114, 331, 119], fill=(42, 54, 68))
    draw.line([(315, 116), (313, 132), (318, 133)], fill=(186, 132, 110), width=2)
    draw.line([(306, 142), (324, 142)], fill=(166, 98, 90), width=2)

    draw.rounded_rectangle([518, 22, 616, 54], radius=6, fill=(212, 34, 42))
    draw.ellipse([532, 32, 544, 44], fill=(255, 255, 255))
    draw.text((578, 38), "LIVE", fill=(255, 255, 255), font=ImageFont.truetype(FONT_SANS_BLACK, 18), anchor="mm")

    draw.rectangle([0, 282, W, 322], fill=(242, 246, 252))
    draw.rectangle([0, 282, 152, 322], fill=(208, 24, 36))
    draw.rectangle([0, 322, W, 360], fill=(16, 28, 56))
    draw.rectangle([522, 282, W, 322], fill=(208, 24, 36))

    f_tv = ImageFont.truetype(FONT_COND_XBOLD, 21)
    f_tv_g = ImageFont.truetype(FONT_GEO_BOLD, 19)
    draw_mixed(draw, (76, 302), "ბათუმი TV", f_tv, f_tv_g, (255, 255, 255), anchor="mm")
    draw_mixed(draw, (168, 302), "DINAMO BATUMI  2 – 1 • LIVE", ImageFont.truetype(FONT_COND_XBOLD, 24), f_tv_g, (18, 30, 58), anchor="lm")
    draw.text((581, 302), "20:45", fill=(255, 255, 255), font=ImageFont.truetype(FONT_COND_XBOLD, 24), anchor="mm")
    f_tick = ImageFont.truetype(FONT_COND_BOLD, 18)
    f_tick_g = ImageFont.truetype(FONT_SANS_BOLD, 16)
    f_tick_geo = ImageFont.truetype(FONT_GEO_BOLD, 16)
    # Render ticker cleanly with Georgian script + crisp U+20BE Lari symbol
    cx_t = 320
    tick = "BATUMI +18°C • ПИНТА ТЁМНОЕ 12₾ • FLIGHT (4) 32₾ • გაუმარჯოს!"
    # Split Lari vs Georgian automatically using NotoSans-Bold for Lari/Cyrillic? Build crisp per-char helper inline!
    def tick_font(ch):
        cp = ord(ch)
        if 0x10A0 <= cp <= 0x10FF or 0x1C90 <= cp <= 0x1CBF:
            return f_tick_geo
        if cp == 0x20BE:
            return f_tick_g
        return f_tick
    tw = sum(draw.textlength(c, font=tick_font(c)) for c in tick)
    tx = cx_t - tw * 0.5
    asc, desc = f_tick.getmetrics()
    by = 341 + (asc - desc) * 0.42
    for ch in tick:
        fn = tick_font(ch)
        draw.text((tx, by), ch, fill=(232, 238, 248), font=fn, anchor="ls")
        tx += draw.textlength(ch, font=fn)

    arr = np.array(img, dtype=np.float32)
    scan = 0.94 + 0.06 * ((yy % 2.0) < 1.0)
    vig = 1.0 - 0.24 * (((xx - W * 0.5) / (W * 0.58)) ** 2 + ((yy - H * 0.5) / (H * 0.58)) ** 2)
    arr = np.clip(arr * scan[:, :, None] * np.clip(vig, 0.65, 1.0)[:, :, None], 0, 255).astype(np.uint8)
    Image.fromarray(arr).save(os.path.join(TEX_DIR, "tv_screen.png"))


def build_coaster():
    S = 512
    arr = np.full((S, S, 3), 16.0, dtype=np.float32)
    n = periodic_fbm(S, S, octaves=(8, 16, 32, 64), seed=101) * 3.0
    arr = np.clip(arr + n[:, :, None] + 3.0, 0, 255)
    img = Image.fromarray(arr.astype(np.uint8))
    draw = ImageDraw.Draw(img)
    cx, cy = S // 2, S // 2

    draw.ellipse([10, 10, S - 10, S - 10], fill=(17, 17, 16), outline=(58, 56, 52), width=6)
    draw.ellipse([26, 26, S - 26, S - 26], outline=(92, 90, 84), width=3)
    draw.ellipse([38, 38, S - 38, S - 38], outline=(48, 47, 44), width=2)

    draw.line([(155, 104), (357, 104)], fill=(195, 190, 176), width=3)
    draw.line([(155, 408), (357, 408)], fill=(195, 190, 176), width=3)
    f_top = ImageFont.truetype(FONT_COND_BOLD, 22)
    f_geo_s = ImageFont.truetype(FONT_GEO_BOLD, 20)
    draw_mixed(draw, (cx, 82), "КРАФТ • CRAFT", f_top, f_geo_s, (205, 196, 168), anchor="mm")

    f_big = ImageFont.truetype(FONT_COND_XBOLD, 108)
    f_sub = ImageFont.truetype(FONT_COND_BOLD, 25)
    draw.text((cx, 185), "ПИНТА", fill=(246, 244, 236), font=f_big, anchor="mm")
    draw.text((cx, 286), "ТЕМНОЕ", fill=(246, 244, 236), font=f_big, anchor="mm")
    draw.text((cx, 358), "АЛКОГОЛЬ 4,4% ОБ.", fill=(224, 220, 206), font=f_sub, anchor="mm")
    draw.text((cx, 386), "ЭНС 13%", fill=(196, 192, 178), font=ImageFont.truetype(FONT_COND_BOLD, 22), anchor="mm")
    draw_mixed(draw, (cx, 434), "BATUMI • ბათუმი", ImageFont.truetype(FONT_COND_BOLD, 23), f_geo_s, (226, 204, 148), anchor="mm")

    out = np.array(img, dtype=np.float32)
    rng = np.random.default_rng(102)
    out = np.clip(out + rng.standard_normal((S, S)).astype(np.float32)[:, :, None] * 3.5, 0, 255).astype(np.uint8)
    Image.fromarray(out).save(os.path.join(TEX_DIR, "coaster_pinta.png"))


def save_georgian_sheet():
    names = [
        "georgian_flag.png", "borjgali_emblem.png", "batumi_window.png",
        "poster_batumi_ali.png", "poster_khachapuri.png", "poster_wine_beer.png",
        "neon_pinta.png", "menu_board.png", "tv_screen.png", "coaster_pinta.png",
    ]
    cw, ch = 360, 270
    cols = 5
    rows = 2
    sheet = Image.new("RGB", (cw * cols, ch * rows), (22, 22, 26))
    d = ImageDraw.Draw(sheet)
    font = ImageFont.truetype(FONT_MONO_BOLD, 14)
    for idx, n in enumerate(names):
        im = Image.open(os.path.join(TEX_DIR, n)).convert("RGB")
        im.thumbnail((cw - 16, ch - 34), Image.Resampling.LANCZOS)
        gx = (idx % cols) * cw
        gy = (idx // cols) * ch
        sheet.paste(im, (gx + (cw - im.size[0]) // 2, gy + 24 + (ch - 34 - im.size[1]) // 2))
        d.text((gx + 10, gy + 5), n, fill=(246, 214, 132), font=font)
        d.rectangle([gx + 2, gy + 2, gx + cw - 3, gy + ch - 3], outline=(62, 62, 70), width=1)
    sheet.save(os.path.join(PREV_DIR, "georgian_contact_sheet.png"))


def update_manifest():
    mpath = os.path.join(BASE, "textures_manifest.json")
    with open(mpath, encoding="utf-8") as fh:
        m = json.load(fh)
    m["location"] = "Batumi, Georgia"
    m["player_name"] = "Valeko"
    m["bartender_name"] = "Mikhail aka 'grold'"
    updates = [
        ("georgian_flag.png", "Georgian Five-Crosses Flag with fabric weave and gentle hanging folds."),
        ("borjgali_emblem.png", "Carved walnut & brass plaque featuring traditional 7-rayed Borjgali sun emblem and საქართველო • BATUMI ribbon."),
        ("batumi_window.png", "Evening Black Sea twilight skyline with Batumi Alphabet Tower, Ferris Wheel, Batumi Tower, Ali & Nino, and palms."),
        ("poster_batumi_ali.png", "Vintage Batumi travel poster of Ali & Nino steel silhouettes over Black Sea sunset."),
        ("poster_khachapuri.png", "Warm craft pub poster of Adjarian Khachapuri & dark stout reading გაუმარჯოს!"),
        ("poster_wine_beer.png", "Heritage Georgian Qvevri clay amphora, wheat/hops & Caucasus mountains poster."),
        ("neon_pinta.png", "Glowing amber ПИНТА | teal BATUMI neon sign with ბათუმი • GEORGIA neon tube sub-line."),
        ("menu_board.png", "Chalkboard menu for ПИНТА БАР • ბათუმი with Georgian Lari (₾) prices & Mikhail 'grold' footer."),
        ("tv_screen.png", "ბათუმი TV sports broadcast: DINAMO BATUMI 2-1 LIVE with Batumi weather & Lari promo ticker."),
        ("coaster_pinta.png", "Round black pub coaster reading ПИНТА / ТЕМНОЕ and BATUMI • ბათუმი."),
    ]
    for fname, desc in updates:
        fpath = os.path.join(TEX_DIR, fname)
        im = Image.open(fpath)
        m["textures"][fname] = {
            "path": fpath,
            "width": im.size[0],
            "height": im.size[1],
            "avg_hex": mean_hex(fpath),
            "description": desc,
        }
    with open(mpath, "w", encoding="utf-8") as fh:
        json.dump(m, fh, indent=2, ensure_ascii=False)
    print(f"Updated manifest with {len(updates)} Georgian/Batumi textures (total {len(m['textures'])}).")


def main():
    build_georgian_flag()
    build_borjgali_emblem()
    build_batumi_window()
    build_poster_batumi_ali()
    build_poster_khachapuri()
    build_poster_wine_beer()
    build_neon_pinta()
    build_menu_board()
    build_tv_screen()
    build_coaster()
    save_georgian_sheet()
    update_manifest()


if __name__ == "__main__":
    main()
