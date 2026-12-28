#!/usr/bin/env python3
"""Regression tests for PR #42 Blender NPC rebuild and Meshopt+WebP GLB optimization.

Run locally with: python3 -m unittest blender/tests/test_npc_pipeline.py
"""

from __future__ import annotations

import ast
import importlib.util
import io
import json
import math
import struct
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
OPTIMIZE_PATH = ROOT / "blender" / "optimize_glbs.py"
REBUILD_PATH = ROOT / "blender" / "scripts" / "30_rebuild_npcs_anatomical.py"


def _load_optimize_module():
    spec = importlib.util.spec_from_file_location("optimize_glbs", OPTIMIZE_PATH)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = mod
    spec.loader.exec_module(mod)
    return mod


def _make_minimal_glb(image_bytes: bytes, mime_type: str = "image/png", name: str = "head_albedo") -> bytes:
    buf = bytearray(image_bytes)
    while len(buf) % 4 != 0:
        buf.append(0)
    gltf = {
        "asset": {"version": "2.0"},
        "buffers": [{"byteLength": len(buf)}],
        "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": len(image_bytes)}],
        "images": [{"name": name, "mimeType": mime_type, "bufferView": 0}],
        "textures": [{"source": 0}],
        "materials": [{"pbrMetallicRoughness": {"baseColorTexture": {"index": 0}}}],
    }
    jbytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(jbytes) % 4 != 0:
        jbytes += b" "
    total = 12 + 8 + len(jbytes) + 8 + len(buf)
    out = bytearray()
    out.extend(struct.pack("<III", 0x46546C67, 2, total))
    out.extend(struct.pack("<II", len(jbytes), 0x4E4F534A))
    out.extend(jbytes)
    out.extend(struct.pack("<II", len(buf), 0x004E4942))
    out.extend(buf)
    return bytes(out)


def _extract_first_image(glb_bytes: bytes) -> tuple[str, tuple[int, int]]:
    jl, _ = struct.unpack_from("<II", glb_bytes, 12)
    gltf = json.loads(glb_bytes[20 : 20 + jl].decode("utf-8"))
    boff = 20 + jl
    bl, _ = struct.unpack_from("<II", glb_bytes, boff)
    bin_data = glb_bytes[boff + 8 : boff + 8 + bl]
    im = gltf["images"][0]
    bv = gltf["bufferViews"][im["bufferView"]]
    raw = bin_data[bv.get("byteOffset", 0) : bv.get("byteOffset", 0) + bv["byteLength"]]
    pil = Image.open(io.BytesIO(raw))
    return im["mimeType"], pil.size


class TestOptimizeGlbsRegressions(unittest.TestCase):
    def setUp(self):
        self.mod = _load_optimize_module()

    def test_is_npc_flag_caps_2048px_even_for_temp_filename(self):
        img = Image.new("RGB", (2048, 1024), (120, 140, 180))
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        src_glb = _make_minimal_glb(buf.getvalue())

        with tempfile.TemporaryDirectory() as td:
            in_path = Path(td) / "step1_dedup.glb"
            out_npc = Path(td) / "out_npc.glb"
            out_env = Path(td) / "out_env.glb"
            in_path.write_bytes(src_glb)

            self.mod._encode_textures_webp(in_path, out_npc, 84, 90, is_npc=True)
            mime_npc, size_npc = _extract_first_image(out_npc.read_bytes())
            self.assertEqual(mime_npc, "image/webp")
            self.assertEqual(size_npc, (1024, 512))

            self.mod._encode_textures_webp(in_path, out_env, 84, 90, is_npc=False)
            mime_env, size_env = _extract_first_image(out_env.read_bytes())
            self.assertEqual(mime_env, "image/webp")
            self.assertEqual(size_env, (2048, 1024))

    def test_image_roles_resolves_ext_texture_webp_without_base_source(self):
        gltf = {
            "images": [{"name": "albedo"}, {"name": "nrm"}],
            "textures": [
                {"extensions": {"EXT_texture_webp": {"source": 0}}},
                {"extensions": {"EXT_texture_webp": {"source": 1}}},
            ],
            "materials": [
                {
                    "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}},
                    "normalTexture": {"index": 1},
                }
            ],
        }
        roles = self.mod._image_roles(gltf)
        self.assertEqual(roles[0], {"baseColor"})
        self.assertEqual(roles[1], {"normal"})


class TestNpcRebuildRegressions(unittest.TestCase):
    def setUp(self):
        self.source = REBUILD_PATH.read_text(encoding="utf-8")
        self.tree = ast.parse(self.source, filename=str(REBUILD_PATH))

    def test_material_blend_properties_are_hasattr_guarded(self):
        checked_attrs = {"blend_method", "surface_render_method"}
        seen = set()

        def visit(node, guarded_attrs):
            if isinstance(node, ast.If):
                new_guards = set(guarded_attrs)
                if (
                    isinstance(node.test, ast.Call)
                    and isinstance(node.test.func, ast.Name)
                    and node.test.func.id == "hasattr"
                    and len(node.test.args) == 2
                    and isinstance(node.test.args[1], ast.Constant)
                    and node.test.args[1].value in checked_attrs
                ):
                    new_guards.add(node.test.args[1].value)
                for child in node.body:
                    visit(child, new_guards)
                for child in node.orelse:
                    visit(child, guarded_attrs)
                return
            if isinstance(node, ast.Assign):
                for tgt in node.targets:
                    if isinstance(tgt, ast.Attribute) and tgt.attr in checked_attrs:
                        self.assertIn(tgt.attr, guarded_attrs, f"Unguarded assignment to {tgt.attr} at line {node.lineno}")
                        seen.add(tgt.attr)
            for child in ast.iter_child_nodes(node):
                visit(child, guarded_attrs)

        visit(self.tree, set())
        self.assertEqual(seen, checked_attrs)

    def test_polish_grold_is_guarded_for_repeat_runs(self):
        fn = next(n for n in self.tree.body if isinstance(n, ast.FunctionDef) and n.name == "polish_grold")
        fn_src = ast.get_source_segment(self.source, fn)
        self.assertIn('if not arm.get("_v2_grold_polished"):', fn_src)
        self.assertIn('arm["_v2_grold_polished"] = True', fn_src)

    def test_idle_animation_lambdas_loop_seamlessly(self):
        fn = next(n for n in self.tree.body if isinstance(n, ast.FunctionDef) and n.name == "author_personality_clips")
        idle_calls = [
            n
            for n in ast.walk(fn)
            if isinstance(n, ast.Call)
            and isinstance(n.func, ast.Name)
            and n.func.id == "_set_rot_keys"
            and len(n.args) >= 4
            and isinstance(n.args[1], ast.Constant)
            and str(n.args[1].value).endswith("_Idle")
        ]
        self.assertEqual(len(idle_calls), 4)
        for call in idle_calls:
            lam_src = ast.get_source_segment(self.source, call.args[3])
            pose_fn = eval(lam_src, {"math": math})
            start = pose_fn(0.0)
            end = pose_fn(math.tau)
            self.assertEqual(set(start.keys()), set(end.keys()))
            for k in start:
                sv, ev = start[k], end[k]
                if isinstance(sv, tuple):
                    for a, b in zip(sv, ev):
                        self.assertAlmostEqual(a, b, places=6, msg=f"{call.args[1].value}.{k} loop mismatch")
                else:
                    self.assertAlmostEqual(sv, ev, places=6, msg=f"{call.args[1].value}.{k} loop mismatch")


if __name__ == "__main__":
    unittest.main()
