#!/usr/bin/env python3
"""Compress opaque embedded PNG textures inside GLB models to JPEG (no extra deps).

Preserves geometry, rigs, animations, extensions, alpha textures, and non-color
maps (normal/metallicRoughness/occlusion). Keeps master PNGs in assets/ untouched.
"""

from __future__ import annotations

import argparse
import io
import json
import shutil
import struct
import subprocess
import tempfile
from pathlib import Path

from PIL import Image

GLB_MAGIC = 0x46546C67
JSON_CHUNK = 0x4E4F534A
BIN_CHUNK = 0x004E4942
SIGNAGE_KEYWORDS = ("menu", "neon", "poster", "tv_screen", "coaster", "flag", "emblem", "face_", "head_")


def _pad4(data: bytes, fill: bytes) -> bytes:
    rem = len(data) % 4
    return data if rem == 0 else data + fill * (4 - rem)


def _image_roles(gltf: dict) -> dict[int, set[str]]:
    tex_to_img = {
        i: (
            t.get("source")
            if t.get("source") is not None
            else (t.get("extensions") or {}).get("EXT_texture_webp", {}).get("source")
        )
        for i, t in enumerate(gltf.get("textures", []))
    }
    roles: dict[int, set[str]] = {i: set() for i in range(len(gltf.get("images", [])))}
    for mat in gltf.get("materials", []):
        pbr = mat.get("pbrMetallicRoughness", {})
        for tex_info, role in (
            (pbr.get("baseColorTexture"), "baseColor"),
            (pbr.get("metallicRoughnessTexture"), "metalRough"),
            (mat.get("normalTexture"), "normal"),
            (mat.get("emissiveTexture"), "emissive"),
            (mat.get("occlusionTexture"), "occlusion"),
        ):
            if not tex_info:
                continue
            img_idx = tex_to_img.get(tex_info["index"])
            if img_idx is not None:
                roles[img_idx].add(role)
    return roles


def optimize_glb(path: Path, quality: int, signage_quality: int, dry_run: bool) -> tuple[int, int, int]:
    raw = path.read_bytes()
    magic, version, total_len = struct.unpack_from("<III", raw, 0)
    if magic != GLB_MAGIC or version != 2 or total_len != len(raw):
        raise ValueError(f"{path}: not a valid GLB v2 file")

    jlen, jtype = struct.unpack_from("<II", raw, 12)
    if jtype != JSON_CHUNK:
        raise ValueError(f"{path}: missing JSON chunk")
    gltf = json.loads(raw[20 : 20 + jlen].decode("utf-8"))

    boff = 20 + jlen
    if boff >= len(raw):
        return len(raw), len(raw), 0
    blen, btype = struct.unpack_from("<II", raw, boff)
    if btype != BIN_CHUNK:
        raise ValueError(f"{path}: missing BIN chunk")
    bin_data = raw[boff + 8 : boff + 8 + blen]

    images = gltf.get("images", [])
    bvs = gltf.get("bufferViews", [])
    roles = _image_roles(gltf)
    img_bvs = {im["bufferView"]: idx for idx, im in enumerate(images) if "bufferView" in im}

    # Rebuild BIN bufferView-by-bufferView so offsets/alignments stay valid for accessors.
    new_bin = bytearray()
    converted = 0
    for bv_idx, bv in enumerate(bvs):
        src_off = bv.get("byteOffset", 0)
        src_len = bv["byteLength"]
        chunk = bin_data[src_off : src_off + src_len]

        if bv_idx in img_bvs:
            im_idx = img_bvs[bv_idx]
            im = images[im_idx]
            im_roles = roles.get(im_idx, set())
            safe_color = bool(im_roles) and im_roles.issubset({"baseColor", "emissive"})
            if im.get("mimeType") == "image/png" and safe_color:
                pil = Image.open(io.BytesIO(chunk))
                has_alpha = (
                    pil.mode in ("RGBA", "LA")
                    or (pil.mode == "P" and "transparency" in pil.info)
                ) and pil.convert("RGBA").getchannel("A").getextrema()[0] < 250
                if not has_alpha:
                    name = (im.get("name") or "").lower()
                    is_sharp = "emissive" in im_roles or any(k in name for k in SIGNAGE_KEYWORDS)
                    buf = io.BytesIO()
                    pil.convert("RGB").save(
                        buf,
                        format="JPEG",
                        quality=signage_quality if is_sharp else quality,
                        optimize=True,
                        subsampling=0 if is_sharp else 2,
                    )
                    jpg = buf.getvalue()
                    if len(jpg) < len(chunk):
                        chunk = jpg
                        im["mimeType"] = "image/jpeg"
                        converted += 1

        while len(new_bin) % 4 != 0:
            new_bin.append(0)
        bv["byteOffset"] = len(new_bin)
        bv["byteLength"] = len(chunk)
        new_bin.extend(chunk)

    if converted == 0:
        return len(raw), len(raw), 0

    new_bin_bytes = _pad4(bytes(new_bin), b"\x00")
    gltf["buffers"][0]["byteLength"] = len(new_bin_bytes)
    new_json_bytes = _pad4(json.dumps(gltf, separators=(",", ":")).encode("utf-8"), b" ")
    new_total = 12 + 8 + len(new_json_bytes) + 8 + len(new_bin_bytes)

    if not dry_run:
        out = bytearray()
        out.extend(struct.pack("<III", GLB_MAGIC, 2, new_total))
        out.extend(struct.pack("<II", len(new_json_bytes), JSON_CHUNK))
        out.extend(new_json_bytes)
        out.extend(struct.pack("<II", len(new_bin_bytes), BIN_CHUNK))
        out.extend(new_bin_bytes)
        tmp = path.with_suffix(".glb.tmp")
        tmp.write_bytes(out)
        tmp.replace(path)

    return len(raw), new_total, converted


