"""The camera and power command-line tools, run as subprocesses against the fake bridge."""

import os
import subprocess
import sys
from pathlib import Path

import pytest
from PIL import Image

PY = Path(__file__).resolve().parents[1]
# The repository's lab/bin; the image's pytest stage copies only lab/py, and
# its base stage puts the same scripts in /usr/local/bin.
BIN = PY.parent / "bin" if (PY.parent / "bin" / "rpicam-still").exists() else Path("/usr/local/bin")


def run(fake, script, *args, **kw):
    env = {**os.environ, "VIZIO_BOARD_SOCK": fake.path, "PYTHONPATH": str(PY)}
    return subprocess.run([sys.executable, str(BIN / script), *args], capture_output=True, text=True,
                          env=env, timeout=60, **kw)


@pytest.mark.parametrize("name", ["rpicam-hello", "libcamera-hello"])
def test_list_cameras(fake, name):
    r = run(fake, name, "--list-cameras")
    assert r.returncode == 0
    lines = r.stdout.splitlines()
    assert lines[0] == "Available cameras"
    assert lines[2].startswith("0 : imx708 [640x480]")
    assert "1 : Intel RealSense D457 [640x400]" in r.stdout


def test_list_cameras_none(fake):
    fake.cameras = []
    assert run(fake, "rpicam-hello", "--list-cameras").stdout.strip() == "No cameras available!"


def test_hello_timeout_is_headless(fake):
    r = run(fake, "rpicam-hello", "-t", "100")
    assert r.returncode == 0 and "not available" in r.stdout


@pytest.mark.parametrize("name", ["rpicam-still", "libcamera-still"])
def test_still_saves_a_readable_png(fake, tmp_path, name):
    out = tmp_path / "s.png"
    r = run(fake, name, "-o", str(out), "--width", "160", "--height", "120", "-n")
    assert r.returncode == 0, r.stderr
    img = Image.open(out)
    assert img.size == (160, 120) and img.mode == "RGB"
    r = run(fake, name, "-o", str(tmp_path / "t.jpg"))
    assert Image.open(tmp_path / "t.jpg").size == (640, 480)
    r = run(fake, name, "-o", str(tmp_path / "u.jpg"), "--camera", "1")
    assert Image.open(tmp_path / "u.jpg").size == (640, 400)


def test_still_unknown_option_is_ignored_with_a_note(fake, tmp_path):
    r = run(fake, "rpicam-still", "-o", str(tmp_path / "s.png"), "--awb", "auto")
    assert r.returncode == 0 and "--awb" in r.stderr


def test_still_with_no_camera_is_an_error(fake, tmp_path):
    fake.cameras = []
    r = run(fake, "rpicam-still", "-o", str(tmp_path / "s.png"))
    assert r.returncode == 1 and "no cameras" in r.stderr


def test_vid_writes_jpeg_sequence(fake, tmp_path):
    out = tmp_path / "v.mjpeg"
    r = run(fake, "rpicam-vid", "-t", "200", "-o", str(out), "--width", "64", "--height", "48")
    assert r.returncode == 0, r.stderr
    data = out.read_bytes()
    assert data.count(b"\xff\xd8\xff") == 6      # 0.2 s at 30 fps
    assert "6 JPEG frames" in r.stdout


def test_v4l2_list_devices(fake):
    r = run(fake, "v4l2-ctl", "--list-devices")
    assert r.returncode == 0
    assert "imx708 (vizio:camera0):\n\t/dev/video0" in r.stdout
    assert "\t/dev/video1" in r.stdout
    assert run(fake, "v4l2-ctl", "--all").returncode == 1


def test_vcgencmd_pmic_reads_the_rail(fake):
    r = run(fake, "vcgencmd", "pmic_read_adc", "EXT5V_V")
    assert r.returncode == 0
    assert r.stdout.strip() == "EXT5V_V volt(24)=5.00000000V"
    r = run(fake, "vcgencmd", "pmic_read_adc", "BATT_V")
    assert "7.40000000V" in r.stdout
    assert run(fake, "vcgencmd", "pmic_read_adc", "NOPE").returncode == 1
    fake.rails[1]["volts"] = 4.9
    assert "4.90000000V" in run(fake, "vcgencmd", "pmic_read_adc", "EXT5V_V").stdout
    fake.rails = []
    assert run(fake, "vcgencmd", "pmic_read_adc", "EXT5V_V").returncode == 1


def test_vcgencmd_other_commands(fake):
    assert run(fake, "vcgencmd", "get_throttled").stdout.strip() == "throttled=0x0"
    r = run(fake, "vcgencmd", "measure_volts", "core")
    assert r.returncode == 1 and r.stdout == "" and "not emulated" in r.stderr
    assert run(fake, "vcgencmd", "measure_temp").returncode == 1


def test_vizio_power_table_and_json(fake):
    r = run(fake, "vizio-power")
    assert r.returncode == 0
    assert "LM2596" in r.stdout and "50 %" in r.stdout and "12.00" in r.stdout
    import json
    rows = json.loads(run(fake, "vizio-power", "--json").stdout)
    assert [x["partId"] for x in rows] == ["psu", "buck", "bat"]


@pytest.mark.parametrize("script", ["rpicam-hello", "rpicam-still", "rpicam-vid", "v4l2-ctl", "vcgencmd", "vizio-power"])
def test_help_says_simulated(fake, script):
    r = run(fake, script, "--help")
    assert r.returncode == 0 and "imulated" in r.stdout


def test_bridge_down_is_one_line(fake, tmp_path):
    fake.close()
    r = run(fake, "rpicam-hello", "--list-cameras")
    assert r.returncode == 1 and r.stderr.startswith("ERROR: Vizio Lab's board is not running")
