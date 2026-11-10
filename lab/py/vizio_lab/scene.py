"""The camera test scene, drawn in Python: the same formulas as src/sim/scene.ts.

The bridge sends a frame *description* (size, light, distance, counter), never
bytes; this module turns it into pixels. `pixel` and `depth_mm` are the scalar
reference (a line-by-line port of scene.ts, checked against the shared
scene.fixtures.json); `rgb_array` and `depth_array` are the numpy versions for
whole frames and must agree with them value for value.

Made up to show what code does with a frame; never a measurement.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

K = 6.3               # "42 cm" is where the object is 0.15 of the frame tall
DEFAULT_OBJECT_CM = 42
HORIZON = 0.6
NOISE_LEVELS = 4
WALL_MM = 4000
NEAR_FLOOR_MM = 500
_M = 0xFFFFFFFF


@dataclass(frozen=True)
class Frame:
    """What a camera sees: the bridge's camera.frame reply."""

    width: int
    height: int
    light: float
    distance_cm: float | None
    counter: int

    @property
    def distanceCm(self):  # noqa: N802 (scene.ts's name)
        return self.distance_cm

    @classmethod
    def from_reply(cls, r: dict) -> "Frame":
        d = r.get("distanceCm")
        return cls(int(r["width"]), int(r["height"]), float(r["light"]),
                   None if d is None else float(d), int(r["counter"]))


# ---- scalar reference

def _imul(a: int, b: int) -> int:
    return (a * b) & _M


def _seed(counter: int, x: int, y: int, salt: int) -> int:
    return (_imul(counter, 73856093) ^ _imul(x, 19349663) ^ _imul(y, 83492791)
            ^ _imul(salt, 2654435761)) & _M


def _mulberry32_first(seed: int) -> float:
    a = (seed + 0x6D2B79F5) & _M
    t = _imul(a ^ (a >> 15), a | 1)
    t ^= (t + _imul(t ^ (t >> 7), t | 61)) & _M
    return ((t ^ (t >> 14)) & _M) / 4294967296


def noise_at(counter: int, x: int, y: int, salt: int = 0) -> float:
    """A [0, 1) value per (counter, x, y, salt)."""
    return _mulberry32_first(_seed(counter, x, y, salt))


def _mix(a, b, t):
    return a + (b - a) * t


def _clamp(n, lo, hi):
    return min(hi, max(lo, n))


def _round(x: float) -> int:
    return math.floor(x + 0.5)  # JS Math.round


def object_radius(distance_cm) -> float:
    cm = DEFAULT_OBJECT_CM if distance_cm is None else max(1, distance_cm)
    return _clamp(K / cm, 0.02, 0.45)


def _inside(frame: Frame, u: float, v: float):
    r = object_radius(frame.distance_cm)
    dx = (u - 0.5) * (frame.width / frame.height)
    dy = v - 0.62
    d = math.hypot(dx, dy) / r
    return d if d <= 1 else None


def pixel(frame: Frame, x: int, y: int, noise: bool = True) -> tuple[int, int, int]:
    u = (x + 0.5) / frame.width
    v = (y + 0.5) / frame.height
    d = _inside(frame, u, v)
    marker = (frame.counter % 100) / 100
    if v > 0.94 and marker <= u < marker + 0.04:
        base = (255, 255, 255)
    elif d is not None:
        k = 1 - 0.3 * d * d
        base = (220 * k, 60 * k, 50 * k)
    elif v < HORIZON:
        t = v / HORIZON
        base = (_mix(30, 170, t), _mix(100, 210, t), _mix(200, 250, t))
    else:
        t = (v - HORIZON) / (1 - HORIZON)
        base = (_mix(90, 60, t), _mix(80, 55, t), _mix(60, 40, t))
    b = _clamp(frame.light, 0, 100) / 100
    out = []
    for i, c in enumerate(base):
        n = (noise_at(frame.counter, x, y, i + 1) * 2 - 1) * NOISE_LEVELS if noise else 0
        out.append(int(_clamp(_round(c * b + n), 0, 255)))
    return (out[0], out[1], out[2])


