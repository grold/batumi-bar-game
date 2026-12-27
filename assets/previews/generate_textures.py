#!/usr/bin/env python3
"""Generate authentic photo-derived character textures and seamless bar textures."""

import json
import math
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageEnhance

BASE = "/home/grold/Work/tries/2026-12-27-blender-game/assets"
PHOTO_PATH = os.path.join(BASE, "reference_photo.jpg")
TEX_DIR = os.path.join(BASE, "textures")
PREV_DIR = os.path.join(BASE, "previews")
os.makedirs(TEX_DIR, exist_ok=True)
os.makedirs(PREV_DIR, exist_ok=True)

FONT_COND_XBOLD = "/usr/share/fonts/TTF/OpenSans-CondensedExtraBold.ttf"
FONT_COND_BOLD = "/usr/share/fonts/TTF/OpenSans-CondensedBold.ttf"
FONT_SANS_BLACK = "/usr/share/fonts/noto/NotoSans-Black.ttf"
FONT_SANS_BOLD = "/usr/share/fonts/noto/NotoSans-Bold.ttf"
FONT_SERIF_BOLD = "/usr/share/fonts/noto/NotoSerif-Bold.ttf"
FONT_MONO_BOLD = "/usr/share/fonts/liberation/LiberationMono-Bold.ttf"

# Shared calibrated palette colors (sRGB)
SKIN_BASE_RGB = np.array([216.0, 154.0, 120.0], dtype=np.float32)  # #d89a78 fair warm skin
HOODIE_BASE_RGB = np.array([219.0, 195.0, 124.0], dtype=np.float32)  # #dbc37c pale yellow cotton


def rgb_hex(rgb):
    r, g, b = [int(np.clip(round(v), 0, 255)) for v in rgb]
    return f"#{r:02x}{g:02x}{b:02x}"


def mean_hex(path):
    arr = np.array(Image.open(path).convert("RGB"), dtype=np.float32)
    return rgb_hex(arr.reshape(-1, 3).mean(axis=0))


def periodic_fbm(h, w, octaves=(4, 8, 16, 32, 64), weights=None, seed=42, stretch_y=1.0, stretch_x=1.0):
    """Fast seamless periodic value noise using FFT/bilinear tile upsampling."""
    rng = np.random.default_rng(seed)
    if weights is None:
        weights = [0.5 ** i for i in range(len(octaves))]
    acc = np.zeros((h, w), dtype=np.float32)
    wsum = 0.0
    for freq, wt in zip(octaves, weights):
        fx = max(2, int(round(freq * stretch_x)))
        fy = max(2, int(round(freq * stretch_y)))
        grid = rng.standard_normal((fy, fx)).astype(np.float32)
        # Tile 3x3 before bicubic resize so wrap borders stay seamless
        tiled = np.tile(grid, (3, 3))
        img = Image.fromarray(tiled, mode="F").resize((w * 3, h * 3), Image.Resampling.BICUBIC)
        center = np.array(img, dtype=np.float32)[h:2 * h, w:2 * w]
        acc += center * wt
        wsum += wt
    acc /= max(wsum, 1e-6)
    acc = (acc - acc.mean()) / max(acc.std(), 1e-6)
    return acc


def tileable_blur(arr, radius):
    """Blur a 2D or 3D float32 array seamlessly across wrap boundaries."""
    pad = int(math.ceil(radius * 3))
    if arr.ndim == 2:
        tiled = np.pad(arr, ((pad, pad), (pad, pad)), mode="wrap")
        im = Image.fromarray(np.clip(tiled, 0, 255).astype(np.uint8)) if tiled.dtype != np.float32 else Image.fromarray(tiled, mode="F")
        im = im.filter(ImageFilter.GaussianBlur(radius))
        return np.array(im, dtype=np.float32)[pad:pad + arr.shape[0], pad:pad + arr.shape[1]]
    out = np.empty_like(arr, dtype=np.float32)
    for c in range(arr.shape[2]):
        out[:, :, c] = tileable_blur(arr[:, :, c], radius)
    return out


def make_skin_noise_tile(size, base_rgb, seed=7, strength=2.6):
    n1 = periodic_fbm(size, size, octaves=(6, 12, 24, 48, 96), weights=(0.25, 0.25, 0.2, 0.18, 0.12), seed=seed)
    n2 = periodic_fbm(size, size, octaves=(10, 20, 40), seed=seed + 11)
    rng = np.random.default_rng(seed + 23)
    fine = rng.standard_normal((size, size)).astype(np.float32) * 0.65
    delta = n1 * strength + fine * 1.15
    rgb = np.zeros((size, size, 3), dtype=np.float32)
    rgb[:, :, 0] = base_rgb[0] + delta + n2 * 1.2
    rgb[:, :, 1] = base_rgb[1] + delta * 0.88 - n2 * 0.3
    rgb[:, :, 2] = base_rgb[2] + delta * 0.78 - n2 * 0.5
    return np.clip(rgb, 0, 255)


