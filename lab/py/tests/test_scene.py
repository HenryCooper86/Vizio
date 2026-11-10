"""The Python scene must equal src/sim/scene.ts bit for bit (scene.fixtures.json)."""

import json
import random
import time
from pathlib import Path

import numpy as np
import pytest

from vizio_lab import scene
from vizio_lab.scene import Frame

HERE = Path(__file__).parent
FIXTURES = json.loads((HERE / "scene.fixtures.json").read_text())
CASES = [(f["frame"], s) for f in FIXTURES["frames"] for s in f["samples"]]


def frame_of(d):
    return Frame.from_reply(d)


@pytest.mark.parametrize("fd,sample", CASES)
def test_scalar_matches_fixture(fd, sample):
    f = frame_of(fd)
    assert list(scene.pixel(f, sample["x"], sample["y"])) == sample["rgb"]
    assert scene.depth_mm(f, sample["x"], sample["y"]) == sample["depth"]


@pytest.mark.parametrize("fd,sample", CASES)
def test_numpy_matches_fixture(fd, sample):
    f = frame_of(fd)
    rgb = scene.rgb_array(f)
    dep = scene.depth_array(f)
    assert rgb.dtype == np.uint8 and rgb.shape == (f.height, f.width, 3)
    assert dep.dtype == np.uint16 and dep.shape == (f.height, f.width)
    assert rgb[sample["y"], sample["x"]].tolist() == sample["rgb"]
    assert int(dep[sample["y"], sample["x"]]) == sample["depth"]


def test_fixture_copy_is_the_repos():
    repo = HERE.parents[2] / "src" / "sim" / "scene.fixtures.json"
    if repo.exists():  # absent in the image's pytest stage, which copies lab/py only
        assert json.loads(repo.read_text()) == FIXTURES


@pytest.mark.parametrize("fd", [
    {"width": 97, "height": 61, "light": 55, "distanceCm": 33.5, "counter": 9999},
    {"width": 64, "height": 48, "light": 100, "distanceCm": None, "counter": 100000},
    {"width": 50, "height": 80, "light": 0, "distanceCm": 4, "counter": 2**31 + 5},
    {"width": 80, "height": 50, "light": 140, "distanceCm": 900, "counter": 57},
])
def test_numpy_equals_scalar_everywhere(fd):
    f = frame_of(fd)
    rgb, dep = scene.rgb_array(f), scene.depth_array(f)
    for y in range(f.height):
        for x in range(f.width):
            assert tuple(rgb[y, x]) == scene.pixel(f, x, y), (x, y)
            assert int(dep[y, x]) == scene.depth_mm(f, x, y), (x, y)


def test_no_noise_option_and_marker():
    f = Frame(100, 100, 100, None, 10)
    a = scene.rgb_array(f, noise=False)
    assert tuple(a[99, 12]) == (255, 255, 255)   # marker: 10..14 % of the width
    assert tuple(a[99, 50]) != (255, 255, 255)
    assert tuple(a[5, 5]) == scene.pixel(f, 5, 5, noise=False)


def test_depth_zero_without_distance():
    f = Frame(32, 24, 80, None, 1)
    assert not scene.depth_array(f).any()
    assert scene.depth_mm(f, 3, 3) == 0


def test_object_centre_depth_is_the_knob():
    f = Frame(640, 400, 80, 120, 3)
    d = scene.depth_array(f)
    centre = int(d[int(0.62 * 400), 320])
    assert abs(centre - 1200) <= 6   # +-0.5 % noise


def test_full_hd_frame_is_fast():
    f = Frame(1280, 800, 80, 100, 5)
    t = time.perf_counter()
    scene.rgb_array(f)
    scene.depth_array(f)
    assert time.perf_counter() - t < 1.0


def test_sampled_points_of_a_big_frame_agree():
    f = Frame(1280, 800, 63, 77, 4242)
    rgb, dep = scene.rgb_array(f), scene.depth_array(f)
    rnd = random.Random(1)
    for _ in range(300):
        x, y = rnd.randrange(1280), rnd.randrange(800)
        assert tuple(rgb[y, x]) == scene.pixel(f, x, y)
        assert int(dep[y, x]) == scene.depth_mm(f, x, y)