def depth_mm(frame: Frame, x: int, y: int) -> int:
    """Distance in mm at pixel (x, y); 0 for a camera that doesn't measure it."""
    if frame.distance_cm is None:
        return 0
    u = (x + 0.5) / frame.width
    v = (y + 0.5) / frame.height
    if _inside(frame, u, v) is not None:
        mm = frame.distance_cm * 10
    elif v < HORIZON:
        mm = WALL_MM
    else:
        mm = _mix(WALL_MM, NEAR_FLOOR_MM, (v - HORIZON) / (1 - HORIZON))
    n = (noise_at(frame.counter, x, y, 9) * 2 - 1) * 0.005
    return max(0, _round(mm * (1 + n)))


# ---- numpy, whole frames

def _noise_grid(frame: Frame, salt: int) -> np.ndarray:
    """noise_at for every pixel, float64 HxW (mulberry32 on uint32 arrays)."""
    xs = np.arange(frame.width, dtype=np.uint32)[None, :] * np.uint32(19349663)
    ys = np.arange(frame.height, dtype=np.uint32)[:, None] * np.uint32(83492791)
    const = np.uint32(_imul(frame.counter, 73856093) ^ _imul(salt, 2654435761))
    seed = xs ^ ys ^ const
    a = seed + np.uint32(0x6D2B79F5)
    t = (a ^ (a >> np.uint32(15))) * (a | np.uint32(1))
    t = t ^ (t + (t ^ (t >> np.uint32(7))) * (t | np.uint32(61)))
    t = t ^ (t >> np.uint32(14))
    return t.astype(np.float64) / 4294967296


def _uv(frame: Frame):
    u = ((np.arange(frame.width) + 0.5) / frame.width)[None, :]
    v = ((np.arange(frame.height) + 0.5) / frame.height)[:, None]
    return u, v


def _inside_grid(frame: Frame, u, v):
    r = object_radius(frame.distance_cm)
    dx = (u - 0.5) * (frame.width / frame.height)
    dy = v - 0.62
    d = np.hypot(dx, dy) / r
    return d, d <= 1


def rgb_array(frame: Frame, noise: bool = True) -> np.ndarray:
    """uint8 HxWx3 (R, G, B), equal to `pixel` at every pixel."""
    u, v = _uv(frame)
    d, inside = _inside_grid(frame, u, v)
    marker = (frame.counter % 100) / 100
    is_marker = (v > 0.94) & (u >= marker) & (u < marker + 0.04)
    ts = v / HORIZON
    tg = (v - HORIZON) / (1 - HORIZON)
    k = 1 - 0.3 * d * d
    sky = (30, 100, 200, 170, 210, 250)
    gnd = (90, 80, 60, 60, 55, 40)
    obj = (220, 60, 50)
    b = _clamp(frame.light, 0, 100) / 100
    out = np.empty((frame.height, frame.width, 3), dtype=np.uint8)
    for i in range(3):
        base = np.where(v < HORIZON, _mix(sky[i], sky[i + 3], ts), _mix(gnd[i], gnd[i + 3], tg))
        base = np.where(inside, obj[i] * k, base)
        base = np.where(is_marker, 255.0, base)
        val = base * b
        if noise:
            val = val + (_noise_grid(frame, i + 1) * 2 - 1) * NOISE_LEVELS
        out[:, :, i] = np.clip(np.floor(val + 0.5), 0, 255).astype(np.uint8)
    return out


def depth_array(frame: Frame) -> np.ndarray:
    """uint16 HxW in mm, equal to `depth_mm` at every pixel (zeros if no depth)."""
    if frame.distance_cm is None:
        return np.zeros((frame.height, frame.width), dtype=np.uint16)
    u, v = _uv(frame)
    _, inside = _inside_grid(frame, u, v)
    floor = _mix(WALL_MM, NEAR_FLOOR_MM, (v - HORIZON) / (1 - HORIZON))
    mm = np.where(inside, frame.distance_cm * 10.0, np.where(v < HORIZON, float(WALL_MM), floor))
    n = (_noise_grid(frame, 9) * 2 - 1) * 0.005
    res = np.maximum(0, np.floor(mm * (1 + n) + 0.5))
    return np.clip(res, 0, 65535).astype(np.uint16)