def make_hoodie_knit_tile(size, base_rgb, seed=19):
    """Seamless pale-yellow cotton jersey knit fabric."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    # Fine vertical jersey wales + diagonal stitch V-pattern
    freq_x = size / 4.0  # crisp subtle ribbing when tiled
    freq_y = size / 6.0
    wales = np.sin(2.0 * np.pi * xx * freq_x / size)
    courses = np.sin(2.0 * np.pi * (yy * freq_y / size + 0.18 * np.abs(np.sin(np.pi * xx * freq_x / size))))
    knit = wales * 2.1 + courses * 1.4
    slub = periodic_fbm(size, size, octaves=(4, 8, 16, 32), weights=(0.4, 0.3, 0.2, 0.1), seed=seed, stretch_y=2.0) * 3.0
    broad = periodic_fbm(size, size, octaves=(2, 4, 8), weights=(0.5, 0.3, 0.2), seed=seed + 5) * 2.8
    rng = np.random.default_rng(seed + 9)
    grain = rng.standard_normal((size, size)).astype(np.float32) * 1.35
    total = knit + slub + broad + grain
    rgb = np.zeros((size, size, 3), dtype=np.float32)
    rgb[:, :, 0] = base_rgb[0] + total * 1.00
    rgb[:, :, 1] = base_rgb[1] + total * 0.96
    rgb[:, :, 2] = base_rgb[2] + total * 0.78
    return np.clip(rgb, 0, 255)


def build_face_textures(photo):
    """Extract clean, seam-free portrait UV map, square crop, and matching seamless skin."""
    arr = np.array(photo, dtype=np.float32)
    # Landmarks measured from assets/previews/grid_face.png (1125x2000 photo):
    # midline between irises: (519+664)/2 = 591.5
    # iris L: (519, 476), iris R: (664, 479)
    # eyebrows: y=432..455 (center ~445)
    # hairline / forehead top under bangs: y~322; bangs tips: y~358; crown top: y~175
    # nose bridge midpoint: y~518, nose tip: y~568, nostrils: y~580
    # mouth smile line: y~642 (corners 510,628 and 668,625)
    # chin bottom stubble edge: y~738
    cx_photo = 591.5
    cy_photo = 518.0  # nose bridge lands directly at canvas center (512, 512) -> UV (0.5, 0.5)!

    S = 1024
    scale = 1.46  # isotropic 1:1 photo scale (no stretching)
    half_src = (S / 2.0) / scale
    x0 = cx_photo - half_src
    x1 = cx_photo + half_src
    y0 = cy_photo - half_src
    y1 = cy_photo + half_src

    # Sample photo onto 1024x1024 canvas using PIL transform for crisp bicubic resampling
    face_raw = photo.transform(
        (S, S),
        Image.Transform.EXTENT,
        (x0, y0, x1, y1),
        resample=Image.Resampling.BICUBIC,
    )
    f = np.array(face_raw, dtype=np.float32)

    def p2c(px, py):
        return (px - x0) * scale, (py - y0) * scale

    # Gentle left-right luminance balancing so 3D lighting doesn't fight baked pub side shadow
    # Sample cheek luminance curves inside face area
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    cheek_y0, cheek_y1 = int(p2c(0, 505)[1]), int(p2c(0, 585)[1])
    l_x0, l_x1 = int(p2c(458, 0)[0]), int(p2c(525, 0)[0])
    r_x0, r_x1 = int(p2c(655, 0)[0]), int(p2c(720, 0)[0])
    l_mean = f[cheek_y0:cheek_y1, l_x0:l_x1].mean(axis=(0, 1))
    r_mean = f[cheek_y0:cheek_y1, r_x0:r_x1].mean(axis=(0, 1))
    target_lr = 0.35 * l_mean + 0.65 * r_mean
    # Smooth horizontal bias correction from left cheek to right cheek
    t_x = np.clip((xx - 0.5 * (l_x0 + l_x1)) / max(1.0, 0.5 * (r_x0 + r_x1) - 0.5 * (l_x0 + l_x1)), 0.0, 1.0)
    # Apply only 60% correction so natural 3D nose/cheek relief stays intact
    cur_mean = (1.0 - t_x[:, :, None]) * l_mean + t_x[:, :, None] * r_mean
    gain = 1.0 + 0.62 * ((target_lr / np.maximum(cur_mean, 30.0)) - 1.0)
    # Restrict gain away from deep dark features (eyes/hair)
    lum = 0.299 * f[:, :, 0] + 0.587 * f[:, :, 1] + 0.114 * f[:, :, 2]
    skin_gate = np.clip((lum - 70.0) / 90.0, 0.0, 1.0)[:, :, None]
    f = f * (1.0 + (gain - 1.0) * skin_gate)

    # Shift very gently toward calibrated SKIN_BASE_RGB so outer skin border matches perfectly
    fh_x0, fh_x1 = int(p2c(545, 0)[0]), int(p2c(640, 0)[0])
    fh_y0, fh_y1 = int(p2c(0, 385)[1]), int(p2c(0, 420)[1])
    sample_skin = np.median(f[fh_y0:fh_y1, fh_x0:fh_x1].reshape(-1, 3), axis=0)
    skin_shift = (SKIN_BASE_RGB - sample_skin) * 0.72
    f = f + skin_shift[None, None, :] * skin_gate

    # Tone down harsh top lamp glare if any pixel blows out
    glare = np.clip((lum - 212.0) / 38.0, 0.0, 1.0)
    # Suppress glare mainly on forehead / upper hair (above eyes)
    top_zone = np.clip((p2c(0, 430)[1] - yy) / 140.0, 0.0, 1.0)
    glare_mask = (glare * top_zone)[:, :, None]
    f = f * (1.0 - 0.18 * glare_mask) + SKIN_BASE_RGB[None, None, :] * (0.06 * glare_mask)

    # Subtle lift on iris highlights & eye clarity so his blue-grey eyes sparkle nicely in 3D
    for ex_p, ey_p in [(519, 477), (664, 479)]:
        ecx, ecy = p2c(ex_p, ey_p)
        er = 20.0 * scale
        dist = np.sqrt((xx - ecx) ** 2 + (yy - ecy) ** 2)
        eye_mask = np.clip(1.0 - (dist / er) ** 2, 0.0, 1.0)
        # Slightly cool & brighten dark iris ring without touching skin
        iris_gate = eye_mask * np.clip((115.0 - lum) / 70.0, 0.0, 1.0)
        f[:, :, 0] += iris_gate * 4.0
        f[:, :, 1] += iris_gate * 11.0
        f[:, :, 2] += iris_gate * 18.0

    # Gentle crispness (unsharp mask) so portrait features stay sharp at WebGL texture mip levels
    f_img = Image.fromarray(np.clip(f, 0, 255).astype(np.uint8))
    f_sharp = f_img.filter(ImageFilter.UnsharpMask(radius=1.6, percent=55, threshold=4))
    f_arr = np.array(f_sharp, dtype=np.float32)

    # Tighter anatomical face mask excluding left background brick/window & lower yellow hoodie collar
    jaw_poly_photo = [
        (476, 252), (528, 228), (591, 224), (660, 232), (710, 260),
        (732, 315), (736, 390), (734, 465), (728, 535), (714, 602),
        (684, 662), (648, 706), (592, 728), (532, 706), (490, 660),
        (462, 598), (446, 528), (442, 460), (442, 390), (452, 320),
    ]
    jaw_poly_canvas = [p2c(px, py) for px, py in jaw_poly_photo]
    mask_img = Image.new("L", (S, S), 0)
    mdraw = ImageDraw.Draw(mask_img)
    mdraw.polygon(jaw_poly_canvas, fill=255)
    # Feather heavily so face melts seamlessly into matched skin_player base across cheeks, jaw, temples & top!
    mask_soft = mask_img.filter(ImageFilter.GaussianBlur(radius=46))
    alpha = np.array(mask_soft, dtype=np.float32) / 255.0

    # Extra exclusion against any yellow hoodie collar bleeding into lower corners
    yellow_score = (f_arr[:, :, 0] - f_arr[:, :, 2]) - 0.65 * (f_arr[:, :, 0] - f_arr[:, :, 1])
    lower_corners = np.clip((yy - p2c(0, 585)[1]) / 65.0, 0.0, 1.0) * np.clip((np.abs(xx - S / 2.0) - 96.0) / 70.0, 0.0, 1.0)
    collar_suppress = np.clip((yellow_score - 56.0) / 24.0, 0.0, 1.0) * lower_corners
    # Suppress pale/cool background sliver outside left/right temple edges (window mullion & brick highlight)
    temple_band = np.clip((yy - p2c(0, 260)[1]) / 35.0, 0.0, 1.0) * np.clip((p2c(0, 500)[1] - yy) / 55.0, 0.0, 1.0)
    left_out = np.clip((p2c(438, 0)[0] - xx) / 18.0, 0.0, 1.0) * temple_band
    right_out = np.clip((xx - p2c(742, 0)[0]) / 18.0, 0.0, 1.0) * temple_band
    # Also suppress dark cool window/hair background near upper corners
    upper_bg = np.clip((p2c(0, 345)[1] - yy) / 80.0, 0.0, 1.0)
    blue_bg = np.clip((f_arr[:, :, 2] - f_arr[:, :, 0] + 10.0) / 30.0, 0.0, 1.0) * upper_bg
    alpha = alpha * (1.0 - collar_suppress) * (1.0 - blue_bg) * (1.0 - np.maximum(left_out, right_out))
    # Feather outer border to strict 0.0 so all 4 edges are 100% pure matched skin
    edge_dist = np.minimum.reduce([xx, S - 1 - xx, yy, S - 1 - yy])
    alpha *= np.clip((edge_dist - 16.0) / 56.0, 0.0, 1.0)

    # Extra top transition: keep real choppy bangs softly across upper forehead, blend cleanly into skin above crown
    # Actually let bangs stay rich and softly feather above y_photo=295 so hair cap mesh meets seamlessly
    top_fade = np.clip((yy - p2c(0, 250)[1]) / 80.0, 0.0, 1.0)
    # Wait: keep bangs slightly visible below y=290 so forehead hairline looks authentic even right under 3D bangs
    alpha *= np.clip(0.30 + 0.70 * top_fade, 0.0, 1.0) * np.clip((yy - p2c(0, 215)[1]) / 45.0, 0.0, 1.0)

    # Match seamless base skin layer with subtle skin pores across entire 1024 canvas
    skin_bg = make_skin_noise_tile(S, SKIN_BASE_RGB, seed=31, strength=2.4)
    # Subtle soft warm tone matching photo's overall lower jaw/neck shadow slightly under chin only? No, keep pure even base!
    final_face = f_arr * alpha[:, :, None] + skin_bg * (1.0 - alpha[:, :, None])
    final_face = np.clip(final_face, 0, 255).astype(np.uint8)
    Image.fromarray(final_face).save(os.path.join(TEX_DIR, "face_player.png"))

    # Backup tight square crop (512x512): clean portrait centered with slight bangs + chin + ears, color-balanced
    crop_half = 232.0
    crop_img = photo.transform(
        (512, 512),
        Image.Transform.EXTENT,
        (cx_photo - crop_half, 505.0 - crop_half, cx_photo + crop_half, 505.0 + crop_half),
        resample=Image.Resampling.BICUBIC,
    )
    crop_arr = np.array(crop_img, dtype=np.float32)
    # Lightly reduce extreme top highlight on crop too
    clum = 0.299 * crop_arr[:, :, 0] + 0.587 * crop_arr[:, :, 1] + 0.114 * crop_arr[:, :, 2]
    cyy, _ = np.mgrid[0:512, 0:512].astype(np.float32)
    cglare = np.clip((clum - 220.0) / 35.0, 0.0, 1.0) * np.clip((180.0 - cyy) / 140.0, 0.0, 1.0)
    crop_arr = np.clip(crop_arr * (1.0 - 0.15 * cglare[:, :, None]), 0, 255).astype(np.uint8)
    Image.fromarray(crop_arr).save(os.path.join(TEX_DIR, "face_player_crop.png"))

    # Seamless 256x256 fair skin tone matching borders of face_player.png identically
    skin_256 = make_skin_noise_tile(256, SKIN_BASE_RGB, seed=41, strength=2.6)
    Image.fromarray(skin_256.astype(np.uint8)).save(os.path.join(TEX_DIR, "skin_player.png"))

    # Compute exact normalized UV landmarks (both image_y top-down AND blender_uv_v bottom-up!)
    def norm_lm(px, py):
        cx, cy = p2c(px, py)
        return {
            "px": round(cx, 1),
            "py": round(cy, 1),
            "u": round(cx / S, 4),
            "v_img_topdown": round(cy / S, 4),
            "v_uv_bottomup": round(1.0 - cy / S, 4),
        }

    eye_l = norm_lm(519, 476)
    eye_r = norm_lm(664, 479)
    nose_bridge = norm_lm(591.5, 518)
    nose_tip = norm_lm(591.5, 568)
    mouth_c = norm_lm(591.5, 642)
    hairline = norm_lm(591.5, 322)
    bangs_tip = norm_lm(591.5, 360)
    eyebrows = norm_lm(591.5, 445)
    chin = norm_lm(591.5, 732)
    cheek_l = norm_lm(432, 530)
    cheek_r = norm_lm(744, 530)

    # Hair average color (from mid bangs, avoiding sky glare)
    hair_patch = arr[285:345, 520:660]
    hair_hex = rgb_hex(np.median(hair_patch.reshape(-1, 3), axis=0))

    return {
        "skin_hex": rgb_hex(SKIN_BASE_RGB),
        "hair_hex": hair_hex,
        "landmarks": {
            "eye_y": round(0.5 * (eye_l["v_img_topdown"] + eye_r["v_img_topdown"]), 4),
            "eye_v": round(0.5 * (eye_l["v_uv_bottomup"] + eye_r["v_uv_bottomup"]), 4),
            "eyebrow_y": eyebrows["v_img_topdown"],
            "eyebrow_v": eyebrows["v_uv_bottomup"],
            "nose_y": nose_tip["v_img_topdown"],
            "nose_v": nose_tip["v_uv_bottomup"],
            "nose_bridge_y": nose_bridge["v_img_topdown"],
            "nose_bridge_v": nose_bridge["v_uv_bottomup"],
            "mouth_y": mouth_c["v_img_topdown"],
            "mouth_v": mouth_c["v_uv_bottomup"],
            "hairline_y": hairline["v_img_topdown"],
            "hairline_v": hairline["v_uv_bottomup"],
            "bangs_tip_y": bangs_tip["v_img_topdown"],
            "bangs_tip_v": bangs_tip["v_uv_bottomup"],
            "chin_y": chin["v_img_topdown"],
            "chin_v": chin["v_uv_bottomup"],
            "face_width_ratio": round(cheek_r["u"] - cheek_l["u"], 4),
            "left_eye_u": eye_l["u"],
            "right_eye_u": eye_r["u"],
            "face_center_u": 0.5,
            "uv_origin_note": "v_img_topdown is 0 at top edge (PIL/image y); v_uv_bottomup = 1 - v_img_topdown is Blender/glTF UV V where (0.5, 0.5) is centered on nose_bridge.",
            "face_bounds_u": [round(cheek_l["u"], 4), round(cheek_r["u"], 4)],
            "face_bounds_v": [chin["v_uv_bottomup"], hairline["v_uv_bottomup"]],
        },
        "preview_points": [
            ("L_EYE", eye_l), ("R_EYE", eye_r), ("NOSE_BR", nose_bridge),
            ("NOSE", nose_tip), ("MOUTH", mouth_c), ("HAIR", hairline),
            ("BROWS", eyebrows), ("CHIN", chin),
        ],
    }


def draw_halftone_stripe(draw_alpha, mask_arr, xx, yy, angle_deg, period, dot_ratio, offset=0.0):
    """Apply crisp screen-print diamond halftone dot pattern inside mask_arr."""
    ang = math.radians(angle_deg)
    u = xx * math.cos(ang) + yy * math.sin(ang) + offset
    v = -xx * math.sin(ang) + yy * math.cos(ang)
    du = np.abs(((u / period) % 1.0) - 0.5)
    dv = np.abs(((v / period) % 1.0) - 0.5)
    # Diamond/circle mix like vintage screen-print
    dots = (du + dv) < dot_ratio
    return mask_arr & dots


def build_hoodie_textures(photo):
    """Build pale-yellow hoodie_player.png with authentic extracted 'MIRROR' logo
    and street-art print (glass & hand cleanly gone!) plus seamless hoodie_yellow.png."""
    S = 1024
    # Base pale-yellow cotton knit fabric
    base_canvas = make_hoodie_knit_tile(S, HOODIE_BASE_RGB, seed=19)
    hoodie_tile_512 = make_hoodie_knit_tile(512, HOODIE_BASE_RGB, seed=19)
    Image.fromarray(hoodie_tile_512.astype(np.uint8)).save(os.path.join(TEX_DIR, "hoodie_yellow.png"))

    # Work on a transparent graphic overlay layer (RGBA float32) over base knit
    # Map photo chest box (x in [270, 930], y in [700, 1260]) -> canvas interior
    px0, py0, px1, py1 = 270.0, 700.0, 930.0, 1260.0
    pw, ph = px1 - px0, py1 - py0  # 660 x 560
    # Place nicely centered on the hoodie front torso with clean pale-yellow margins for UV stitching
    out_w = 820.0
    out_h = out_w * (ph / pw)  # ~696
    ox0 = (S - out_w) * 0.5  # 102
    oy0 = 155.0

    # Sample photo chest patch cleanly
    chest_crop = photo.crop((int(px0), int(py0), int(px1), int(py1))).resize(
        (int(round(out_w)), int(round(out_h))), Image.Resampling.BICUBIC
    )
    ch_arr = np.array(chest_crop, dtype=np.float32)
    ch_h, ch_w = ch_arr.shape[:2]

    # Estimate flat yellow background color smoothly using per-channel high percentile / wide blur?
    # Better: compute photo chroma distance from local yellow fabric color!
    # In photo, clean pale yellow hoodie is around (208, 180, 112), ratio R:G:B ~ 1.0 : 0.87 : 0.54
    # Normalize each pixel by its local luminance proxy against ideal yellow ratio.
    r, g, b = ch_arr[:, :, 0], ch_arr[:, :, 1], ch_arr[:, :, 2]
    lum = 0.299 * r + 0.587 * g + 0.114 * b

    # Measure how far each pixel deviates from pale-yellow hoodie ink-free cloth
    # 1) Dark black/charcoal ink & drips ("MIRROR", black blocks)
    dark_ink = np.clip((125.0 - lum) / 55.0, 0.0, 1.0)
    # 2) Red/orange halftone rays (R >> G compared to yellow cloth where R-G ~ 28)
    red_ink = np.clip(((r - g) - 42.0) / 34.0, 0.0, 1.0)
    # 3) Teal/blue/slate halftone blocks (B elevated relative to R/G compared to yellow cloth where G-B ~ 68)
    teal_ink = np.clip(((b - r + 28.0) / 48.0), 0.0, 1.0) * np.clip((58.0 - (g - b)) / 42.0, 0.0, 1.0)
    # 4) Vivid golden-orange/amber paint splatter (high R-B saturation + stronger R-G than base yellow)
    gold_ink = np.clip(((r - b) - 102.0) / 34.0, 0.0, 1.0) * np.clip(((r - g) - 34.0) / 28.0, 0.0, 1.0)

    # Combine raw ink alpha
    ink_alpha = np.maximum.reduce([dark_ink, red_ink, teal_ink * 0.96, gold_ink * 0.95])

    # Build strict photo-valid extraction mask (in photo coords mapped to crop pixels)
    # ONLY keep regions with ZERO hand, ZERO glass, ZERO wrist/sleeve, ZERO collar fold, ZERO drawstring!
    gy, gx = np.mgrid[0:ch_h, 0:ch_w].astype(np.float32)
    p_x = px0 + gx * (pw / ch_w)
    p_y = py0 + gy * (ph / ch_h)

    def poly_mask(pts):
        m = Image.new("L", (ch_w, ch_h), 0)
        d = ImageDraw.Draw(m)
        cpts = [((x - px0) * (ch_w / pw), (y - py0) * (ch_h / ph)) for x, y in pts]
        d.polygon(cpts, fill=255)
        return np.array(m.filter(ImageFilter.GaussianBlur(radius=4.5)), dtype=np.float32) / 255.0

    # Valid Region 1: upper-left orange/yellow/blue/black splatters — kept strictly clear of collar shadow crease!
    m_upper_left = poly_mask([
        (308, 760), (398, 768), (438, 822), (446, 895),
        (442, 955), (418, 1002), (392, 1042), (358, 1045),
        (332, 1018), (318, 945), (308, 845),
    ])
    # Valid Region 2: center-right actual "MIRROR" dripping logo + red halftone diagonals + upper teal streaks!
    # Tightly hugs left of "M" so zero curved collar seam line leaks in!
    m_mirror = poly_mask([
        (712, 764), (808, 748), (924, 795), (922, 908),
        (892, 942), (868, 926), (656, 924), (638, 900),
        (666, 845), (682, 800),
    ])
    valid_mask = np.clip(np.maximum(m_upper_left, m_mirror), 0.0, 1.0)
    # Also softly remove subtle yellow fabric fold darkening inside valid region using luminance gate on dark_ink
    # Only keep strong crisp ink dots/strokes
    extracted_alpha = np.clip((ink_alpha - 0.16) / 0.42, 0.0, 1.0) * valid_mask

    # Crisp up extracted ink colors (remove yellow cast from dark charcoal & boost vibrancy slightly)
    ext_rgb = ch_arr.copy()
    # Push dark ink ("MIRROR") toward crisp deep screen-print charcoal-black #171614
    black_w = np.clip((105.0 - lum) / 55.0, 0.0, 1.0)[:, :, None]
    ext_rgb = ext_rgb * (1.0 - 0.85 * black_w) + np.array([22.0, 21.0, 19.0])[None, None, :] * (0.85 * black_w)
    # Boost red/orange & teal screen-print inks slightly so print pops vibrantly on pale yellow
    red_w = red_ink[:, :, None]
    ext_rgb = ext_rgb * (1.0 - 0.45 * red_w) + np.array([202.0, 74.0, 38.0])[None, None, :] * (0.45 * red_w)
    teal_w = teal_ink[:, :, None]
    ext_rgb = ext_rgb * (1.0 - 0.55 * teal_w) + np.array([48.0, 114.0, 146.0])[None, None, :] * (0.55 * teal_w)
    gold_w = gold_ink[:, :, None]
    ext_rgb = ext_rgb * (1.0 - 0.50 * gold_w) + np.array([232.0, 166.0, 28.0])[None, None, :] * (0.50 * gold_w)

    # Now build the FULL RECONSTRUCTED LOWER STREET-ART GRAPHIC layer on a 1024x1024 RGBA image
    # matching the exact colors, halftone rays, splatters, and distressed urban style below the extracted upper half!
    art_rgb = np.zeros((S, S, 3), dtype=np.float32)
    art_a = np.zeros((S, S), dtype=np.float32)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)

    def c_pt(px, py):
        return (
            ox0 + (px - px0) * (out_w / pw),
            oy0 + (py - py0) * (out_h / ph),
        )

    def paint_layer(mask_bool_or_float, color_rgb, alpha_mul=1.0, halftone=None, distress=0.0):
        nonlocal art_rgb, art_a
        m = mask_bool_or_float.astype(np.float32) if mask_bool_or_float.dtype == bool else mask_bool_or_float.copy()
        if halftone is not None:
            ang, per, ratio, off = halftone
            ht = draw_halftone_stripe(None, m > 0.05, xx, yy, ang, per, ratio, off).astype(np.float32)
            m = m * ht
        if distress > 0:
            gr = periodic_fbm(S, S, octaves=(12, 24, 48, 96), seed=int(sum(color_rgb) + distress * 100))
            m = m * np.clip(1.0 - distress * np.clip((gr - 0.55) * 2.2, 0.0, 1.0), 0.0, 1.0)
        a = np.clip(m * alpha_mul, 0.0, 1.0)
        col = np.array(color_rgb, dtype=np.float32)[None, None, :]
        # Alpha-over blend onto art layer
        out_a = a + art_a * (1.0 - a)
        safe = np.maximum(out_a, 1e-6)
        art_rgb = (col * a[:, :, None] + art_rgb * (art_a * (1.0 - a))[:, :, None]) / safe[:, :, None]
        art_a = out_a

    def poly_canvas(pts, blur=0.0):
        m = Image.new("L", (S, S), 0)
        d = ImageDraw.Draw(m)
        d.polygon([c_pt(x, y) for x, y in pts], fill=255)
        if blur > 0:
            m = m.filter(ImageFilter.GaussianBlur(blur))
        return np.array(m, dtype=np.float32) / 255.0

    # Seeded deterministic grunge street-art strokes continuing seamlessly from photo's real print!
    rng = np.random.default_rng(2026)

    # Organic splatter mask helper (irregular jagged spray/brush shapes instead of round polka dots)
    def splatter_canvas(centers_and_radii, n_spikes=7, blur=0.5):
        m = Image.new("L", (S, S), 0)
        d = ImageDraw.Draw(m)
        for px, py, rad, aspect, ang in centers_and_radii:
            cx, cy = c_pt(px, py)
            pts = []
            for k in range(n_spikes * 2):
                theta = ang + (k / (n_spikes * 2)) * 2.0 * math.pi
                rr = rad * (rng.uniform(0.45, 1.25) if k % 2 == 0 else rng.uniform(0.18, 0.55))
                pts.append((cx + math.cos(theta) * rr, cy + math.sin(theta) * rr * aspect))
            d.polygon(pts, fill=255)
        if blur > 0:
            m = m.filter(ImageFilter.GaussianBlur(blur))
        return np.array(m, dtype=np.float32) / 255.0

    # 1) Diagonal coral-red / brick-orange halftone rays sweeping down-left from behind "MIRROR"
    red_rays = [
        [(642, 875), (674, 865), (538, 1175), (496, 1192)],
        [(696, 895), (736, 886), (626, 1192), (584, 1208)],
        [(772, 892), (814, 882), (738, 1178), (696, 1194)],
        [(840, 890), (882, 886), (848, 1126), (806, 1146)],
        [(892, 912), (924, 888), (898, 1028), (874, 1046)],
        # Leftward bridging red grunge shards matching real photo strokes
        [(468, 860), (508, 845), (420, 1098), (378, 1114)],
        [(544, 868), (588, 852), (482, 1164), (438, 1178)],
        [(588, 892), (626, 878), (558, 1072), (522, 1086)],
    ]
    for i, rpoly in enumerate(red_rays):
        paint_layer(poly_canvas(rpoly, blur=0.6), (194, 72, 38), alpha_mul=0.90,
                    halftone=(32, 7.5, 0.56, i * 1.9), distress=0.52)

    # 2) Golden-amber & mustard jagged paint streaks extending down the left & weaving through center
    gold_blocks = [
        [(360, 918), (434, 896), (476, 1048), (416, 1142), (350, 1068)],
        [(396, 976), (474, 946), (522, 1146), (464, 1202), (384, 1112)],
        [(456, 886), (518, 868), (556, 1048), (482, 1074)],
        [(518, 932), (582, 910), (566, 1064), (504, 1078)],
        [(622, 934), (682, 912), (664, 1042), (602, 1054)],
        [(746, 956), (808, 936), (796, 1088), (722, 1118)],
    ]
    for gb in gold_blocks:
        paint_layer(poly_canvas(gb, blur=0.8), (228, 162, 30), alpha_mul=0.88, distress=0.64)

    # Dynamic jagged golden ink flicks / paint drips
    drip_img = Image.new("L", (S, S), 0)
    dd = ImageDraw.Draw(drip_img)
    for _ in range(56):
        px = rng.uniform(345, 625)
        py = rng.uniform(860, 1175)
        cx, cy = c_pt(px, py)
        rx = rng.uniform(1.8, 9.5)
        ry = rng.uniform(12.0, 56.0)
        ang = rng.uniform(-0.38, 0.25)
        pts = [
            (cx - rx, cy), (cx, cy - ry * 0.72), (cx + rx, cy),
            (cx + rx * 0.25 + ang * 26, cy + ry), (cx - rx * 0.25 + ang * 26, cy + ry),
        ]
        dd.polygon(pts, fill=255)
    paint_layer(np.array(drip_img, dtype=np.float32) / 255.0, (232, 170, 32), alpha_mul=0.88, distress=0.45)

    # 3) Muted steel-teal / denim-blue distressed halftone shards (like real patches under "MIRROR"!)
    teal_blocks = [
        [(430, 924), (546, 878), (582, 1018), (464, 1084)],
        [(548, 882), (668, 868), (702, 1012), (568, 1054)],
        [(652, 902), (788, 892), (818, 1010), (682, 1034)],
        [(464, 1034), (648, 1002), (688, 1172), (496, 1196)],
        [(648, 1020), (826, 996), (836, 1146), (668, 1176)],
        [(392, 1088), (508, 1056), (526, 1188), (400, 1204)],
    ]
    for i, tb in enumerate(teal_blocks):
        paint_layer(poly_canvas(tb, blur=0.8), (50, 112, 142), alpha_mul=0.90,
                    halftone=(-28, 7.2, 0.58, i * 1.5), distress=0.58)

    # 4) Jagged torn-edge charcoal/black street-art graphic silhouette (replaces smooth belly!)
    black_shards = [
        [(388, 1094), (424, 962), (462, 1014), (508, 892), (544, 968),
         (592, 896), (626, 964), (684, 906), (722, 976), (782, 920),
         (846, 1002), (818, 1076), (854, 1118), (766, 1144), (732, 1194),
         (674, 1138), (618, 1204), (558, 1142), (496, 1206), (446, 1152), (398, 1178)],
        [(486, 868), (534, 858), (504, 1030), (464, 1012)],
        [(568, 862), (612, 850), (598, 1022), (552, 1018)],
        [(652, 890), (694, 878), (686, 1016), (642, 1006)],
        [(744, 916), (786, 900), (776, 1014), (734, 1004)],
    ]
    for bm in black_shards:
        paint_layer(poly_canvas(bm, blur=0.5), (26, 28, 30), alpha_mul=0.92, distress=0.68)

    # Distressed pale-yellow screen-print torn negative-space scratches cutting through the black mass
    scratch_img = Image.new("L", (S, S), 0)
    sd = ImageDraw.Draw(scratch_img)
    for _ in range(44):
        cx, cy = c_pt(rng.uniform(410, 820), rng.uniform(910, 1185))
        ang = rng.uniform(-1.3, 1.3)
        ln = rng.uniform(28, 115)
        w_s = int(rng.uniform(2, 9))
        sd.line([(cx - math.cos(ang) * ln * 0.5, cy - math.sin(ang) * ln * 0.5),
                 (cx + math.cos(ang) * ln * 0.5, cy + math.sin(ang) * ln * 0.5)], fill=255, width=w_s)
    # Paint negative-space torn scratches back in pale hoodie yellow
    sc_arr = (np.array(scratch_img.filter(ImageFilter.GaussianBlur(0.4)), dtype=np.float32) / 255.0)
    art_a = art_a * (1.0 - 0.85 * sc_arr)

    # Crisp angular black paint drips & fine spray streaks (no thick blocky bars!)
    bk_img = Image.new("L", (S, S), 0)
    bd = ImageDraw.Draw(bk_img)
    for _ in range(95):
        px = rng.uniform(365, 865)
        py = rng.uniform(860, 1185)
        cx, cy = c_pt(px, py)
        w_s = max(1, int(rng.uniform(1.5, 6.5)))
        h_s = rng.uniform(18, 92)
        ang = rng.uniform(-1.45, 1.45)
        dx, dy = math.cos(ang) * h_s, math.sin(ang) * h_s
        bd.line([(cx - dx * 0.5, cy - dy * 0.5), (cx + dx * 0.5, cy + dy * 0.5)], fill=255, width=w_s)
    # Vertical authentic ink drips along lower edge
    for _ in range(48):
        px = rng.uniform(395, 830)
        py = rng.uniform(1065, 1188)
        cx, cy = c_pt(px, py)
        dw = rng.uniform(1.0, 3.2)
        bd.rectangle([cx - dw, cy, cx + dw, cy + rng.uniform(14, 58)], fill=255)
    paint_layer(np.array(bk_img, dtype=np.float32) / 255.0, (22, 22, 24), alpha_mul=0.90, distress=0.45)

    # 5) Fine organic paint splatters (small jagged flecks, NOT large clean polka dots!)
    spl_y = [(rng.uniform(385, 835), rng.uniform(895, 1185), rng.uniform(2.5, 9.5), rng.uniform(0.7, 1.6), rng.uniform(0, 3.14)) for _ in range(42)]
    spl_t = [(rng.uniform(435, 855), rng.uniform(885, 1175), rng.uniform(2.0, 8.5), rng.uniform(0.7, 1.5), rng.uniform(0, 3.14)) for _ in range(36)]
    spl_r = [(rng.uniform(440, 865), rng.uniform(890, 1160), rng.uniform(2.0, 7.5), rng.uniform(0.7, 1.6), rng.uniform(0, 3.14)) for _ in range(30)]
    paint_layer(splatter_canvas(spl_y), (232, 176, 44), alpha_mul=0.88)
    paint_layer(splatter_canvas(spl_t), (56, 128, 160), alpha_mul=0.85)
    paint_layer(splatter_canvas(spl_r), (198, 72, 38), alpha_mul=0.85)

    # Distressed pale-yellow screen-print crackle knockouts over reconstructed half so it looks authentically worn!
    crackle = periodic_fbm(S, S, octaves=(16, 32, 64, 128), weights=(0.35, 0.3, 0.2, 0.15), seed=909)
    wear = np.clip((crackle - 0.55) * 2.2, 0.0, 1.0) * 0.68
    art_a = art_a * (1.0 - wear)

    # Organic jagged upper contour mask (NO straight horizontal cut line!)
    upper_poly = poly_canvas([
        (332, 920), (390, 895), (432, 855), (465, 875), (496, 845),
        (536, 876), (575, 842), (618, 882), (660, 875), (712, 888),
        (782, 882), (855, 888), (924, 880), (924, 1245), (332, 1245),
    ], blur=14.0)
    bot_bound = c_pt(0, 1190)[1]
    bot_fade = np.clip((bot_bound + 35.0 - yy) / 52.0, 0.0, 1.0)
    left_fade = np.clip((xx - 120.0) / 55.0, 0.0, 1.0)
    right_fade = np.clip((S - 120.0 - xx) / 55.0, 0.0, 1.0)
    art_a *= upper_poly * bot_fade * left_fade * right_fade

    # Stamp the reconstructed art layer onto base cotton knit
    comp = art_rgb * art_a[:, :, None] + base_canvas * (1.0 - art_a[:, :, None])

    # Stamp the REAL photo-extracted upper graphic + crisp "MIRROR" dripping logo directly on top!
    ix0, iy0 = int(round(ox0)), int(round(oy0))
    ix1, iy1 = ix0 + ch_w, iy0 + ch_h
    ea = extracted_alpha[:, :, None]
    comp[iy0:iy1, ix0:ix1] = ext_rgb * ea + comp[iy0:iy1, ix0:ix1] * (1.0 - ea)

    # Subtle fabric weave show-through over print inks (~12%) so it feels genuinely screen-printed onto cotton!
    weave_delta = base_canvas - HOODIE_BASE_RGB[None, None, :]
    comp = np.clip(comp + weave_delta * 0.35, 0, 255)

    # Guarantee 100% pure seamless cotton knit around all 4 outer borders for zero UV stitching seams
    edge_d = np.minimum.reduce([xx, S - 1 - xx, yy, S - 1 - yy])
    border_blend = np.clip((edge_d - 20.0) / 48.0, 0.0, 1.0)[:, :, None]
    comp = comp * border_blend + base_canvas * (1.0 - border_blend)

    # Save 1024x1024 front texture
    Image.fromarray(np.clip(comp, 0, 255).astype(np.uint8)).save(os.path.join(TEX_DIR, "hoodie_player.png"))
    return rgb_hex(HOODIE_BASE_RGB)


def build_denim():
    S = 512
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    # Classic 3/1 diagonal denim twill weave
    twill = np.sin(2.0 * np.pi * (xx * 96.0 + yy * 96.0) / S)
    warp = np.sin(2.0 * np.pi * xx * 128.0 / S) * 0.6
    wear = periodic_fbm(S, S, octaves=(4, 8, 16, 32), seed=51, stretch_y=0.6) * 5.2
    slub = periodic_fbm(S, S, octaves=(12, 24, 48), seed=61, stretch_y=3.5) * 3.0
    rng = np.random.default_rng(71)
    grain = rng.standard_normal((S, S)).astype(np.float32) * 1.8
    d = twill * 4.5 + warp * 2.2 + wear + slub + grain
    # Dark charcoal-indigo denim
    rgb = np.zeros((S, S, 3), dtype=np.float32)
    rgb[:, :, 0] = 36.0 + d * 0.85
    rgb[:, :, 1] = 43.0 + d * 0.92
    rgb[:, :, 2] = 56.0 + d * 1.12
    Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).save(os.path.join(TEX_DIR, "denim_dark.png"))
    return mean_hex(os.path.join(TEX_DIR, "denim_dark.png"))


def build_coaster():
    S = 512
    img = Image.new("RGB", (S, S), (16, 16, 16))
    draw = ImageDraw.Draw(img)
    cx, cy = S // 2, S // 2
    # Subtle matte pulpboard grain backdrop
    arr = np.array(img, dtype=np.float32)
    n = periodic_fbm(S, S, octaves=(8, 16, 32, 64), seed=101) * 3.0
    arr = np.clip(arr + n[:, :, None] + 3.0, 0, 255)
    img = Image.fromarray(arr.astype(np.uint8))
    draw = ImageDraw.Draw(img)

    # Outer coaster circle bevel + inner subtle ring
    draw.ellipse([10, 10, S - 10, S - 10], fill=(17, 17, 16), outline=(58, 56, 52), width=6)
    draw.ellipse([26, 26, S - 26, S - 26], outline=(92, 90, 84), width=3)
    draw.ellipse([38, 38, S - 38, S - 38], outline=(48, 47, 44), width=2)

    # Subtle decorative top/bottom barley dashes
    draw.line([(165, 104), (347, 104)], fill=(195, 190, 176), width=3)
    draw.line([(165, 408), (347, 408)], fill=(195, 190, 176), width=3)
    draw.text((cx, 82), "★  КРАФТ  •  CRAFT  ★", fill=(205, 196, 168),
              font=ImageFont.truetype(FONT_COND_BOLD, 22), anchor="mm")

    # Main bold Cyrillic matching reference photo's coaster!
    f_big = ImageFont.truetype(FONT_COND_XBOLD, 108)
    f_sub = ImageFont.truetype(FONT_COND_BOLD, 25)
    draw.text((cx, 185), "ПИНТА", fill=(246, 244, 236), font=f_big, anchor="mm")
    draw.text((cx, 286), "ТЕМНОЕ", fill=(246, 244, 236), font=f_big, anchor="mm")
    draw.text((cx, 358), "АЛКОГОЛЬ 4,4% ОБ.", fill=(224, 220, 206), font=f_sub, anchor="mm")
    draw.text((cx, 386), "ЭНС 13%", fill=(196, 192, 178), font=ImageFont.truetype(FONT_COND_BOLD, 22), anchor="mm")
    draw.text((cx, 434), "СВАРЕНО ДЛЯ ДРУЗЕЙ", fill=(176, 168, 146),
              font=ImageFont.truetype(FONT_COND_BOLD, 19), anchor="mm")

    # Slight pulpboard print wear noise
    out = np.array(img, dtype=np.float32)
    rng = np.random.default_rng(102)
    speck = rng.standard_normal((S, S)).astype(np.float32) * 3.5
    out = np.clip(out + speck[:, :, None], 0, 255).astype(np.uint8)
    Image.fromarray(out).save(os.path.join(TEX_DIR, "coaster_pinta.png"))


def build_menu_board():
    W, H = 1024, 640
    # Dark slate chalkboard with dusty erased-chalk variation
    dust = periodic_fbm(H, W, octaves=(3, 6, 12, 24), weights=(0.45, 0.25, 0.2, 0.1), seed=202)
    rng = np.random.default_rng(203)
    grain = rng.standard_normal((H, W)).astype(np.float32) * 2.5
    base = np.zeros((H, W, 3), dtype=np.float32)
    base[:, :, 0] = 26.0 + dust * 6.0 + grain
    base[:, :, 1] = 30.0 + dust * 6.2 + grain
    base[:, :, 2] = 33.0 + dust * 6.5 + grain
    img = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8))
    draw = ImageDraw.Draw(img)

    # Outer dark walnut border bevel + inner chalk double-frame
    draw.rectangle([0, 0, W - 1, H - 1], outline=(78, 48, 28), width=18)
    draw.rectangle([18, 18, W - 19, H - 19], outline=(48, 30, 18), width=4)
    draw.rectangle([38, 38, W - 39, H - 39], outline=(206, 198, 174), width=3)
    draw.rectangle([48, 48, W - 49, H - 49], outline=(112, 114, 108), width=2)

    # Corner ornaments
    for cx, cy in [(52, 52), (W - 52, 52), (52, H - 52), (W - 52, H - 52)]:
        draw.ellipse([cx - 8, cy - 8, cx + 8, cy + 8], fill=(224, 184, 96))

    # Header
    f_title = ImageFont.truetype(FONT_COND_XBOLD, 62)
    f_sub = ImageFont.truetype(FONT_COND_BOLD, 22)
    draw.text((W // 2, 86), "ПИНТА БАР", fill=(246, 206, 112), font=f_title, anchor="mm")
    draw.text((W // 2, 126), "CRAFT DRAFT  •  TAP LIST  •  НА КРАНАХ", fill=(168, 212, 210), font=f_sub, anchor="mm")
    draw.line([(96, 148), (W - 96, 148)], fill=(214, 186, 122), width=3)

    # Menu items (exact strings requested)
    items = [
        ("ПИНТА ТЁМНОЕ", "$6", (248, 214, 132), "DARK STOUT • 4.4%"),
        ("AMBER ALE", "$7", (240, 238, 228), "MALTY & CRISP • 5.6%"),
        ("HAZY WHEAT", "$7", (240, 238, 228), "CITRUS UNFILTERED • 5.1%"),
        ("GOLDEN LAGER", "$5", (240, 238, 228), "CLEAN & LIGHT • 4.7%"),
        ("TASTING FLIGHT (4)", "$16", (166, 224, 218), "4 × 150ML POURS + COASTER"),
        ("WATER & PRETZELS", "$3", (218, 222, 218), "SOBERING PUB CLASSIC"),
    ]
    f_item = ImageFont.truetype(FONT_COND_XBOLD, 39)
    f_price = ImageFont.truetype(FONT_COND_XBOLD, 41)
    f_desc = ImageFont.truetype(FONT_SANS_BOLD, 15)

    y = 188
    for idx, (label, price, col, sub) in enumerate(items):
        if idx == 0:
            draw.rounded_rectangle([84, y - 26, W - 84, y + 29], radius=8, fill=(56, 46, 30), outline=(228, 178, 78), width=2)
        draw.text((104, y - 6), label, fill=col, font=f_item, anchor="lm")
        draw.text((106, y + 17), sub, fill=(166, 174, 172), font=f_desc, anchor="lm")
        # Leader dots
        tw = draw.textlength(label, font=f_item)
        pw = draw.textlength(price, font=f_price)
        dot_x = 122 + int(tw)
        end_x = W - 120 - int(pw)
        for dx in range(dot_x, end_x, 16):
            draw.ellipse([dx, y - 2, dx + 4, y + 2], fill=(104, 108, 108))
        draw.text((W - 104, y), price, fill=(246, 206, 112), font=f_price, anchor="rm")
        y += 59

    # Footer cleanly positioned inside inner chalk border (H-49 = 591)
    draw.line([(96, 532), (W - 96, 532)], fill=(120, 122, 118), width=2)
    draw.text((W // 2, 560), "CHEERS  •  НА ЗДОРОВЬЕ  •  ASK VIKTOR FOR A FLIGHT",
              fill=(218, 214, 198), font=ImageFont.truetype(FONT_COND_BOLD, 22), anchor="mm")

    # Gentle chalk dust grain finish
    arr = np.array(img, dtype=np.float32)
    arr = np.clip(arr + rng.standard_normal((H, W, 1)).astype(np.float32) * 1.8, 0, 255).astype(np.uint8)
    Image.fromarray(arr).save(os.path.join(TEX_DIR, "menu_board.png"))


def build_tv_screen():
    W, H = 640, 360
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    # Cool cyan-blue TV studio backdrop inspired by reference photo's TV on the brick pillar
    grad = np.zeros((H, W, 3), dtype=np.float32)
    t = yy / H
    grad[:, :, 0] = 16.0 + 34.0 * (1.0 - t)
    grad[:, :, 1] = 88.0 + 72.0 * (1.0 - np.abs(t - 0.35))
    grad[:, :, 2] = 164.0 + 68.0 * (1.0 - t * 0.5)
    # Studio window glow center
    glow = np.exp(-(((xx - W * 0.45) / 210.0) ** 2 + ((yy - H * 0.36) / 145.0) ** 2))
    grad += glow[:, :, None] * np.array([62.0, 96.0, 82.0])
    img = Image.fromarray(np.clip(grad, 0, 255).astype(np.uint8))
    draw = ImageDraw.Draw(img)

    # Studio window mullions / illuminated blue grid panels behind anchor
    for gx in range(30, 260, 38):
        draw.rectangle([gx, 48, gx + 28, 256], fill=(108, 212, 248), outline=(22, 68, 128), width=3)
    for gy in range(88, 256, 46):
        draw.line([(20, gy), (266, gy)], fill=(22, 68, 128), width=4)
    # Right studio glass & blurred broadcast screen panels
    draw.rectangle([380, 44, 608, 248], fill=(14, 52, 98), outline=(66, 152, 212), width=3)
    for gx in range(394, 598, 42):
        draw.line([(gx, 48), (gx, 246)], fill=(38, 118, 184), width=2)
    # Tiny sports bar chart / pitch graphic on side screen
    draw.rounded_rectangle([422, 84, 568, 198], radius=6, fill=(18, 92, 72), outline=(146, 232, 212), width=2)
    draw.ellipse([475, 121, 515, 161], outline=(230, 250, 245), width=2)
    draw.line([(495, 86), (495, 196)], fill=(230, 250, 245), width=2)

    # Anchor silhouette (dark suit, crisp white shirt, red tie — just like the photo's TV!)
    # Shoulders / blazer
    draw.polygon([(210, 286), (235, 192), (288, 166), (344, 166), (392, 196), (414, 286)], fill=(18, 24, 38))
    # White shirt V + red tie
    draw.polygon([(292, 166), (338, 166), (315, 248)], fill=(242, 246, 252))
    draw.polygon([(310, 174), (320, 174), (324, 224), (315, 244), (306, 224)], fill=(214, 36, 44))
    # Lapel highlights & pocket square
    draw.line([(292, 168), (274, 224), (315, 252)], fill=(48, 62, 88), width=4)
    draw.line([(338, 168), (356, 224), (315, 252)], fill=(48, 62, 88), width=4)
    draw.polygon([(356, 218), (376, 218), (373, 228), (359, 228)], fill=(232, 152, 68))
    # Head & neck with sleek stylized broadcast lighting (less cartoon-emoji!)
    draw.rectangle([301, 146, 329, 174], fill=(214, 164, 138))
    draw.polygon([(286, 112), (288, 92), (315, 78), (342, 92), (344, 112), (336, 148), (315, 160), (294, 148)], fill=(232, 184, 158))
    draw.pieslice([282, 74, 348, 116], 180, 360, fill=(52, 38, 30))
    # Subtle stylized brows, eyes, nose shadow, calm broadcast expression
    draw.line([(295, 108), (309, 110)], fill=(66, 48, 38), width=3)
    draw.line([(321, 110), (335, 108)], fill=(66, 48, 38), width=3)
    draw.ellipse([299, 114, 306, 119], fill=(42, 54, 68))
    draw.ellipse([324, 114, 331, 119], fill=(42, 54, 68))
    draw.line([(315, 116), (313, 132), (318, 133)], fill=(186, 132, 110), width=2)
    draw.line([(306, 142), (324, 142)], fill=(166, 98, 90), width=2)

    # Top-right live channel bug (draw circle dot explicitly so no glyph box!)
    draw.rounded_rectangle([518, 22, 616, 54], radius=6, fill=(212, 34, 42))
    draw.ellipse([532, 32, 544, 44], fill=(255, 255, 255))
    draw.text((578, 38), "LIVE", fill=(255, 255, 255), font=ImageFont.truetype(FONT_SANS_BLACK, 18), anchor="mm")
    # Lower-third broadcast banner (red/white/blue band inspired by reference TV!)
    draw.rectangle([0, 282, W, 322], fill=(242, 246, 252))
    draw.rectangle([0, 282, 126, 322], fill=(210, 32, 42))
    draw.rectangle([0, 322, W, 360], fill=(16, 28, 56))
    draw.rectangle([500, 282, W, 322], fill=(210, 32, 42))
    draw.text((63, 302), "ПИНТА TV", fill=(255, 255, 255), font=ImageFont.truetype(FONT_COND_XBOLD, 24), anchor="mm")
    draw.text((146, 302), "DERBY NIGHT  2 – 1  •  LIVE", fill=(18, 30, 58), font=ImageFont.truetype(FONT_COND_XBOLD, 24), anchor="lm")
    draw.text((570, 302), "20:45", fill=(255, 255, 255), font=ImageFont.truetype(FONT_COND_XBOLD, 26), anchor="mm")
    draw.text((W // 2, 341), "SPECIAL: ПИНТА ТЁМНОЕ $6  •  FLIGHT (4) $16  •  HAPPY HOUR NOW",
              fill=(232, 238, 248), font=ImageFont.truetype(FONT_COND_BOLD, 19), anchor="mm")

    # Subtle LCD scanlines & mild corner vignette
    arr = np.array(img, dtype=np.float32)
    scan = 0.94 + 0.06 * ((yy % 2.0) < 1.0)
    vig = 1.0 - 0.24 * (((xx - W * 0.5) / (W * 0.58)) ** 2 + ((yy - H * 0.5) / (H * 0.58)) ** 2)
    arr = np.clip(arr * scan[:, :, None] * np.clip(vig, 0.65, 1.0)[:, :, None], 0, 255).astype(np.uint8)
    Image.fromarray(arr).save(os.path.join(TEX_DIR, "tv_screen.png"))


def build_neon_pinta():
    W, H = 1024, 384
    # Very dark slate brick backing
    bg = np.zeros((H, W, 3), dtype=np.float32)
    n = periodic_fbm(H, W, octaves=(6, 12, 24), seed=303) * 4.0
    bg[:, :, 0] = 14.0 + n
    bg[:, :, 1] = 16.0 + n
    bg[:, :, 2] = 22.0 + n * 1.1
    # Subtle brick grid lines in background
    for y in range(0, H, 48):
        bg[max(0, y - 2):y + 2, :] *= 0.6
        offset = 0 if (y // 48) % 2 == 0 else 64
        for x in range(offset, W, 128):
            bg[y:min(H, y + 48), max(0, x - 2):x + 2] *= 0.6

    def neon_layer(draw_fn, color_rgb, core_rgb=(255, 252, 240)):
        mask = Image.new("L", (W, H), 0)
        d = ImageDraw.Draw(mask)
        draw_fn(d)
        wide = np.array(mask.filter(ImageFilter.GaussianBlur(34)), dtype=np.float32) / 255.0
        mid = np.array(mask.filter(ImageFilter.GaussianBlur(13)), dtype=np.float32) / 255.0
        tight = np.array(mask.filter(ImageFilter.GaussianBlur(4.2)), dtype=np.float32) / 255.0
        core = np.array(mask.filter(ImageFilter.GaussianBlur(1.0)), dtype=np.float32) / 255.0
        col = np.array(color_rgb, dtype=np.float32)[None, None, :]
        ccol = np.array(core_rgb, dtype=np.float32)[None, None, :]
        return col * (wide[:, :, None] * 0.85 + mid[:, :, None] * 1.15 + tight[:, :, None] * 0.95) + ccol * (core[:, :, None] * 0.92)

    # Crisp glowing glass neon tubes (outlined/regular weight so every letter breathes cleanly!)
    f_neon = ImageFont.truetype("/usr/share/fonts/TTF/OpenSans-CondensedRegular.ttf", 156)
    f_neon_bar = ImageFont.truetype("/usr/share/fonts/TTF/OpenSans-CondensedRegular.ttf", 156)

    def draw_spaced_text(d, cx, cy, text, font, tracking=14):
        widths = [d.textlength(ch, font=font) for ch in text]
        total = sum(widths) + tracking * (len(text) - 1)
        x = cx - total * 0.5
        for ch, w_c in zip(text, widths):
            # True glowing glass-tube stroke thickness
            d.text((x + w_c * 0.5, cy), ch, fill=255, font=font, anchor="mm", stroke_width=3, stroke_fill=255)
            x += w_c + tracking

    # Amber outer frame & "ПИНТА"
    amber_glow = neon_layer(
        lambda d: (
            d.rounded_rectangle([32, 34, W - 32, H - 34], radius=34, outline=255, width=9),
            draw_spaced_text(d, 342, H // 2 + 4, "ПИНТА", f_neon, tracking=18),
        ),
        color_rgb=(255, 148, 30),
        core_rgb=(255, 244, 212),
    )
    # Teal accent inner line & "BAR"
    teal_glow = neon_layer(
        lambda d: (
            d.rounded_rectangle([54, 56, W - 54, H - 56], radius=24, outline=255, width=4),
            draw_spaced_text(d, 792, H // 2 + 4, "BAR", f_neon_bar, tracking=20),
            d.line([(610, 108), (610, H - 108)], fill=255, width=6),
        ),
        color_rgb=(28, 224, 216),
        core_rgb=(220, 255, 252),
    )
    out = np.clip(bg + amber_glow + teal_glow, 0, 255).astype(np.uint8)
    Image.fromarray(out).save(os.path.join(TEX_DIR, "neon_pinta.png"))


def build_wood_panel():
    S = 512
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    slats = 8
    slat_w = S / slats
    slat_idx = np.floor(xx / slat_w).astype(np.int32)
    local_x = (xx % slat_w) / slat_w

    # Vertical wood grain + subtle wavy growth rings
    rng = np.random.default_rng(401)
    slat_tint = rng.uniform(-10.0, 10.0, slats)
    slat_off = rng.uniform(0.0, 50.0, slats)
    grain_n = periodic_fbm(S, S, octaves=(4, 8, 16, 32, 64), seed=402, stretch_x=5.0, stretch_y=0.7)
    fine_n = periodic_fbm(S, S, octaves=(16, 32, 64), seed=403, stretch_x=10.0, stretch_y=0.4)
    rings = np.sin((local_x * 9.0 + slat_off[slat_idx] + grain_n * 1.4) * 2.0 * np.pi) * 0.5 + 0.5
    grain = rings * 14.0 + grain_n * 6.0 + fine_n * 4.0 + slat_tint[slat_idx]

    # Tongue-and-groove vertical bevel groove between slats
    edge_l = np.clip(local_x / 0.08, 0.0, 1.0)
    edge_r = np.clip((1.0 - local_x) / 0.08, 0.0, 1.0)
    groove = np.minimum(edge_l, edge_r)
    shade = 0.28 + 0.72 * (groove ** 0.55)
    # Slight highlight lip next to groove
    lip = np.exp(-((local_x - 0.10) / 0.035) ** 2) * 0.12
    shade = shade + lip

    # Warm rich dark walnut wainscoting (bright enough to read richly in pub WebGL lighting)
    rgb = np.zeros((S, S, 3), dtype=np.float32)
    rgb[:, :, 0] = (92.0 + grain * 1.15) * shade
    rgb[:, :, 1] = (54.0 + grain * 0.76) * shade
    rgb[:, :, 2] = (28.0 + grain * 0.44) * shade
    path = os.path.join(TEX_DIR, "wood_panel.png")
    Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).save(path)
    return mean_hex(path)


def build_wood_floor():
    S = 1024
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    rows = 8
    row_h = S / rows
    row_idx = np.floor(yy / row_h).astype(np.int32)
    local_y = (yy % row_h) / row_h
    rng = np.random.default_rng(501)
    # Staggered vertical joints across planks
    offsets = np.array([0, 380, 160, 560, 260, 680, 90, 460], dtype=np.float32)
    plank_w = S / 2.0
    shifted_x = (xx + offsets[row_idx]) % S
    col_idx = np.floor(shifted_x / plank_w).astype(np.int32)
    local_x = (shifted_x % plank_w) / plank_w
    plank_id = row_idx * 2 + col_idx
    plank_tint = rng.uniform(-14.0, 14.0, rows * 2)
    plank_shift = rng.uniform(0, 20, rows * 2)

    g1 = periodic_fbm(S, S, octaves=(4, 8, 16, 32, 64), seed=502, stretch_x=0.6, stretch_y=5.5)
    g2 = periodic_fbm(S, S, octaves=(12, 24, 48), seed=503, stretch_x=0.4, stretch_y=12.0)
    rings = np.sin((local_y * 7.5 + plank_shift[plank_id] + g1 * 1.1) * 2.0 * np.pi) * 0.5 + 0.5
    grain = rings * 16.0 + g1 * 7.5 + g2 * 4.5 + plank_tint[plank_id]

    seam_y = np.minimum(np.clip(local_y / 0.035, 0.0, 1.0), np.clip((1.0 - local_y) / 0.035, 0.0, 1.0))
    seam_x = np.minimum(np.clip(local_x / 0.012, 0.0, 1.0), np.clip((1.0 - local_x) / 0.012, 0.0, 1.0))
    shade = 0.24 + 0.76 * (np.minimum(seam_y, seam_x) ** 0.5)

    rgb = np.zeros((S, S, 3), dtype=np.float32)
    rgb[:, :, 0] = (78.0 + grain * 1.05) * shade
    rgb[:, :, 1] = (49.0 + grain * 0.72) * shade
    rgb[:, :, 2] = (30.0 + grain * 0.45) * shade
    path = os.path.join(TEX_DIR, "wood_floor.png")
    Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).save(path)
    return mean_hex(path)


def build_bar_top():
    S = 1024
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    g1 = periodic_fbm(S, S, octaves=(3, 6, 12, 24, 48), seed=601, stretch_x=0.5, stretch_y=3.5)
    g2 = periodic_fbm(S, S, octaves=(8, 16, 32, 64), seed=602, stretch_x=0.4, stretch_y=9.0)
    veins = np.sin((yy / S * 14.0 + g1 * 1.45) * 2.0 * np.pi) * 0.5 + 0.5
    fine = g2 * 5.0
    polish = periodic_fbm(S, S, octaves=(2, 4, 8), seed=603) * 6.5
    val = veins * 20.0 + g1 * 8.0 + fine + polish
    # Polished rich dark walnut
    rgb = np.zeros((S, S, 3), dtype=np.float32)
    rgb[:, :, 0] = 86.0 + val * 1.18
    rgb[:, :, 1] = 52.0 + val * 0.74
    rgb[:, :, 2] = 33.0 + val * 0.44
    path = os.path.join(TEX_DIR, "bar_top.png")
    Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).save(path)
    return mean_hex(path)


def build_flight_wood():
    """Seamless pale honey-pine wood grain matching the tasting flight board in the photo."""
    S = 512
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    g1 = periodic_fbm(S, S, octaves=(4, 8, 16, 32), seed=701, stretch_x=0.5, stretch_y=4.0)
    g2 = periodic_fbm(S, S, octaves=(12, 24, 48), seed=702, stretch_x=0.4, stretch_y=12.0)
    rings = np.sin((yy / S * 11.0 + g1 * 1.35) * 2.0 * np.pi) * 0.5 + 0.5
    # Characteristic pine wood knot (placed safely away from borders for clean tiling)
    dist_k = np.sqrt(((xx - 290.0) / 26.0) ** 2 + ((yy - 256.0) / 14.0) ** 2)
    knot = np.exp(-(dist_k ** 2) * 1.4)
    val = rings * 18.0 + g1 * 7.0 + g2 * 3.5 - knot * 58.0
    rgb = np.zeros((S, S, 3), dtype=np.float32)
    rgb[:, :, 0] = 208.0 + val * 0.96
    rgb[:, :, 1] = 166.0 + val * 0.88
    rgb[:, :, 2] = 92.0 + val * 0.72
    path = os.path.join(TEX_DIR, "flight_wood.png")
    Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).save(path)
    return mean_hex(path)


def build_brick_wall():
    """Seamless warm reddish-tan running-bond brick texture inspired by reference photo's pillar."""
    S = 512
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    rows = 8
    cols = 4
    rh = S / rows
    cw = S / cols
    row_i = np.floor(yy / rh).astype(np.int32)
    ly = (yy % rh) / rh
    shift = (row_i % 2) * (cw * 0.5)
    sx = (xx + shift) % S
    col_i = np.floor(sx / cw).astype(np.int32)
    lx = (sx % cw) / cw
    bid = row_i * cols + col_i

    rng = np.random.default_rng(801)
    bt_r = rng.uniform(-16, 18, rows * cols)
    bt_g = rng.uniform(-12, 12, rows * cols)
    bt_b = rng.uniform(-8, 10, rows * cols)
    clay = periodic_fbm(S, S, octaves=(6, 12, 24, 48, 96), seed=802)
    mortar_n = periodic_fbm(S, S, octaves=(12, 24, 48, 96), seed=803)

    # Slightly rough mortar edge
    edge_y = np.minimum(ly, 1.0 - ly) + clay * 0.008
    edge_x = np.minimum(lx, 1.0 - lx) * 2.0 + clay * 0.008
    edge = np.minimum(edge_y, edge_x)
    is_brick = np.clip((edge - 0.068) / 0.032, 0.0, 1.0)
    # Subtle bevel shading
    bevel = np.clip((edge - 0.068) / 0.075, 0.55, 1.0)

    brick_r = (176.0 + bt_r[bid] + clay * 13.0) * bevel
    brick_g = (112.0 + bt_g[bid] + clay * 9.5) * bevel
    brick_b = (68.0 + bt_b[bid] + clay * 7.0) * bevel

    mor_r = 162.0 + mortar_n * 11.0
    mor_g = 146.0 + mortar_n * 10.0
    mor_b = 122.0 + mortar_n * 9.0

    rgb = np.zeros((S, S, 3), dtype=np.float32)
    rgb[:, :, 0] = brick_r * is_brick + mor_r * (1.0 - is_brick)
    rgb[:, :, 1] = brick_g * is_brick + mor_g * (1.0 - is_brick)
    rgb[:, :, 2] = brick_b * is_brick + mor_b * (1.0 - is_brick)
    path = os.path.join(TEX_DIR, "brick_wall.png")
    Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).save(path)
    return mean_hex(path)


