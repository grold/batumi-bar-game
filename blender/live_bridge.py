"""Live GUI bridge for Blender running inside the agent's nested desktop (Super + U).

Polls blender/queue/*.py every 0.25s on Blender's main thread and executes each
script in order so progress is visible live in the 3D Viewport. Never calls
read_factory_settings().
"""

from __future__ import annotations

import json
import os
import time
import traceback
from pathlib import Path

import bpy
import bmesh
import mathutils

WORKSPACE = Path("/home/grold/Work/tries/2026-12-27-blender-game")
BLENDER_DIR = WORKSPACE / "blender"
QUEUE_DIR = BLENDER_DIR / "queue"
DONE_DIR = BLENDER_DIR / "done"
STATUS_FILE = BLENDER_DIR / "bridge_status.json"
LOCK_FILE = BLENDER_DIR / "bridge.pid"

QUEUE_DIR.mkdir(parents=True, exist_ok=True)
DONE_DIR.mkdir(parents=True, exist_ok=True)

_NAMESPACE: dict = {
    "bpy": bpy,
    "bmesh": bmesh,
    "mathutils": mathutils,
    "WORKSPACE": WORKSPACE,
    "BLENDER_DIR": BLENDER_DIR,
}
_LAST_STATUS = {"status": "idle", "step": "ready", "pid": os.getpid()}


def _write_json_atomic(path: Path, payload: dict) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    os.replace(tmp, path)


def _set_viewport_status(text: str) -> None:
    for win in bpy.context.window_manager.windows:
        for area in win.screen.areas:
            if area.type == "VIEW_3D":
                area.header_text_set(text)
                area.tag_redraw()


def _configure_initial_ui() -> None:
    # Clear default cube/light/camera only once on fresh launch if untouched.
    if set(bpy.data.objects.keys()) == {"Cube", "Light", "Camera"}:
        for obj in list(bpy.data.objects):
            bpy.data.objects.remove(obj, do_unlink=True)

    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    if "BLENDER_EEVEE" in [i.identifier for i in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]:
        scene.render.engine = "BLENDER_EEVEE"

    # Nice dark cozy viewport backdrop and Material Preview shading
    if scene.world is None:
        world = bpy.data.worlds.new("BarWorld")
        scene.world = world
    if scene.world.use_nodes:
        bg = scene.world.node_tree.nodes.get("Background")
        if bg:
            bg.inputs[0].default_value = (0.04, 0.06, 0.11, 1.0)
            bg.inputs[1].default_value = 0.8

    for win in bpy.context.window_manager.windows:
        for area in win.screen.areas:
            if area.type == "VIEW_3D":
                space = area.spaces.active
                space.shading.type = "MATERIAL"
                space.shading.use_scene_lights = True
                space.shading.use_scene_world = False
                space.overlay.show_floor = True
                space.overlay.show_axis_x = True
                space.overlay.show_axis_y = True
                rv3d = space.region_3d
                if rv3d:
                    rv3d.view_location = mathutils.Vector((0.0, 0.0, 1.0))
                    rv3d.view_distance = 12.0
                    rv3d.view_rotation = mathutils.Euler((1.1, 0.0, 0.72)).to_quaternion()
                    rv3d.view_perspective = "PERSP"
                area.header_text_set("Bar Game Live Builder — ready")
                area.tag_redraw()


def _redraw_all() -> None:
    for win in bpy.context.window_manager.windows:
        for area in win.screen.areas:
            area.tag_redraw()


def _poll_queue() -> float:
    try:
        files = sorted(QUEUE_DIR.glob("*.py"))
        if not files:
            return 0.25

        script_path = files[0]
        stem = script_path.stem
        code = script_path.read_text(encoding="utf-8")
        # Remove before exec so a crash doesn't loop forever.
        running_path = BLENDER_DIR / "last_running.py"
        try:
            os.replace(script_path, running_path)
        except FileNotFoundError:
            return 0.25

        _LAST_STATUS.update({
            "status": "running",
            "step": stem,
            "started_at": time.time(),
            "pid": os.getpid(),
        })
        _write_json_atomic(STATUS_FILE, _LAST_STATUS)
        _set_viewport_status(f"Bar Game Live Builder — running {stem}")

        # Fresh result slot for each script
        _NAMESPACE["RESULT"] = None
        started = time.time()
        payload = {"script": stem, "elapsed_s": 0.0, "ok": False, "result": None, "error": None}
        try:
            exec(compile(code, str(script_path), "exec"), _NAMESPACE)
            bpy.context.view_layer.update()
            payload["ok"] = True
            payload["result"] = _NAMESPACE.get("RESULT")
        except Exception:
            payload["ok"] = False
            payload["error"] = traceback.format_exc()
        payload["elapsed_s"] = round(time.time() - started, 3)

        _write_json_atomic(DONE_DIR / f"{stem}.json", payload)
        _LAST_STATUS.update({
            "status": "idle" if payload["ok"] else "error",
            "step": f"{stem} ({'ok' if payload['ok'] else 'error'})",
            "finished_at": time.time(),
            "elapsed_s": payload["elapsed_s"],
            "pid": os.getpid(),
        })
        _write_json_atomic(STATUS_FILE, _LAST_STATUS)
        label = "done" if payload["ok"] else "ERROR"
        _set_viewport_status(f"Bar Game Live Builder — {stem} [{label}] ({payload['elapsed_s']}s)")
        _redraw_all()
    except Exception:
        _write_json_atomic(STATUS_FILE, {"status": "bridge_error", "error": traceback.format_exc()})
    return 0.25


def _start() -> None:
    LOCK_FILE.write_text(str(os.getpid()), encoding="utf-8")
    _configure_initial_ui()
    _write_json_atomic(STATUS_FILE, _LAST_STATUS)
    if not bpy.app.timers.is_registered(_poll_queue):
        bpy.app.timers.register(_poll_queue, first_interval=0.5, persistent=True)


bpy.app.timers.register(lambda: (_start(), None)[1], first_interval=0.3)
