"""A picamera2 stand-in for Vizio Lab: frames are a synthetic test scene.

Covers the common calls (configure, start, capture_array, capture_file,
capture_metadata); encoders, outputs and previews are not emulated. Frames
and metadata are simulated, never a real sensor's.
"""

from __future__ import annotations

import dataclasses
import enum

import numpy as np

from vizio_lab import camera as _camera
from vizio_lab import scene


class Preview(enum.Enum):
    NULL = 0
    DRM = 1
    QT = 2
    QTGL = 3


# Array layouts picamera2 documents: the name is the DRM format, so "RGB888"
# is B, G, R in memory (OpenCV order) and "BGR888" is R, G, B.
_ORDER = {"RGB888": (2, 1, 0), "BGR888": (0, 1, 2), "XBGR8888": (0, 1, 2), "XRGB8888": (2, 1, 0)}


def _info(num):
    cams = _camera.cameras()
    if not cams:
        raise RuntimeError("Camera(s) not found (Do not forget to disable legacy camera with raspi-config).")
    if not 0 <= num < len(cams):
        raise IndexError("Camera index %d is out of range" % num)
    return cams[num]


class Picamera2:
    @staticmethod
    def global_camera_info():
        return [{"Model": c.model, "Location": 2, "Rotation": 180, "Id": f"/vizio/camera{c.camera}",
                 "Num": c.camera} for c in _camera.cameras()]

    def __init__(self, camera_num=0, verbose_progress=False, tuning=None):
        self.info = _info(camera_num)
        self.camera_idx = camera_num
        self._cam = _camera.Camera(self.info)
        self.camera_properties = {"Model": self.info.model,
                                  "PixelArraySize": (self.info.width, self.info.height)}
        self.started = False
        self.camera_config = None
        self._closed = False
        self.configure(self.create_preview_configuration())

    # -- configurations
    @staticmethod
    def _config(size, fmt, buffer_count, use_case):
        return {"use_case": use_case, "buffer_count": buffer_count,
                "main": {"format": fmt, "size": size},
                "lores": None, "raw": None, "controls": {"FrameDurationLimits": (33333, 33333)}}

    def create_preview_configuration(self, main=None, lores=None, raw=None, controls=None, **kw):
        return self._merge(self._config((640, 480), "XBGR8888", 4, "preview"), main, lores, raw, controls)

    def create_still_configuration(self, main=None, lores=None, raw=None, controls=None, **kw):
        return self._merge(self._config((self.info.width, self.info.height), "BGR888", 1, "still"),
                           main, lores, raw, controls)

    def create_video_configuration(self, main=None, lores=None, raw=None, controls=None, **kw):
        return self._merge(self._config((1280, 720), "XBGR8888", 6, "video"), main, lores, raw, controls)

    @staticmethod
    def _merge(cfg, main, lores, raw, controls):
        if main:
            cfg["main"] = {**cfg["main"], **main}
        if lores is not None:
            cfg["lores"] = {"format": "YUV420", "size": (320, 240), **lores}
        if raw is not None:
            cfg["raw"] = raw
        if controls:
            cfg["controls"] = {**cfg["controls"], **controls}
        return cfg

    def configure(self, camera_config="preview"):
        if isinstance(camera_config, str):
            camera_config = getattr(self, f"create_{camera_config}_configuration")()
        self.camera_config = camera_config

    # -- lifecycle
    def start(self, config=None, show_preview=False):
        if config is not None:
            self.configure(config)
        self.started = True

    def stop(self):
        self.started = False

    def close(self):
        self.started = False
        self._closed = True

    def start_preview(self, preview=None, **kw):
        pass  # headless

    def stop_preview(self):
        pass

    def __enter__(self):
        return self

    def __exit__(self, *a):
        self.close()

    # -- capture
    def _stream(self, name):
        s = (self.camera_config or {}).get(name)
        if not s:
            raise RuntimeError(f'Stream "{name}" was not defined in the camera configuration')
        return s

    def _require_started(self):
        if self._closed:
            raise RuntimeError("Camera is closed")
        if not self.started:
            raise RuntimeError("Camera must be started")

    def _frame(self, size):
        return dataclasses.replace(self._cam.frame(), width=int(size[0]), height=int(size[1]))

    def capture_array(self, name="main"):
        self._require_started()
        s = self._stream(name)
        fmt = s.get("format", "XBGR8888")
        if fmt not in _ORDER:
            raise NotImplementedError(f"format {fmt} is not emulated")
        out = scene.rgb_array(self._frame(s["size"]))[:, :, _ORDER[fmt]]
        if fmt.startswith("X"):
            out = np.dstack([out, np.full(out.shape[:2], 255, dtype=np.uint8)])
        return np.ascontiguousarray(out)

    def capture_image(self, name="main"):
        from PIL import Image
        self._require_started()
        s = self._stream(name)
        return Image.fromarray(scene.rgb_array(self._frame(s["size"])), "RGB")

    def capture_file(self, file_output, name="main", format=None, wait=True, signal_function=None):
        img = self.capture_image(name)
        if hasattr(file_output, "write"):
            img.save(file_output, format=format or "JPEG")
        else:
            img.save(str(file_output), format=format)

    def capture_metadata(self, wait=True, signal_function=None):
        self._require_started()
        f = self._cam.frame()
        fps = self.info.fps or 30
        # Made up from the light knob: darker scenes get longer exposures.
        return {"ExposureTime": int(2000 + (100 - f.light) * 400),
                "AnalogueGain": round(1.0 + (100 - f.light) / 100 * 7.0, 2),
                "Lux": round(f.light * 10.0, 1),
                "SensorTimestamp": int(f.counter / fps * 1e9),
                "FrameDuration": int(1e6 / fps)}
