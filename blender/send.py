#!/usr/bin/env python3
"""Submit a Python snippet or file to the live GUI Blender bridge and wait for JSON result."""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path

BLENDER_DIR = Path("/home/grold/Work/tries/2026-12-27-blender-game/blender")
QUEUE_DIR = BLENDER_DIR / "queue"
DONE_DIR = BLENDER_DIR / "done"


def submit(script_path: Path, timeout: float = 180.0) -> dict:
    stamp = f"{int(time.time() * 1000)}_{script_path.stem}"
    target = QUEUE_DIR / f"{stamp}.py"
    tmp = target.with_suffix(".tmp")
    tmp.write_text(script_path.read_text(encoding="utf-8"), encoding="utf-8")
    tmp.replace(target)

    done = DONE_DIR / f"{stamp}.json"
    deadline = time.time() + timeout
    while time.time() < deadline:
        if done.exists():
            data = json.loads(done.read_text(encoding="utf-8"))
            return data
        time.sleep(0.15)
    raise TimeoutError(f"Timed out waiting for Blender to run {script_path.name}")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: send.py <script.py> [timeout_s]", file=sys.stderr)
        sys.exit(2)
    path = Path(sys.argv[1]).resolve()
    timeout = float(sys.argv[2]) if len(sys.argv) > 2 else 180.0
    result = submit(path, timeout)
    print(json.dumps(result, indent=2))
    sys.exit(0 if result.get("ok") else 1)