def _find_gltf_transform() -> list[str] | None:
    if shutil.which("gltf-transform"):
        return ["gltf-transform"]
    if shutil.which("npx"):
        return ["npx", "--yes", "@gltf-transform/cli"]
    return None


def _encode_textures_webp(
    in_path: Path,
    out_path: Path,
    quality: int,
    signage_quality: int,
    max_npc_tex: int = 1024,
    is_npc: bool | None = None,
) -> int:
    """Re-encode embedded PNG/JPEG textures to WebP with Pillow (no extra deps).

    Uses lossless WebP for normal/metallicRoughness/occlusion maps, high quality for
    signage/faces, and registers EXT_texture_webp so Three.js loads them cleanly.
    """
    raw = in_path.read_bytes()
    magic, version, total_len = struct.unpack_from("<III", raw, 0)
    if magic != GLB_MAGIC or version != 2 or total_len != len(raw):
        shutil.copyfile(in_path, out_path)
        return 0
    jlen, jtype = struct.unpack_from("<II", raw, 12)
    gltf = json.loads(raw[20 : 20 + jlen].decode("utf-8"))
    boff = 20 + jlen
    if boff >= len(raw):
        shutil.copyfile(in_path, out_path)
        return 0
    blen, btype = struct.unpack_from("<II", raw, boff)
    bin_data = raw[boff + 8 : boff + 8 + blen]

    images = gltf.get("images", [])
    bvs = gltf.get("bufferViews", [])
    roles = _image_roles(gltf)
    img_bvs = {im["bufferView"]: idx for idx, im in enumerate(images) if "bufferView" in im}
    if is_npc is None:
        is_npc = in_path.name.startswith("npc_")

    new_bin = bytearray()
    converted = 0
    for bv_idx, bv in enumerate(bvs):
        src_off = bv.get("byteOffset", 0)
        chunk = bin_data[src_off : src_off + bv["byteLength"]]
        if bv_idx in img_bvs:
            im_idx = img_bvs[bv_idx]
            im = images[im_idx]
            im_roles = roles.get(im_idx, set())
            mime = im.get("mimeType")
            if mime in ("image/png", "image/jpeg"):
                pil = Image.open(io.BytesIO(chunk))
                orig_max = max(pil.size)
                is_data = bool(im_roles & {"normal", "metalRough", "occlusion"})
                if is_npc and orig_max > max_npc_tex:
                    scale = max_npc_tex / orig_max
                    new_sz = (max(1, int(round(pil.width * scale))), max(1, int(round(pil.height * scale))))
                    pil = pil.resize(new_sz, Image.Resampling.LANCZOS)
                has_alpha = (
                    pil.mode in ("RGBA", "LA")
                    or (pil.mode == "P" and "transparency" in pil.info)
                ) and pil.convert("RGBA").getchannel("A").getextrema()[0] < 250
                mode = "RGBA" if has_alpha else "RGB"
                name = (im.get("name") or "").lower()
                is_sharp = "emissive" in im_roles or any(k in name for k in SIGNAGE_KEYWORDS)
                buf = io.BytesIO()
                if is_data:
                    pil.convert(mode).save(buf, format="WEBP", lossless=True, method=4)
                else:
                    pil.convert(mode).save(
                        buf,
                        format="WEBP",
                        quality=signage_quality if is_sharp else quality,
                        method=5,
                    )
                wp = buf.getvalue()
                if len(wp) < len(chunk) or (is_npc and orig_max > max_npc_tex):
                    chunk = wp
                    im["mimeType"] = "image/webp"
                    converted += 1

        while len(new_bin) % 4 != 0:
            new_bin.append(0)
        bv["byteOffset"] = len(new_bin)
        bv["byteLength"] = len(chunk)
        new_bin.extend(chunk)

    if converted == 0:
        shutil.copyfile(in_path, out_path)
        return 0

    # Ensure EXT_texture_webp extension is declared cleanly (GLTF texture.extensions.EXT_texture_webp.source)
    ext_used = gltf.setdefault("extensionsUsed", [])
    if "EXT_texture_webp" not in ext_used:
        ext_used.append("EXT_texture_webp")
    for tex in gltf.get("textures", []):
        src = tex.get("source")
        if src is None:
            src = (tex.get("extensions") or {}).get("EXT_texture_webp", {}).get("source")
        if src is not None and images[src].get("mimeType") == "image/webp":
            tex.setdefault("extensions", {})["EXT_texture_webp"] = {"source": src}
            # Remove base source only if unsupported; keeping source lets loaders without WebP check fallback?
            # Actually glTF validator prefers source kept only when fallback PNG exists, so keep source for Three.js compat!

    new_bin_bytes = _pad4(bytes(new_bin), b"\x00")
    gltf["buffers"][0]["byteLength"] = len(new_bin_bytes)
    new_json_bytes = _pad4(json.dumps(gltf, separators=(",", ":")).encode("utf-8"), b" ")
    new_total = 12 + 8 + len(new_json_bytes) + 8 + len(new_bin_bytes)
    out = bytearray()
    out.extend(struct.pack("<III", GLB_MAGIC, 2, new_total))
    out.extend(struct.pack("<II", len(new_json_bytes), JSON_CHUNK))
    out.extend(new_json_bytes)
    out.extend(struct.pack("<II", len(new_bin_bytes), BIN_CHUNK))
    out.extend(new_bin_bytes)
    out_path.write_bytes(out)
    return converted


