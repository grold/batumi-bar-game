#!/usr/bin/env python3
"""Compress opaque embedded PNG textures inside GLB models to JPEG (no extra deps).

Preserves geometry, rigs, animations, extensions, alpha textures, and non-color
maps (normal/metallicRoughness/occlusion). Keeps master PNGs in assets/ untouched.
"""

from __future__ import annotations

import argparse
import io
import json
import struct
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
    tex_to_img = {i: t.get("source") for i, t in enumerate(gltf.get("textures", []))}
    roles: dict[int, set[str]] = {i: set() for i in range(len(gltf.get("images", [])))}
    for mat in gltf.get("materials", []):
        pbr = mat.get("pbrMetallicRoughness", {})
        if "baseColorTexture" in pbr:
            roles[tex_to_img[pbr["baseColorTexture"]["index"]]].add("baseColor")
        if "metallicRoughnessTexture" in pbr:
            roles[tex_to_img[pbr["metallicRoughnessTexture"]["index"]]].add("metalRough")
        if "normalTexture" in mat:
            roles[tex_to_img[mat["normalTexture"]["index"]]].add("normal")
        if "emissiveTexture" in mat:
            roles[tex_to_img[mat["emissiveTexture"]["index"]]].add("emissive")
        if "occlusionTexture" in mat:
            roles[tex_to_img[mat["occlusionTexture"]["index"]]].add("occlusion")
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


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("models_dir", nargs="?", default="game/public/models")
    parser.add_argument("--quality", type=int, default=84)
    parser.add_argument("--signage-quality", type=int, default=90)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    models_dir = Path(args.models_dir)
    old_total = 0
    new_total = 0
    for path in sorted(models_dir.glob("*.glb")):
        old_sz, new_sz, n = optimize_glb(path, args.quality, args.signage_quality, args.dry_run)
        old_total += old_sz
        new_total += new_sz
        print(f"{path.name:22s} {old_sz/1e6:5.2f}MB -> {new_sz/1e6:5.2f}MB  ({n} textures)")
    pct = ((old_total - new_total) / old_total * 100.0) if old_total else 0.0
    print(f"TOTAL                  {old_total/1e6:5.2f}MB -> {new_total/1e6:5.2f}MB  (-{pct:.1f}%)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
