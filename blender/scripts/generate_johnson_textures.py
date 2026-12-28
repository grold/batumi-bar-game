#!/usr/bin/env python3
"""Generate procedural theatrical PBR albedo textures for Harry Johnson NPC.

Outputs 512x512 (and 256x256 medal rosette) PNGs under blender/textures/johnson_*.png.
Pure Pillow + stdlib (zero external downloads or personal photos).
"""

from __future__ import annotations

import math
import random
from pathlib import Path

from PIL import Image, ImageDraw

TEX_DIR = Path(__file__).resolve().parent.parent / "textures"
TEX_DIR.mkdir(parents=True, exist_ok=True)


def _clamp(v: float) -> int:
    return max(0, min(255, int(round(v))))


def _tile_noise(w: int, h: int, seed: int, strength: float) -> list[float]:
    rng = random.Random(seed)
    return [(rng.random() * 2.0 - 1.0) * strength for _ in range(w * h)]


def make_coat_brocade() -> Path:
    """Royal emerald-teal velvet damask overcoat with subtle antique gold scrollwork."""
    size = 512
    img = Image.new("RGB", (size, size), (17, 79, 76))
    dr = ImageDraw.Draw(img)

    # Subtle velvet tonal waves
    for y in range(0, size, 2):
        wave = int(8 * math.sin(y * math.tau / 64.0))
        c = (_clamp(15 + wave * 0.5), _clamp(78 + wave), _clamp(76 + wave * 0.9))
        dr.line([(0, y), (size, y)], fill=c, width=2)

    # Repeating diamond-brocade motif in deep teal and antique gold thread
    cell = 64
    gold = (196, 158, 72)
    gold_dim = (138, 118, 58)
    teal_hi = (28, 108, 100)
    teal_lo = (11, 56, 56)

    for gy in range(0, size + cell, cell):
        for gx in range(0, size + cell, cell):
            cx = gx + (cell // 2 if ((gy // cell) % 2) else 0)
            cy = gy
            pts_out = [(cx, cy - 26), (cx + 22, cy), (cx, cy + 26), (cx - 22, cy)]
            dr.polygon(pts_out, outline=gold_dim, fill=teal_lo)
            pts_mid = [(cx, cy - 17), (cx + 14, cy), (cx, cy + 17), (cx - 14, cy)]
            dr.polygon(pts_mid, outline=gold, fill=teal_hi)
            # Fleur-de-lis-like central diamond rosette
            dr.ellipse((cx - 5, cy - 5, cx + 5, cy + 5), fill=gold)
            for dx, dy in ((0, -10), (0, 10), (-9, 0), (9, 0)):
                dr.ellipse((cx + dx - 3, cy + dy - 3, cx + dx + 3, cy + dy + 3), fill=gold_dim)
            # Fine lattice diagonals
            dr.line([(cx - 32, cy - 32), (cx + 32, cy + 32)], fill=(22, 66, 62), width=1)
            dr.line([(cx + 32, cy - 32), (cx - 32, cy + 32)], fill=(22, 66, 62), width=1)

    # Fine velvet nap noise
    px = img.load()
    nz = _tile_noise(size, size, 3101, 7.0)
    for y in range(size):
        row = y * size
        for x in range(size):
            r, g, b = px[x, y]
            d = nz[row + x]
            px[x, y] = (_clamp(r + d * 0.7), _clamp(g + d), _clamp(b + d * 0.9))

    out = TEX_DIR / "johnson_coat_albedo.png"
    img.save(out, format="PNG")
    return out


def make_waistcoat_tartan() -> Path:
    """Theatrical crimson, burgundy, mustard-gold & forest-green tartan waistcoat."""
    size = 512
    img = Image.new("RGB", (size, size), (126, 26, 34))
    dr = ImageDraw.Draw(img)

    step = 64
    for i in range(0, size, step):
        # Wide dark burgundy bands
        dr.rectangle((i, 0, i + 22, size), fill=(78, 16, 24))
        dr.rectangle((0, i, size, i + 22), fill=(78, 16, 24))
    for i in range(0, size, step):
        # Overlaid forest-teal weave crossing
        dr.rectangle((i + 34, 0, i + 44, size), fill=(24, 68, 58))
        dr.rectangle((0, i + 34, size, i + 44), fill=(24, 68, 58))
    for i in range(0, size, step):
        # Bright mustard-gold pinstripes
        dr.line([(i + 11, 0), (i + 11, size)], fill=(216, 168, 58), width=3)
        dr.line([(0, i + 11), (size, i + 11)], fill=(216, 168, 58), width=3)
        dr.line([(i + 54, 0), (i + 54, size)], fill=(238, 198, 92), width=2)
        dr.line([(0, i + 54), (size, i + 54)], fill=(238, 198, 92), width=2)
        # Tiny corner diamond studs
        dr.polygon([(i + 11, i + 7), (i + 15, i + 11), (i + 11, i + 15), (i + 7, i + 11)], fill=(242, 210, 118))

    px = img.load()
    nz = _tile_noise(size, size, 3102, 8.0)
    for y in range(size):
        row = y * size
        for x in range(size):
            r, g, b = px[x, y]
            twill = 5.0 if ((x + y) % 4 < 2) else -5.0
            d = nz[row + x] + twill
            px[x, y] = (_clamp(r + d), _clamp(g + d), _clamp(b + d))

    out = TEX_DIR / "johnson_waistcoat_albedo.png"
    img.save(out, format="PNG")
    return out


def make_pants_plaid() -> Path:
    """Eccentric plum-burgundy & warm ochre pinstriped vintage trousers."""
    size = 512
    img = Image.new("RGB", (size, size), (76, 40, 62))
    dr = ImageDraw.Draw(img)

    for x in range(0, size, 32):
        # Vertical herringbone stripe alternating deep plum & warm mustard-ochre thread
        dr.rectangle((x, 0, x + 10, size), fill=(58, 30, 48))
        dr.line([(x + 16, 0), (x + 16, size)], fill=(198, 152, 68), width=2)
        dr.line([(x + 24, 0), (x + 24, size)], fill=(142, 68, 72), width=2)

    for y in range(0, size, 64):
        dr.line([(0, y + 32), (size, y + 32)], fill=(176, 134, 62), width=2)
        dr.line([(0, y + 38), (size, y + 38)], fill=(64, 34, 52), width=1)

    px = img.load()
    nz = _tile_noise(size, size, 3103, 6.5)
    for y in range(size):
        row = y * size
        for x in range(size):
            r, g, b = px[x, y]
            d = nz[row + x]
            px[x, y] = (_clamp(r + d), _clamp(g + d), _clamp(b + d))

    out = TEX_DIR / "johnson_pants_albedo.png"
    img.save(out, format="PNG")
    return out


def make_bag_bazaar() -> Path:
    """Colorful Georgian bazaar woven stripe collector's tote."""
    size = 512
    img = Image.new("RGB", (size, size), (190, 56, 48))
    dr = ImageDraw.Draw(img)

    stripes = [
        (0, 56, (182, 42, 44)),
        (56, 72, (232, 186, 62)),
        (72, 140, (24, 118, 124)),
        (140, 156, (240, 224, 192)),
        (156, 220, (124, 36, 72)),
        (220, 240, (226, 144, 42)),
        (240, 312, (26, 94, 82)),
        (312, 328, (240, 224, 192)),
        (328, 396, (188, 52, 42)),
        (396, 412, (232, 186, 62)),
        (412, 476, (32, 74, 112)),
        (476, 512, (226, 144, 42)),
    ]
    for y0, y1, col in stripes:
        dr.rectangle((0, y0, size, y1), fill=col)

    # Kilim geometric diamond motifs on major bands
    for band_y, fg, accent in (
        (106, (240, 224, 192), (186, 44, 48)),
        (276, (232, 186, 62), (188, 52, 42)),
        (362, (240, 224, 192), (24, 118, 124)),
    ):
        for cx in range(32, size, 64):
            dr.polygon([(cx, band_y - 20), (cx + 22, band_y), (cx, band_y + 20), (cx - 22, band_y)], fill=fg)
            dr.polygon([(cx, band_y - 10), (cx + 11, band_y), (cx, band_y + 10), (cx - 11, band_y)], fill=accent)

    px = img.load()
    nz = _tile_noise(size, size, 3104, 7.0)
    for y in range(size):
        row = y * size
        for x in range(size):
            r, g, b = px[x, y]
            weave = 5.5 if ((x % 4 < 2) ^ (y % 4 < 2)) else -5.5
            d = nz[row + x] + weave
            px[x, y] = (_clamp(r + d), _clamp(g + d), _clamp(b + d))

    out = TEX_DIR / "johnson_bag_albedo.png"
    img.save(out, format="PNG")
    return out


def make_medal_rosette() -> Path:
    """Gleaming antique brass & enamel star crest medallion."""
    size = 256
    img = Image.new("RGB", (size, size), (192, 152, 62))
    dr = ImageDraw.Draw(img)
    cx = cy = size // 2
    dr.ellipse((10, 10, size - 10, size - 10), fill=(214, 174, 74), outline=(120, 88, 28), width=8)
    dr.ellipse((28, 28, size - 28, size - 28), fill=(156, 26, 38), outline=(244, 214, 120), width=6)
    dr.ellipse((50, 50, size - 50, size - 50), fill=(22, 92, 96), outline=(218, 180, 82), width=4)

    # 8-point brass star
    pts = []
    for i in range(16):
        ang = i * math.tau / 16.0 - math.pi * 0.5
        rad = 66 if i % 2 == 0 else 28
        pts.append((cx + math.cos(ang) * rad, cy + math.sin(ang) * rad))
    dr.polygon(pts, fill=(246, 214, 114), outline=(146, 108, 34))
    dr.ellipse((cx - 18, cy - 18, cx + 18, cy + 18), fill=(198, 36, 48), outline=(248, 224, 146), width=3)

    out = TEX_DIR / "johnson_medal_albedo.png"
    img.save(out, format="PNG")
    return out


def main() -> None:
    paths = [
        make_coat_brocade(),
        make_waistcoat_tartan(),
        make_pants_plaid(),
        make_bag_bazaar(),
        make_medal_rosette(),
    ]
    for p in paths:
        print(f"[tex] generated {p.name} ({p.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