def optimize_glb_meshopt_webp(
    path: Path,
    cli: list[str],
    quality: int,
    signage_quality: int,
    dry_run: bool,
) -> tuple[int, int, int]:
    """Deduplicate, re-encode textures to WebP (Pillow), and apply Meshopt + quantization.

    Normal and metallic-roughness maps use lossless WebP so PBR shading stays artifact-free.
    Preserves signage sharpness, bone hierarchies, animations, and vertex colors (COLOR_0).
    """
    raw_len = path.stat().st_size
    if raw_len < 20_000:
        return raw_len, raw_len, 0

    with tempfile.TemporaryDirectory() as td:
        tmp1 = Path(td) / "step1_dedup.glb"
        tmp2 = Path(td) / path.name  # preserve npc_ prefix heuristic for max_npc_tex
        tmp3 = Path(td) / "step3_meshopt.glb"

        # 1. Deduplicate identical textures/accessors/materials and prune dead data
        subprocess.run([*cli, "dedup", str(path), str(tmp1)], check=True, stdout=subprocess.DEVNULL)

        # 2. Encode embedded images to WebP via Pillow BEFORE meshopt so meshopt
        #    computes every EXT_meshopt_compression bufferView offset cleanly!
        n_webp = _encode_textures_webp(
            tmp1, tmp2, quality, signage_quality, is_npc=path.name.startswith("npc_")
        )

        # 3. Compress geometry, skinned weights, AND animations with Meshopt + KHR_mesh_quantization
        subprocess.run(
            [*cli, "meshopt", str(tmp2), str(tmp3), "--level", "medium"],
            check=True,
            stdout=subprocess.DEVNULL,
        )

        new_len = tmp3.stat().st_size
        if new_len < raw_len and not dry_run:
            shutil.copyfile(tmp3, path)
        return raw_len, min(raw_len, new_len), n_webp


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("models_dir", nargs="?", default="game/public/models")
    parser.add_argument("--quality", type=int, default=84)
    parser.add_argument("--signage-quality", type=int, default=90)
    parser.add_argument("--legacy-jpeg", action="store_true", help="Fallback to Pillow JPEG-only pass")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    cli = None if args.legacy_jpeg else _find_gltf_transform()
    if cli:
        print(f"Using Meshopt + WebP via: {' '.join(cli)}")
    else:
        print("Using legacy Pillow JPEG pass (gltf-transform/npx unavailable)")

    models_dir = Path(args.models_dir)
    old_total = 0
    new_total = 0
    for path in sorted(models_dir.glob("*.glb")):
        if cli:
            old_sz, new_sz, n = optimize_glb_meshopt_webp(
                path, cli, args.quality, args.signage_quality, args.dry_run
            )
            tag = "meshopt+webp" if n else "unchanged"
        else:
            old_sz, new_sz, n = optimize_glb(path, args.quality, args.signage_quality, args.dry_run)
            tag = f"{n} textures"
        old_total += old_sz
        new_total += new_sz
        print(f"{path.name:22s} {old_sz/1e6:5.2f}MB -> {new_sz/1e6:5.2f}MB  ({tag})")
    pct = ((old_total - new_total) / old_total * 100.0) if old_total else 0.0
    print(f"TOTAL                  {old_total/1e6:5.2f}MB -> {new_total/1e6:5.2f}MB  (-{pct:.1f}%)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
