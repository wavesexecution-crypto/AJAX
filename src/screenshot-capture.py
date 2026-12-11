#!/usr/bin/env python3
"""Thin AJAX helper around Awayeyes' own screen-capture module.

Awayeyes (read-only) is the source of truth for capture:
``D:\\Awayeyes\\agent\\screen.py`` (mss grab with a Pillow ImageGrab fallback,
PNG/JPEG encoding, aspect-preserving caps). This helper loads that exact file
by path -- without importing the ``agent`` package (whose ``__init__`` pulls
in unrelated subsystems) -- and calls ``capture_full`` / ``capture_region``.

Protocol: one JSON object on stdin (capture params), one JSON object on
stdout (the Awayeyes result dict, including ``image_base64``). The image
bytes travel only over this pipe to the AJAX server process; they are never
written to disk and never printed to stderr. Errors go to stderr as a small
JSON object with the exception type/message only.
"""
import importlib.util
import json
import os
import sys
import warnings

warnings.filterwarnings("ignore")


def _fail(message, code=1):
    sys.stderr.write(json.dumps({"error": message}))
    return code


def main():
    try:
        params = json.load(sys.stdin)
    except Exception as exc:  # malformed params from the (trusted) caller
        return _fail(f"invalid capture params: {type(exc).__name__}: {exc}", 2)

    root = os.environ.get("AWAYEYES_ROOT", r"D:\Awayeyes")
    screen_path = os.path.join(root, "agent", "screen.py")
    if not os.path.isfile(screen_path):
        return _fail(f"Awayeyes screen module not found (AWAYEYES_ROOT={root})")

    try:
        spec = importlib.util.spec_from_file_location("awayeyes_screen", screen_path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)

        fmt = str(params.get("format") or "jpeg")
        jpeg_quality = int(params.get("jpegQuality") or 80)
        max_width = params.get("maxWidth")
        max_height = params.get("maxHeight")
        region = params.get("region")
        if region:
            result = module.capture_region(
                int(region["x"]), int(region["y"]),
                int(region["width"]), int(region["height"]),
                image_format=fmt, jpeg_quality=jpeg_quality,
                max_width=max_width, max_height=max_height)
        else:
            result = module.capture_full(
                monitor=int(params.get("monitor") or 0),
                image_format=fmt, jpeg_quality=jpeg_quality,
                max_width=max_width, max_height=max_height)
    except Exception as exc:
        return _fail(f"{type(exc).__name__}: {exc}")

    sys.stdout.write(json.dumps(result))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
