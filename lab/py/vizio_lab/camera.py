"""Cameras over the board bridge: list them, ask for a frame, draw it.

The companion sends a frame's description (camera.frame); the pixels are drawn
here by `scene`. Everything is a synthetic test scene, never a real image.
"""

from __future__ import annotations

import dataclasses
from dataclasses import dataclass

import numpy as np

from . import bridge, scene
from .scene import Frame


@dataclass(frozen=True)
class CameraInfo:
    camera: int
    part_id: str
    name: str
    model: str
    width: int
    height: int
    fps: float
    depth: bool

    @classmethod
    def from_reply(cls, c: dict) -> "CameraInfo":
        return cls(int(c["camera"]), c.get("partId", ""), c.get("name", ""), c.get("model", ""),
                   int(c["width"]), int(c["height"]), c.get("fps", 30), bool(c.get("depth")))


def cameras() -> list[CameraInfo]:
    """The cameras wired to this board (bridge camera.list)."""
    return [CameraInfo.from_reply(c) for c in bridge.call("camera.list").get("cameras", [])]


class Camera:
    """One camera: `Camera(0)` or `Camera(info)`."""

    def __init__(self, handle=0):
        if isinstance(handle, CameraInfo):
            self.info = handle
        else:
            found = [c for c in cameras() if c.camera == int(handle)]
            if not found:
                raise RuntimeError(f"no camera {int(handle)} is wired to this board")
            self.info = found[0]

    @property
    def index(self) -> int:
        return self.info.camera

    def frame(self, width: int | None = None, height: int | None = None) -> Frame:
        """The scene now. A different size draws the same scene at that size."""
        f = Frame.from_reply(bridge.call("camera.frame", camera=self.index))
        if width or height:
            f = dataclasses.replace(f, width=int(width or f.width), height=int(height or f.height))
        return f

    def rgb(self, frame: Frame | None = None, width=None, height=None) -> np.ndarray:
        return scene.rgb_array(frame or self.frame(width, height))

    def depth(self, frame: Frame | None = None, width=None, height=None) -> np.ndarray:
        f = frame or self.frame(width, height)
        return scene.depth_array(f)

    def save(self, path, frame: Frame | None = None, width=None, height=None) -> Frame:
        """Write the frame as PNG/JPEG/BMP by the file's extension."""
        from PIL import Image
        f = frame or self.frame(width, height)
        Image.fromarray(scene.rgb_array(f), "RGB").save(str(path))
        return f
