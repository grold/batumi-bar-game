#!/usr/bin/env python3
"""Generate seamless procedural PBR normal/roughness maps and NPC garment textures.

Writes exclusively to blender/textures/ (never modifies assets/textures/).
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

OUT_DIR = Path(__file__).resolve().parent.parent / "textures"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def _periodic_noise(size: int, seed: int, octaves: list[tuple[int, float]]) -> np.ndarray:
    """Fast tileable value noise by upsampling small periodic grids via FFT/bilinear wrap."""
    rng = np.random.default_rng(seed)
    acc = np.zeros((size, size), dtype=np.float32)
    total_w = 0.0
    for grid, weight in octaves:
        base = rng.random((grid, grid), dtype=np.float32)
        # Tile 3x3 before bicubic resize and crop the center to guarantee seamless wrapping
        tiled = np.tile(base, (3, 3))
        big = np.array(
            Image.fromarray((tiled * 255.0).astype(np.uint8)).resize(
                (size * 3, size * 3), Image.Resampling.BICUBIC
            ),
            dtype=np.float32,
        ) / 255.0
        acc += big[size : size * 2, size : size * 2] * weight
        total_w += weight
    acc /= max(total_w, 1e-6)
    acc = (acc - acc.min()) / max(acc.max() - acc.min(), 1e-6)
    return acc


def _height_to_normal(height: np.ndarray, strength: float = 2.0) -> Image.Image:
    """Convert periodic heightfield [0..1] to OpenGL tangent-space normal map (+Y up)."""
    dh_du = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5
    # Image row 0 is top (+V), so row-1 is +V and row+1 is -V.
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
    """Save glTF ORM texture (R=AO 1.0, G=Roughness, B=Metallic)."""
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


def generate_shared_maps() -> None:
    # 128x128 seamless tileable maps stay razor-sharp under tiling while keeping
    # lossless PNG normal/ORM maps compact across all 5 NPC GLBs (10 MB budget).
    n = 128
    y, x = np.mgrid[0:n, 0:n].astype(np.float32)

    # 1. Twill fabric weave (cotton/denim/wool suiting)
    twill = 0.5 + 0.5 * np.sin(2.0 * np.pi * (x * 24.0 + y * 24.0) / n)
    warp = 0.5 + 0.5 * np.sin(2.0 * np.pi * x * 32.0 / n)
    weft = 0.5 + 0.5 * np.sin(2.0 * np.pi * y * 32.0 / n)
    folds = _periodic_noise(n, 101, [(4, 0.5), (10, 0.3), (24, 0.2)])
    h_twill = np.clip(0.45 * twill + 0.20 * warp + 0.15 * weft + 0.20 * folds, 0.0, 1.0)
    _height_to_normal(h_twill, strength=1.9).save(OUT_DIR / "npc_fabric_twill_normal.png", optimize=True)
    _save_orm("npc_fabric_rough.png", 0.78 + 0.16 * (1.0 - h_twill))

    # 2. Rib knit jersey (tees, hoodies, socks, beanies)
    rib = 0.5 + 0.5 * np.cos(2.0 * np.pi * x * 18.0 / n)
    stitch = 0.5 + 0.5 * np.sin(2.0 * np.pi * y * 28.0 / n + 0.4 * rib)
    knoise = _periodic_noise(n, 102, [(4, 0.5), (12, 0.3), (28, 0.2)])
    h_knit = np.clip(0.55 * rib + 0.25 * stitch + 0.20 * knoise, 0.0, 1.0)
    _height_to_normal(h_knit, strength=1.7).save(OUT_DIR / "npc_knit_normal.png", optimize=True)

    # 3. Pebbled leather grain (shoes, boots, belts)
    p1 = _periodic_noise(n, 103, [(10, 0.35), (22, 0.45), (40, 0.20)])
    pebble = 1.0 - np.abs(p1 * 2.0 - 1.0)
    h_leather = np.clip(0.75 * pebble + 0.25 * _periodic_noise(n, 104, [(4, 0.6), (10, 0.4)]), 0.0, 1.0)
    _height_to_normal(h_leather, strength=2.2).save(OUT_DIR / "npc_leather_normal.png", optimize=True)
    _save_orm("npc_leather_rough.png", 0.36 + 0.24 * (1.0 - h_leather))

    # 4. Subtle skin micro-grain / pores
    h_skin = _periodic_noise(n, 105, [(8, 0.35), (20, 0.40), (36, 0.25)])
    _height_to_normal(h_skin, strength=0.65).save(OUT_DIR / "npc_skin_normal.png", optimize=True)
    _save_orm("npc_skin_rough.png", 0.48 + 0.16 * h_skin)

    # 5. Directional hair strands
    rng = np.random.default_rng(106)
    col_seed = rng.normal(0.0, 1.0, (1, n)).astype(np.float32)
    strands = np.tile(col_seed, (n, 1))
    strands_blur = (
        np.roll(strands, -1, axis=1) * 0.2
        + strands * 0.6
        + np.roll(strands, 1, axis=1) * 0.2
    )
    wave = 0.5 + 0.5 * np.sin(2.0 * np.pi * (x * 20.0 / n + 0.03 * np.sin(2.0 * np.pi * y * 2.0 / n)))
    s_norm = (strands_blur - strands_blur.min()) / max(strands_blur.max() - strands_blur.min(), 1e-6)
    h_hair = np.clip(0.55 * wave + 0.45 * s_norm, 0.0, 1.0)
    _height_to_normal(h_hair, strength=2.0).save(OUT_DIR / "npc_hair_normal.png", optimize=True)


def generate_boris_textures() -> None:
    # Tailored dark charcoal wool blazer with faint herringbone/pinstripe & drape
    n = 512
    y, x = np.mgrid[0:n, 0:n].astype(np.float32)
    noise = _periodic_noise(n, 201, [(8, 0.4), (24, 0.35), (64, 0.25)])
    weave = 0.5 + 0.5 * np.sin(2.0 * np.pi * (x * 84.0 + y * 84.0) / n)
    stripe = (np.mod(x, 32.0) < 1.2).astype(np.float32) * 0.14
    drape = 0.5 + 0.5 * np.sin(2.0 * np.pi * x * 5.0 / n) * 0.10
    base = np.array([26.0, 28.0, 34.0], dtype=np.float32)
    mod = 0.80 + 0.28 * noise + 0.14 * weave + stripe + 0.12 * drape
    _save_rgb("boris_blazer_albedo.png", base[None, None, :] * mod[:, :, None])

    # Dark charcoal slacks
    m = 256
    pnoise = _periodic_noise(m, 202, [(8, 0.45), (28, 0.35), (64, 0.20)])
    pbase = np.array([20.0, 22.0, 28.0], dtype=np.float32)
    _save_rgb("boris_pants_albedo.png", pbase[None, None, :] * (0.82 + 0.34 * pnoise)[:, :, None])

    # Slate poplin dress shirt (visible inside open blazer lapels)
    snoise = _periodic_noise(m, 203, [(12, 0.4), (48, 0.6)])
    sbase = np.array([58.0, 68.0, 82.0], dtype=np.float32)
    _save_rgb("boris_shirt_albedo.png", sbase[None, None, :] * (0.90 + 0.18 * snoise)[:, :, None])

    # Bristled espresso-black beard hair
    rng = np.random.default_rng(204)
    col = rng.normal(0.0, 1.0, (1, m)).astype(np.float32)
    btex = np.array(
        Image.fromarray(np.clip(col * 36 + 128, 0, 255).astype(np.uint8)).resize((m, m)),
        dtype=np.float32,
    ) / 255.0
    bnoise = _periodic_noise(m, 205, [(16, 0.5), (48, 0.5)])
    bbase = np.array([34.0, 24.0, 19.0], dtype=np.float32)
    _save_rgb("boris_beard_albedo.png", bbase[None, None, :] * (0.65 + 0.55 * btex + 0.25 * bnoise)[:, :, None])

    # Leather boots (espresso-black with subtle warm wear)
    lnoise = _periodic_noise(m, 206, [(10, 0.5), (28, 0.3), (64, 0.2)])
    lbase = np.array([24.0, 22.0, 24.0], dtype=np.float32)
    _save_rgb("boris_boot_albedo.png", lbase[None, None, :] * (0.78 + 0.44 * lnoise)[:, :, None])

    # Belt leather with subtle center stitching
    belt = np.zeros((m, m, 3), dtype=np.float32)
    bl = np.array([28.0, 22.0, 20.0], dtype=np.float32)
    belt[:, :, :] = bl[None, None, :] * (0.85 + 0.30 * lnoise)[:, :, None]
    for ry in (36, m - 36):
        for rx in range(0, m, 14):
            belt[ry - 2 : ry + 2, rx : rx + 8] = np.array([92.0, 74.0, 56.0])
    _save_rgb("npc_belt_leather.png", belt)

    # Brushed silver security badge with crisp dark border & star emblem
    img = Image.new("RGB", (m, m), (196, 202, 212))
    draw = ImageDraw.Draw(img)
    # Brushed horizontal metal streaks
    arr = np.array(img, dtype=np.float32)
    metal_n = rng.normal(0.0, 7.0, (m, 1, 1)).astype(np.float32)
    arr = np.clip(arr + metal_n, 140, 240).astype(np.uint8)
    img = Image.fromarray(arr, mode="RGB")
    draw = ImageDraw.Draw(img)
    cx, cy = m // 2, m // 2
    draw.ellipse([18, 18, m - 18, m - 18], fill=(214, 220, 230), outline=(42, 48, 60), width=12)
    draw.ellipse([34, 34, m - 34, m - 34], outline=(82, 92, 110), width=4)
    # 5-point star in center
    pts = []
    for k in range(10):
        ang = -np.pi * 0.5 + k * (np.pi / 5.0)
        r = 58.0 if k % 2 == 0 else 25.0
        pts.append((cx + np.cos(ang) * r, cy - 10 + np.sin(ang) * r))
    draw.polygon(pts, fill=(46, 56, 74), outline=(235, 210, 130))
    fnt = _load_font(26)
    txt = "PINTA"
    bb = draw.textbbox((0, 0), txt, font=fnt)
    tw = bb[2] - bb[0]
    draw.text((cx - tw * 0.5 - bb[0], cy + 48), txt, font=fnt, fill=(32, 38, 52))
    img.save(OUT_DIR / "boris_badge_albedo.png", optimize=True)


def generate_cast_garments() -> None:
    # Igor washed charcoal-black cotton tee (replaces flat dark blob)
    n = 512
    y, x = np.mgrid[0:n, 0:n].astype(np.float32)
    noise = _periodic_noise(n, 301, [(6, 0.40), (18, 0.35), (56, 0.25)])
    rib = 0.5 + 0.5 * np.sin(2.0 * np.pi * x * 64.0 / n)
    drape = 0.5 + 0.5 * np.sin(2.0 * np.pi * (x * 4.0 / n + 0.15 * np.sin(2.0 * np.pi * y * 2.0 / n)))
    base = np.array([40.0, 42.0, 46.0], dtype=np.float32)
    arr = base[None, None, :] * (0.76 + 0.30 * noise + 0.10 * rib + 0.14 * drape)[:, :, None]
    _save_rgb("igor_tee_albedo.png", arr)

    # Lena cream jersey fabric matching lena_pinta_tee.png
    m = 256
    ym, xm = np.mgrid[0:m, 0:m].astype(np.float32)
    lnoise = _periodic_noise(m, 302, [(10, 0.4), (36, 0.6)])
    knit = 0.5 + 0.5 * np.sin(2.0 * np.pi * xm * 48.0 / m)
    cream = np.array([244.0, 238.0, 226.0], dtype=np.float32)
    _save_rgb("lena_tee_fabric.png", cream[None, None, :] * (0.94 + 0.06 * lnoise + 0.03 * knit)[:, :, None])

    # Lena retro burnt-orange athletic shorts twill
    onoise = _periodic_noise(m, 303, [(8, 0.45), (28, 0.35), (60, 0.20)])
    orange = np.array([232.0, 92.0, 32.0], dtype=np.float32)
    _save_rgb("lena_shorts_albedo.png", orange[None, None, :] * (0.86 + 0.22 * onoise)[:, :, None])

    # Lena deep navy/charcoal canvas waitress waist half-apron with cream stitch border
    anoise = _periodic_noise(m, 304, [(8, 0.5), (32, 0.3), (64, 0.2)])
    apron_base = np.array([34.0, 40.0, 52.0], dtype=np.float32)
    apron = apron_base[None, None, :] * (0.82 + 0.30 * anoise)[:, :, None]
    # Subtle cream retro trim line near bottom edge & dashed stitching
    apron[m - 26 : m - 18, :] = np.array([240.0, 232.0, 214.0])
    apron[m - 36 : m - 30, :] = np.array([228.0, 88.0, 28.0])
    for rx in range(6, m - 6, 16):
        apron[14:17, rx : rx + 8] = np.array([224.0, 212.0, 192.0])
    _save_rgb("lena_apron_albedo.png", apron)

    # Lena ribbed white athletic sock knit
    srib = 0.5 + 0.5 * np.cos(2.0 * np.pi * xm * 32.0 / m)
    sock = np.array([246.0, 244.0, 240.0], dtype=np.float32)
    _save_rgb("lena_sock_albedo.png", sock[None, None, :] * (0.91 + 0.09 * srib)[:, :, None])


def main() -> None:
    generate_shared_maps()
    generate_boris_textures()
    generate_cast_garments()
    files = sorted(OUT_DIR.glob("npc_*.png")) + sorted(OUT_DIR.glob("boris_*.png")) + sorted(OUT_DIR.glob("igor_*.png")) + sorted(OUT_DIR.glob("lena_*.png"))
    total_kb = sum(p.stat().st_size for p in files) / 1024.0
    print(f"Generated/verified {len(files)} textures ({total_kb:.1f} KB total) in {OUT_DIR}")


if __name__ == "__main__":
    main()
