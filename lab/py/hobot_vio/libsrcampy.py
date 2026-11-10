"""hobot_vio.libsrcampy for Vizio Lab: Camera.open_cam / get_img return the
synthetic test scene as NV12. Decoder, Encoder and Display are not emulated.
Simulated, never a real sensor's image."""

from __future__ import annotations

import dataclasses

import numpy as np

from vizio_lab import camera as _camera
from vizio_lab import scene


def rgb_to_nv12(rgb: np.ndarray) -> bytes:
    """BT.601 limited-range NV12 (Y plane, then interleaved U, V at half size)."""
    h, w = rgb.shape[0] // 2 * 2, rgb.shape[1] // 2 * 2
    p = rgb[:h, :w].astype(np.int32)
    r, g, b = p[:, :, 0], p[:, :, 1], p[:, :, 2]
    y = ((66 * r + 129 * g + 25 * b + 128) >> 8) + 16

    def block(a):  # mean of each 2x2 block
        return (a[0::2, 0::2] + a[0::2, 1::2] + a[1::2, 0::2] + a[1::2, 1::2] + 2) >> 2

    rm, gm, bm = block(r), block(g), block(b)
    u = ((-38 * rm - 74 * gm + 112 * bm + 128) >> 8) + 128
    v = ((112 * rm - 94 * gm - 18 * bm + 128) >> 8) + 128
    uv = np.empty((h // 2, w), dtype=np.int32)
    uv[:, 0::2], uv[:, 1::2] = u, v
    out = np.concatenate([y.reshape(-1), uv.reshape(-1)])
    return np.clip(out, 0, 255).astype(np.uint8).tobytes()


class Camera:
    def __init__(self):
        self._cam = None
        self._size = None

    def open_cam(self, pipe_id, video_index, fps, width, height, *args, **kw):
        if isinstance(width, (list, tuple)):
            width = width[0]
        if isinstance(height, (list, tuple)):
            height = height[0]
        cams = _camera.cameras()
        if not cams:
            return -1
        idx = 0 if video_index in (-1, None) else int(video_index)
        info = next((c for c in cams if c.camera == idx), cams[0])
        self._cam = _camera.Camera(info)
        self._size = (int(width), int(height))
        return 0

    def get_img(self, module=2, width=None, height=None):
        if self._cam is None:
            return None
        w, h = (width, height) if width and height else self._size
        f = dataclasses.replace(self._cam.frame(), width=int(w), height=int(h))
        return rgb_to_nv12(scene.rgb_array(f))

    def close_cam(self):
        self._cam = None
        return 0


class _NotEmulated:
    def __init__(self, *a, **k):
        raise NotImplementedError("not emulated")


class Decoder(_NotEmulated):
    pass


class Encoder(_NotEmulated):
    pass


class Display(_NotEmulated):
    pass
