#!/usr/bin/env python3
"""Generate macro cloth-fold normal maps, iris texture, and readable NPC garment albedos.

Writes exclusively to blender/textures/ (never modifies assets/textures/).
Designed so details survive WebGL mipmapping at 4-9 m gameplay distance.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT_DIR = Path(__file__).resolve().parent.parent / "textures"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def _periodic_noise(size: int, seed: int, octaves: list[tuple[int, float]]) -> np.ndarray:
    rng = np.random.default_rng(seed)
    acc = np.zeros((size, size), dtype=np.float32)
    total_w = 0.0
    for grid, weight in octaves:
        base = rng.random((grid, grid), dtype=np.float32)
        tiled = np.tile(base, (3, 3))
        big = (
            np.array(
                Image.fromarray((tiled * 255.0).astype(np.uint8)).resize(
                    (size * 3, size * 3), Image.Resampling.BICUBIC
                ),
                dtype=np.float32,
            )
            / 255.0
        )
        acc += big[size : size * 2, size : size * 2] * weight
        total_w += weight
    acc /= max(total_w, 1e-6)
    return (acc - acc.min()) / max(acc.max() - acc.min(), 1e-6)


def _height_to_normal(height: np.ndarray, strength: float = 3.2) -> Image.Image:
    dh_du = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5
    dh_dv = (np.roll(height, 1, axis=0) - np.roll(height, -1, axis=0)) * 0.5
    nx = -dh_du * strength
    ny = -dh_dv * strength
    nz = np.ones_like(height)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    rgb = np.stack(
        [
            (nx * inv_len * 0.5 + 0.5) * 255.0,
            (ny * inv_len * 0.5 + 0.5) * 255.0,
            (nz * inv_len * 0.5 + 0.5) * 255.0,
        ],
        axis=-1,
    )
    return Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), mode="RGB")


def _save_orm(name: str, rough: np.ndarray, metallic: float = 0.0) -> None:
    h, w = rough.shape
    ao = np.full((h, w), 255, dtype=np.uint8)
    g = np.clip(rough * 255.0, 0, 255).astype(np.uint8)
    b = np.full((h, w), int(round(metallic * 255.0)), dtype=np.uint8)
    Image.fromarray(np.stack([ao, g, b], axis=-1), mode="RGB").save(OUT_DIR / name, optimize=True)


def _save_rgb(name: str, arr: np.ndarray) -> None:
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB").save(OUT_DIR / name, optimize=True)


def _load_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for fp in (
        "/usr/share/fonts/noto/NotoSans-Bold.ttf",
        "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/liberation/LiberationSans-Bold.ttf",
    ):
        if Path(fp).exists():
            return ImageFont.truetype(fp, size)
    return ImageFont.load_default()


def generate_macro_normal_maps() -> None:
    # 512x512 macro cloth drape & crease normal maps that survive mipmapping at 4-9 m!
    n = 512
    y, x = np.mgrid[0:n, 0:n].astype(np.float32)
    u = x / n
    v = y / n

    # 1. Macro wool/cotton drape folds (broad diagonal + vertical tension creases)
    warp_f = _periodic_noise(n, 501, [(3, 0.55), (6, 0.30), (14, 0.15)])
    fold1 = 0.5 + 0.5 * np.sin(2.0 * np.pi * (u * 3.0 + 0.25 * np.sin(2.0 * np.pi * v * 2.0) + 0.35 * warp_f))
    fold2 = 0.5 + 0.5 * np.sin(2.0 * np.pi * (v * 5.0 - u * 2.0 + 0.3 * warp_f))
    weave = 0.5 + 0.5 * np.sin(2.0 * np.pi * (x * 48.0 + y * 48.0) / n)
    h_cloth = np.clip(0.42 * fold1 + 0.33 * fold2 + 0.18 * warp_f + 0.07 * weave, 0.0, 1.0)
    _height_to_normal(h_cloth, strength=5.0).save(OUT_DIR / "npc_macro_cloth_normal.png", optimize=True)
    _save_orm("npc_macro_cloth_orm.png", 0.72 + 0.22 * (1.0 - h_cloth))

    # 2. Heavy knit / denim macro crease + diagonal seam grain
    k_noise = _periodic_noise(n, 502, [(4, 0.50), (9, 0.30), (20, 0.20)])
    k_creases = 0.5 + 0.5 * np.sin(2.0 * np.pi * (v * 7.0 + 0.18 * np.sin(2.0 * np.pi * u * 3.0) + 0.22 * k_noise))
    k_rib = 0.5 + 0.5 * np.cos(2.0 * np.pi * u * 26.0)
    h_denim = np.clip(0.48 * k_creases + 0.28 * k_noise + 0.24 * k_rib, 0.0, 1.0)
    _height_to_normal(h_denim, strength=5.4).save(OUT_DIR / "npc_macro_denim_normal.png", optimize=True)
    _save_orm("npc_macro_denim_orm.png", 0.68 + 0.24 * (1.0 - h_denim))

    # 3. Macro leather grain + creasing (boots, shoes, belts, jackets)
    l_big = _periodic_noise(n, 503, [(4, 0.55), (10, 0.30), (22, 0.15)])
    l_peb = 1.0 - np.abs(_periodic_noise(n, 504, [(16, 0.55), (34, 0.45)]) * 2.0 - 1.0)
    h_leather = np.clip(0.55 * l_big + 0.45 * l_peb, 0.0, 1.0)
    _height_to_normal(h_leather, strength=4.2).save(OUT_DIR / "npc_macro_leather_normal.png", optimize=True)
    _save_orm("npc_macro_leather_orm.png", 0.26 + 0.28 * (1.0 - h_leather))

    # 4. Macro sculpted hair clumps / flow grooves
    rng = np.random.default_rng(505)
    lock_seed = rng.normal(0.0, 1.0, (1, 48)).astype(np.float32)
    locks = np.array(
        Image.fromarray(np.clip(lock_seed * 60 + 128, 0, 255).astype(np.uint8)).resize(
            (n, n), Image.Resampling.BICUBIC
        ),
        dtype=np.float32,
    ) / 255.0
    wave = 0.5 + 0.5 * np.sin(2.0 * np.pi * (u * 14.0 + 0.06 * np.sin(2.0 * np.pi * v * 2.0)))
    h_hair = np.clip(0.55 * wave + 0.45 * locks, 0.0, 1.0)
    _height_to_normal(h_hair, strength=6.2).save(OUT_DIR / "npc_macro_hair_normal.png", optimize=True)
    _save_orm("npc_macro_hair_orm.png", 0.44 + 0.22 * (1.0 - h_hair))


def generate_irises() -> None:
    # Crisp expressive stylized irises (green for Lena, warm hazel/brown for Boris)
    s = 256
    for fname, iris_rgb, rim_rgb in (
        ("npc_iris_green.png", (74, 152, 112), (26, 62, 48)),
        ("npc_iris_brown.png", (98, 66, 44), (36, 22, 14)),
    ):
        img = Image.new("RGB", (s, s), (242, 240, 236))
        draw = ImageDraw.Draw(img)
        cx, cy = s // 2, s // 2
        # Soft sclera edge shading
        for r in range(118, 92, -1):
            t = (r - 92) / 26.0
            c = int(242 - 42 * t)
            draw.ellipse([cx - r, cy - r, cx + r, cy + r], outline=(c, c - 4, c - 8), width=2)
        # Limbal ring
        draw.ellipse([cx - 64, cy - 64, cx + 64, cy + 64], fill=rim_rgb)
        draw.ellipse([cx - 56, cy - 56, cx + 56, cy + 56], fill=iris_rgb)
        # Radial iris fibers
        for k in range(36):
            ang = k * (2.0 * np.pi / 36.0)
            x1 = cx + np.cos(ang) * 24
            y1 = cy + np.sin(ang) * 24
            x2 = cx + np.cos(ang) * 53
            y2 = cy + np.sin(ang) * 53
            light = tuple(min(255, int(c * (1.28 if k % 2 == 0 else 0.78))) for c in iris_rgb)
            draw.line([(x1, y1), (x2, y2)], fill=light, width=3)
        # Pupil + double catchlight
        draw.ellipse([cx - 25, cy - 25, cx + 25, cy + 25], fill=(14, 16, 20))
        draw.ellipse([cx + 12, cy - 30, cx + 28, cy - 14], fill=(255, 255, 255))
        draw.ellipse([cx - 22, cy + 12, cx - 12, cy + 22], fill=(230, 240, 255))
        img.filter(ImageFilter.GaussianBlur(0.5)).save(OUT_DIR / fname, optimize=True)


def generate_readable_garments() -> None:
    # Lift dark tones slightly so Boris, Igor, and Grold pop crisply against dark bar wood!
    n = 512
    y, x = np.mgrid[0:n, 0:n].astype(np.float32)

    # Boris slate-charcoal pinstripe wool blazer (clearly readable, refined tailoring)
    bnoise = _periodic_noise(n, 601, [(6, 0.45), (16, 0.35), (40, 0.20)])
    drape = 0.5 + 0.5 * np.sin(2.0 * np.pi * (x * 4.0 / n + 0.1 * np.sin(2.0 * np.pi * y * 2.0 / n)))
    pinstripe = (np.mod(x, 32.0) < 1.8).astype(np.float32) * 0.22
    b_base = np.array([46.0, 52.0, 64.0], dtype=np.float32)
    _save_rgb("boris_blazer_v2.png", b_base[None, None, :] * (0.78 + 0.32 * bnoise + 0.14 * drape + pinstripe)[:, :, None])

    # Boris slacks (deep navy-charcoal)
    p_base = np.array([34.0, 38.0, 48.0], dtype=np.float32)
    _save_rgb("boris_pants_v2.png", p_base[None, None, :] * (0.80 + 0.30 * bnoise + 0.12 * drape)[:, :, None])

    # Boris crisp ice-slate dress shirt
    s_base = np.array([154.0, 168.0, 188.0], dtype=np.float32)
    snoise = _periodic_noise(256, 602, [(8, 0.5), (28, 0.5)])
    _save_rgb("boris_shirt_v2.png", s_base[None, None, :] * (0.88 + 0.18 * snoise)[:, :, None])

    # Boris embossed brushed-silver star security badge
    m = 256
    rng = np.random.default_rng(603)
    img = Image.new("RGB", (m, m), (212, 218, 228))
    arr = np.clip(np.array(img, dtype=np.float32) + rng.normal(0.0, 7.0, (m, 1, 1)), 150, 245).astype(np.uint8)
    img = Image.fromarray(arr, mode="RGB")
    draw = ImageDraw.Draw(img)
    cx, cy = m // 2, m // 2
    draw.ellipse([14, 14, m - 14, m - 14], fill=(224, 230, 238), outline=(44, 52, 68), width=14)
    draw.ellipse([34, 34, m - 34, m - 34], outline=(188, 154, 82), width=5)
    pts = []
    for k in range(10):
        ang = -np.pi * 0.5 + k * (np.pi / 5.0)
        r = 62.0 if k % 2 == 0 else 27.0
        pts.append((cx + np.cos(ang) * r, cy - 10 + np.sin(ang) * r))
    draw.polygon(pts, fill=(42, 54, 74), outline=(235, 200, 112))
    fnt = _load_font(26)
    txt = "PINTA"
    bb = draw.textbbox((0, 0), txt, font=fnt)
    draw.text((cx - (bb[2] - bb[0]) * 0.5 - bb[0], cy + 50), txt, font=fnt, fill=(32, 40, 56))
    img.save(OUT_DIR / "boris_badge_v2.png", optimize=True)

    # Igor washed charcoal-olive knit tee (high separation vs brown wood!)
    inoise = _periodic_noise(n, 604, [(5, 0.45), (14, 0.35), (36, 0.20)])
    idrapes = 0.5 + 0.5 * np.sin(2.0 * np.pi * (x * 4.5 / n + 0.14 * np.sin(2.0 * np.pi * y * 2.5 / n)))
    it_base = np.array([62.0, 68.0, 68.0], dtype=np.float32)
    _save_rgb("igor_tee_v2.png", it_base[None, None, :] * (0.76 + 0.30 * inoise + 0.18 * idrapes)[:, :, None])

    # Washed indigo-slate denim (shared for Igor & Grold pants so they read with rich depth)
    dnoise = _periodic_noise(n, 605, [(6, 0.45), (16, 0.35), (44, 0.20)])
    twill = 0.5 + 0.5 * np.sin(2.0 * np.pi * (x * 64.0 + y * 64.0) / n)
    fade_u = np.exp(-((x / n - 0.5) / 0.26) ** 2) * 0.26  # subtle thigh fade
    j_base = np.array([50.0, 62.0, 82.0], dtype=np.float32)
    _save_rgb("npc_denim_slate.png", j_base[None, None, :] * (0.78 + 0.28 * dnoise + 0.08 * twill + fade_u)[:, :, None])

    # Layered brown / chestnut / dark hair strand albedos
    for fname, hcol, seed in (
        ("npc_hair_dark_espresso.png", (52.0, 38.0, 30.0), 610),
        ("npc_hair_warm_brown.png", (102.0, 74.0, 50.0), 611),
        ("npc_hair_chestnut.png", (128.0, 68.0, 42.0), 612),
    ):
        hrng = np.random.default_rng(seed)
        cols = hrng.normal(0.0, 1.0, (1, 64)).astype(np.float32)
        streaks = (
            np.array(
                Image.fromarray(np.clip(cols * 55 + 128, 0, 255).astype(np.uint8)).resize(
                    (256, 256), Image.Resampling.BICUBIC
                ),
                dtype=np.float32,
            )
            / 255.0
        )
        hb = np.array(hcol, dtype=np.float32)
        sheen_band = np.exp(-(((np.mgrid[0:256, 0:256][0] / 256.0) - 0.36) / 0.16) ** 2) * 0.28
        _save_rgb(fname, hb[None, None, :] * (0.65 + 0.65 * streaks + sheen_band)[:, :, None])

    # Lena deep navy canvas waitress half-apron with clean contrast trim & pocket stitch
    am = 512
    anoise = _periodic_noise(am, 615, [(8, 0.45), (24, 0.35), (64, 0.20)])
    ap_base = np.array([38.0, 48.0, 68.0], dtype=np.float32)
    ap = ap_base[None, None, :] * (0.80 + 0.30 * anoise)[:, :, None]
    # Vertical drape shadow lines
    ay, ax = np.mgrid[0:am, 0:am].astype(np.float32)
    pleat = 0.88 + 0.18 * np.sin(2.0 * np.pi * ax * 5.0 / am)
    ap *= pleat[:, :, None]
    ap[am - 44 : am - 30, :] = np.array([244.0, 236.0, 220.0])
    ap[am - 62 : am - 52, :] = np.array([232.0, 92, 32])
    for rx in range(10, am - 10, 24):
        ap[22:28, rx : rx + 12] = np.array([236.0, 224.0, 200.0])
    _save_rgb("lena_apron_v2.png", ap)


def main() -> None:
    generate_macro_normal_maps()
    generate_irises()
    generate_readable_garments()
    print(f"Macro NPC textures generated in {OUT_DIR}")


if __name__ == "__main__":
    main()
