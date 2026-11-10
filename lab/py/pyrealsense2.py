"""A pyrealsense2 stand-in for Vizio Lab: a RealSense depth camera that sees the
synthetic test scene (colour and depth). Simulated, never measured.

Present only when a RealSense depth camera (D457) is wired to the board; with
none, the pipeline raises RuntimeError("No device connected") as librealsense
does.
"""

from __future__ import annotations

import dataclasses
import enum

import numpy as np

from vizio_lab import camera as _camera
from vizio_lab import scene


class stream(enum.Enum):  # noqa: N801 (pyrealsense2's names)
    depth = 1
    color = 2


class format(enum.Enum):  # noqa: N801
    z16 = 1
    bgr8 = 2
    rgb8 = 3


class camera_info(enum.Enum):  # noqa: N801
    name = 0
    serial_number = 1
    product_id = 2


def _depth_cameras():
    return [c for c in _camera.cameras()
            if c.depth and "realsense" in f"{c.model} {c.name} {c.part_id}".lower()]


def _require():
    cams = _depth_cameras()
    if not cams:
        raise RuntimeError("No device connected")
    return cams[0]


class depth_sensor:  # noqa: N801
    def get_depth_scale(self):
        return 0.001  # z16 values are millimetres


class device:  # noqa: N801
    def __init__(self, info):
        self._info = info

    def get_info(self, which):
        if which == camera_info.name:
            return self._info.model
        if which == camera_info.serial_number:
            return f"VIZIO{self._info.camera:07d}"  # made up
        if which == camera_info.product_id:
            return "simulated"
        raise RuntimeError("Requested camera info is not available")

    def first_depth_sensor(self):
        return depth_sensor()


class device_list(list):  # noqa: N801
    def size(self):
        return len(self)


class context:  # noqa: N801
    def query_devices(self):
        return device_list(device(c) for c in _depth_cameras())


class video_frame:  # noqa: N801
    def __init__(self, data, frame_number, is_depth):
        self._data = data
        self._n = frame_number
        self._depth = is_depth

    def get_data(self):
        return self._data

    def get_width(self):
        return self._data.shape[1]

    def get_height(self):
        return self._data.shape[0]

    def get_frame_number(self):
        return self._n

    def get_distance(self, x, y):
        if not self._depth:
            raise RuntimeError("get_distance is for depth frames")
        return float(self._data[int(y), int(x)]) * 0.001

    def __bool__(self):
        return True


class frameset:  # noqa: N801
    def __init__(self, depth, color):
        self._depth, self._color = depth, color

    def get_depth_frame(self):
        return self._depth

    def get_color_frame(self):
        return self._color


class config:  # noqa: N801
    def __init__(self):
        self.streams = {}

    def enable_stream(self, stream_type, width=640, height=480, fmt=None, framerate=30, *args):
        if not isinstance(width, int):  # enable_stream(stream, format, framerate)
            self.streams[stream_type] = (640, 480, width, 30)
        else:
            self.streams[stream_type] = (width, height, fmt, framerate)

    def enable_all_streams(self):
        self.streams = {stream.depth: (640, 480, format.z16, 30), stream.color: (640, 480, format.bgr8, 30)}


class pipeline_profile:  # noqa: N801
    def __init__(self, info, streams):
        self._info, self._streams = info, streams

    def get_device(self):
        return device(self._info)

    def get_streams(self):
        return list(self._streams)


class pipeline:  # noqa: N801
    def __init__(self, ctx=None):
        self._cam = None
        self._cfg = None

    def start(self, cfg=None):
        info = _require()
        if cfg is None or not cfg.streams:
            cfg = config()
            cfg.enable_all_streams()
        self._cam = _camera.Camera(info)
        self._cfg = cfg
        return pipeline_profile(info, cfg.streams)

    def stop(self):
        self._cam = None

    def wait_for_frames(self, timeout_ms=5000):
        if self._cam is None:
            raise RuntimeError("wait_for_frames cannot be called before start()")
        f = self._cam.frame()
        depth = color = None
        d = self._cfg.streams.get(stream.depth)
        c = self._cfg.streams.get(stream.color)
        if d:
            arr = scene.depth_array(dataclasses.replace(f, width=d[0], height=d[1]))
            depth = video_frame(arr, f.counter, True)
        if c:
            rgb = scene.rgb_array(dataclasses.replace(f, width=c[0], height=c[1]))
            arr = rgb if c[2] == format.rgb8 else np.ascontiguousarray(rgb[:, :, ::-1])
            color = video_frame(arr, f.counter, False)
        return frameset(depth, color)