def build_backbar_bottles():
    """Stylized backlit amber/emerald/ruby bottle silhouettes & vintage labels strip."""
    W, H = 1024, 512
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    # Warm backlit amber shelf glow
    glow_y = np.exp(-((yy - H * 0.62) / 165.0) ** 2)
    bg = np.zeros((H, W, 3), dtype=np.float32)
    bg[:, :, 0] = 20.0 + glow_y * 124.0
    bg[:, :, 1] = 14.0 + glow_y * 74.0
    bg[:, :, 2] = 12.0 + glow_y * 26.0
    img = Image.fromarray(np.clip(bg, 0, 255).astype(np.uint8))
    draw = ImageDraw.Draw(img, "RGBA")

    # Shelf plank strips (2 tiers!)
    tiers = [
        (232, [
            (66, 78, 168, (186, 112, 24), "ПИНТА", "DARK", "square"),
            (158, 66, 192, (28, 128, 72), "HERB", "GIN", "tall"),
            (242, 74, 152, (176, 36, 46), "RUBY", "ALE", "round"),
            (334, 62, 186, (218, 164, 34), "HONEY", "MALT", "tall"),
            (414, 78, 174, (148, 78, 22), "STOUT", "NO.7", "square"),
            (514, 68, 196, (34, 118, 146), "BLUE", "RYE", "tall"),
            (598, 82, 160, (192, 42, 52), "CHERRY", "BOCK", "round"),
            (700, 64, 188, (206, 134, 24), "AMBER", "OAK", "tall"),
            (784, 76, 172, (32, 136, 82), "HOPS", "IPA", "square"),
            (880, 72, 184, (176, 92, 24), "WHEAT", "GOLD", "round"),
        ]),
        (482, [
            (48, 76, 182, (198, 124, 28), "WHISKY", "12Y", "square"),
            (142, 68, 196, (174, 30, 44), "RUBY", "PORT", "tall"),
            (228, 80, 168, (30, 138, 76), "MINT", "LIQR", "round"),
            (326, 66, 190, (214, 158, 28), "LAGER", "PILZ", "tall"),
            (408, 74, 178, (132, 58, 24), "ПИНТА", "8.2%", "square"),
            (500, 70, 194, (28, 112, 132), "VODKA", "ICE", "tall"),
            (588, 78, 166, (188, 44, 48), "BITTER", "RED", "round"),
            (684, 64, 192, (208, 138, 22), "CASK", "RUM", "tall"),
            (766, 78, 174, (36, 124, 68), "ABSINT", "60%", "square"),
            (862, 72, 188, (182, 102, 26), "BOURB", "OAK", "tall"),
            (948, 60, 170, (168, 34, 52), "BERRY", "SOUR", "round"),
        ]),
    ]

    f_lbl = ImageFont.truetype(FONT_COND_XBOLD, 17)
    f_sub = ImageFont.truetype(FONT_COND_BOLD, 13)

    for shelf_y, bottles in tiers:
        # Shelf ledge highlight
        draw.rectangle([0, shelf_y, W, shelf_y + 18], fill=(54, 32, 18, 255))
        draw.line([(0, shelf_y), (W, shelf_y)], fill=(255, 196, 102, 180), width=3)

        for bx, bw, bh, col, t1, t2, shape in bottles:
            cx = bx + bw // 2
            top_y = shelf_y - bh
            body_top = top_y + int(bh * 0.34)
            neck_w = int(bw * 0.32)
            r, g, b = col
            # Backlit translucent glass bottle body
            if shape == "square":
                draw.rounded_rectangle([bx, body_top, bx + bw, shelf_y], radius=10, fill=(r, g, b, 232), outline=(min(255, r + 60), min(255, g + 55), min(255, b + 40), 220), width=2)
            elif shape == "round":
                draw.rounded_rectangle([bx, body_top - 10, bx + bw, shelf_y], radius=26, fill=(r, g, b, 232), outline=(min(255, r + 60), min(255, g + 55), min(255, b + 40), 220), width=2)
            else:
                draw.rounded_rectangle([bx + 4, body_top, bx + bw - 4, shelf_y], radius=16, fill=(r, g, b, 232), outline=(min(255, r + 60), min(255, g + 55), min(255, b + 40), 220), width=2)
            # Inner backlit bright core
            draw.rounded_rectangle([bx + bw // 4, body_top + 16, bx + 3 * bw // 4, shelf_y - 16],
                                   radius=8, fill=(min(255, r + 75), min(255, g + 72), min(255, b + 50), 110))
            # Neck + gold foil cap
            draw.rectangle([cx - neck_w // 2, top_y, cx + neck_w // 2, body_top + 8], fill=(int(r * 0.8), int(g * 0.8), int(b * 0.8), 245))
            draw.rectangle([cx - neck_w // 2 - 2, top_y, cx + neck_w // 2 + 2, top_y + 18], fill=(214, 174, 72, 255))
            # Specular glass highlight line
            draw.line([(bx + 11, body_top + 18), (bx + 11, shelf_y - 14)], fill=(255, 250, 230, 145), width=3)
            # Vintage decorative cream label
            ly0 = body_top + int((shelf_y - body_top) * 0.24)
            ly1 = shelf_y - int((shelf_y - body_top) * 0.22)
            draw.rounded_rectangle([bx + 8, ly0, bx + bw - 8, ly1], radius=4, fill=(242, 232, 206, 248), outline=(146, 108, 42, 255), width=2)
            draw.text((cx, (ly0 + ly1) // 2 - 7), t1, fill=(32, 24, 18, 255), font=f_lbl, anchor="mm")
            draw.text((cx, (ly0 + ly1) // 2 + 10), t2, fill=(142, 54, 28, 255), font=f_sub, anchor="mm")

    img.convert("RGB").save(os.path.join(TEX_DIR, "backbar_bottles.png"))


def save_face_landmark_preview(preview_points):
    """Draw landmark verification markers onto face_player.png under previews/."""
    im = Image.open(os.path.join(TEX_DIR, "face_player.png")).convert("RGB")
    d = ImageDraw.Draw(im)
    font = ImageFont.truetype(FONT_MONO_BOLD, 16)
    for label, lm in preview_points:
        x, y = lm["px"], lm["py"]
        d.line([(x - 18, y), (x + 18, y)], fill=(0, 255, 255), width=2)
        d.line([(x, y - 18), (x, y + 18)], fill=(0, 255, 255), width=2)
        d.ellipse([x - 5, y - 5, x + 5, y + 5], outline=(255, 255, 0), width=2)
        d.rectangle([x + 8, y - 10, x + 8 + len(label) * 10 + 6, y + 10], fill=(0, 0, 0))
        d.text((x + 11, y - 8), label, fill=(255, 255, 0), font=font)
    im.save(os.path.join(PREV_DIR, "face_landmarks_check.png"))


def save_contact_sheet():
    """Save a neat 4x4 overview contact sheet under previews/."""
    names = [
        "face_player.png", "face_player_crop.png", "skin_player.png", "hoodie_player.png",
        "hoodie_yellow.png", "denim_dark.png", "coaster_pinta.png", "menu_board.png",
        "tv_screen.png", "neon_pinta.png", "wood_panel.png", "wood_floor.png",
        "bar_top.png", "flight_wood.png", "brick_wall.png", "backbar_bottles.png",
    ]
    cw, ch = 320, 260
    sheet = Image.new("RGB", (cw * 4, ch * 4), (24, 24, 28))
    d = ImageDraw.Draw(sheet)
    font = ImageFont.truetype(FONT_MONO_BOLD, 14)
    for idx, n in enumerate(names):
        im = Image.open(os.path.join(TEX_DIR, n)).convert("RGB")
        im.thumbnail((cw - 16, ch - 34), Image.Resampling.LANCZOS)
        gx = (idx % 4) * cw
        gy = (idx // 4) * ch
        ox = gx + (cw - im.size[0]) // 2
        oy = gy + 24 + (ch - 34 - im.size[1]) // 2
        sheet.paste(im, (ox, oy))
        d.text((gx + 10, gy + 5), n, fill=(235, 224, 184), font=font)
        d.rectangle([gx + 2, gy + 2, gx + cw - 3, gy + ch - 3], outline=(62, 62, 70), width=1)
    sheet.save(os.path.join(PREV_DIR, "textures_contact_sheet.png"))


def main():
    photo = Image.open(PHOTO_PATH).convert("RGB")
    face_info = build_face_textures(photo)
    hoodie_hex = build_hoodie_textures(photo)
    denim_hex = build_denim()
    build_coaster()
    build_menu_board()
    build_tv_screen()
    build_neon_pinta()
    wood_panel_hex = build_wood_panel()
    wood_floor_hex = build_wood_floor()
    bar_top_hex = build_bar_top()
    flight_wood_hex = build_flight_wood()
    brick_hex = build_brick_wall()
    build_backbar_bottles()

    save_face_landmark_preview(face_info["preview_points"])
    save_contact_sheet()

    textures_list = [
        ("face_player.png", "Front-facing humanoid head portrait UV map (nose bridge at UV 0.5, 0.5), feathered to exact skin_player base."),
        ("face_player_crop.png", "Tight clean square face crop for backup / frontal projection."),
        ("skin_player.png", "Seamless fair warm skin base matching face_player.png outer borders."),
        ("hoodie_player.png", "Pale-yellow cotton knit hoodie front with extracted 'MIRROR' logo & restored clean chest graphic (glass & hand removed)."),
        ("hoodie_yellow.png", "Seamless pale-yellow cotton knit fabric for sleeves, hood, back."),
        ("denim_dark.png", "Seamless dark charcoal-indigo diagonal twill denim weave."),
        ("coaster_pinta.png", "Round black pub coaster reading ПИНТА / ТЕМНОЕ in bold white condensed Cyrillic."),
        ("menu_board.png", "Dark chalkboard craft bar menu in Cyrillic + English."),
        ("tv_screen.png", "Glowing news/sports bar TV broadcast screen."),
        ("neon_pinta.png", "Dark backdrop with glowing amber & teal neon sign reading ПИНТА BAR."),
        ("wood_panel.png", "Seamless warm dark vertical wainscoting wood paneling."),
        ("wood_floor.png", "Seamless rich dark pub wood floorboards."),
        ("bar_top.png", "Polished dark walnut bar counter wood grain."),
        ("flight_wood.png", "Seamless pale honey-pine wood grain for tasting flight board."),
        ("brick_wall.png", "Seamless warm reddish-tan running-bond brick pillar texture."),
        ("backbar_bottles.png", "Stylized backlit amber/emerald/ruby craft bar bottle strip."),
    ]
    manifest = {
        "source_photo": PHOTO_PATH,
        "source_dimensions": [photo.size[0], photo.size[1]],
        "palette": {
            "skin": face_info["skin_hex"],
            "hair": face_info["hair_hex"],
            "hoodie_yellow": hoodie_hex,
            "jeans": denim_hex,
            "wood_panel": wood_panel_hex,
            "wood_floor": wood_floor_hex,
            "bar_top": bar_top_hex,
            "flight_wood": flight_wood_hex,
            "brick_wall": brick_hex,
            "booth_cushion": "#5c1f2c",
            "twilight_sky": "#0b6ab0",
        },
        "face_landmarks": face_info["landmarks"],
        "textures": {},
    }
    for fname, desc in textures_list:
        fpath = os.path.join(TEX_DIR, fname)
        im = Image.open(fpath)
        manifest["textures"][fname] = {
            "path": fpath,
            "width": im.size[0],
            "height": im.size[1],
            "avg_hex": mean_hex(fpath),
            "description": desc,
        }
    with open(os.path.join(BASE, "textures_manifest.json"), "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, indent=2, ensure_ascii=False)
    print(f"Generated {len(textures_list)} textures + manifest + previews.")


if __name__ == "__main__":
    main()
